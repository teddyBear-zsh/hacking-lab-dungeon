'use strict';

// Fixed HUD: animated gold counter, inventory hotbar, progress toward the prize, Refresh and Reset.
// The gold counter animates on every change, including one made from the console and revealed by Refresh.

import { $, element, compact, setNumber, play, reducedMotion } from './util.js';
import { SPRITES } from './sprites.js';
import { game, act } from './game.js';
import { sound } from './sound.js';

const COUNT_MS = 1200;
const slots = new Map(); // item name -> { li, amount, count }
let shownGold = null;
let goldAnimation = 0;
let goldTimer = 0;
let prizeWasWon = null;

function spawnCoins(direction) {
  if (reducedMotion.matches) return;
  for (let i = 0; i < 6; i += 1) {
    const coin = element('img', { src: SPRITES.coin, alt: '', className: `coin-fly ${direction}` });
    coin.style.left = `${4 + i * 12}%`;
    coin.style.animationDelay = `${i * 70}ms`;
    setTimeout(() => coin.remove(), 1500);
    $('coin-layer').append(coin);
  }
}

// Counts the gold number up (green) or down (red), with the difference beside it.
// Runs only while it animates, never as polling. With reduced motion only the color and difference show.
function showGold(target) {
  cancelAnimationFrame(goldAnimation);
  const from = shownGold;
  shownGold = target;
  if (from === null || from === target) {
    setNumber($('gold'), target);
    return;
  }
  const up = target > from;
  if (up) sound('gold');
  $('gold-box').classList.toggle('up', up);
  $('gold-box').classList.toggle('down', !up);
  $('gold-delta').textContent = `${up ? '+' : '-'}${compact(Math.abs(target - from))}`;
  play($('gold-delta'), 'delta');
  play($('gold'), up ? 'gold-up' : 'gold-down');
  clearTimeout(goldTimer);
  goldTimer = setTimeout(() => {
    $('gold-box').classList.remove('up', 'down');
    $('gold-delta').textContent = '';
  }, COUNT_MS + 1500);

  if (reducedMotion.matches) {
    setNumber($('gold'), target);
    return;
  }
  spawnCoins(up ? 'up' : 'down');
  const start = performance.now();
  const step = (time) => {
    const t = Math.min(1, (time - start) / COUNT_MS);
    const eased = 1 - (1 - t) ** 3;
    setNumber($('gold'), t === 1 ? target : Math.round(from + (target - from) * eased));
    if (t < 1) goldAnimation = requestAnimationFrame(step);
  };
  goldAnimation = requestAnimationFrame(step);
}

// The hotbar slot of an item, so the shop can fly a bought item into it.
export function hotbarSlot(name) {
  return slots.get(name)?.li ?? null;
}

function renderHotbar(state) {
  const owned = Object.entries({ ...state.inventory, crops: state.crops });
  for (const [name, count] of owned) {
    if (!slots.has(name)) {
      const amount = element('span', { className: 'count' });
      const li = element('li', {}, element('img', { src: SPRITES[name] ?? SPRITES.coin, alt: name, width: 32, height: 32 }), amount);
      $('hotbar').append(li);
      slots.set(name, { li, amount, count });
    }
    const slot = slots.get(name);
    setNumber(slot.amount, count);
    slot.amount.classList.toggle('negative', count < 0);
    slot.li.classList.toggle('empty', count === 0);
    slot.li.title = `${name}: ${count}`;
    if (count !== slot.count) play(slot.li, 'pop');
    slot.count = count;
  }
}

function renderPrize(state) {
  const price = game.shop.items.find((i) => i.id === 'prize')?.price ?? 0;
  const ratio = state.prizeWon || price <= 0 ? 1 : Math.min(1, Math.max(0, state.gold / price)) || 0;
  $('prize-fill').style.width = `${ratio * 100}%`;
  $('prize-bar').setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  $('prize-flag').classList.toggle('won', state.prizeWon);
  $('prize-flag').classList.toggle('affordable', !state.prizeWon && ratio >= 1);
  $('prize-text').textContent = state.prizeWon ? 'Prize WON!' : `${compact(Math.max(0, state.gold))}/${compact(price)}`;
  $('prize-text').title = `${state.gold} / ${price}`;
}

export function renderHud() {
  const { state } = game;
  showGold(state.gold);
  renderHotbar(state);
  renderPrize(state);
  $('victory').hidden = !state.prizeWon;
  if (prizeWasWon === false && state.prizeWon) sound('prize');
  prizeWasWon = state.prizeWon;
}

export function initHud() {
  $('refresh').addEventListener('click', () => act(undefined, undefined, 'Refreshed.'));

  const showConfirm = (open) => {
    $('reset-confirm').hidden = !open;
    $('reset').setAttribute('aria-expanded', String(open));
  };
  $('reset').addEventListener('click', () => showConfirm($('reset-confirm').hidden));
  $('reset-no').addEventListener('click', () => showConfirm(false));
  $('reset-yes').addEventListener('click', () => {
    showConfirm(false);
    act('/api/reset', undefined, 'A fresh start. Welcome back!');
  });
}
