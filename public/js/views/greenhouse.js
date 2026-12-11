'use strict';

// Greenhouse view: plots (plant, harvest, growth stages with a countdown) and the crop selling stand.

import { $, element, coins, compact, formatWait, validQuantity, play, reducedMotion, MAX_QUANTITY } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act, serverNow } from '../game.js';
import { sound } from '../sound.js';

const rows = [];

// Floating text over a node, removed by a timer (with reduced motion there is no animationend).
function floatOver(node, text, className) {
  const label = element('span', { className: `pop-text ${className}` }, text);
  node.append(label);
  setTimeout(() => label.remove(), 1100);
}

function coinBurst(node) {
  if (reducedMotion.matches) return;
  for (let i = 0; i < 5; i += 1) {
    const coin = element('img', { src: SPRITES.coin, alt: '', className: 'coin-fly up' });
    coin.style.left = `${10 + i * 18}%`;
    coin.style.animationDelay = `${i * 60}ms`;
    node.append(coin);
    setTimeout(() => coin.remove(), 1400);
  }
}

function createRow(plotId) {
  const sprite = element('img', { alt: '', width: 48, height: 48 });
  const ground = element('div', { className: 'ground' }, sprite);
  const fill = element('div', { className: 'grow-fill' });
  const bar = element('div', { className: 'grow-bar', role: 'progressbar', ariaLabel: `Plot ${plotId} growth` }, fill);
  const status = element('span', { className: 'status' });
  const plant = element('button', { type: 'button', textContent: 'Plant' });
  const harvest = element('button', { type: 'button', textContent: 'Harvest' });
  const li = element('li', {}, ground, element('span', { textContent: `Plot ${plotId}` }), bar, status,
    element('div', { className: 'row' }, plant, harvest));
  plant.addEventListener('click', async () => {
    if (await act('/api/plant', { plotId }, 'Planted. Be patient!') === '') {
      play(ground, 'plant');
      sound('plant');
    }
  });
  harvest.addEventListener('click', async () => {
    if (await act('/api/harvest', { plotId }, 'Fresh crops!') === '') {
      play(ground, 'harvest');
      sound('harvest');
      floatOver(ground, '+1 crop', 'crop');
    }
  });
  $('plots').append(li);
  return { li, sprite, fill, bar, status, plant, harvest };
}

// Growth stages and countdowns. Runs from the browser clock and never calls the server.
export function renderGreenhouseTimers() {
  const { state } = game;
  const now = serverNow();
  for (const plot of state.plots) {
    const row = rows[plot.plotId] ??= createRow(plot.plotId);
    const empty = plot.plantedAt === null;
    const total = empty ? 1 : Math.max(1, plot.readyAt - plot.plantedAt);
    const wait = empty ? 0 : plot.readyAt - now;
    const progress = empty ? 0 : Math.min(1, Math.max(0, 1 - wait / total));
    const stage = empty ? 'empty' : wait <= 0 ? 'ready' : progress < 0.5 ? 'sprout' : 'growing';
    row.li.dataset.state = stage;
    row.sprite.hidden = empty;
    if (!empty) row.sprite.src = SPRITES[{ sprout: 'plot-planted', growing: 'plot-growing', ready: 'plot-ready' }[stage]];
    row.fill.style.width = `${progress * 100}%`;
    row.bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    row.status.textContent = {
      empty: 'empty',
      sprout: `sprout, ${formatWait(wait)}`,
      growing: `growing, ${formatWait(wait)}`,
      ready: 'ready!',
    }[stage];
    row.plant.disabled = !empty || !(state.inventory.seed > 0);
    row.harvest.disabled = empty || wait > 0;
  }
}

export function renderGreenhouse() {
  const { state, shop } = game;
  renderGreenhouseTimers();

  const sellMax = Math.min(state.crops, MAX_QUANTITY);
  const canSell = validQuantity($('sell-quantity'), sellMax) !== null;
  $('sell-quantity').max = sellMax;
  $('sell').disabled = !canSell;
  $('sell-hint').replaceChildren(...(state.crops < 1
    ? ['No crops to sell']
    : canSell ? [coins(shop.cropSellPrice), ' each'] : [`Enter a whole number from 1 to ${compact(sellMax)}`]));
}

export function initGreenhouse() {
  $('sell-quantity').addEventListener('input', renderGreenhouse);
  $('sell-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const quantity = game.state && validQuantity($('sell-quantity'), Math.min(game.state.crops, MAX_QUANTITY));
    if (!quantity) return;
    const before = game.state.gold;
    if (await act('/api/sell', { quantity }, 'Fine crops! Here is your gold.') === '') {
      floatOver($('sell-fx'), element('span', {}, '+', coins(game.state.gold - before)), 'gold');
      coinBurst($('sell-fx'));
    }
  });
}
