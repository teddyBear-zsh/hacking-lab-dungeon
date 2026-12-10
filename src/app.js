'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');

const RULES = {
  vulnerable: require('./rules/vulnerable'),
  secure: require('./rules/secure'),
};

const WINDOW_MS = 60_000;
const MAX_QUANTITY = 1000;
const MAX_GOLD_EARNED = 10000;

class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Validations shared by BOTH modes live here; mode specific ones live in ./rules.
function ensure(condition, message, status = 400) {
  if (!condition) throw new GameError(status, message);
}

function allow(ruleError) {
  ensure(ruleError === null, ruleError, 409);
}

function newPlayer(config) {
  const ids = Object.keys(config.items);
  return {
    gold: config.startingGold,
    inventory: Object.fromEntries(ids.map((id) => [id, 0])),
    stock: Object.fromEntries(ids.map((id) => [id, config.items[id].stock])),
    crops: 0,
    plots: Array(config.plotCount).fill(null),
    lastClaimedAt: null,
    lastFoughtAt: null,
    // Sticky: inventory alone can be brought back to 0 with a negative quantity.
    prizeWon: false,
  };
}

function stateView(player, config, now) {
  return {
    gold: player.gold,
    inventory: player.inventory,
    crops: player.crops,
    plots: player.plots.map((plot, plotId) => ({
      plotId,
      plantedAt: plot?.plantedAt ?? null,
      readyAt: plot ? plot.plantedAt + config.growthSeconds * 1000 : null,
    })),
    lastClaimedAt: player.lastClaimedAt,
    // Informational only; whether it is enforced depends on ./rules.
    dailyRewardReadyAt:
      player.lastClaimedAt === null ? null : player.lastClaimedAt + config.dailyRewardCooldownSeconds * 1000,
    // Enforced in both modes, so the client can show a countdown that survives a reload.
    fightReadyAt: player.lastFoughtAt === null ? null : player.lastFoughtAt + config.fightCooldownSeconds * 1000,
    prizeWon: player.prizeWon,
    serverTime: now,
  };
}

function shopView(player, config) {
  return {
    items: Object.entries(config.items).map(([id, item]) => ({ id, ...item, stock: player.stock[id] })),
    cropSellPrice: config.cropSellPrice,
    fightReward: config.fightReward,
  };
}

