'use strict';

import { SPRITES } from './sprites.js';

export const MAX_QUANTITY = 1000;
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

export const $ = (id) => document.getElementById(id);

export function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Short text for very large or negative numbers (the exploits make them). The exact value stays in the title.
export function compact(n) {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs < 10000) return String(n);
  if (abs >= 1e15) return `${n < 0 ? '-' : ''}${abs.toExponential(2).replace('+', '')}`;
  let value = abs;
  let unit = -1;
  while (value >= 1000) { value /= 1000; unit += 1; }
  return `${n < 0 ? '-' : ''}${value.toFixed(1).replace(/\.0$/, '')}${'KMBT'[unit]}`;
}

// An amount shown as number + coin icon, instead of the words "gold" or "g". The exact value is in the title.
export function coins(n) {
  return element('span', { className: 'coins', title: String(n) }, compact(n),
    element('img', { src: SPRITES.coin, alt: 'gold', width: 18, height: 18 }));
}

// Restarts a CSS animation, even if the same one is still running. Animation classes start with "anim-".
export function play(node, name) {
  node.classList.remove(...[...node.classList].filter((c) => c.startsWith('anim-')));
  void node.offsetWidth;
  node.classList.add(`anim-${name}`);
}

export function setNumber(node, n) {
  node.textContent = compact(n);
  node.title = String(n);
}

export function formatWait(ms) {
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours) return `${hours}h ${minutes}m ${seconds}s`;
  return minutes ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

// Returns the number only if it is a whole number from 1 to max.
export function validQuantity(input, max) {
  const quantity = /^\d+$/.test(input.value) ? Number(input.value) : 0;
  return quantity >= 1 && quantity <= max ? quantity : null;
}
