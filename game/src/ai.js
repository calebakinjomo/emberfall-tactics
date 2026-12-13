// The Ashen Horde's tactics. Each enemy unit takes one turn: it looks for a
// kill, otherwise the best shot it can take; if it cannot reach a target it
// advances to the tile that puts it in range next turn, preferring high
// ground and forest; a badly hurt unit falls back toward its healer instead
// of feeding the player another kill. Abilities fire when they clearly help.
import { CLASSES } from './config.js';
import {
  attackableFrom, burstCells, combatPreview, distance, doAbility, doAttack,
  doMove, reachableTiles, aliveOf, unitAt,
} from './battle.js';

/** Score a candidate attack: a kill is worth the most, then damage, then odds. */
function attackScore(state, attacker, target) {
  const preview = combatPreview(state, attacker, target);
  const killBonus = preview.kill ? 1000 : 0;
  const expected = (preview.hit / 100) * Math.min(preview.dmg, target.hp);
  // Taunt: a bulwarked Vanguard next door is the target the Horde must answer.
  const taunt = target.bulwark > 0 && distance(attacker, target) <= 1 ? 40 : 0;
  return killBonus + expected * 10 + preview.hit * 0.1 + taunt;
}

/**
 * Score a destination tile for advancing on `target`: in range next turn is
 * best, then high ground, then forest cover, then simply closer.
 */
function advanceScore(state, unit, tile, target) {
  let score = -distance(tile, target) * 10;
  const terrain = state.terrain[tile.y][tile.x];
  if (distance(tile, target) <= unit.range) score += 200;
  if (terrain === 'hill') score += 25;
  if (terrain === 'forest') score += 12;
  return score;
}

/** The tile the unit should stand on to hit `target` after moving. */
function bestAdvanceTile(state, unit, target) {
  const tiles = reachableTiles(state, unit);
  let best = null;
  let bestScore = -Infinity;
  for (const tile of tiles.values()) {
    const score = advanceScore(state, unit, tile, target);
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  return best;
}

/** The nearest living player unit to `unit`. */
function nearestFoe(state, unit) {
  const foes = aliveOf(state, 'player');
  let best = null;
  let bestDist = Infinity;
  for (const foe of foes) {
    const d = distance(unit, foe);
    if (d < bestDist) {
      bestDist = d;
      best = foe;
    }
  }
  return best;
}

/** A hurt ally the cleric should mend, or null. */
function hurtAlly(state, cleric) {
  let best = null;
  let worst = 1;
  for (const ally of aliveOf(state, 'enemy')) {
    if (ally === cleric) continue;
    const frac = ally.hp / ally.maxHp;
    if (frac < worst && distance(cleric, ally) <= 3) {
      worst = frac;
      best = ally;
    }
  }
  return best;
}

/** Where a wounded unit retreats: the tile farthest from the nearest foe. */
function retreatTile(state, unit) {
  const tiles = reachableTiles(state, unit);
  const foe = nearestFoe(state, unit);
  if (!foe || tiles.size === 0) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const tile of tiles.values()) {
    let score = distance(tile, foe) * 10;
    const terrain = state.terrain[tile.y][tile.x];
    if (terrain === 'forest') score += 15;
    if (terrain === 'hill') score += 10;
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  return best;
}

function tryAbility(state, unit) {
  const key = CLASSES[unit.cls].ability.key;
  if (unit.abilityCd > 0 || unit.acted) return false;
  if (key === 'mend') {
    const ally = hurtAlly(state, unit);
    if (ally && ally.hp < ally.maxHp * 0.75) return doAbility(state, unit, ally);
    return false;
  }
  if (key === 'burst') {
    // Blast the 3x3 that catches the most player units, if it catches 2+.
    let bestTile = null;
    let bestCount = 1;
    for (const foe of aliveOf(state, 'player')) {
      if (distance(unit, foe) > unit.range + 1) continue;
      const count = burstCells(foe.x, foe.y)
        .map((c) => unitAt(state, c.x, c.y))
        .filter((u) => u && u.side === 'player').length;
      if (count > bestCount) {
        bestCount = count;
        bestTile = { x: foe.x, y: foe.y };
      }
    }
    if (bestTile) return doAbility(state, unit, bestTile);
    return false;
  }
  if (key === 'bulwark') {
    // Shield up when adjacent to a player unit and already hurt.
    const adjacent = aliveOf(state, 'player').some((f) => distance(unit, f) <= 1);
    if (adjacent && unit.hp < unit.maxHp * 0.8) return doAbility(state, unit, null);
    return false;
  }
  if (key === 'twinshot') {
    const targets = attackableFrom(state, unit);
    if (targets.length === 0) return false;
    let best = targets[0];
    for (const t of targets) {
      if (attackScore(state, unit, t) > attackScore(state, unit, best)) best = t;
    }
    return doAbility(state, unit, best);
  }
  return false;
}

/** One enemy unit's full turn. */
function takeTurn(state, unit) {
  if (!unit.alive || state.over) return;
  // Badly hurt and not a tank: fall back instead of dying for nothing.
  const foe = nearestFoe(state, unit);
  if (!foe) return;
  if (unit.hp < unit.maxHp * 0.3 && unit.cls !== 'vanguard' && !unit.acted) {
    const tile = retreatTile(state, unit);
    if (tile) {
      doMove(state, unit, tile);
      return;
    }
  }
  // Attack from where we stand if anything is in range.
  let targets = attackableFrom(state, unit);
  if (targets.length > 0) {
    if (tryAbility(state, unit)) return;
    let best = targets[0];
    for (const t of targets) {
      if (attackScore(state, unit, t) > attackScore(state, unit, best)) best = t;
    }
    doAttack(state, unit, best);
    return;
  }
  // Otherwise advance, then strike if the move brought a target in range.
  const tile = bestAdvanceTile(state, unit, foe);
  if (tile) doMove(state, unit, tile);
  targets = attackableFrom(state, unit);
  if (targets.length > 0 && !unit.acted) {
    if (tryAbility(state, unit)) return;
    let best = targets[0];
    for (const t of targets) {
      if (attackScore(state, unit, t) > attackScore(state, unit, best)) best = t;
    }
    doAttack(state, unit, best);
  }
}

/** Run the whole enemy phase, fastest units first. */
export function runEnemyTurn(state) {
  const order = aliveOf(state, 'enemy')
    .slice()
    .sort((a, b) => b.move - a.move || b.level - a.level || a.id - b.id);
  for (const unit of order) {
    if (state.over) break;
    takeTurn(state, unit);
  }
}

// Exported so the main loop can stage the enemy phase one unit at a time
// (a short pause between units, so the player can follow the fight),
// while the screenshot scenes use the synchronous runEnemyTurn above.
export { takeTurn };