function createApp(config, { now = Date.now } = {}) {
  const rules = RULES[config.mode];
  // Insertion order = least recently used first.
  const sessions = new Map();
  const ipHits = new Map();
  let ipWindow = 0;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const api = express.Router();

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const window = Math.floor(now() / WINDOW_MS);
    if (window !== ipWindow) {
      ipWindow = window;
      ipHits.clear();
    }
    const hits = (ipHits.get(req.ip) ?? 0) + 1;
    ipHits.set(req.ip, hits);
    ensure(hits <= config.ipRateLimit, 'Too many requests, slow down', 429);
    next();
  });

  api.use((req, res, next) => {
    const time = now();
    const idleMs = config.sessionIdleSeconds * 1000;
    let id = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    let session = sessions.get(id);

    if (session && time - session.lastSeen < idleMs) {
      sessions.delete(id);
    } else {
      sessions.delete(id);
      // Drop expired sessions, and the least recently used one if full.
      for (const [oldId, old] of sessions) {
        if (time - old.lastSeen < idleMs && sessions.size < config.maxSessions) break;
        sessions.delete(oldId);
      }
      // The server always picks the ID, never the client.
      id = crypto.randomBytes(24).toString('base64url');
      session = { player: newPlayer(config), window: 0, hits: 0 };
      res.cookie('sid', id, { httpOnly: true, sameSite: 'lax', secure: config.production });
    }
    session.lastSeen = time;
    sessions.set(id, session);

    const window = Math.floor(time / WINDOW_MS);
    if (window !== session.window) {
      session.window = window;
      session.hits = 0;
    }
    session.hits += 1;
    if (session.hits > config.sessionRateLimit) {
      // Do not let one throttled attendee use up the shared IP budget.
      ipHits.set(req.ip, ipHits.get(req.ip) - 1);
      throw new GameError(429, 'Too many requests, slow down');
    }

    req.session = session;
    next();
  });

  api.use(express.json({ limit: '1kb' }));

  const reply = (req, res) => res.json(stateView(req.session.player, config, now()));
  const body = (req) => req.body ?? {};

  const findPlot = (req) => {
    const { plotId } = body(req);
    ensure(Number.isInteger(plotId) && plotId >= 0 && plotId < config.plotCount, 'Unknown plotId');
    return plotId;
  };

  api.get('/state', reply);
  api.get('/shop', (req, res) => res.json(shopView(req.session.player, config)));

  api.post('/reset', (req, res) => {
    req.session.player = newPlayer(config);
    reply(req, res);
  });

  api.post('/buy', (req, res) => {
    const { player } = req.session;
    const { itemId, quantity } = body(req);
    ensure(typeof itemId === 'string' && Object.hasOwn(config.items, itemId), 'Unknown itemId');
    ensure(Number.isInteger(quantity) && Math.abs(quantity) <= MAX_QUANTITY, 'Invalid quantity');
    const item = config.items[itemId];
    allow(rules.checkBuy(player, itemId, item, quantity));
    const cost = item.price * quantity;
    ensure(cost <= player.gold, 'Not enough gold', 409);

    player.gold -= cost;
    player.inventory[itemId] += quantity;
    player.stock[itemId] -= quantity;
    if (itemId === 'prize' && quantity > 0) player.prizeWon = true;
    reply(req, res);
  });

  api.post('/sell', (req, res) => {
    const { player } = req.session;
    const { quantity } = body(req);
    ensure(Number.isInteger(quantity) && quantity > 0 && quantity <= MAX_QUANTITY, 'Invalid quantity');
    ensure(quantity <= player.crops, 'Not enough crops', 409);

    player.crops -= quantity;
    player.gold += quantity * config.cropSellPrice;
    reply(req, res);
  });

  api.post('/plant', (req, res) => {
    const { player } = req.session;
    const plotId = findPlot(req);
    ensure(player.plots[plotId] === null, 'Plot is already planted', 409);
    ensure(player.inventory.seed > 0, 'You have no seeds', 409);

    player.inventory.seed -= 1;
    player.plots[plotId] = { plantedAt: now() };
    reply(req, res);
  });

  api.post('/harvest', (req, res) => {
    const { player } = req.session;
    const plotId = findPlot(req);
    const plot = player.plots[plotId];
    ensure(plot !== null, 'Plot is empty', 409);
    allow(rules.checkHarvest(plot, now(), config));

    player.plots[plotId] = null;
    player.crops += 1;
    reply(req, res);
  });

  api.post('/fight', (req, res) => {
    const { player } = req.session;
    const { goldEarned } = body(req);
    const time = now();
    ensure(Number.isInteger(goldEarned) && goldEarned >= 0 && goldEarned <= MAX_GOLD_EARNED, 'Invalid goldEarned');
    // Shared by both modes: this is a bug fix, not one of the planted flaws.
    ensure(
      player.lastFoughtAt === null || time - player.lastFoughtAt >= config.fightCooldownSeconds * 1000,
      'The monster has not respawned yet',
      409,
    );

    player.lastFoughtAt = time;
    player.gold += rules.fightGold(goldEarned, config);
    reply(req, res);
  });

  api.post('/daily-reward', (req, res) => {
    const { player } = req.session;
    const time = now();
    allow(rules.checkDailyReward(player, time, config));

    player.lastClaimedAt = time;
    player.gold += config.dailyReward;
    reply(req, res);
  });

  app.use('/api', api);

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));

  app.use((err, req, res, next) => {
    const status = err.status ?? 500;
    let message = err.message;
    if (err.type === 'entity.too.large') message = 'Request body too large';
    else if (err.type === 'entity.parse.failed') message = 'Invalid JSON';
    else if (!(err instanceof GameError)) message = status < 500 ? 'Bad request' : 'Internal error';
    if (status >= 500) console.error(err);
    res.status(status).json({ error: message });
  });

  return app;
}

module.exports = { createApp };
