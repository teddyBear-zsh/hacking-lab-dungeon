'use strict';

// Dungeon view: a real-time RPG fight that lives only in the browser.
// Attacks and enemy hits send nothing. Exactly one POST /api/fight (same body as always) is sent when the
// monster's HP reaches 0 AND the server cooldown (fightReadyAt) is over; if it is not over, the fight waits
// in a "Collecting loot" countdown. One interval drives everything and runs only while this view is shown,
// so leaving the dungeon stops it and coming back never stacks timers.

import { $, element, coins, formatWait, play } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act, serverNow } from '../game.js';
import { sound } from '../sound.js';

// All the tuning lives here. A fight with the three attacks lasts about 30 s (24 to 31 s for an attentive to a
// sloppy player); without the sword about a minute. The monster hits for 4 every 2.5 s, so the player faints
// only after ~75 s without winning.
const COMBAT = {
  enemyHp: 800,
  playerHp: 120,
  enemyDamage: 4,
  enemyAttackMs: 2500,
  telegraphMs: 900, // the warning lasts this long before each enemy hit
  tickMs: 100,
  lootMarginMs: 300, // the loot is requested this long after the cooldown ends, to absorb clock drift
  attacks: {
    slash: { min: 9, max: 11, cooldown: 1000, weapon: 'dagger', sound: 'slash' },
    heavy: { min: 24, max: 28, cooldown: 4000, weapon: 'hammer', sound: 'smash' },
    sword: { min: 40, max: 46, cooldown: 2000, weapon: 'sword', sound: 'sword', needsSword: true },
  },
};
const ATTACKS = COMBAT.attacks;
const LOOT_KEY = 'infinite-coins-loot-ready-at';

let enemyHp = COMBAT.enemyHp;
let playerHp = COMBAT.playerHp;
// 'ready': fighting. 'looting': monster down, waiting for the server cooldown to end. 'sending': the one POST
// is in flight. 'won': paid, a new monster waits for "Fight again". 'over': game over, waiting for "Try again".
let phase = 'ready';
let result = ''; // server error text, shown until the next round
let reward = null; // gold granted by the last victory, shown as a coin amount
let nextEnemyAt = 0;
let telegraphing = false;
const readyAt = { slash: 0, heavy: 0, sword: 0 }; // when each attack can be used again
let timer = 0; // the single interval, 0 while stopped
let viewName = '';
let restored = false;

const now = () => performance.now();
// Zero, negative or missing counts as "not owned" (the console exploits can make it negative).
const hasSword = () => (game.state?.inventory?.sword ?? 0) > 0;
const waitMs = () => (game.state.fightReadyAt === null ? 0 : game.state.fightReadyAt - serverNow());

// The pending loot survives a reload. It is stored with the fightReadyAt it waits for, so it only counts
// while the server still has that same cooldown (a reset or a new session makes it stale).
function savedLoot() {
  try {
    return Number(localStorage.getItem(LOOT_KEY)) || null;
  } catch {
    return null;
  }
}

function saveLoot(value) {
  try {
    if (value === null) localStorage.removeItem(LOOT_KEY);
    else localStorage.setItem(LOOT_KEY, String(value));
  } catch {
    // Storage blocked: the loot is still collected, it just cannot survive a reload.
  }
}

function floatText(content, kind, layer = 'damage-layer') {
  const number = element('span', { className: `float ${kind}` }, content);
  $(layer).append(number);
  // A timer, not animationend: with reduced motion there is no animation to end.
  setTimeout(() => number.remove(), 1000);
}

function clearCooldowns() {
  for (const kind of Object.keys(readyAt)) readyAt[kind] = 0;
}

// A fresh encounter: full HP for both, cooldowns cleared. It never touches gold, inventory or the server.
function startRound() {
  phase = 'ready';
  result = '';
  reward = null;
  enemyHp = COMBAT.enemyHp;
  playerHp = COMBAT.playerHp;
  telegraphing = false;
  nextEnemyAt = now() + COMBAT.enemyAttackMs;
  clearCooldowns();
}

