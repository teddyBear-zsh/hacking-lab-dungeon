'use strict';

// Dungeon view: an RPG fight that lives only in the browser.
// Attacks send nothing. Exactly one POST /api/fight (same body as always) is sent when the monster's HP reaches 0.
// There is no player HP: the monster's counterattack is only an animation.

import { $, element, coins, compact, formatWait, play } from '../util.js';
import { SPRITES } from '../sprites.js';
import { game, act, serverNow } from '../game.js';
import { sound } from '../sound.js';

const MAX_HP = 100;
const SWORD_BONUS = 10;
// About 3 to 4 taps per monster, 3 with a sword.
const ATTACKS = {
  slash: { min: 24, max: 30, weapon: 'dagger' },
  smash: { min: 30, max: 36, weapon: 'hammer' },
  magic: { min: 20, max: 32, weapon: 'staff' },
};

let hp = MAX_HP;
// 'ready': fighting. 'sending': the one POST is in flight. 'resting': waiting for the server cooldown.
let phase = 'ready';
let result = ''; // victory or server error text, kept until the next monster appears
let resultIsError = false;
let reward = null; // gold granted by the last victory, shown as a coin amount
let counterTimer = 0;

const hasSword = () => game.state.inventory.sword > 0;
const bonus = () => (hasSword() ? SWORD_BONUS : 0);
const waitMs = () => (game.state.fightReadyAt === null ? 0 : game.state.fightReadyAt - serverNow());

function floatText(text, kind) {
  const number = element('span', { className: `float ${kind}` }, text);
  $('damage-layer').append(number);
  // A timer, not animationend: with reduced motion there is no animation to end.
  setTimeout(() => number.remove(), 1000);
}

function counterattack() {
  if (phase !== 'ready' || hp === 0) return;
  play($('foe'), 'counter');
  play($('hero'), 'flinch');
}

function attack(kind) {
  if (phase !== 'ready' || !game.state) return;
  // A previous send could not start (another action was running, or it failed): tapping retries it.
  if (hp === 0) { defeat(); return; }

  const { min, max, weapon } = ATTACKS[kind];
  const damage = min + Math.floor(Math.random() * (max - min + 1)) + bonus();
  hp = Math.max(0, hp - damage);

  $('weapon').src = SPRITES[kind === 'slash' && hasSword() ? 'sword' : weapon];
  play($('weapon'), kind);
  play($('hero'), kind === 'magic' ? 'cast' : 'lunge');
  play($('foe'), kind === 'magic' ? 'zap' : 'hit');
  if (kind === 'magic') play($('orb'), 'fly');
  if (kind === 'smash') play($('arena'), 'quake');
  floatText(`-${damage}`, kind);
  sound(kind);

  clearTimeout(counterTimer);
  if (hp === 0) defeat();
  else counterTimer = setTimeout(counterattack, 700);
  renderFight();
}

async function defeat() {
  phase = 'sending';
  clearTimeout(counterTimer);
  play($('foe'), 'die');
  sound('defeat');
  renderFight();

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
  sync();
  renderFight();
}

// Follows the server cooldown (fightReadyAt), so a reload in the middle keeps the wait.
function sync() {
  if (phase === 'sending') return;
  if (waitMs() > 0) {
    phase = 'resting';
  } else if (phase === 'resting') {
    phase = 'ready';
    hp = MAX_HP;
    result = '';
    reward = null;
    play($('foe'), 'spawn');
  }
}

function renderFight() {
  const shownHp = phase === 'resting' ? 0 : hp;
  $('hp-fill').style.width = `${(shownHp / MAX_HP) * 100}%`;
  $('hp-bar').setAttribute('aria-valuemax', String(MAX_HP));
  $('hp-bar').setAttribute('aria-valuenow', String(shownHp));
  $('hp-text').textContent = phase === 'resting'
    ? `Next monster in ${formatWait(waitMs())}`
    : `HP ${shownHp}/${MAX_HP}`;
  $('foe').classList.toggle('is-dead', shownHp === 0);

  for (const button of document.querySelectorAll('[data-attack]')) button.disabled = phase !== 'ready';

  let status = result;
  if (phase === 'sending') status = 'Defeated! Collecting the reward...';
  else if (!status) status = hp === MAX_HP ? 'A monster appears! Pick an attack.' : 'Keep attacking!';
  if (reward !== null && phase !== 'sending' && status === result) $('fight-status').replaceChildren(`${result} +`, coins(reward));
  else $('fight-status').textContent = status;
  $('fight-status').classList.toggle('error', phase !== 'sending' && resultIsError && status === result);
}

// Called after every load and every second. It never calls the server.
export function renderDungeonTimers() {
  if (!game.state) return;
  sync();
  renderFight();
}

export function renderDungeon() {
  $('slash-icon').src = SPRITES[hasSword() ? 'sword' : 'dagger'];
  for (const [kind, { min, max }] of Object.entries(ATTACKS)) {
    document.querySelector(`[data-damage="${kind}"]`).textContent = `${min + bonus()}-${max + bonus()}`;
  }
  $('sword-hint').textContent = hasSword()
    ? `Sword equipped: +${SWORD_BONUS} damage on every attack.`
    : 'Tip: a sword from the shop hits harder.';
  renderDungeonTimers();
}

export function initDungeon() {
  for (const button of document.querySelectorAll('[data-attack]')) {
    button.addEventListener('click', () => attack(button.dataset.attack));
  }
}
