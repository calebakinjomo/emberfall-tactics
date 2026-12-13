// Unit creation, levelling and naming. A unit is plain data; the battle
// engine in battle.js owns turns, movement and combat.
import { CLASSES, COMBAT, ENEMY_NAMES, PLAYER_NAMES } from './config.js';

let nextId = 1;

/** Make a unit of a class for a side, at a tile, at a level (default 1). */
export function makeUnit(side, cls, x, y, level = 1, nameIndex = 0) {
  const def = CLASSES[cls];
  const names = side === 'player' ? PLAYER_NAMES[cls] : ENEMY_NAMES[cls];
  const name = names[nameIndex % names.length];
  const hp = def.hp + (level - 1) * COMBAT.levelHp;
  return {
    // Every unit gets a fresh id: selection, the turn order and the undo
    // stack all key on it, so two units must never share one.
    id: nextId++,
    side,
    cls,
    name,
    x,
    y,
    hp,
    maxHp: hp,
    level,
    xp: 0,
    move: def.move,
    range: def.range,
    dmg: def.dmg + (level - 1) * COMBAT.levelDmg,
    def: def.def,
    abilityCd: 0,
    bulwark: 0,      // turns of Bulwark defence remaining
    stepBonus: 0,    // bonus damage on the next strike after a Shadowstep
    moved: false,    // has moved this turn
    acted: false,    // has attacked / used an ability this turn
    alive: true,
  };
}

export function resetUnitIdCounter() {
  nextId = 1;
}

/** Experience from a kill, split by who dealt the finishing blow. */
export function awardKillXp(killer, assistants) {
  if (killer) grantXp(killer, COMBAT.killXp);
  for (const u of assistants) {
    if (u !== killer && u.alive) grantXp(u, COMBAT.assistXp);
  }
}

/** Add XP; level up while the threshold is met, growing HP and damage. */
export function grantXp(unit, amount) {
  unit.xp += amount;
  let leveled = false;
  while (unit.xp >= unit.level * COMBAT.xpPerLevel) {
    unit.xp -= unit.level * COMBAT.xpPerLevel;
    unit.level += 1;
    unit.maxHp += COMBAT.levelHp;
    unit.hp = Math.min(unit.maxHp, unit.hp + COMBAT.levelHp);
    unit.dmg += COMBAT.levelDmg;
    leveled = true;
  }
  return leveled;
}

/** Heal a unit between missions: restore a fraction of max HP, clear states. */
export function restBetweenMissions(unit, fraction) {
  unit.hp = Math.min(unit.maxHp, unit.hp + Math.ceil(unit.maxHp * fraction));
  unit.abilityCd = 0;
  unit.bulwark = 0;
  unit.stepBonus = 0;
  unit.moved = false;
  unit.acted = false;
}

/** One-line summary for the unit card and the turn-order bar. */
export function describe(unit) {
  const def = CLASSES[unit.cls];
  return `${unit.name} — ${def.name} Lv${unit.level} · HP ${unit.hp}/${unit.maxHp} · DMG ${unit.dmg} · RNG ${unit.range} · MOV ${unit.move}`;
}

/** One-line summary of a carried squad member (a plain {cls, level, hp, maxHp} record). */
export function squadLine(member) {
  return `${CLASSES[member.cls].name} Lv${member.level} (${member.hp}/${member.maxHp} HP)`;
}
