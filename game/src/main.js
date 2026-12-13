// Emberfall Tactics — bootstrap, screens and input wiring.
// The battle engine (battle.js) owns the rules; this file owns the flow:
// title -> briefing -> battle -> campaign -> ... -> title, plus the
// keyboard/mouse handling that drives a battle and the staged enemy phase
// (one enemy unit acts every ~0.4s so the player can follow the fight).
import { CAMPAIGN, CLASSES, VIEW_W, VIEW_H } from './config.js';
import { STARTER_SQUAD, missionById } from './maps.js';
import {
  PHASE_PLAYER, attackableFrom, carrySquad, createBattle, distance, doAbility,
  doAttack, doMove, pushUndo, reachableTiles, selected,
  undo, unitAt, aliveOf,
} from './battle.js';
import { takeTurn } from './ai.js';
import { restBetweenMissions } from './units.js';
import { drawScreen, BOARD_X, BOARD_Y, TILE } from './render.js';
import { bindInput, inRect, pointToTile, stepCursor } from './input.js';
import { enableAudio, sfx, toggleAudio } from './audio.js';
import { stageShot } from './shots.js';
import { makeRng } from './random.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

const view = {
  screen: 'title', // title | briefing | battle | campaign
  mission: null,
  squad: STARTER_SQUAD.map((cls) => ({ cls, level: 1, xp: 0, hp: 0, maxHp: 0, dmg: 0 })),
  missionSquad: null, // squad as it stood when the mission began (for retries)
  battle: null,
  nextMission: null,
  lastResult: null,
  cursor: { x: 5, y: 4 },
  shot: null,
};

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function startCampaign() {
  view.squad = STARTER_SQUAD.map((cls) => ({ cls, level: 1, xp: 0, hp: 0, maxHp: 0, dmg: 0 }));
  view.mission = missionById(1);
  view.screen = 'briefing';
  announce(`${view.mission.name}. ${view.mission.brief}`);
}

function startMission(missionId) {
  view.mission = missionById(missionId);
  // Fill in the fresh squad's real stats on the first mission.
  const rng = makeRng((Date.now() % 2147483647) || 1);
  view.battle = createBattle(view.mission, view.squad, rng);
  view.missionSquad = JSON.parse(JSON.stringify(view.squad));
  view.screen = 'battle';
  announce(`${view.mission.name} — ${view.mission.objective}`);
}

function retryMission() {
  view.squad = JSON.parse(JSON.stringify(view.missionSquad));
  startMission(view.mission.id);
}

function afterBattle(result) {
  view.lastResult = result;
  if (result === 'defeat') {
    sfx.defeat();
    return; // the overlay handles retry; Enter retries.
  }
  sfx.victory();
  // Survivors carry their levels and wounds into the next mission, mending
  // half their missing health at the campfire between maps.
  const carried = carrySquad(view.battle);
  for (const member of carried) restBetweenMissions(member, CAMPAIGN.healBetweenMissions);
  view.squad = carried;
  view.nextMission = view.mission.id < 3 ? missionById(view.mission.id + 1) : null;
  view.screen = 'campaign';
  announce(view.nextMission ? `Victory. Marching on to ${view.nextMission.name}.` : 'Victory. The Vale is free.');
}

function advanceFromCampaign() {
  if (!view.nextMission) {
    view.screen = 'title';
    return;
  }
  view.mission = view.nextMission;
  view.screen = 'briefing';
}

function endTurnStaged() {
  const state = view.battle;
  if (!state || state.phase !== PHASE_PLAYER || state.over) return;
  sfx.turn();
  state.phase = 'enemy';
  state.selectedId = null;
  state.mode = 'select';
  announce('The Ashen Horde moves.');
  const order = aliveOf(state, 'enemy')
    .slice()
    .sort((a, b) => b.move - a.move || b.level - a.level || a.id - b.id);
  let i = 0;
  const step = () => {
    if (state.over) return;
    if (i >= order.length) {
      finishEnemyPhase(state);
      return;
    }
    takeTurn(state, order[i]);
    i += 1;
    setTimeout(step, 420);
  };
  setTimeout(step, 350);
}

