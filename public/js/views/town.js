'use strict';

// Town view: tap a building to enter it. The daily chest is a place too, but it claims the reward instead.
// Everything that moves here is CSS idle animation, so taps are never delayed.

import { $, formatWait } from '../util.js';
import { game, act, serverNow } from '../game.js';

export function renderTownTimers() {
  const { state } = game;
  const wait = state.dailyRewardReadyAt === null ? 0 : state.dailyRewardReadyAt - serverNow();
  $('daily').disabled = wait > 0;
  $('daily-label').textContent = wait > 0 ? `Ready in ${formatWait(wait)}` : 'Daily chest';
}

export function initTown() {
  for (const place of document.querySelectorAll('.place[data-view-target]')) {
    place.addEventListener('click', () => { location.hash = `#/${place.dataset.viewTarget}`; });
  }
  $('daily').addEventListener('click', () => act('/api/daily-reward', undefined, 'Your daily reward. Enjoy!'));
}
