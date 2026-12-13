# Emberfall Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/calebakinjomo/emberfall-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/calebakinjomo/emberfall-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Emberfall Tactics** is a complete, original turn-based tactics game that plays
offline in a desktop browser from static files. Built for the [make.fun bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

## The game

The Ashen Horde is burning the Vale of Emberfall. Lead six Wardens through a
three-mission campaign and rout the Horde for good.

- **Five unit classes, each with its own job and ability:** Vanguard (Bulwark),
  Ranger (Twin Shot), Arcanist (Ember Burst), Cleric (Mend) and Scout
  (Shadowstep). Movement, range, damage and defence all differ.
- **Terrain that changes the plan:** Oldwood forest gives +1 defence, high
  ground adds +2 damage when attacking from it, rock and deep water block
  movement entirely.
- **A real enemy AI:** the Horde focus-fires your weakest unit, takes kills
  when it sees them, falls back with wounded units, heals its own, and blasts
  your bunched-up squads with area fire.
- **Campaign with progression:** units earn XP, level up between kills, and
  carry their wounds and levels across all three missions.
- **Clean feedback:** move range, attack range and damage previews on hover
  (hit chance and damage range), a turn-order bar, a battle log, undo, and
  restart. Misses tell you why — the log shows the hit chance that failed.

## How to play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No network, no build step, no downloads.

- **Mouse:** click a Warden to select it, click a blue tile to move, click a
  red-outlined enemy to attack. Press `A` then click to use its ability.
- **Keyboard:** arrows move the cursor, `Enter` confirms, `Tab` cycles units,
  `E` ends the turn, `U` undoes a move, `R` restarts the mission, `Esc`
  cancels, `M` toggles sound.

## Layout

- `game/` — the playable game: `index.html` plus ES modules under `game/src/`
  (`battle.js` rules, `ai.js` enemy tactics, `render.js` canvas drawing,
  `maps.js` the three missions, `units.js`, `config.js`, `input.js`,
  `audio.js` synthesised sound, `shots.js` the staged screenshot scenes).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game's own code, staged by
  `?shot=` scenes that play the real rules forward from a fixed seed.
- `vendor/makefun-game.ts` — the kit's library, unchanged.

## Screenshots

The cover shows a mid-battle turn on Mission 2 with move range, attack range
and a damage preview; the others show the Arcanist's Ember Burst, the title
screen, and a mission victory.

## Playtesting

The engine was exercised headlessly with scripted play on all three
missions: a competent autopilot (abilities, healing, focus fire, terrain)
wins each mission on most seeds, losing only close games — the campaign is
hard but fair, and every mission is winnable with thoughtful play. The
screenshot scenes play the same engine forward from a fixed seed, so each
screenshot is a real render of the game.

## License

MIT — see [LICENSE](LICENSE).