function finishEnemyPhase(state) {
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
  state.log.push({ text: `Round ${state.round} — your move, Warden.`, kind: 'info', round: state.round });
  announce(`Round ${state.round}. Your move.`);
}

function selectUnit(unit) {
  const state = view.battle;
  state.selectedId = unit.id;
  state.mode = 'select';
  view.cursor = { x: unit.x, y: unit.y };
  sfx.select();
  announce(`${unit.name}, ${CLASSES[unit.cls].name}. ${unit.hp} of ${unit.maxHp} health.`);
}

function cycleUnit() {
  const state = view.battle;
  const ready = aliveOf(state, 'player').filter((u) => !u.moved || !u.acted);
  const pool = ready.length > 0 ? ready : aliveOf(state, 'player');
  if (pool.length === 0) return;
  const current = selected(state);
  const idx = current ? pool.findIndex((u) => u.id === current.id) : -1;
  selectUnit(pool[(idx + 1) % pool.length]);
}

/** Begin the selected unit's ability: immediate, or a targeting mode. */
function beginAbility() {
  const state = view.battle;
  const unit = selected(state);
  if (!unit || unit.side !== 'player' || unit.acted || unit.abilityCd > 0) return;
  const key = CLASSES[unit.cls].ability.key;
  if (key === 'bulwark') {
    pushUndo(state);
    doAbility(state, unit, null);
    afterAction(state);
    return;
  }
  state.mode = key === 'twinshot' ? 'twinshot-target'
    : key === 'mend' ? 'mend-target'
    : key === 'burst' ? 'burst-target'
    : 'ability';
  announce(`${CLASSES[unit.cls].ability.name}: ${CLASSES[unit.cls].ability.text}`);
}

function afterAction(state) {
  if (state.over) afterBattle(state.over);
}

function clickBattleTile(tile) {
  const state = view.battle;
  if (state.phase !== PHASE_PLAYER || state.over) return;
  const unit = selected(state);
  // Ability targeting modes take the click first.
  if (unit && state.mode === 'burst-target') {
    if (distance(unit, tile) <= unit.range + 1) {
      pushUndo(state);
      if (doAbility(state, unit, tile)) { state.mode = 'select'; afterAction(state); }
      else state.undoStack.pop();
    }
    return;
  }
  if (unit && state.mode === 'mend-target') {
    const ally = unitAt(state, tile.x, tile.y);
    if (ally && ally.side === 'player') {
      pushUndo(state);
      if (doAbility(state, unit, ally)) { state.mode = 'select'; afterAction(state); }
      else state.undoStack.pop();
    }
    return;
  }
  if (unit && state.mode === 'twinshot-target') {
    const foe = unitAt(state, tile.x, tile.y);
    if (foe && foe.side === 'enemy' && distance(unit, foe) <= unit.range) {
      pushUndo(state);
      if (doAbility(state, unit, foe)) { state.mode = 'select'; afterAction(state); }
      else state.undoStack.pop();
    }
    return;
  }
  if (unit && state.mode === 'ability') {
    // Shadowstep: blink to an empty tile in range.
    if (!unitAt(state, tile.x, tile.y) && distance(unit, tile) <= 4) {
      pushUndo(state);
      if (doAbility(state, unit, tile)) { state.mode = 'select'; afterAction(state); }
      else state.undoStack.pop();
    }
    return;
  }
  const clicked = unitAt(state, tile.x, tile.y);
  if (clicked && clicked.side === 'player') {
    selectUnit(clicked);
    return;
  }
  if (unit && clicked && clicked.side === 'enemy') {
    if (!unit.acted && distance(unit, clicked) <= unit.range) {
      pushUndo(state);
      const outcome = doAttack(state, unit, clicked);
      if (outcome.hit) sfx.hit();
      else sfx.miss();
      afterAction(state);
    }
    return;
  }
  if (unit && !unit.moved && !clicked) {
    const tiles = reachableTiles(state, unit);
    if (tiles.has(`${tile.x},${tile.y}`)) {
      pushUndo(state);
      if (doMove(state, unit, tile)) sfx.move();
      else state.undoStack.pop();
      // Stay selected after moving so the player can attack from the new tile.
    }
    return;
  }
  state.selectedId = null;
  state.mode = 'select';
}

