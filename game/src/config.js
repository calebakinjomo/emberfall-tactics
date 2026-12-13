// Emberfall Tactics — tuning, classes and terrain.
// Every number the battle engine uses lives here, so the game can be balanced
// in one place. All art is drawn in code; no image or font files are loaded.

export const GRID_W = 12;
export const GRID_H = 9;

/** Canvas logical size; the renderer scales it to the window. */
export const VIEW_W = 1280;
export const VIEW_H = 720;

/** Terrain keys, their movement cost and what they do in combat. */
export const TERRAIN = {
  plain:  { cost: 1, def: 0, label: 'Open ground',  color: '#6b7a4a', edge: '#556238' },
  forest: { cost: 2, def: 1, label: 'Oldwood — +1 defence', color: '#3f6b35', edge: '#2e5226' },
  hill:   { cost: 2, def: 0, label: 'High ground — +2 damage when attacking from it', color: '#8a7a52', edge: '#6d6040' },
  rock:   { cost: 99, def: 0, label: 'Rock — impassable', color: '#5c564e', edge: '#453f38' },
  water:  { cost: 99, def: 0, label: 'Deep water — impassable', color: '#2f5d7d', edge: '#234861' },
};

/**
 * The five unit classes. Each has a silhouette colour, a glyph drawn on its
 * token, a movement allowance, an attack range, base damage and defence, and
 * one ability with a cooldown in turns.
 */
export const CLASSES = {
  vanguard: {
    name: 'Vanguard', glyph: 'V', color: '#d97b2f', dark: '#8a4d18',
    move: 4, range: 1, dmg: 9, def: 2, hp: 34,
    ability: { name: 'Bulwark', key: 'bulwark', cd: 3, text: 'Raise shield: +3 defence until next turn and taunt adjacent foes.' },
    blurb: 'Armoured line-breaker. Holds the front and soaks hits.',
  },
  ranger: {
    name: 'Ranger', glyph: 'R', color: '#4fae5f', dark: '#2c6b38',
    move: 4, range: 4, dmg: 8, def: 0, hp: 24,
    ability: { name: 'Twin Shot', key: 'twinshot', cd: 3, text: 'Fire twice at one target, each shot at -2 damage.' },
    blurb: 'Long bow. Picks targets off from behind the line.',
  },
  arcanist: {
    name: 'Arcanist', glyph: 'A', color: '#8a5fd0', dark: '#5b3a94',
    move: 3, range: 3, dmg: 8, def: 0, hp: 22,
    ability: { name: 'Ember Burst', key: 'burst', cd: 4, text: 'Blast a 3x3 area for 7 damage to every enemy inside.' },
    blurb: 'Fire mage. Punishes enemies that bunch together.',
  },
  cleric: {
    name: 'Cleric', glyph: 'C', color: '#e8c84a', dark: '#a68a24',
    move: 4, range: 3, dmg: 5, def: 0, hp: 24,
    ability: { name: 'Mend', key: 'mend', cd: 3, text: 'Restore 12 + level health to an ally within 3 tiles.' },
    blurb: 'Battle healer. Keeps the line standing; weak in a straight fight.',
  },
  scout: {
    name: 'Scout', glyph: 'S', color: '#4fb3c9', dark: '#2a7183',
    move: 6, range: 1, dmg: 8, def: 0, hp: 22,
    ability: { name: 'Shadowstep', key: 'shadowstep', cd: 3, text: 'Blink up to 4 tiles. Your next strike deals +4 damage.' },
    blurb: 'Fast blade. Flanks, finishes the wounded, slips away.',
  },
};

/** Enemy roster flavour: the Ashen Horde uses the same five classes. */
export const ENEMY_NAMES = {
  vanguard: ['Ash Brute', 'Cinder Guard', 'Slag Mauler'],
  ranger: ['Ember Archer', 'Ash Stalker', 'Cinder Bowman'],
  arcanist: ['Ash Cultist', 'Ember Seer', 'Cinder Hexer'],
  cleric: ['Ash Mendicant', 'Cinder Chanter', 'Ember Acolyte'],
  scout: ['Ash Runner', 'Cinder Knife', 'Ember Skirmisher'],
};

export const PLAYER_NAMES = {
  vanguard: ['Bram', 'Kessa'],
  ranger: ['Wren', 'Tomas'],
  arcanist: ['Lyra', 'Miren'],
  cleric: ['Sister Ada', 'Brother Fen'],
  scout: ['Pip', 'Nia'],
};

/** Combat tuning. */
export const COMBAT = {
  baseHit: 95,        // percent, before modifiers
  defHitPenalty: 6,   // each point of defence lowers hit chance by this much
  forestHitPenalty: 6,
  hillDamageBonus: 2, // attacking downhill from a hill adds this damage
  minHit: 55,         // hit chance never drops below this
  maxHit: 98,
  variance: 2,        // damage rolls +/- this
  stepBonus: 4,       // Shadowstep: bonus damage on the next strike after a blink
  killXp: 20,
  assistXp: 6,        // XP for damaging a unit that later dies
  healBase: 12,       // Mend restores this + the Cleric's level
  xpPerLevel: 40,     // XP needed per level (level * this)
  levelHp: 3,
  levelDmg: 1,
};

/** Campaign tuning. */
export const CAMPAIGN = {
  missions: 3,
  healBetweenMissions: 0.5, // fraction of max HP restored between missions
};
