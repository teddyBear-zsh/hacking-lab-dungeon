'use strict';

// Kenney sprites (CC0, see assets/LICENSE.txt). The coin is still a placeholder: no coin in the packs.
export const SPRITES = {
  coin: 'assets/placeholder.svg',
  potion: 'assets/potion.png',
  seed: 'assets/seed.png',
  sword: 'assets/sword.png',
  prize: 'assets/prize.png',
  crops: 'assets/crop.png',
  crop: 'assets/crop.png',
  keeper: 'assets/keeper.png',
  banner: 'assets/banner.png',
  daily: 'assets/daily.png',
  player: 'assets/player.png',
  enemy: 'assets/enemy.png',
  dagger: 'assets/dagger.png',
  hammer: 'assets/hammer.png',
  staff: 'assets/staff.png',
  'building-shop': 'assets/building-shop.png',
  'building-greenhouse': 'assets/building-greenhouse.png',
  'building-dungeon': 'assets/building-dungeon.png',
  tree: 'assets/tree.png',
  flower: 'assets/flower.png',
  'plot-planted': 'assets/plot-planted.png',
  'plot-growing': 'assets/plot-growing.png',
  chicken: 'assets/chicken.png',
  sheep: 'assets/sheep.png',
  'plot-ready': 'assets/plot-ready.png',
};

// Fills every <img data-sprite="name"> of the page.
export function applySprites() {
  for (const img of document.querySelectorAll('img[data-sprite]')) {
    img.src = SPRITES[img.dataset.sprite];
  }
}
