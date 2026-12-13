// All drawing: one canvas, no images. The board is a 12x9 grid on the left,
// the sidebar on the right carries the turn order, the selected unit's card,
// the damage preview and the battle log. Screens (title, briefing, campaign,
// victory, defeat) are drawn over the same canvas.
import { CLASSES, GRID_W, GRID_H, TERRAIN, VIEW_W, VIEW_H } from './config.js';
import { squadLine } from './units.js';
import {
  attackableFrom, burstCells, combatPreview, distance, reachableTiles,
  turnOrder, unitAt,
} from './battle.js';

export const BOARD_X = 20;
export const BOARD_Y = 64;
export const TILE = 70;
export const BOARD_W = GRID_W * TILE;
export const BOARD_H = GRID_H * TILE;
const SIDE_X = BOARD_X + BOARD_W + 16;
const SIDE_W = VIEW_W - SIDE_X - 16;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = '600') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function tileCenter(x, y) {
  return { cx: BOARD_X + x * TILE + TILE / 2, cy: BOARD_Y + y * TILE + TILE / 2 };
}

function drawTerrainTile(ctx, terrain, x, y) {
  const px = BOARD_X + x * TILE;
  const py = BOARD_Y + y * TILE;
  const t = TERRAIN[terrain];
  ctx.fillStyle = t.color;
  ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
  ctx.strokeStyle = t.edge;
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  if (terrain === 'forest') {
    ctx.fillStyle = '#2e5226';
    for (const [ox, oy] of [[14, 18], [40, 34], [26, 46]]) {
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy - 14);
      ctx.lineTo(px + ox + 11, py + oy + 8);
      ctx.lineTo(px + ox - 11, py + oy + 8);
      ctx.closePath();
      ctx.fill();
    }
  } else if (terrain === 'hill') {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2, 22, 0, Math.PI * 2);
    ctx.stroke();
  } else if (terrain === 'rock') {
    ctx.fillStyle = '#453f38';
    ctx.beginPath();
    ctx.moveTo(px + 16, py + 52);
    ctx.lineTo(px + 30, py + 18);
    ctx.lineTo(px + 48, py + 26);
    ctx.lineTo(px + 56, py + 52);
    ctx.closePath();
    ctx.fill();
  } else if (terrain === 'water') {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    for (const oy of [24, 40, 56]) {
      ctx.beginPath();
      ctx.moveTo(px + 14, py + oy);
      ctx.quadraticCurveTo(px + 26, py + oy - 6, px + 38, py + oy);
      ctx.quadraticCurveTo(px + 50, py + oy + 6, px + 58, py + oy);
      ctx.stroke();
    }
  }
}

function drawMoveRange(ctx, state, unit) {
  const tiles = reachableTiles(state, unit);
  for (const tile of tiles.values()) {
    ctx.fillStyle = 'rgba(80,160,255,0.30)';
    ctx.fillRect(BOARD_X + tile.x * TILE + 2, BOARD_Y + tile.y * TILE + 2, TILE - 4, TILE - 4);
  }
  const targets = attackableFrom(state, unit);
  for (const t of targets) {
    ctx.fillStyle = 'rgba(255,80,60,0.35)';
    ctx.fillRect(BOARD_X + t.x * TILE + 2, BOARD_Y + t.y * TILE + 2, TILE - 4, TILE - 4);
  }
}

