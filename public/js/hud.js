'use strict';

// Fixed HUD: gold, prize flag, victory banner, inventory panel, Refresh and Reset.

import { $, element, setNumber, reducedMotion } from './util.js';
import { SPRITES } from './sprites.js';
import { game, act } from './game.js';

let shownGold = null;
let goldAnimation = 0;

function spawnCoins(direction) {
  if (reducedMotion.matches) return;
  for (let i = 0; i < 5; i += 1) {
    const coin = element('img', { src: SPRITES.coin, alt: '', className: `coin-fly ${direction}` });
    coin.style.left = `${8 + i * 14}%`;
    coin.style.animationDelay = `${i * 80}ms`;
    coin.addEventListener('animationend', () => coin.remove());
    $('coin-layer').append(coin);
  }
}

// Counts the gold number up or down. Runs only while it animates, never as polling.
function showGold(target) {
  cancelAnimationFrame(goldAnimation);
  const from = shownGold;
  shownGold = target;
  if (from === null || from === target || reducedMotion.matches) {
    setNumber($('gold'), target);
    return;
  }
  spawnCoins(target > from ? 'up' : 'down');
  const start = performance.now();
  const step = (time) => {
    const t = Math.min(1, (time - start) / 600);
    setNumber($('gold'), t === 1 ? target : Math.round(from + (target - from) * t));
    if (t < 1) goldAnimation = requestAnimationFrame(step);
  };
  goldAnimation = requestAnimationFrame(step);
}

export function renderHud() {
  const { state } = game;
  showGold(state.gold);

  $('victory').hidden = !state.prizeWon;
  $('prize-flag').classList.toggle('won', state.prizeWon);
  $('prize-text').textContent = state.prizeWon ? 'Prize WON!' : 'No prize';

  const owned = Object.entries({ ...state.inventory, crops: state.crops });
  $('inventory').replaceChildren(...owned.map(([name, count]) => {
    const amount = element('span', { className: `count${count < 0 ? ' negative' : ''}` });
    setNumber(amount, count);
    return element('li', { title: `${name}: ${count}` },
      element('img', { src: SPRITES[name], alt: '', width: 48, height: 48 }),
      element('span', { className: 'name', textContent: name }), amount);
  }));
}

export function initHud() {
  $('refresh').addEventListener('click', () => act(undefined, undefined, 'Refreshed.'));

  $('inventory-toggle').addEventListener('click', () => {
    const open = $('inventory-panel').hidden;
    $('inventory-panel').hidden = !open;
    $('inventory-toggle').setAttribute('aria-expanded', String(open));
  });

  $('reset').addEventListener('click', () => { $('reset-confirm').hidden = false; });
  $('reset-no').addEventListener('click', () => { $('reset-confirm').hidden = true; });
  $('reset-yes').addEventListener('click', () => {
    $('reset-confirm').hidden = true;
    act('/api/reset', undefined, 'A fresh start. Welcome back!');
  });
}
