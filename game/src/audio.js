// Tiny synthesised sound effects with the Web Audio API — no audio files.
// Everything is an oscillator blip, created on first user gesture so the
// browser's autoplay rules are never a problem. Muted until enabled.
let ctx = null;
let enabled = false;

export function enableAudio() {
  if (!ctx) {
    try {
      const AudioCtx = window.AudioContext ?? window.webkitAudioContext;
      ctx = new AudioCtx();
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') void ctx.resume();
  enabled = true;
}

export function toggleAudio() {
  enabled = !enabled;
  return enabled;
}

function blip(freq, dur, type, gain, slideTo = null) {
  if (!enabled || !ctx) return;
  try {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch {
    // Sound is garnish: a failure here must never break the game.
  }
}

export const sfx = {
  select() { blip(660, 0.07, 'sine', 0.08); },
  move() { blip(440, 0.09, 'triangle', 0.08, 520); },
  hit() { blip(180, 0.12, 'sawtooth', 0.1, 90); },
  miss() { blip(300, 0.1, 'sine', 0.06, 200); },
  heal() { blip(520, 0.18, 'sine', 0.08, 780); },
  victory() { blip(523, 0.15, 'triangle', 0.1); setTimeout(() => blip(659, 0.15, 'triangle', 0.1), 140); setTimeout(() => blip(784, 0.3, 'triangle', 0.1), 280); },
  defeat() { blip(220, 0.4, 'sawtooth', 0.08, 110); },
  turn() { blip(392, 0.08, 'triangle', 0.07); setTimeout(() => blip(494, 0.1, 'triangle', 0.07), 90); },
};
