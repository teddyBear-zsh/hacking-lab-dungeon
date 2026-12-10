'use strict';

const MODES = ['vulnerable', 'secure'];

function loadConfig(env = process.env) {
  const mode = env.APP_MODE ?? 'vulnerable';
  if (!MODES.includes(mode)) {
    throw new Error(`Invalid APP_MODE "${mode}". Use "vulnerable" or "secure".`);
  }

  const int = (name, fallback, min = 0) => {
    if (env[name] === undefined) return fallback;
    const value = Number(env[name]);
    if (env[name].trim() === '' || !Number.isSafeInteger(value) || value < min) {
      throw new Error(`Invalid ${name} "${env[name]}". Expected an integer >= ${min}.`);
    }
    return value;
  };

  const item = (id, price, stock, maxPerPurchase, unique = false) => {
    const prefix = id.toUpperCase();
    return {
      price: int(`${prefix}_PRICE`, price),
      stock: int(`${prefix}_STOCK`, stock),
      maxPerPurchase: int(`${prefix}_MAX_PER_PURCHASE`, maxPerPurchase, 1),
      unique,
    };
  };

  // Express reads the string "1" as an IP address, so convert hop counts and booleans.
  const trustProxy = (value = 'loopback') => {
    if (/^\d+$/.test(value)) return Number(value);
    if (value === 'true' || value === 'false') return value === 'true';
    return value;
  };

  return {
    mode,
    production: env.NODE_ENV === 'production',
    port: int('PORT', 3000),
    host: env.HOST ?? '127.0.0.1',
    trustProxy: trustProxy(env.TRUST_PROXY),

    startingGold: int('STARTING_GOLD', 100),
    items: {
      potion: item('potion', 10, 20, 5),
      seed: item('seed', 5, 20, 5),
      sword: item('sword', 50, 3, 1),
      prize: item('prize', 500, 3, 1, true),
    },
    cropSellPrice: int('CROP_SELL_PRICE', 12),
    fightReward: int('FIGHT_REWARD', 10),
    dailyReward: int('DAILY_REWARD', 25),
    plotCount: int('PLOT_COUNT', 4, 1),
    growthSeconds: int('GROWTH_SECONDS', 60),
    dailyRewardCooldownSeconds: int('DAILY_REWARD_COOLDOWN_SECONDS', 86400),
    fightCooldownSeconds: int('FIGHT_COOLDOWN_SECONDS', 30),

    maxSessions: int('MAX_SESSIONS', 5000, 1),
    sessionIdleSeconds: int('SESSION_IDLE_SECONDS', 14400, 1),
    // Requests per minute.
    sessionRateLimit: int('SESSION_RATE_LIMIT', 120, 1),
    // Very loose on purpose: all attendees share one wifi IP.
    ipRateLimit: int('IP_RATE_LIMIT', 6000, 1),
  };
}

module.exports = { loadConfig };