function attack(kind) {
  const spec = ATTACKS[kind];
  if (!game.state || phase !== 'ready') return;
  // A previous send could not start (another action was running, or it failed): tapping retries it.
  if (enemyHp === 0) { collect(); return; }
  if (spec.needsSword && !hasSword()) return;
  if (now() < readyAt[kind]) return;
  readyAt[kind] = now() + spec.cooldown;

  const damage = spec.min + Math.floor(Math.random() * (spec.max - spec.min + 1));
  enemyHp = Math.max(0, enemyHp - damage);

  $('weapon').src = SPRITES[spec.weapon];
  play($('weapon'), kind);
  play($('hero'), 'lunge');
  play($('foe'), kind === 'sword' ? 'slashed' : 'hit');
  if (kind === 'heavy') play($('arena'), 'quake');
  floatText(`-${damage}`, kind);
  sound(spec.sound);

  if (enemyHp === 0) {
    telegraphing = false;
    play($('foe'), 'die');
    sound('defeat');
    collect();
  }
  render();
}

// The warning shows first (shake, red tint, "!"), then the hit lands.
function enemyClock(t) {
  if (!telegraphing && t >= nextEnemyAt - COMBAT.telegraphMs) {
    telegraphing = true;
    play($('foe'), 'telegraph');
  }
  if (t < nextEnemyAt) return;
  telegraphing = false;
  nextEnemyAt = t + COMBAT.enemyAttackMs;
  playerHp = Math.max(0, playerHp - COMBAT.enemyDamage);
  play($('foe'), 'counter');
  play($('hero'), 'flinch');
  floatText(`-${COMBAT.enemyDamage}`, 'hurt', 'hero-layer');
  if (playerHp === 0) {
    phase = 'over';
    sound('faint');
  } else {
    sound('hurt');
  }
}

// The monster is down: pay out now, or wait for the server cooldown first.
function collect() {
  if (waitMs() > 0) {
    phase = 'looting';
    saveLoot(game.state.fightReadyAt);
  } else {
    send();
  }
}

// The one request. Setting the phase before awaiting is what blocks double sends.
async function send() {
  phase = 'sending';
  saveLoot(null);
  render();

  const before = game.state.gold;
  const error = await act('/api/fight', { goldEarned: game.shop.fightReward }, 'You beat the monster!');
  if (error === null) {
    // Another action was running, so nothing was sent.
    phase = 'ready';
    result = 'Busy, tap an attack to collect the reward.';
  } else if (error) {
    // Nothing was granted. The server message is shown as is; if the cooldown is still running, keep waiting.
    result = error;
    if (waitMs() > 0) {
      phase = 'looting';
      saveLoot(game.state.fightReadyAt);
    } else {
      phase = 'ready'; // the monster stays down; tapping an attack retries
    }
  } else {
    const granted = game.state.gold - before;
    startRound(); // a new monster appears, but the fight waits for "Fight again"
    phase = 'won';
    reward = granted;
    floatText(element('span', {}, '+', coins(granted)), 'reward');
    play($('foe'), 'spawn');
  }
  clearCooldowns(); // a retry must not wait for a cooldown
  render();
}

// Keeps a pending loot in line with the server: a reset cancels it, a moved cooldown is followed.
function syncLoot() {
  if (phase !== 'looting') return;
  if (game.state.fightReadyAt === null) {
    saveLoot(null);
    startRound();
  } else {
    saveLoot(game.state.fightReadyAt);
  }
}