function clickBattle(x, y) {
  const state = view.battle;
  if (inRect(x, y, 980, 10, 110, 32)) { endTurnStaged(); return; }
  if (inRect(x, y, 1096, 10, 76, 32)) { undo(state); return; }
  if (inRect(x, y, 1178, 10, 76, 32)) { retryMission(); return; }
  if (state.over) {
    if (inRect(x, y, 540, 420, 200, 44)) {
      if (state.over === 'victory') afterBattle('victory');
      else retryMission();
    }
    return;
  }
  const tile = pointToTile(x, y, BOARD_X, BOARD_Y, TILE);
  if (tile) {
    view.cursor = tile;
    clickBattleTile(tile);
  }
}

function keyBattle(key) {
  const state = view.battle;
  if (state.over) {
    if (key === 'enter' || key === 'space') {
      if (state.over === 'victory') afterBattle('victory');
      else retryMission();
    }
    return;
  }
  if (key === 'e') { endTurnStaged(); return; }
  if (key === 'u') { undo(state); return; }
  if (key === 'r') { retryMission(); return; }
  if (key === 'tab') { cycleUnit(); return; }
  if (key === 'a') { beginAbility(); return; }
  if (key === 'm') { toggleAudio(); return; }
  if (key === 'escape') {
    if (state.mode !== 'select') state.mode = 'select';
    else state.selectedId = null;
    return;
  }
  if (['up', 'down', 'left', 'right'].includes(key)) {
    stepCursor(view.cursor, key);
    state.hover = { ...view.cursor };
    return;
  }
  if (key === 'enter' || key === 'space') {
    clickBattleTile({ ...view.cursor });
  }
}

function onClick(x, y) {
  enableAudio();
  if (view.screen === 'title') {
    if (inRect(x, y, 490, 470, 300, 52)) startCampaign();
    return;
  }
  if (view.screen === 'briefing') { startMission(view.mission.id); return; }
  if (view.screen === 'campaign') { advanceFromCampaign(); return; }
  if (view.screen === 'battle') clickBattle(x, y);
}

function onKey(key) {
  enableAudio();
  if (view.screen === 'title') {
    if (key === 'enter' || key === 'space') startCampaign();
    return;
  }
  if (view.screen === 'briefing') {
    if (key === 'enter' || key === 'space') startMission(view.mission.id);
    return;
  }
  if (view.screen === 'campaign') {
    if (key === 'enter' || key === 'space') advanceFromCampaign();
    return;
  }
  if (view.screen === 'battle') keyBattle(key);
}

function onMove(x, y) {
  const state = view.battle;
  if (view.screen !== 'battle' || !state) return;
  const tile = pointToTile(x, y, BOARD_X, BOARD_Y, TILE);
  state.hover = tile;
  if (tile) view.cursor = tile;
}

function frame(time) {
  const state = view.battle;
  if (state) {
    for (const f of state.floaters) f.ttl -= 1;
    state.floaters = state.floaters.filter((f) => f.ttl > 0);
  }
  drawScreen(ctx, view, time);
  requestAnimationFrame(frame);
}

function boot() {
  fitCanvas();
  window.addEventListener('resize', fitCanvas);
  bindInput(canvas, { onMove, onClick, onKey });
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (shot) {
    // A deterministic staged scene for screenshots: the real engine plays
    // a scripted sequence, so the frame is a real render of the game.
    const seed = Number(params.get('seed') ?? 7) || 7;
    view.shot = shot;
    stageShot(shot, view, seed);
  }
  requestAnimationFrame(frame);
}

boot();
