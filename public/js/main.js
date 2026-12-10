'use strict';

import { applySprites } from './sprites.js';
import { act, onChange, game } from './game.js';
import { initHud, renderHud } from './hud.js';
import { initSound } from './sound.js';
import { initRouter } from './router.js';
import { initTown, renderTownTimers } from './views/town.js';
import { initShop, renderShop } from './views/shop.js';
import { initGreenhouse, renderGreenhouse, renderGreenhouseTimers } from './views/greenhouse.js';
import { initDungeon, renderDungeon, renderDungeonTimers } from './views/dungeon.js';

// These checks are only for convenience. This sandbox is INTENTIONALLY VULNERABLE:
// open the network tab and look at what is really sent to the server.

applySprites();
initSound();
initHud();
initTown();
initShop();
initGreenhouse();
initDungeon();
initRouter();

// All views are kept up to date, so changing view needs no request.
onChange(() => {
  renderHud();
  renderShop();
  renderGreenhouse();
  renderDungeon();
  renderTownTimers();
});

// Updates countdowns only. It never calls the server.
setInterval(() => {
  if (!game.state) return;
  renderTownTimers();
  renderGreenhouseTimers();
  renderDungeonTimers();
}, 1000);

act();
