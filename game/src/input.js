// Mouse and keyboard input, normalised to the canvas's logical 1280x720
// coordinates. The game logic in main.js decides what a click or a key
// means on the current screen; this module only translates raw events.
import { VIEW_W, VIEW_H } from './config.js';

/**
 * Attach listeners to `canvas`. `handlers` gets:
 *   onMove(x, y)      pointer moved, logical coordinates
 *   onClick(x, y)     pointer pressed, logical coordinates
 *   onKey(key)        a keydown, normalised (arrows, enter, escape, tab, ...)
 * Returns a detach function.
 */
export function bindInput(canvas, handlers) {
  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIEW_W / rect.width;
    const scaleY = VIEW_H / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function onMouseMove(event) {
    const { x, y } = toLogical(event);
    handlers.onMove(x, y);
  }

  function onMouseDown(event) {
    const { x, y } = toLogical(event);
    handlers.onClick(x, y);
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    const map = {
      arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right',
      ' ': 'space', enter: 'enter', escape: 'escape', tab: 'tab',
    };
    const name = map[key] ?? key;
    if (['up', 'down', 'left', 'right', 'tab', 'space'].includes(name)) event.preventDefault();
    handlers.onKey(name);
  }

  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('keydown', onKeyDown);
  return () => {
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('keydown', onKeyDown);
  };
}

/** Which board tile, if any, a logical point falls on. */
export function pointToTile(x, y, boardX, boardY, tile) {
  const tx = Math.floor((x - boardX) / tile);
  const ty = Math.floor((y - boardY) / tile);
  if (tx < 0 || ty < 0 || tx >= 12 || ty >= 9) return null;
  return { x: tx, y: ty };
}

/** True when a logical point is inside a rectangle. */
export function inRect(x, y, rx, ry, rw, rh) {
  return x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
}

/** Move a board cursor one tile in a direction, clamped to the 12x9 grid. */
export function stepCursor(cursor, direction) {
  if (direction === 'up') cursor.y = Math.max(0, cursor.y - 1);
  if (direction === 'down') cursor.y = Math.min(8, cursor.y + 1);
  if (direction === 'left') cursor.x = Math.max(0, cursor.x - 1);
  if (direction === 'right') cursor.x = Math.min(11, cursor.x + 1);
  return cursor;
}
