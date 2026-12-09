'use strict';

import { $ } from './util.js';

let timer = 0;

// The shopkeeper's dialog, always visible in the HUD. Server errors are shown here too, including throttling.
export function say(text, isError = false) {
  clearTimeout(timer);
  $('dialog').textContent = text;
  $('dialog-box').classList.toggle('error', isError);
  if (!isError) {
    timer = setTimeout(() => { $('dialog').textContent = 'Anything else, traveler?'; }, 8000);
  }
}
