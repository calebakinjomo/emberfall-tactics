// The screenshot scenes behind ?shot=title|play|ability|end. Each one plays
// the real rules forward from a fresh battle for a fixed script, steered by
// a small deterministic autopilot, so every frame is what a real game looks
// like and the same seed always gives the same frame.
import { CLASSES } from './config.js';
import { STARTER_SQUAD, missionById } from './maps.js';
import {
  attackableFrom, createBattle, distance, doAttack, doMove, endPlayerTurn,
  reachableTiles, aliveOf, unitAt,
} from './battle.js';
import { runEnemyTurn } from './ai.js';
import { makeRng } from './random.js';

function squadAtLevel(level) {
  return STARTER_SQUAD.map((cls) => ({ cls, level, xp: 0, hp: 0, maxHp: 0, dmg: 0 }));
}

/** One player unit's autopilot turn: advance on the nearest foe, then strike. */
function autopilotUnit(state, unit) {
  if (!unit.alive || state.over) return;
  let targets = attackableFrom(state, unit);
  if (targets.length === 0 && !unit.moved) {
    const foes = aliveOf(state, 'enemy');
    let nearest = foes[0];
    for (const f of foes) {
      if (distance(unit, f) < distance(unit, nearest)) nearest = f;
    }
    const tiles = reachableTiles(state, unit);
    let best = null;
    let bestDist = Infinity;
    for (const tile of tiles.values()) {
      const d = distance(tile, nearest);
      if (d < bestDist) {
        bestDist = d;
        best = tile;
      }
    }
    if (best) doMove(state, unit, best);
    targets = attackableFrom(state, unit);
  }
  if (targets.length > 0 && !unit.acted) {
    let best = targets[0];
    for (const t of targets) {
      if (t.hp < best.hp) best = t;
    }
    doAttack(state, unit, best);
  }
}

function autopilotRound(state) {
  for (const unit of aliveOf(state, 'player')) autopilotUnit(state, unit);
  if (!state.over) endPlayerTurn(state, runEnemyTurn);
}

/** The densest 3x3 enemy cluster centre within `unit`'s burst reach. */
function densestBurstTile(state, unit) {
  let best = null;
  let bestCount = 0;
  for (let y = 0; y < 9; y += 1) {
    for (let x = 0; x < 12; x += 1) {
      if (distance(unit, { x, y }) > unit.range + 1) continue;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const foe = unitAt(state, x + dx, y + dy);
          if (foe && foe.side === 'enemy') count += 1;
        }
      }
      if (count > bestCount) {
        bestCount = count;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Set `view` to the named scene; the frame is drawn by the normal renderer. */
export function stageShot(name, view, seed = 7) {
  if (name === 'title') {
    view.screen = 'title';
    return;
  }
  if (name === 'end') {
    // A real killing blow: mission 1 with one Ashen unit left at 1 HP, the
    // Ranger in range. The engine resolves the shot and the victory overlay.
    view.mission = missionById(1);
    view.squad = squadAtLevel(2);
    const rng = makeRng(seed);
    const battle = createBattle(view.mission, view.squad, rng);
    const foes = aliveOf(battle, 'enemy');
    foes.forEach((f, i) => {
      if (i < foes.length - 1) {
        f.hp = 0;
        f.alive = false;
      }
    });
    const last = foes[foes.length - 1];
    last.hp = 1;
    last.x = 6;
    last.y = 4;
    const ranger = aliveOf(battle, 'player').find((u) => u.cls === 'ranger');
    ranger.x = 5;
    ranger.y = 4;
    battle.selectedId = ranger.id;
    doAttack(battle, ranger, last);
    view.battle = battle;
    view.screen = 'battle';
    return;
  }
  if (name === 'ability') {
    view.mission = missionById(3);
    view.squad = squadAtLevel(3);
    const rng = makeRng(seed);
    const battle = createBattle(view.mission, view.squad, rng);
    autopilotRound(battle);
    const arcanist = aliveOf(battle, 'player').find((u) => u.cls === 'arcanist');
    // Step the Arcanist toward the Horde's cluster, then aim the burst.
    const foes = aliveOf(battle, 'enemy');
    let nearest = foes[0];
    for (const f of foes) {
      if (distance(arcanist, f) < distance(arcanist, nearest)) nearest = f;
    }
    const tiles = reachableTiles(battle, arcanist);
    let best = null;
    let bestDist = Infinity;
    for (const tile of tiles.values()) {
      const d = distance(tile, nearest);
      if (d < bestDist) {
        bestDist = d;
        best = tile;
      }
    }
    if (best) doMove(battle, arcanist, best);
    const aim = densestBurstTile(battle, arcanist) ?? { x: nearest.x, y: nearest.y };
    // Fresh action dots for the frame: the staged Arcanist is ready to cast.
    arcanist.moved = false;
    arcanist.acted = false;
    battle.floaters = [];
    battle.selectedId = arcanist.id;
    battle.mode = 'burst-target';
    battle.hover = aim;
    view.cursor = aim;
    view.battle = battle;
    view.screen = 'battle';
    return;
  }
  // Default: 'play' — mid-battle on mission 2 after two full rounds, with a
  // Ranger selected and the cursor on a target in range, so the move range,
  // the attack range and the damage preview all show at once.
  view.mission = missionById(2);
  view.squad = squadAtLevel(2);
  const rng = makeRng(seed);
  const battle = createBattle(view.mission, view.squad, rng);
  autopilotRound(battle);
  autopilotRound(battle);
  // Prefer a unit with a target already in range — preferably the Ranger —
  // so the frame shows the move range, the attack range and the damage
  // preview at once. Clear the autopilot's leftover damage floaters so no
  // number overlaps a unit's label in the shot.
  const withTarget = aliveOf(battle, 'player').filter((u) => attackableFrom(battle, u).length > 0);
  const ranger = withTarget.find((u) => u.cls === 'ranger')
    ?? withTarget[0]
    ?? aliveOf(battle, 'player')[0];
  ranger.moved = false;
  ranger.acted = false;
  battle.floaters = [];
  battle.selectedId = ranger.id;
  const targets = attackableFrom(battle, ranger);
  const aim = targets.length > 0 ? targets[0] : aliveOf(battle, 'enemy')[0];
  battle.hover = { x: aim.x, y: aim.y };
  view.cursor = { x: aim.x, y: aim.y };
  view.battle = battle;
  view.screen = 'battle';
}
