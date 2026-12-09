'use strict';

// Town view: a map with four places. Tapping one moves the player there, then enters it.
// The daily chest is a place too, but it claims the reward instead of opening a view.

import { $, formatWait, reducedMotion } from '../util.js';
import { game, act, serverNow } from '../game.js';

const TRAVEL_MS = 500;
const HOME = { x: '50%', y: '46%' };
let traveling = false;

function movePlayer(place) {
  const player = $('player');
  // Stand beside the place, so its label stays readable.
  player.style.left = place ? `calc(${place.style.getPropertyValue('--x')} + 12%)` : HOME.x;
  player.style.top = place ? `calc(${place.style.getPropertyValue('--y')} + 4%)` : HOME.y;
}

// Called every time the town is shown: put the player back in the middle without a transition.
export function showTown() {
  traveling = false;
  const player = $('player');
  player.classList.add('no-move');
  movePlayer(null);
  player.getBoundingClientRect(); // flush styles so the jump is not animated
  player.classList.remove('no-move');
}

function go(place, then) {
  if (traveling) return;
  if (reducedMotion.matches) { then(); return; }
  traveling = true;
  movePlayer(place);
  setTimeout(() => { traveling = false; then(); }, TRAVEL_MS);
}

export function renderTownTimers() {
  const { state } = game;
  const wait = state.dailyRewardReadyAt === null ? 0 : state.dailyRewardReadyAt - serverNow();
  $('daily').disabled = wait > 0;
  $('daily-label').textContent = wait > 0 ? `Ready in ${formatWait(wait)}` : 'Daily chest';
}

export function initTown() {
  for (const place of document.querySelectorAll('.place[data-view-target]')) {
    place.addEventListener('click', () => go(place, () => { location.hash = `#/${place.dataset.viewTarget}`; }));
  }
  $('daily').addEventListener('click', () => go($('daily'), () => act('/api/daily-reward', undefined, 'Your daily reward. Enjoy!')));
  movePlayer(null);
}
