// The battle engine: state, movement, combat, abilities, turns and undo.
// Everything the renderer and the AI need is a pure function on `state`
// plus the small set of `do*` actions below, which is also what the
// screenshot scenes drive, so a staged shot plays by the real rules.
import { CLASSES, COMBAT, GRID_W, GRID_H, TERRAIN } from './config.js';
import { inBounds } from './maps.js';
import { awardKillXp, makeUnit } from './units.js';
import { rollHit, rollInt } from './random.js';

export const PHASE_PLAYER = 'player';
export const PHASE_ENEMY = 'enemy';

/**
 * Start a battle for `mission` with the player's carried squad (array of
 * {cls, level, xp, hp, maxHp, dmg} or null for a fresh squad of classes).
 * `rng` drives all combat rolls.
 */
export function createBattle(mission, squad, rng) {
  const state = {
    mission,
    terrain: mission.terrain,
    units: [],
    phase: PHASE_PLAYER,
    round: 1,
    rng,
    log: [],
    undoStack: [],
    selectedId: null,
    hover: null,
    mode: 'select', // select | ability | burst-target | mend-target
    abilityTarget: null,
    over: null, // 'victory' | 'defeat' once the map ends
    floaters: [], // {x, y, text, color, ttl}
    lastAttack: null, // {attackerId, targetId, hit, dmg} for the damage panel
  };
  mission.enemies.forEach(([cls, x, y], i) => {
    // The Horde grows with the campaign, but the final mission's threat is
    // its numbers (8 against 6) and its ridge, not raw levels: level 2 keeps
    // the last stand hard without making it a coin flip.
    const level = mission.id === 1 ? 1 : 2;
    state.units.push(makeUnit('enemy', cls, x, y, level, i));
  });
  squad.forEach((member, i) => {
    const [sx, sy] = mission.playerSpawns[i % mission.playerSpawns.length];
    const unit = makeUnit('player', member.cls, sx, sy, member.level ?? 1, i);
    unit.xp = member.xp ?? 0;
    // A carried squad stores 0 for "not set yet" (a fresh campaign), so only
    // positive values override the fresh unit's stats — `??` alone would
    // happily install a 0 HP / 0 damage unit and the squad would die at once.
    if (member.maxHp > 0) unit.maxHp = member.maxHp;
    unit.hp = member.hp > 0 ? Math.min(member.hp, unit.maxHp) : unit.maxHp;
    if (member.dmg > 0) unit.dmg = member.dmg;
    state.units.push(unit);
  });
  log(state, `${mission.name} — ${mission.objective}`, 'info');
  return state;
}

export function log(state, text, kind = 'info') {
  state.log.push({ text, kind, round: state.round });
  if (state.log.length > 60) state.log.shift();
}

export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
}

export function unitById(state, id) {
  return state.units.find((u) => u.id === id) ?? null;
}

export function selected(state) {
  return state.selectedId === null ? null : unitById(state, state.selectedId);
}

export function aliveOf(state, side) {
  return state.units.filter((u) => u.alive && u.side === side);
}

/** Turn order within a side's phase: fastest, then most experienced, first. */
export function turnOrder(state, side) {
  return aliveOf(state, side)
    .slice()
    .sort((a, b) => b.move - a.move || b.level - a.level || a.id - b.id);
}

export function terrainAt(state, x, y) {
  return state.terrain[y][x];
}

function terrainCost(state, x, y) {
  return TERRAIN[state.terrain[y][x]].cost;
}

export function isPassable(state, x, y, mover) {
  if (!inBounds(x, y)) return false;
  if (terrainCost(state, x, y) >= 99) return false;
  const other = unitAt(state, x, y);
  return other === null || other === mover;
}

/**
 * All tiles `unit` can reach this turn, as a Map key "x,y" -> {x, y, cost,
 * path}. Breadth-first over movement cost; units block the destination but
 * may be stepped around only if the tile is free.
 */
export function reachableTiles(state, unit) {
  const start = `${unit.x},${unit.y}`;
  const best = new Map([[start, { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0, path: [] }];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isPassable(state, nx, ny, unit)) continue;
      const cost = cur.cost + terrainCost(state, nx, ny);
      if (cost > unit.move) continue;
      const key = `${nx},${ny}`;
      const prev = best.get(key);
      if (prev && prev.cost <= cost) continue;
      const entry = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(key, entry);
      queue.push(entry);
    }
  }
  best.delete(start);
  return best;
}

/** Manhattan distance, the only range measure the game uses. */
export function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Enemies `unit` could attack from its current tile. */
export function attackableFrom(state, unit) {
  return aliveOf(state, unit.side === 'player' ? 'enemy' : 'player')
    .filter((t) => distance(unit, t) <= unit.range);
}

