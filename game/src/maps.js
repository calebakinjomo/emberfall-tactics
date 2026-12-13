// The campaign's three missions. Each map is 12x9 tiles drawn as strings:
//   . open ground   F oldwood forest (+1 defence)   H high ground (+2 damage)
//   R rock (impassable)   W deep water (impassable)
// Deploy lists are [class, x, y] triples; the player squad carries over
// between missions, so only the enemy deployment is fixed here.
import { GRID_W, GRID_H } from './config.js';

const LEGEND = { '.': 'plain', F: 'forest', H: 'hill', R: 'rock', W: 'water' };

function parse(rows) {
  // A malformed map (wrong row count or width) is a bug, not a playable
  // level: fail loudly at load time instead of silently warping the grid.
  if (rows.length !== GRID_H) throw new Error(`map has ${rows.length} rows, expected ${GRID_H}`);
  const terrain = [];
  for (let y = 0; y < GRID_H; y += 1) {
    if (rows[y].length !== GRID_W) throw new Error(`map row ${y} is ${rows[y].length} wide, expected ${GRID_W}`);
    const row = [];
    for (let x = 0; x < GRID_W; x += 1) row.push(LEGEND[rows[y][x]] ?? 'plain');
    terrain.push(row);
  }
  return terrain;
}

export const MISSIONS = [
  {
    id: 1,
    name: 'Mission 1 — The Ashen Ford',
    brief: 'The Horde holds the ford. Cross the Oldwood, take the high ground, and rout them before they regroup.',
    objective: 'Defeat every Ashen unit.',
    rows: [
      '............',
      '..FF....HH..',
      '..FF..R.....',
      '......R..F..',
      '....WW......',
      '....WW..F...',
      '..H....R....',
      '.....FF.....',
      '............',
    ],
    enemies: [
      ['vanguard', 8, 1],
      ['ranger', 9, 2],
      ['scout', 7, 3],
      ['arcanist', 9, 4],
      ['cleric', 8, 5],
      ['vanguard', 10, 3],
    ],
    // Where the player's carried squad deploys (left edge).
    playerSpawns: [[1, 1], [1, 3], [1, 5], [2, 2], [2, 4], [2, 6]],
  },
  {
    id: 2,
    name: 'Mission 2 — The Burned Orchard',
    brief: 'The Horde fortifies the orchard ruins. Forests give them cover — flush them out with fire and flanking.',
    objective: 'Defeat every Ashen unit. Watch the orchard: forest gives +1 defence.',
    rows: [
      '...FF....FF.',
      '..FFFF..FF..',
      '....F..R....',
      'HH....R..H..',
      'HH...WW.....',
      '....WW..FF..',
      '..F....FFFF.',
      '.FF...FF....',
      '............',
    ],
    enemies: [
      ['vanguard', 8, 0],
      ['vanguard', 9, 2],
      ['ranger', 9, 4],
      ['arcanist', 8, 3],
      ['cleric', 10, 5],
      ['scout', 7, 6],
    ],
    playerSpawns: [[1, 1], [1, 3], [1, 5], [2, 2], [2, 4], [2, 6]],
  },
  {
    id: 3,
    name: 'Mission 3 — The Ember Gate',
    brief: 'The last stand. The Horde holds the gate on the high ridge, with water at its back. Take the ridge and end it.',
    objective: 'Defeat every Ashen unit and end the siege of Emberfall.',
    rows: [
      '.....HHH....',
      '....HHHHH...',
      '...HHRRRHH..',
      '...H.RWR.H..',
      '....RWWW....',
      '..FF.....FF.',
      '..F.......F.',
      '............',
      '............',
    ],
    enemies: [
      ['vanguard', 6, 1],
      ['vanguard', 8, 1],
      ['ranger', 5, 2],
      ['ranger', 9, 2],
      ['arcanist', 7, 2],
      ['cleric', 7, 3],
      ['scout', 5, 4],
      ['scout', 9, 4],
    ],
    playerSpawns: [[1, 1], [1, 3], [1, 5], [2, 2], [2, 4], [2, 6]],
  },
];

for (const mission of MISSIONS) mission.terrain = parse(mission.rows);

/** The starting squad for a fresh campaign: one of each class plus a second Vanguard. */
export const STARTER_SQUAD = ['vanguard', 'ranger', 'arcanist', 'cleric', 'scout', 'vanguard'];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
}
