'use strict';

// Greenhouse view: plots (plant, harvest, countdown) and the crop selling stand.

import { $, element, compact, formatWait, validQuantity, MAX_QUANTITY } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act, serverNow } from '../game.js';

const rows = [];

function createRow(plotId) {
  const sprite = element('img', { alt: '', width: 48, height: 48 });
  const ground = element('div', { className: 'ground' }, sprite);
  const status = element('span', { className: 'status' });
  const plant = element('button', { type: 'button', textContent: 'Plant' });
  const harvest = element('button', { type: 'button', textContent: 'Harvest' });
  plant.addEventListener('click', () => act('/api/plant', { plotId }, 'Planted. Be patient!'));
  harvest.addEventListener('click', () => act('/api/harvest', { plotId }, 'Fresh crops!'));
  const li = element('li', {}, ground, element('span', { textContent: `Plot ${plotId}` }), status,
    element('div', { className: 'row' }, plant, harvest));
  $('plots').append(li);
  return { li, sprite, status, plant, harvest };
}

// Countdowns only. Runs from the browser clock and never calls the server.
export function renderGreenhouseTimers() {
  const { state } = game;
  const now = serverNow();
  for (const plot of state.plots) {
    const row = rows[plot.plotId] ??= createRow(plot.plotId);
    const empty = plot.plantedAt === null;
    const wait = empty ? 0 : plot.readyAt - now;
    const phase = empty ? 'empty' : wait > 0 ? 'planted' : 'ready';
    row.li.dataset.state = phase;
    row.sprite.hidden = empty;
    if (!empty) row.sprite.src = SPRITES[phase === 'ready' ? 'plot-ready' : 'plot-planted'];
    row.status.textContent = empty ? 'empty' : wait > 0 ? `ready in ${formatWait(wait)}` : 'ready!';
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
  $('sell-hint').textContent = state.crops < 1
    ? 'No crops to sell'
    : canSell ? `${compact(shop.cropSellPrice)} gold each` : `Enter a whole number from 1 to ${compact(sellMax)}`;
}

export function initGreenhouse() {
  $('sell-quantity').addEventListener('input', renderGreenhouse);
  $('sell-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const quantity = game.state && validQuantity($('sell-quantity'), Math.min(game.state.crops, MAX_QUANTITY));
    if (quantity) act('/api/sell', { quantity }, 'Fine crops! Here is your gold.');
  });
}
