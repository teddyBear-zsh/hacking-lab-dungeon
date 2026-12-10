'use strict';

// Game state shared by all views. Every action runs here: one request, then reload from the server.

import { request, post } from './api.js';
import { say } from './dialog.js';
import { sound } from './sound.js';

export const game = {
  state: null,
  shop: null,
  clockOffset: 0, // server time minus browser time
};

const listeners = [];
let busy = false;

// Called after every load with the new state.
export function onChange(listener) {
  listeners.push(listener);
}

export function serverNow() {
  return Date.now() + game.clockOffset;
}

async function load() {
  // One after the other: the first response sets the session cookie.
  const state = await request('/api/state');
  const shop = await request('/api/shop');
  game.state = state;
  game.shop = shop;
  game.clockOffset = state.serverTime - Date.now();
  for (const listener of listeners) listener();
}

// Runs one action (a single POST, or nothing for Refresh) and then reloads from the server.
// Returns '' on success, the error message on failure, or null if another action was still running.
export async function act(url, body, okText) {
  if (busy) return null;
  busy = true;
  let error = '';
  try {
    if (url) await post(url, body);
  } catch (e) {
    error = e.message;
  }
  try {
    await load();
  } catch (e) {
    error ||= e.message;
  }
  if (error) {
    say(error, true);
    sound('error');
  }
  else if (okText) say(okText);
  busy = false;
  return error;
}
