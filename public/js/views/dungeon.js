'use strict';

// Dungeon view: a real-time RPG fight that lives only in the browser.
// Attacks and enemy hits send nothing. Exactly one POST /api/fight (same body as always) is sent when the
// monster's HP reaches 0. One interval drives the cooldowns and the enemy, and it runs only while this view
// is shown, so leaving the dungeon stops everything and coming back never stacks timers.

import { $, element, coins, formatWait, play } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act, serverNow } from '../game.js';
import { sound } from '../sound.js';

const ENEMY_HP = 100;
const PLAYER_HP = 60;
const TICK_MS = 100;
const ENEMY_ATTACK_MS = 2500;
const TELEGRAPH_MS = 900; // the warning lasts this long before each enemy hit
const ENEMY_DAMAGE = 15;
const FAINT_MS = 1800;

const ATTACKS = {
  slash: { min: 9, max: 11, cooldown: 1000, weapon: 'dagger', sound: 'slash' },
  heavy: { min: 24, max: 28, cooldown: 4000, weapon: 'hammer', sound: 'smash' },
  sword: { min: 40, max: 46, cooldown: 2000, weapon: 'sword', sound: 'sword', needsSword: true },
};

let enemyHp = ENEMY_HP;
let playerHp = PLAYER_HP;
// 'ready': fighting. 'sending': the one POST is in flight. 'resting': waiting for the server cooldown.
// 'fainted': the player lost all HP and the fight is about to reset.
let phase = 'ready';
let result = ''; // victory or server error text, kept until the next monster appears
let resultIsError = false;
let reward = null; // gold granted by the last victory, shown as a coin amount
let faintedUntil = 0;
let nextEnemyAt = 0;
let telegraphing = false;
const readyAt = { slash: 0, heavy: 0, sword: 0 }; // when each attack can be used again
let timer = 0; // the single interval, 0 while stopped
let viewName = '';

const now = () => performance.now();
// Zero, negative or missing counts as "not owned" (the console exploits can make it negative).
const hasSword = () => (game.state?.inventory?.sword ?? 0) > 0;
const waitMs = () => (game.state.fightReadyAt === null ? 0 : game.state.fightReadyAt - serverNow());

function floatText(content, kind, layer = 'damage-layer') {
  const number = element('span', { className: `float ${kind}` }, content);
  $(layer).append(number);
  // A timer, not animationend: with reduced motion there is no animation to end.
  setTimeout(() => number.remove(), 1000);
}

function clearCooldowns() {
  for (const kind of Object.keys(readyAt)) readyAt[kind] = 0;
}

function resetFight() {
  enemyHp = ENEMY_HP;
  playerHp = PLAYER_HP;
  telegraphing = false;
  nextEnemyAt = now() + ENEMY_ATTACK_MS;
  clearCooldowns();
}

function attack(kind) {
  const spec = ATTACKS[kind];
  if (!game.state || phase !== 'ready') return;
  // A previous send could not start (another action was running, or it failed): tapping retries it.
  if (enemyHp === 0) { defeat(); return; }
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

  if (enemyHp === 0) defeat();
  render();
}

// The warning shows first (shake, red tint, "!"), then the hit lands.
function enemyClock(t) {
  if (!telegraphing && t >= nextEnemyAt - TELEGRAPH_MS) {
    telegraphing = true;
    play($('foe'), 'telegraph');
  }
  if (t < nextEnemyAt) return;
  telegraphing = false;
  nextEnemyAt = t + ENEMY_ATTACK_MS;
  playerHp = Math.max(0, playerHp - ENEMY_DAMAGE);
  play($('foe'), 'counter');
  play($('hero'), 'flinch');
  floatText(`-${ENEMY_DAMAGE}`, 'hurt', 'hero-layer');
  if (playerHp === 0) {
    phase = 'fainted';
    faintedUntil = t + FAINT_MS;
    sound('faint');
  } else {
    sound('hurt');
  }
}

