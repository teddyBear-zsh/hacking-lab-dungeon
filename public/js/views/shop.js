'use strict';

// Shop view: items lie on the counter, the prize glows on the wall behind the shopkeeper.
// The shopkeeper's dialog is the interface: pick an item, choose a quantity, Buy or Never mind.
// One POST /api/buy {itemId, quantity} per purchase, as always.

import { $, element, coins, compact, setNumber, validQuantity, reducedMotion, MAX_QUANTITY } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act } from '../game.js';
import { hotbarSlot } from '../hud.js';
import { sound } from '../sound.js';

const PRIZE_ID = 'prize';
const items = new Map(); // itemId -> { button, price }
let selectedId = null;

const spriteOf = (id) => SPRITES[id] ?? SPRITES.coin;
const selected = () => game.shop?.items.find((i) => i.id === selectedId) ?? null;

function maxToBuy(item) {
  const { state } = game;
  if (item.unique && state.inventory[item.id] > 0) return 0;
  const affordable = item.price > 0 ? Math.floor(state.gold / item.price) : MAX_QUANTITY;
  return Math.max(0, Math.min(item.maxPerPurchase, item.stock, affordable, MAX_QUANTITY));
}

function whyNotBuy(item) {
  const { state } = game;
  if (item.unique && state.inventory[item.id] > 0) return 'You already own this one.';
  if (item.stock <= 0) return 'Sold out, sorry!';
  if (state.gold < item.price) return 'You need more gold for that.';
  return '';
}

function shopkeeper(text, isError = false) {
  $('shop-say').textContent = text;
  $('shop-say').classList.toggle('error', isError);
}

function pick(id) {
  selectedId = id;
  $('qty').value = '1';
  shopkeeper(`Ah, the ${id}! Fine choice.`);
  renderShop();
  $('deal').scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}

function counterItem(item) {
  const price = element('span', { className: 'tag' });
  const button = element('button', { type: 'button', className: 'item' },
    element('img', { src: spriteOf(item.id), alt: '', width: 64, height: 64 }),
    element('span', { className: 'name', textContent: item.id }),
    price);
  button.addEventListener('click', () => pick(item.id));
  $('shop').append(element('li', {}, button));
  return { button, price };
}

// The bought item flies from the counter to its hotbar slot. Decoration only.
function flyToHotbar(id) {
  const from = (items.get(id)?.button ?? $('prize-display')).querySelector('img');
  const to = hotbarSlot(id);
  if (reducedMotion.matches || !from || !to) return;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  const ghost = element('img', { src: spriteOf(id), alt: '', className: 'flying-item' });
  Object.assign(ghost.style, { left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px`, height: `${start.height}px` });
  document.body.append(ghost);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const scale = end.width / start.width;
    ghost.style.transform = `translate(${end.left - start.left}px, ${end.top - start.top}px) scale(${scale})`;
    ghost.style.opacity = '0.4';
  }));
  setTimeout(() => ghost.remove(), 800);
}

async function buy() {
  const item = selected();
  const quantity = item && validQuantity($('qty'), maxToBuy(item));
  if (!quantity) return;
  const error = await act('/api/buy', { itemId: item.id, quantity }, `Thank you! ${quantity} x ${item.id}. Come back soon!`);
  if (error === null) return; // another action was running, nothing was sent
  if (error) {
    shopkeeper(error, true); // the server message, word for word
    return;
  }
  shopkeeper(`Thank you! ${quantity} x ${item.id}. Anything else?`);
  flyToHotbar(item.id);
  sound('buy');
  $('qty').value = '1';
  renderShop();
}

export function renderShop() {
  const { shop } = game;
  for (const item of shop.items) {
    if (item.id === PRIZE_ID) {
      $('prize-tag').replaceChildren(coins(item.price));
      $('prize-display').classList.toggle('unavailable', maxToBuy(item) < 1);
      $('prize-display').setAttribute('aria-label', `Prize, ${item.price} gold`);
      $('prize-display').setAttribute('aria-pressed', String(item.id === selectedId));
      continue;
    }
    if (!items.has(item.id)) items.set(item.id, counterItem(item));
    const { button, price } = items.get(item.id);
    price.replaceChildren(coins(item.price));
    button.classList.toggle('unavailable', maxToBuy(item) < 1);
    button.setAttribute('aria-pressed', String(item.id === selectedId));
  }

  const item = selected();
  $('deal-panel').hidden = !item;
  if (!item) return;

  const max = maxToBuy(item);
  const quantity = validQuantity($('qty'), max);
  $('deal-sprite').src = spriteOf(item.id);
  $('deal-title').textContent = item.id;
  $('deal-details').replaceChildren(
    ...[['Price', item.price], ['Stock', item.stock], ['Max per purchase', item.maxPerPurchase]].map(([label, value]) => {
      const number = element('strong');
      setNumber(number, value);
      return element('span', {}, `${label}: `, label === 'Price' ? coins(value) : number);
    }),
    ...(item.unique ? [element('span', { textContent: 'One per player' })] : []),
  );
  $('qty').max = max;
  $('qty').disabled = max < 1;
  $('qty-minus').disabled = max < 1;
  $('qty-plus').disabled = max < 1;
  $('buy').disabled = quantity === null;
  $('deal-total').replaceChildren(...(quantity === null ? [] : ['Total: ', coins(item.price * quantity)]));
  $('deal-hint').textContent = whyNotBuy(item) || (quantity === null ? `Enter a whole number from 1 to ${max}` : '');
}

export function initShop() {
  $('prize-display').addEventListener('click', () => pick(PRIZE_ID));
  $('qty').addEventListener('input', renderShop);
  $('qty-minus').addEventListener('click', () => {
    const current = /^\d+$/.test($('qty').value) ? Number($('qty').value) : 2;
    $('qty').value = Math.max(1, current - 1);
    renderShop();
  });
  $('qty-plus').addEventListener('click', () => {
    const item = selected();
    const current = /^\d+$/.test($('qty').value) ? Number($('qty').value) : 0;
    $('qty').value = Math.min(Math.max(1, item ? maxToBuy(item) : 1), current + 1);
    renderShop();
  });
  $('never-mind').addEventListener('click', () => {
    selectedId = null;
    shopkeeper('No problem. Take your time.');
    renderShop();
  });
  $('deal').addEventListener('submit', (event) => {
    event.preventDefault();
    buy();
  });
}