function render() {
  $('hp-fill').style.width = `${(enemyHp / COMBAT.enemyHp) * 100}%`;
  $('hp-bar').setAttribute('aria-valuemax', String(COMBAT.enemyHp));
  $('hp-bar').setAttribute('aria-valuenow', String(enemyHp));
  $('hp-text').textContent = `Monster ${enemyHp}/${COMBAT.enemyHp}`;
  $('foe').classList.toggle('is-dead', enemyHp === 0);
  $('alert').hidden = !telegraphing;

  $('player-fill').style.width = `${(playerHp / COMBAT.playerHp) * 100}%`;
  $('player-bar').setAttribute('aria-valuemax', String(COMBAT.playerHp));
  $('player-bar').setAttribute('aria-valuenow', String(playerHp));
  $('player-text').textContent = `You ${playerHp}/${COMBAT.playerHp}`;
  $('hero').classList.toggle('is-down', phase === 'over');

  const showOverlay = phase === 'over' || phase === 'won';
  $('overlay').hidden = !showOverlay;
  $('overlay').classList.toggle('over', phase === 'over');
  if (phase === 'over') $('overlay-title').textContent = 'Game over';
  else if (phase === 'won') $('overlay-title').replaceChildren('Victory! +', coins(reward));
  $('overlay-button').textContent = phase === 'over' ? 'Try again' : 'Fight again';

  const t = now();
  for (const button of document.querySelectorAll('[data-attack]')) {
    const kind = button.dataset.attack;
    const spec = ATTACKS[kind];
    const locked = spec.needsSword && !hasSword();
    const remaining = Math.max(0, readyAt[kind] - t);
    const usable = phase === 'ready' && !locked;
    button.disabled = !usable || remaining > 0;
    button.classList.toggle('locked', locked);
    // The fill grows while the cooldown runs; a full button is ready.
    button.style.setProperty('--ready', usable ? String(1 - remaining / spec.cooldown) : '0');
    button.querySelector('small').textContent = locked
      ? 'Requires sword'
      : usable && remaining > 0 ? `${(remaining / 1000).toFixed(1)}s` : `${spec.min}-${spec.max}`;
  }

  let status = result;
  if (phase === 'sending') status = 'Defeated! Collecting the reward...';
  else if (phase === 'looting') {
    status = `${result ? `${result} ` : ''}Collecting loot in ${formatWait(Math.max(0, waitMs()))}...`;
  } else if (phase === 'over') status = 'The monster won this round.';
  else if (phase === 'won') status = 'A new monster appears. Ready?';
  else if (!status) status = enemyHp === COMBAT.enemyHp ? 'A monster appears! Pick an attack.' : 'Keep attacking!';
  $('fight-status').textContent = status;
  $('fight-status').classList.toggle('error', result !== '' && phase !== 'sending' && status.startsWith(result));
}

function onTick() {
  if (!game.state) return;
  syncLoot();
  if (phase === 'looting' && waitMs() <= -COMBAT.lootMarginMs) send();
  if (phase === 'ready' && enemyHp > 0) enemyClock(now());
  render();
}

// Starts the one interval. Calling it twice does nothing, so timers can never stack.
function start() {
  if (timer) return;
  // Coming back always starts clean: attacks ready, the enemy's rhythm restarted.
  telegraphing = false;
  nextEnemyAt = now() + COMBAT.enemyAttackMs;
  clearCooldowns();
  timer = setInterval(onTick, COMBAT.tickMs);
}

function stop() {
  clearInterval(timer);
  timer = 0;
  telegraphing = false;
  $('alert').hidden = true;
  $('damage-layer').replaceChildren();
  $('hero-layer').replaceChildren();
}

// Runs only while the dungeon is the current view and the tab is visible.
function updateTimers() {
  if (viewName === 'dungeon' && !document.hidden) start();
  else stop();
}

// Called after every load. It never calls the server.
export function renderDungeon() {
  if (!restored) {
    restored = true;
    // A reload during the loot countdown: the monster was already beaten, so it stays down until it pays.
    if (savedLoot() !== null && savedLoot() === game.state.fightReadyAt) {
      enemyHp = 0;
      phase = 'looting';
    } else {
      saveLoot(null);
    }
  }
  syncLoot();
  render();
}

export function initDungeon() {
  for (const button of document.querySelectorAll('[data-attack]')) {
    button.addEventListener('click', () => attack(button.dataset.attack));
  }
  $('overlay-button').addEventListener('click', () => {
    if (phase !== 'over' && phase !== 'won') return;
    startRound();
    render();
  });
  window.addEventListener('viewchange', (event) => {
    viewName = event.detail;
    updateTimers();
  });
  document.addEventListener('visibilitychange', updateTimers);
}