async function defeat() {
  phase = 'sending';
  telegraphing = false;
  play($('foe'), 'die');
  sound('defeat');
  render();

  const before = game.state.gold;
  const error = await act('/api/fight', { goldEarned: game.shop.fightReward }, 'You beat the monster!');
  if (error === null) {
    // Another action was running, so nothing was sent.
    phase = 'ready';
    result = 'Busy, tap an attack to collect the reward.';
    resultIsError = true;
  } else if (error) {
    // Nothing was granted. The server message is shown as is; sync() decides if the monster must rest.
    phase = 'ready';
    result = error;
    resultIsError = true;
  } else {
    phase = 'resting';
    const granted = game.state.gold - before;
    result = 'Victory!';
    reward = granted;
    resultIsError = false;
    floatText(element('span', {}, '+', coins(granted)), 'reward');
  }
  clearCooldowns(); // a retry must not wait for a cooldown
  sync();
  render();
}

// Follows the server cooldown (fightReadyAt), so a reload in the middle keeps the wait.
function sync() {
  if (phase === 'sending') return;
  if (waitMs() > 0) {
    phase = 'resting';
  } else if (phase === 'resting') {
    phase = 'ready';
    result = '';
    reward = null;
    resetFight();
    play($('foe'), 'spawn');
  }
}

function render() {
  const shownHp = phase === 'resting' ? 0 : enemyHp;
  $('hp-fill').style.width = `${(shownHp / ENEMY_HP) * 100}%`;
  $('hp-bar').setAttribute('aria-valuemax', String(ENEMY_HP));
  $('hp-bar').setAttribute('aria-valuenow', String(shownHp));
  $('hp-text').textContent = phase === 'resting' ? `Next monster in ${formatWait(waitMs())}` : `Monster ${shownHp}/${ENEMY_HP}`;
  $('foe').classList.toggle('is-dead', shownHp === 0);
  $('alert').hidden = !telegraphing;

  $('player-fill').style.width = `${(playerHp / PLAYER_HP) * 100}%`;
  $('player-bar').setAttribute('aria-valuemax', String(PLAYER_HP));
  $('player-bar').setAttribute('aria-valuenow', String(playerHp));
  $('player-text').textContent = `You ${playerHp}/${PLAYER_HP}`;
  $('hero').classList.toggle('is-down', phase === 'fainted');
  $('faint-banner').hidden = phase !== 'fainted';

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
  else if (phase === 'fainted') status = 'You fainted. Back to full health...';
  else if (!status) status = enemyHp === ENEMY_HP ? 'A monster appears! Pick an attack.' : 'Keep attacking!';
  if (reward !== null && phase !== 'sending' && status === result) {
    $('fight-status').replaceChildren(`${result} +`, coins(reward));
  } else {
    $('fight-status').textContent = status;
  }
  $('fight-status').classList.toggle('error', phase !== 'sending' && resultIsError && status === result);
}

function onTick() {
  if (!game.state) return;
  sync();
  const t = now();
  if (phase === 'fainted' && t >= faintedUntil) {
    phase = 'ready';
    resetFight();
  }
  if (phase === 'ready' && enemyHp > 0) enemyClock(t);
  render();
}

// Starts the one interval. Calling it twice does nothing, so timers can never stack.
function start() {
  if (timer) return;
  // Coming back always starts clean: attacks ready, the enemy's rhythm restarted.
  telegraphing = false;
  nextEnemyAt = now() + ENEMY_ATTACK_MS;
  clearCooldowns();
  timer = setInterval(onTick, TICK_MS);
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
  sync();
  render();
}

export function initDungeon() {
  for (const button of document.querySelectorAll('[data-attack]')) {
    button.addEventListener('click', () => attack(button.dataset.attack));
  }
  window.addEventListener('viewchange', (event) => {
    viewName = event.detail;
    updateTimers();
  });
  document.addEventListener('visibilitychange', updateTimers);
}