/** Hit chance and expected damage of `attacker` vs `target`, before the roll. */
export function combatPreview(state, attacker, target) {
  const def = target.def + (target.bulwark > 0 ? 3 : 0) + TERRAIN[state.terrain[target.y][target.x]].def;
  let hit = COMBAT.baseHit - def * COMBAT.defHitPenalty;
  if (state.terrain[target.y][target.x] === 'forest') hit -= COMBAT.forestHitPenalty;
  hit = Math.max(COMBAT.minHit, Math.min(COMBAT.maxHit, hit));
  let dmg = attacker.dmg;
  if (state.terrain[attacker.y][attacker.x] === 'hill') dmg += COMBAT.hillDamageBonus;
  // A Scout that just Shadowstepped strikes harder: the preview shows the
  // bonus, so the player sees the combo before committing to it.
  if (attacker.stepBonus > 0) dmg += attacker.stepBonus;
  const low = Math.max(1, dmg - COMBAT.variance);
  const high = dmg + COMBAT.variance;
  return { hit, dmg, low, high, kill: high >= target.hp, targetHp: target.hp };
}

/** Snapshot the mutable battle state for undo (one entry per player action). */
function snapshot(state) {
  return JSON.stringify({
    units: state.units,
    phase: state.phase,
    round: state.round,
    over: state.over,
    logLen: state.log.length,
  });
}

function restore(state, snap) {
  const data = JSON.parse(snap);
  state.units = data.units;
  state.phase = data.phase;
  state.round = data.round;
  state.over = data.over;
  state.log.length = data.logLen;
  state.selectedId = null;
  state.mode = 'select';
  state.floaters = [];
}

export function pushUndo(state) {
  state.undoStack.push(snapshot(state));
  if (state.undoStack.length > 40) state.undoStack.shift();
}

export function undo(state) {
  if (state.undoStack.length === 0) return false;
  restore(state, state.undoStack.pop());
  log(state, 'Undid the last move.', 'info');
  return true;
}

function floater(state, x, y, text, color) {
  state.floaters.push({ x, y, text, color, ttl: 60 });
}

/** Resolve one attack; returns the outcome for the caller to announce. */
export function doAttack(state, attacker, target, opts = {}) {
  const times = opts.times ?? 1;
  const dmgBonus = opts.dmgBonus ?? 0;
  let total = 0;
  let anyHit = false;
  let killed = false;
  for (let shot = 0; shot < times; shot += 1) {
    if (!target.alive) break;
    const preview = combatPreview(state, attacker, target);
    if (rollHit(state.rng, preview.hit)) {
      const dmg = Math.max(1, preview.dmg + dmgBonus + rollInt(state.rng, -COMBAT.variance, COMBAT.variance));
      target.hp -= dmg;
      total += dmg;
      anyHit = true;
      floater(state, target.x, target.y, `-${dmg}`, '#ff6b5e');
      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        killed = true;
        floater(state, target.x, target.y, 'FALLEN', '#ffd166');
        awardKillXp(attacker, aliveOf(state, attacker.side).filter((u) => u !== attacker));
        log(state, `${attacker.name} slew ${target.name} — routed`, 'kill');
        break;
      }
    } else {
      floater(state, target.x, target.y, 'MISS', '#cfd6e4');
      log(state, `${attacker.name} missed ${target.name} — ${preview.hit}% to hit`, 'miss');
    }
    // The Shadowstep bonus arms exactly one strike: spend it on the first
    // shot, hit or miss, so a Twin Shot's second arrow is unbonused.
    attacker.stepBonus = 0;
  }
  state.lastAttack = { attackerId: attacker.id, targetId: target.id, hit: anyHit, dmg: total, killed };
  if (anyHit && !killed) {
    log(state, `${attacker.name} hit ${target.name} for ${total} damage`, 'hit');
  }
  attacker.acted = true;
  checkEnd(state);
  return { hit: anyHit, dmg: total, killed };
}

/** Move a unit along its computed path. */
export function doMove(state, unit, dest) {
  const tiles = reachableTiles(state, unit);
  const entry = tiles.get(`${dest.x},${dest.y}`);
  if (!entry) return false;
  unit.x = dest.x;
  unit.y = dest.y;
  unit.moved = true;
  return true;
}

