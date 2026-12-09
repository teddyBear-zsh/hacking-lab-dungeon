'use strict';

// Dungeon view: one enemy and a Fight button. The result is shown in the shopkeeper's dialog.

import { $, compact } from '../util.js';
import { game, act } from '../game.js';

export function renderDungeon() {
  $('fight-label').textContent = `Fight (+${compact(game.shop.fightReward)} gold)`;
}

export function initDungeon() {
  $('fight').addEventListener('click', () => {
    if (game.shop) act('/api/fight', { goldEarned: game.shop.fightReward }, 'You beat the monster!');
  });
}
