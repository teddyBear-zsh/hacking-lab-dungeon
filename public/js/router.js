'use strict';

// Hash router: #/town (default), #/shop, #/greenhouse, #/dungeon. Changing view never calls the server.

const VIEWS = ['town', 'shop', 'greenhouse', 'dungeon'];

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
  window.scrollTo(0, 0);
  // Lets a view start or stop its own timers. Changing view still sends no requests.
  window.dispatchEvent(new CustomEvent('viewchange', { detail: name }));
}

export function initRouter() {
  window.addEventListener('hashchange', show);
  show();
}