/** The 3x3 cells centred on (cx, cy). */
export function burstCells(cx, cy) {
  const cells = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const x = cx + dx;
      const y = cy + dy;
      if (inBounds(x, y)) cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * Use the selected unit's ability. `target` is a tile for burst/shadowstep,
 * a unit for mend, or null for bulwark/twinshot. Returns true when used.
 */
export function doAbility(state, unit, target) {
  const def = CLASSES[unit.cls];
  const key = def.ability.key;
  if (unit.abilityCd > 0 || unit.acted) return false;
  if (key === 'bulwark') {
    unit.bulwark = 2;
    unit.abilityCd = def.ability.cd;
    unit.acted = true;
    log(state, `${unit.name} raises Bulwark (+3 defence, taunts adjacent foes)`, 'ability');
    floater(state, unit.x, unit.y, 'BULWARK', '#7ec8ff');
    return true;
  }
  if (key === 'twinshot') {
    const enemy = target;
    if (!enemy || enemy.side === unit.side || distance(unit, enemy) > unit.range) return false;
    unit.abilityCd = def.ability.cd;
    log(state, `${unit.name} looses a Twin Shot at ${enemy.name}`, 'ability');
    doAttack(state, unit, enemy, { times: 2, dmgBonus: -2 });
    return true;
  }
  if (key === 'burst') {
    const tile = target;
    if (!tile || distance(unit, tile) > unit.range + 1) return false;
    unit.abilityCd = def.ability.cd;
    unit.acted = true;
    let hits = 0;
    for (const cell of burstCells(tile.x, tile.y)) {
      const foe = unitAt(state, cell.x, cell.y);
      if (foe && foe.side !== unit.side) {
        foe.hp -= 7;
        hits += 1;
        floater(state, cell.x, cell.y, '-7', '#ff9f43');
        if (foe.hp <= 0) {
          foe.hp = 0;
          foe.alive = false;
          awardKillXp(unit, []);
          log(state, `Ember Burst slew ${foe.name}`, 'kill');
        }
      }
    }
    log(state, `${unit.name} casts Ember Burst (${hits} hit${hits === 1 ? '' : 's'})`, 'ability');
    checkEnd(state);
    return true;
  }
  if (key === 'mend') {
    const ally = target;
    if (!ally || ally.side !== unit.side || distance(unit, ally) > 3) return false;
    const heal = COMBAT.healBase + unit.level;
    ally.hp = Math.min(ally.maxHp, ally.hp + heal);
    unit.abilityCd = def.ability.cd;
    unit.acted = true;
    floater(state, ally.x, ally.y, `+${heal}`, '#7be495');
    log(state, `${unit.name} mends ${ally.name} for ${heal} health`, 'ability');
    return true;
  }
  if (key === 'shadowstep') {
    const tile = target;
    if (!tile || distance(unit, tile) > 4) return false;
    if (unitAt(state, tile.x, tile.y)) return false;
    if (terrainCost(state, tile.x, tile.y) >= 99) return false;
    unit.x = tile.x;
    unit.y = tile.y;
    unit.moved = true;
    unit.abilityCd = def.ability.cd;
    // The blink arms the strike: the Scout's next attack deals +4 damage.
    // (The ability card promises this bonus; before this fix it was never
    // granted, so the card lied.) The bonus is spent by doAttack.
    unit.stepBonus = COMBAT.stepBonus;
    log(state, `${unit.name} shadowsteps behind the line`, 'ability');
    floater(state, tile.x, tile.y, 'STEP', '#9be7ff');
    return true;
  }
  return false;
}

/** End the player's phase: the enemy AI moves, then a new round begins. */
export function endPlayerTurn(state, runEnemyAi) {
  state.phase = PHASE_ENEMY;
  state.selectedId = null;
  state.mode = 'select';
  runEnemyAi(state);
  if (state.over) return;
  state.phase = PHASE_PLAYER;
  state.round += 1;
  for (const u of state.units) {
    if (!u.alive) continue;
    u.moved = false;
    u.acted = false;
    if (u.abilityCd > 0) u.abilityCd -= 1;
    if (u.bulwark > 0) u.bulwark -= 1;
  }
  state.undoStack = [];
  log(state, `Round ${state.round} — your move, Warden.`, 'info');
}

function checkEnd(state) {
  if (aliveOf(state, 'enemy').length === 0) {
    state.over = 'victory';
    log(state, 'The Horde is routed — the map is yours.', 'win');
  } else if (aliveOf(state, 'player').length === 0) {
    state.over = 'defeat';
    log(state, 'The Wardens have fallen.', 'lose');
  }
}

/** Serialize the carried squad for the next mission. */
export function carrySquad(state) {
  return aliveOf(state, 'player').map((u) => ({
    cls: u.cls,
    level: u.level,
    xp: u.xp,
    hp: u.hp,
    maxHp: u.maxHp,
    dmg: u.dmg,
  }));
}

export { GRID_W, GRID_H };
