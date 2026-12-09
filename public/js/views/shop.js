'use strict';

// Shop view: shelf of item slots and the buy panel.

import { $, element, compact, setNumber, validQuantity, MAX_QUANTITY } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act } from '../game.js';

const slots = new Map();
let selectedId = null;

function maxToBuy(item) {
  const { state } = game;
  if (item.unique && state.inventory[item.id] > 0) return 0;
  const affordable = item.price > 0 ? Math.floor(state.gold / item.price) : MAX_QUANTITY;
  return Math.max(0, Math.min(item.maxPerPurchase, item.stock, affordable, MAX_QUANTITY));
}

function whyNotBuy(item) {
  const { state } = game;
  if (item.unique && state.inventory[item.id] > 0) return 'Already owned';
  if (item.stock <= 0) return 'Sold out';
  if (state.gold < item.price) return 'Not enough gold';
  return '';
}

function createSlot(item) {
  const refs = {
    sprite: element('img', { src: SPRITES[item.id] ?? SPRITES.coin, alt: '', width: 64, height: 64 }),
    price: element('span'),
    stock: element('span'),
    max: element('span'),
    status: element('span', { className: 'status' }),
  };
  const stat = (label, value) => element('span', { className: 'stat' }, element('span', { textContent: label }), value);
  const button = element('button', { type: 'button', className: 'slot' },
    refs.sprite,
    element('span', { className: 'name', textContent: item.id }),
    stat('Price', refs.price), stat('Stock', refs.stock), stat('Max', refs.max),
    refs.status);
  button.dataset.item = item.id;
  button.addEventListener('click', () => {
    selectedId = item.id;
    $('qty').value = '1';
    renderShop();
  });
  $('shop').append(element('li', {}, button));
  return { ...refs, button };
}

export function renderShop() {
  const { shop } = game;
  selectedId ??= shop.items[0]?.id ?? null;

  for (const item of shop.items) {
    if (!slots.has(item.id)) slots.set(item.id, createSlot(item));
    const slot = slots.get(item.id);
    const reason = whyNotBuy(item);
    setNumber(slot.price, item.price);
    setNumber(slot.stock, item.stock);
    setNumber(slot.max, item.maxPerPurchase);
    slot.status.textContent = reason || (item.unique ? 'One per player' : '');
    slot.button.classList.toggle('unavailable', maxToBuy(item) < 1);
    slot.button.setAttribute('aria-pressed', String(item.id === selectedId));
  }

  const item = shop.items.find((i) => i.id === selectedId);
  const max = item ? maxToBuy(item) : 0;
  const quantity = validQuantity($('qty'), max);
  $('buy-name').textContent = item ? item.id : 'Pick an item';
  $('buy-sprite').src = item ? SPRITES[item.id] : SPRITES.coin;
  $('buy-details').textContent = item
    ? `Price: ${compact(item.price)} · Stock: ${compact(item.stock)} · Max per purchase: ${compact(item.maxPerPurchase)}`
      + (item.unique ? ' · One per player' : '')
    : 'Choose something from the shelf.';
  $('qty').max = max;
  $('qty').disabled = max < 1;
  $('qty-minus').disabled = max < 1;
  $('qty-plus').disabled = max < 1;
  $('buy').disabled = quantity === null;
  $('buy-hint').textContent = !item ? '' : whyNotBuy(item)
    || (quantity === null ? `Enter a whole number from 1 to ${max}` : `Total: ${compact(item.price * quantity)} gold`);
}

export function initShop() {
  $('qty').addEventListener('input', renderShop);
  $('qty-minus').addEventListener('click', () => {
    const current = /^\d+$/.test($('qty').value) ? Number($('qty').value) : 2;
    $('qty').value = Math.max(1, current - 1);
    renderShop();
  });
  $('qty-plus').addEventListener('click', () => {
    const item = game.shop.items.find((i) => i.id === selectedId);
    const current = /^\d+$/.test($('qty').value) ? Number($('qty').value) : 0;
    $('qty').value = Math.min(Math.max(1, maxToBuy(item)), current + 1);
    renderShop();
  });
  $('buy-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const item = game.shop?.items.find((i) => i.id === selectedId);
    const quantity = item && validQuantity($('qty'), maxToBuy(item));
    if (quantity) act('/api/buy', { itemId: item.id, quantity }, `Thank you! ${quantity} x ${item.id}. Come back soon!`);
  });
}
