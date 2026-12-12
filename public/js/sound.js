'use strict';

// Short sound effects synthesized with the Web Audio API (oscillators and noise). No files, no music, no loops.
// Fail-safe: if Web Audio is missing or throws, every call does nothing and the game works the same.

const STORAGE_KEY = 'infinite-coins-muted';
const VOLUME = 0.15;

let ctx = null;
let master = null;
let muted = readMuted();

function readMuted() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted() {
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Storage blocked (private mode): the choice lasts until reload.
  }
}

// Browsers block audio until a user gesture, so the context is created or resumed on the first tap.
function unlock() {
  if (muted) return;
  try {
    if (!ctx) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return;
      ctx = new Context();
      master = ctx.createGain();
      master.gain.value = VOLUME;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {
    ctx = null;
  }
}

// One oscillator: frequency glides from -> to, volume fades out over the duration.
function tone(type, from, to, at, duration, volume) {
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + duration);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

// A burst of white noise through a sweeping filter (swish, crash, dirt).
function noise(at, duration, volume, filterType, from, to) {
  const start = ctx.currentTime + at;
  const length = Math.ceil(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  source.connect(filter).connect(gain).connect(master);
  source.start(start);
}

function notes(type, frequencies, step, duration, volume) {
  frequencies.forEach((f, i) => tone(type, f, f, i * step, duration, volume));
}

const SOUNDS = {
  slash() { noise(0, 0.18, 0.9, 'bandpass', 3500, 600); tone('triangle', 900, 300, 0, 0.12, 0.3); },
  smash() { tone('sine', 160, 40, 0, 0.35, 1.2); noise(0, 0.25, 0.7, 'lowpass', 1200, 100); },
  sword() { noise(0, 0.2, 0.8, 'highpass', 2000, 6000); tone('square', 1800, 500, 0, 0.25, 0.25); tone('triangle', 1200, 400, 0.02, 0.3, 0.3); },
  hurt() { tone('sawtooth', 220, 70, 0, 0.2, 0.6); noise(0, 0.15, 0.5, 'lowpass', 1500, 200); },
  faint() { tone('sine', 440, 110, 0, 0.7, 0.8); tone('triangle', 330, 82, 0.1, 0.6, 0.4); },
  defeat() { notes('square', [392, 330, 262], 0.09, 0.14, 0.35); noise(0.25, 0.3, 0.5, 'lowpass', 2000, 200); },
  buy() { tone('square', 988, 988, 0, 0.08, 0.35); tone('square', 1319, 1319, 0.08, 0.25, 0.35); },
  error() { tone('sawtooth', 140, 110, 0, 0.12, 0.4); tone('sawtooth', 140, 100, 0.16, 0.18, 0.4); },
  gold() { notes('square', [1047, 1319, 1568, 2093], 0.045, 0.08, 0.2); },
  plant() { tone('sine', 250, 520, 0, 0.12, 0.7); noise(0, 0.08, 0.3, 'lowpass', 800, 300); },
  harvest() { tone('triangle', 523, 1047, 0, 0.15, 0.6); tone('triangle', 784, 1568, 0.08, 0.2, 0.5); },
  prize() { notes('square', [523, 659, 784, 1047, 784, 1047], 0.11, 0.22, 0.3); },
};

export function sound(name) {
  if (muted || !ctx) return;
  try {
    SOUNDS[name]?.();
  } catch {
    // Audio is optional: never let it break the game.
  }
}

export function initSound() {
  const button = document.getElementById('mute');
  const render = () => {
    button.textContent = muted ? '🔇' : '🔊';
    button.setAttribute('aria-pressed', String(muted));
  };
  button.addEventListener('click', () => {
    muted = !muted;
    saveMuted();
    if (!muted) {
      unlock();
      sound('buy');
    }
    render();
  });
  render();
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, unlock, { capture: true, passive: true });
  }
}