function drawAbilityOverlay(ctx, state, unit) {
  const key = CLASSES[unit.cls].ability.key;
  if (state.mode === 'burst-target' && state.hover) {
    for (const cell of burstCells(state.hover.x, state.hover.y)) {
      ctx.fillStyle = 'rgba(255,159,67,0.45)';
      ctx.fillRect(BOARD_X + cell.x * TILE + 2, BOARD_Y + cell.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (state.mode === 'ability' && key === 'shadowstep') {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) > 4 || (dx === 0 && dy === 0)) continue;
        const x = unit.x + dx;
        const y = unit.y + dy;
        if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) continue;
        ctx.fillStyle = 'rgba(155,231,255,0.25)';
        ctx.fillRect(BOARD_X + x * TILE + 2, BOARD_Y + y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
  }
}

function drawUnitToken(ctx, state, unit, time) {
  const { cx, cy } = tileCenter(unit.x, unit.y);
  const def = CLASSES[unit.cls];
  const isSelected = state.selectedId === unit.id;
  const spent = unit.moved && unit.acted;
  const bob = unit.side === 'enemy' ? Math.sin(time / 500 + unit.id) * 1.5 : 0;
  ctx.globalAlpha = spent ? 0.55 : 1;
  ctx.beginPath();
  ctx.arc(cx, cy + bob, 26, 0, Math.PI * 2);
  ctx.fillStyle = unit.side === 'player' ? def.color : '#3a3f4a';
  ctx.fill();
  ctx.lineWidth = isSelected ? 4 : 2.5;
  ctx.strokeStyle = isSelected ? '#ffd166' : unit.side === 'player' ? def.dark : '#c0392b';
  ctx.stroke();
  if (unit.side === 'enemy') {
    ctx.beginPath();
    ctx.arc(cx, cy + bob, 18, 0, Math.PI * 2);
    ctx.fillStyle = def.color;
    ctx.fill();
  }
  text(ctx, def.glyph, cx, cy + bob + 1, 24, '#fff', 'center', '800');
  ctx.globalAlpha = 1;
  // Health bar.
  const bw = 46;
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(cx - bw / 2, cy + 28, bw, 7);
  ctx.fillStyle = frac > 0.5 ? '#7be495' : frac > 0.25 ? '#ffd166' : '#ff6b5e';
  ctx.fillRect(cx - bw / 2, cy + 28, bw * frac, 7);
  if (unit.level > 1) text(ctx, `Lv${unit.level}`, cx, cy - 32, 12, '#ffd166', 'center', '700');
  if (unit.bulwark > 0) text(ctx, '🛡', cx + 24, cy - 24, 14, '#7ec8ff', 'center');
  // An armed Shadowstep shows on the token, so the bonus is visible on the
  // board and not only in the unit card.
  if (unit.stepBonus > 0) text(ctx, `+${unit.stepBonus}`, cx - 26, cy - 24, 13, '#9be7ff', 'center', '800');
  // Action dots under the token: filled = still to act, hollow = spent. The
  // player reads at a glance which Wardens still have a move or an attack.
  if (unit.side === 'player') {
    ctx.fillStyle = unit.moved ? 'rgba(255,255,255,0.25)' : '#7ec8ff';
    ctx.beginPath();
    ctx.arc(cx - 8, cy + 40, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = unit.acted ? 'rgba(255,255,255,0.25)' : '#ff9f43';
    ctx.beginPath();
    ctx.arc(cx + 8, cy + 40, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHoverAndCursor(ctx, state) {
  const hover = state.hover;
  if (!hover) return;
  const px = BOARD_X + hover.x * TILE;
  const py = BOARD_Y + hover.y * TILE;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
  const sel = state.selectedId !== null
    ? state.units.find((u) => u.id === state.selectedId) : null;
  if (sel && sel.side === 'player' && !sel.acted) {
    const target = unitAt(state, hover.x, hover.y);
    if (target && target.side === 'enemy' && distance(sel, target) <= sel.range) {
      const preview = combatPreview(state, sel, target);
      const { cx, cy } = tileCenter(hover.x, hover.y);
      // The tooltip sits above the tile, unless the tile is near the top of
      // the board, where it would cover the level labels — then it goes below.
      const ty = cy < 120 ? cy + 52 : cy - 52;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      roundRect(ctx, cx - 62, ty - 17, 124, 34, 6);
      ctx.fill();
      text(ctx, `${preview.hit}% · ${preview.low}–${preview.high} dmg`, cx, ty, 14, '#ffd166', 'center', '700');
    }
  }
}

function drawFloaters(ctx, state) {
  for (const f of state.floaters) {
    const { cx, cy } = tileCenter(f.x, f.y);
    const age = 1 - f.ttl / 60;
    ctx.globalAlpha = Math.max(0, 1 - age);
    text(ctx, f.text, cx, cy - 20 - age * 26, 18, f.color, 'center', '800');
  }
  ctx.globalAlpha = 1;
}

function drawButton(ctx, x, y, w, h, label, enabled, hot) {
  ctx.fillStyle = !enabled ? '#3a3f4a' : hot ? '#e8a33d' : '#2c3140';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = hot ? '#ffd166' : '#4a5165';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, 15, enabled ? '#f2ead8' : '#8a8f9e', 'center', '700');
}

/**
 * Draw the turn-order bar and return the y just below its last row, so the
 * unit card and the log below it never overlap it however many units live.
 */
function drawTurnOrder(ctx, state) {
  const y0 = 96;
  text(ctx, 'TURN ORDER', SIDE_X, y0 - 16, 12, '#9aa3b5', 'left', '800');
  const order = turnOrder(state, 'player');
  const foes = turnOrder(state, 'enemy');
  const rows = [...order.map((u) => ({ u, side: 'player' })), ...foes.map((u) => ({ u, side: 'enemy' }))];
  rows.forEach(({ u, side }, i) => {
    const y = y0 + i * 26;
    const def = CLASSES[u.cls];
    ctx.fillStyle = u.id === state.selectedId ? 'rgba(255,209,102,0.18)' : 'rgba(255,255,255,0.04)';
    roundRect(ctx, SIDE_X, y, SIDE_W, 22, 4);
    ctx.fill();
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(SIDE_X + 13, y + 11, 8, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, def.glyph, SIDE_X + 13, y + 12, 11, '#fff', 'center', '800');
    const hpFrac = Math.max(0, u.hp / u.maxHp);
    text(ctx, `${u.name}`, SIDE_X + 28, y + 11, 13, side === 'player' ? '#f2ead8' : '#c98f8a', 'left', '600');
    text(ctx, `${u.hp}/${u.maxHp}`, SIDE_X + SIDE_W - 8, y + 11, 12, hpFrac > 0.5 ? '#7be495' : '#ff6b5e', 'right', '700');
  });
  return y0 + rows.length * 26;
}

/** Wrap a string to lines of at most `width` characters, word by word. */
function wrapText(str, width) {
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    if (line.length + word.length + 1 > width && line.length > 0) {
      lines.push(line);
      line = word;
    } else {
      line = line.length === 0 ? word : `${line} ${word}`;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

function drawUnitCard(ctx, state, y0) {
  const sel = state.selectedId !== null ? state.units.find((u) => u.id === state.selectedId) : null;
  text(ctx, 'SELECTED UNIT', SIDE_X, y0 - 12, 12, '#9aa3b5', 'left', '800');
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  roundRect(ctx, SIDE_X, y0, SIDE_W, 108, 8);
  ctx.fill();
  ctx.strokeStyle = '#4a5165';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (!sel) {
    text(ctx, 'Click one of your Wardens', SIDE_X + 14, y0 + 26, 14, '#c8cdd8', 'left');
    text(ctx, 'to see its moves and ranges.', SIDE_X + 14, y0 + 48, 14, '#c8cdd8', 'left');
    text(ctx, 'Tab cycles units · E ends turn', SIDE_X + 14, y0 + 80, 12, '#9aa3b5', 'left');
    return;
  }
  const def = CLASSES[sel.cls];
  ctx.fillStyle = def.color;
  ctx.beginPath();
  ctx.arc(SIDE_X + 26, y0 + 26, 16, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, def.glyph, SIDE_X + 26, y0 + 27, 18, '#fff', 'center', '800');
  text(ctx, `${sel.name} — ${def.name}  Lv${sel.level}`, SIDE_X + 50, y0 + 18, 15, '#f2ead8', 'left', '700');
  const stepNote = sel.stepBonus > 0 ? ` · STEP +${sel.stepBonus} on next strike` : '';
  text(ctx, `HP ${sel.hp}/${sel.maxHp}   DMG ${sel.dmg}   RNG ${sel.range}   MOV ${sel.move}${stepNote}`, SIDE_X + 50, y0 + 40, 12, '#c8cdd8', 'left');
  text(ctx, def.blurb, SIDE_X + 14, y0 + 60, 12, '#9aa3b5', 'left');
  const cd = sel.abilityCd > 0 ? ` (${sel.abilityCd} turns)` : '';
  const abilityLines = wrapText(`Ability — ${def.ability.name}${cd}: ${def.ability.text}`, 62);
  abilityLines.slice(0, 2).forEach((line, i) => {
    text(ctx, line, SIDE_X + 14, y0 + 80 + i * 15, 11.5, sel.abilityCd > 0 ? '#8a8f9e' : '#ffd166', 'left');
  });
}

function drawLog(ctx, state, y0) {
  text(ctx, 'BATTLE LOG', SIDE_X, y0 - 12, 12, '#9aa3b5', 'left', '800');
  const lines = state.log.slice(-6);
  lines.forEach((entry, i) => {
    const color = entry.kind === 'kill' ? '#ffd166' : entry.kind === 'miss' ? '#9aa3b5' : entry.kind === 'win' ? '#7be495' : entry.kind === 'lose' ? '#ff6b5e' : '#c8cdd8';
    text(ctx, entry.text, SIDE_X, y0 + i * 18, 12, color, 'left');
  });
}

function drawTopBar(ctx, state) {
  ctx.fillStyle = '#1d1712';
  ctx.fillRect(0, 0, VIEW_W, 52);
  ctx.fillStyle = '#3a2f22';
  ctx.fillRect(0, 52, VIEW_W, 2);
  text(ctx, 'EMBERFALL TACTICS', 20, 27, 20, '#ffd166', 'left', '800');
  text(ctx, state.mission.name, 300, 27, 15, '#f2ead8', 'left', '700');
  text(ctx, `Round ${state.round}`, 640, 27, 15, '#c8cdd8', 'left');
  const foesLeft = state.units.filter((u) => u.alive && u.side === 'enemy').length;
  const wardensLeft = state.units.filter((u) => u.alive && u.side === 'player').length;
  text(ctx, `Wardens ${wardensLeft} · Horde ${foesLeft}`, 760, 27, 15, '#c8cdd8', 'left');
  const buttons = [
    { id: 'end', label: 'End Turn (E)', x: 980, w: 110 },
    { id: 'undo', label: 'Undo (U)', x: 1096, w: 76 },
    { id: 'restart', label: 'Restart', x: 1178, w: 76 },
  ];
  for (const b of buttons) drawButton(ctx, b.x, 10, b.w, 32, b.label, state.phase === 'player' && !state.over, false);
}

function drawBattle(ctx, view, time) {
  const state = view.battle;
  ctx.fillStyle = '#14100c';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawTopBar(ctx, state);
  // Board frame.
  ctx.fillStyle = '#241c14';
  roundRect(ctx, BOARD_X - 6, BOARD_Y - 6, BOARD_W + 12, BOARD_H + 12, 8);
  ctx.fill();
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) drawTerrainTile(ctx, state.terrain[y][x], x, y);
  }
  const sel = state.selectedId !== null ? state.units.find((u) => u.id === state.selectedId) : null;
  if (sel && sel.side === 'player' && sel.alive && state.phase === 'player' && !state.over) {
    drawMoveRange(ctx, state, sel);
    drawAbilityOverlay(ctx, state, sel);
  }
  for (const unit of state.units) {
    if (unit.alive) drawUnitToken(ctx, state, unit, time);
  }
  drawHoverAndCursor(ctx, state);
  drawFloaters(ctx, state);
  const belowOrder = drawTurnOrder(ctx, state);
  const cardY = belowOrder + 14;
  drawUnitCard(ctx, state, cardY);
  drawLog(ctx, state, cardY + 108 + 22);
  if (state.phase === 'enemy' && !state.over) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 54, VIEW_W, 30);
    text(ctx, 'The Ashen Horde moves…', VIEW_W / 2, 69, 15, '#ffd166', 'center', '700');
  }
  if (state.over === 'victory' || state.over === 'defeat') drawEndOverlay(ctx, view, state.over);
}

function drawEndOverlay(ctx, view, result) {
  ctx.fillStyle = 'rgba(10,8,6,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const win = result === 'victory';
  ctx.fillStyle = '#241c14';
  roundRect(ctx, 340, 190, 600, 300, 12);
  ctx.fill();
  ctx.strokeStyle = win ? '#ffd166' : '#c0392b';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, win ? 'VICTORY' : 'DEFEAT', 640, 250, 44, win ? '#ffd166' : '#ff6b5e', 'center', '800');
  text(ctx, win ? view.battle.mission.name + ' is yours.' : 'The Wardens have fallen. The Vale remembers them.', 640, 300, 16, '#f2ead8', 'center');
  const kills = view.battle.log.filter((l) => l.kind === 'kill').length;
  text(ctx, `Enemy routed · ${kills} kill${kills === 1 ? '' : 's'} recorded · Round ${view.battle.round}`, 640, 336, 14, '#c8cdd8', 'center');
  text(ctx, win ? 'Press Enter to carry your squad to the next mission.' : 'Press Enter to try the mission again.', 640, 380, 14, '#9aa3b5', 'center');
  drawButton(ctx, 540, 420, 200, 44, win ? 'Continue (Enter)' : 'Retry (Enter)', true, true);
}

function drawPanel(ctx, title, lines, footer) {
  ctx.fillStyle = 'rgba(10,8,6,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#241c14';
  roundRect(ctx, 240, 110, 800, 460, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, title, 640, 160, 34, '#ffd166', 'center', '800');
  lines.forEach((line, i) => text(ctx, line, 640, 220 + i * 34, 17, '#f2ead8', 'center'));
  if (footer) text(ctx, footer, 640, 520, 15, '#9aa3b5', 'center');
}

export function drawTitle(ctx) {
  ctx.fillStyle = '#14100c';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Ember glow: concentric warm rings behind the title.
  for (let i = 5; i >= 1; i -= 1) {
    ctx.beginPath();
    ctx.arc(640, 300, i * 62, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(217,123,47,${0.05 * (6 - i)})`;
    ctx.fill();
  }
  text(ctx, 'EMBERFALL', 640, 240, 84, '#ffd166', 'center', '800');
  text(ctx, 'TACTICS', 640, 320, 84, '#f2ead8', 'center', '800');
  text(ctx, 'A turn-based tactics campaign in the Vale of Emberfall', 640, 392, 18, '#c8cdd8', 'center');
  text(ctx, 'Five Warden classes · Three missions · Terrain that matters · A Horde that fights back', 640, 428, 15, '#9aa3b5', 'center');
  drawButton(ctx, 490, 470, 300, 52, 'Begin the Campaign', true, true);
  text(ctx, 'Mouse to select and move · Keyboard: arrows + Enter · Tab cycles units · E ends turn · U undo', 640, 566, 13, '#9aa3b5', 'center');
  text(ctx, 'An original game — no network, no downloads, plays offline.', 640, 596, 13, '#9aa3b5', 'center');
}

export function drawBriefing(ctx, mission, squad) {
  const lines = [
    mission.brief,
    '',
    mission.objective,
    '',
    `Your squad: ${squad.map((m) => CLASSES[m.cls].name).join(' · ')}`,
    `The Horde fields ${mission.enemies.length} units on this map.`,
  ];
  drawPanel(ctx, mission.name, lines, 'Press Enter or click to deploy your Wardens.');
}

export function drawCampaign(ctx, view) {
  const lines = [
    `${view.lastResult === 'victory' ? 'The map is yours.' : ''} Your Wardens rest and mend their wounds.`,
    '',
    `Squad standing: ${view.squad.map((m) => squadLine(m)).join('  ·  ')}`,
    '',
    view.nextMission ? view.nextMission.name : 'The Vale is free.',
    view.nextMission ? view.nextMission.brief : '',
  ];
  drawPanel(ctx, view.nextMission ? 'Between Missions' : 'The Vale is Free', lines, view.nextMission ? 'Press Enter to march on the next mission.' : 'Press Enter to return to the title.');
}

export function drawScreen(ctx, view, time) {
  if (view.screen === 'title') drawTitle(ctx);
  else if (view.screen === 'briefing') drawBriefing(ctx, view.mission, view.squad);
  else if (view.screen === 'campaign') drawCampaign(ctx, view);
  else if (view.screen === 'battle') drawBattle(ctx, view, time);
}
