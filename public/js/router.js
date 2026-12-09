'use strict';

// Hash router: #/town (default), #/shop, #/greenhouse, #/dungeon. Changing view never calls the server.

import { showTown } from './views/town.js';

const VIEWS = ['town', 'shop', 'greenhouse', 'dungeon'];
const onShow = { town: showTown };

function currentView() {
  const name = location.hash.replace(/^#\//, '');
  return VIEWS.includes(name) ? name : 'town';
}

function show() {
  const name = currentView();
  // An unknown hash shows the town and is rewritten to #/town without adding a history entry.
  if (location.hash !== `#/${name}`) history.replaceState(null, '', '#/town');
  for (const section of document.querySelectorAll('[data-view]')) {
    section.hidden = section.dataset.view !== name;
  }
  for (const link of document.querySelectorAll('nav a')) {
    const active = link.dataset.nav === name;
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  onShow[name]?.();
  window.scrollTo(0, 0);
}

export function initRouter() {
  window.addEventListener('hashchange', show);
  show();
}
