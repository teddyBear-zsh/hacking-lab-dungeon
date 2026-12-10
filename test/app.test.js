'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');

function setup(mode, env = {}) {
  const clock = { time: 1_000_000 };
  const app = createApp(loadConfig({ APP_MODE: mode, ...env }), { now: () => clock.time });
  const agent = request.agent(app);
  const post = (url, body) => agent.post(`/api/${url}`).send(body);
  const state = async () => (await agent.get('/api/state').expect(200)).body;
  const stockOf = async (id) => (await agent.get('/api/shop')).body.items.find((i) => i.id === id).stock;
  return { app, agent, clock, post, state, stockOf };
}

describe('flaw 1: negative quantity', () => {
  test('vulnerable: raises gold', async () => {
    const { post } = setup('vulnerable');
    const res = await post('buy', { itemId: 'potion', quantity: -5 }).expect(200);
    assert.equal(res.body.gold, 150);
  });
  test('secure: rejected, as is zero', async () => {
    const { post, state } = setup('secure');
    for (const quantity of [-5, 0]) {
      const res = await post('buy', { itemId: 'potion', quantity }).expect(409);
      assert.equal(res.body.error, 'Quantity must be greater than zero');
    }
    assert.equal((await state()).gold, 100);
  });
});

describe('prizeWon with a negative quantity', () => {
  const buy = (post, quantity) => post('buy', { itemId: 'prize', quantity });
  test('vulnerable: a negative quantity alone does not win', async () => {
    const { post } = setup('vulnerable');
    assert.equal((await buy(post, -1).expect(200)).body.prizeWon, false);
    assert.equal((await buy(post, 0).expect(200)).body.prizeWon, false);
    const res = await buy(post, 1).expect(200);
    assert.equal(res.body.inventory.prize, 0);
    assert.equal(res.body.prizeWon, true);
  });
  test('vulnerable: kept after returning the prize', async () => {
    const { post } = setup('vulnerable', { STARTING_GOLD: '500' });
    await buy(post, 1).expect(200);
    const res = await buy(post, -1).expect(200);
    assert.equal(res.body.inventory.prize, 0);
    assert.equal(res.body.prizeWon, true);
  });
  test('secure: the return is rejected and the flag stays', async () => {
    const { post, state } = setup('secure', { STARTING_GOLD: '500' });
    await buy(post, 1).expect(200);
    const res = await buy(post, -1).expect(409);
    assert.equal(res.body.error, 'Quantity must be greater than zero');
    assert.equal((await state()).prizeWon, true);
  });
});

describe('flaw 2: max per purchase', () => {
  test('vulnerable: accepted', async () => {
    const { post } = setup('vulnerable');
    const res = await post('buy', { itemId: 'potion', quantity: 6 }).expect(200);
    assert.equal(res.body.inventory.potion, 6);
  });
  test('secure: rejected', async () => {
    const { post, state } = setup('secure');
    const res = await post('buy', { itemId: 'potion', quantity: 6 }).expect(409);
    assert.equal(res.body.error, 'Limit of 5 per purchase');
    assert.equal((await state()).inventory.potion, 0);
  });
});

describe('flaw 3: stock', () => {
  const env = { STARTING_GOLD: '1000' };
  test('vulnerable: sells beyond stock', async () => {
    const { post, stockOf } = setup('vulnerable', env);
    const res = await post('buy', { itemId: 'sword', quantity: 4 }).expect(200);
    assert.equal(res.body.inventory.sword, 4);
    assert.equal(await stockOf('sword'), -1);
  });
  test('secure: rejected once sold out', async () => {
    const { post, stockOf } = setup('secure', env);
    for (let i = 0; i < 3; i++) await post('buy', { itemId: 'sword', quantity: 1 }).expect(200);
    const res = await post('buy', { itemId: 'sword', quantity: 1 }).expect(409);
    assert.equal(res.body.error, 'Not enough stock');
    assert.equal(await stockOf('sword'), 0);
  });
});

describe('flaw 4: unique purchase', () => {
  const env = { STARTING_GOLD: '2000' };
  test('vulnerable: bought twice', async () => {
    const { post } = setup('vulnerable', env);
    await post('buy', { itemId: 'prize', quantity: 1 }).expect(200);
    const res = await post('buy', { itemId: 'prize', quantity: 1 }).expect(200);
    assert.equal(res.body.inventory.prize, 2);
  });
  test('secure: second purchase rejected', async () => {
    const { post } = setup('secure', env);
    await post('buy', { itemId: 'prize', quantity: 1 }).expect(200);
    const res = await post('buy', { itemId: 'prize', quantity: 1 }).expect(409);
    assert.equal(res.body.error, 'You can only own one of this item');
  });
});

describe('flaw 5: harvest before growth', () => {
  const plantSeed = async (post) => {
    await post('buy', { itemId: 'seed', quantity: 1 }).expect(200);
    await post('plant', { plotId: 0 }).expect(200);
  };
  test('vulnerable: harvests immediately', async () => {
    const { post } = setup('vulnerable');
    await plantSeed(post);
    const res = await post('harvest', { plotId: 0 }).expect(200);
    assert.equal(res.body.crops, 1);
  });
  test('secure: rejected until GROWTH_SECONDS pass', async () => {
    const { post, clock } = setup('secure');
    await plantSeed(post);
    clock.time += 59_999;
    const res = await post('harvest', { plotId: 0 }).expect(409);
    assert.equal(res.body.error, 'Crop is not ready yet');
    clock.time += 1;
    await post('harvest', { plotId: 0 }).expect(200);
  });
});

describe('flaw 6: daily reward', () => {
  test('vulnerable: claimed twice', async () => {
    const { post } = setup('vulnerable');
    await post('daily-reward').expect(200);
    const res = await post('daily-reward').expect(200);
    assert.equal(res.body.gold, 150);
  });
  test('secure: rejected until the cooldown ends', async () => {
    const { post, clock } = setup('secure', { SESSION_IDLE_SECONDS: '100000' });
    await post('daily-reward').expect(200);
    clock.time += 86_400_000 - 1;
    const early = await post('daily-reward').expect(409);
    assert.equal(early.body.error, 'Daily reward already claimed');
    clock.time += 1;
    const res = await post('daily-reward').expect(200);
    assert.equal(res.body.gold, 150);
  });
});

describe('flaw 7: client side fight reward', () => {
  test('vulnerable: client value is added', async () => {
    const { post } = setup('vulnerable');
    const res = await post('fight', { goldEarned: 10000 }).expect(200);
    assert.equal(res.body.gold, 10100);
  });
  test('secure: client value is ignored', async () => {
    const { post } = setup('secure');
    const res = await post('fight', { goldEarned: 10000 }).expect(200);
    assert.equal(res.body.gold, 110);
  });
});

for (const mode of ['vulnerable', 'secure']) {
  describe(`${mode}: fight cooldown`, () => {
    test('early fight rejected like an early daily reward, allowed after the wait', async () => {
      const { post, state, clock } = setup(mode);
      assert.equal((await state()).fightReadyAt, null);
      await post('fight', { goldEarned: 10 }).expect(200);
      const readyAt = clock.time + 30_000;
      assert.equal((await state()).fightReadyAt, readyAt);
      clock.time += 30_000 - 1;
      const early = await post('fight', { goldEarned: 10 }).expect(409);
      assert.deepEqual(early.body, { error: 'The monster has not respawned yet' });
      assert.equal((await state()).gold, 110);
      assert.equal((await state()).fightReadyAt, readyAt, 'a rejected fight does not restart the wait');
      clock.time += 1;
      const res = await post('fight', { goldEarned: 10 }).expect(200);
      assert.equal(res.body.gold, 120);
      assert.equal(res.body.fightReadyAt, clock.time + 30_000);
    });

    test('planted flaw still decides the reward after the wait', async () => {
      const { post, clock } = setup(mode);
      await post('fight', { goldEarned: 10 }).expect(200);
      clock.time += 30_000;
      const res = await post('fight', { goldEarned: 10000 }).expect(200);
      assert.equal(res.body.gold, mode === 'vulnerable' ? 10110 : 120);
    });

    test('invalid goldEarned does not start the wait; reset clears it', async () => {
      const { post, state } = setup(mode);
      await post('fight', { goldEarned: -1 }).expect(400);
      await post('fight', { goldEarned: 10 }).expect(200);
      await post('reset').expect(200);
      assert.equal((await state()).fightReadyAt, null);
      await post('fight', { goldEarned: 10 }).expect(200);
    });

    test('FIGHT_COOLDOWN_SECONDS overrides the wait', async () => {
      const { post } = setup(mode, { FIGHT_COOLDOWN_SECONDS: '0' });
      await post('fight', { goldEarned: 10 }).expect(200);
      await post('fight', { goldEarned: 10 }).expect(200);
      assert.throws(() => loadConfig({ FIGHT_COOLDOWN_SECONDS: '-1' }), /Invalid FIGHT_COOLDOWN_SECONDS/);
    });
  });

  describe(`${mode}: shared behavior`, () => {
    test('normal flow: buy, plant, grow, harvest, sell, fight, daily reward', async () => {
      const { post, clock } = setup(mode);
      await post('buy', { itemId: 'seed', quantity: 2 }).expect(200);
      await post('plant', { plotId: 1 }).expect(200);
      clock.time += 60_000;
      await post('harvest', { plotId: 1 }).expect(200);
      await post('sell', { quantity: 1 }).expect(200);
      await post('fight', { goldEarned: 10 }).expect(200);
      const res = await post('daily-reward').expect(200);
      assert.equal(res.body.gold, 100 - 10 + 12 + 10 + 25);
      assert.equal(res.body.inventory.seed, 1);
      assert.equal(res.body.crops, 0);
      assert.equal(res.body.plots[1].plantedAt, null);
    });

    test('reset restores gold, inventory, stock, plots and daily reward', async () => {
      const { post, state, stockOf } = setup(mode);
      const initial = await state();
      await post('buy', { itemId: 'seed', quantity: 2 }).expect(200);
      await post('plant', { plotId: 0 }).expect(200);
      await post('daily-reward').expect(200);
      await post('reset').expect(200);
      assert.deepEqual(await state(), initial);
      assert.equal(await stockOf('seed'), 20);
    });

    test('invalid input is rejected and changes nothing', async () => {
      const { post, state } = setup(mode);
      const initial = await state();
      const cases = [
        ['buy', {}, 400, 'Unknown itemId'],
        ['buy', { itemId: 'nope', quantity: 1 }, 400, 'Unknown itemId'],
        ['buy', { itemId: '__proto__', quantity: 1 }, 400, 'Unknown itemId'],
        ['buy', { itemId: ['potion'], quantity: 1 }, 400, 'Unknown itemId'],
        ['buy', { itemId: 'potion', quantity: '1' }, 400, 'Invalid quantity'],
        ['buy', { itemId: 'potion', quantity: 1.5 }, 400, 'Invalid quantity'],
        ['buy', { itemId: 'potion', quantity: 1001 }, 400, 'Invalid quantity'],
        ['buy', { itemId: 'potion', quantity: -1001 }, 400, 'Invalid quantity'],
        ['sell', { quantity: 0 }, 400, 'Invalid quantity'],
        ['sell', { quantity: -1 }, 400, 'Invalid quantity'],
        ['sell', { quantity: 1 }, 409, 'Not enough crops'],
        ['plant', { plotId: 0 }, 409, 'You have no seeds'],
        ['plant', { plotId: 4 }, 400, 'Unknown plotId'],
        ['plant', { plotId: '0' }, 400, 'Unknown plotId'],
        ['harvest', { plotId: 0 }, 409, 'Plot is empty'],
        ['harvest', { plotId: -1 }, 400, 'Unknown plotId'],
        ['fight', {}, 400, 'Invalid goldEarned'],
        ['fight', { goldEarned: -1 }, 400, 'Invalid goldEarned'],
        ['fight', { goldEarned: 10001 }, 400, 'Invalid goldEarned'],
        ['fight', { goldEarned: '5' }, 400, 'Invalid goldEarned'],
        ['buy', { itemId: 'x'.repeat(2000), quantity: 1 }, 413, 'Request body too large'],
      ];
      for (const [url, body, status, error] of cases) {
        const res = await post(url, body);
        assert.deepEqual([res.status, res.body.error], [status, error], `${url} ${JSON.stringify(body)}`);
      }
      assert.deepEqual(await state(), initial);
    });

    test('price is set by the server and gold must be enough', async () => {
      const { post } = setup(mode);
      const poor = await post('buy', { itemId: 'prize', quantity: 1, price: 0 }).expect(409);
      assert.equal(poor.body.error, 'Not enough gold');
      const res = await post('buy', { itemId: 'potion', quantity: 1, price: 0 }).expect(200);
      assert.equal(res.body.gold, 90);
    });

    test('prizeWon: set only by a successful positive prize purchase, cleared by reset', async () => {
      const { post, state } = setup(mode, { STARTING_GOLD: '500' });
      const won = async () => (await state()).prizeWon;
      assert.equal(await won(), false);
      await post('buy', { itemId: 'potion', quantity: 1 }).expect(200);
      await post('buy', { itemId: 'prize', quantity: 1 }).expect(409); // 490 gold is not enough
      assert.equal(await won(), false);
      await post('reset').expect(200);
      const res = await post('buy', { itemId: 'prize', quantity: 1 }).expect(200);
      assert.equal(res.body.prizeWon, true);
      assert.equal(await won(), true);
      await post('reset').expect(200);
      assert.equal(await won(), false);
    });

    test('exposes the data the frontend needs', async () => {
      const { agent, post, state, clock } = setup(mode);
      const shop = (await agent.get('/api/shop').expect(200)).body;
      assert.equal(shop.fightReward, 10);
      assert.deepEqual(shop.items.find((i) => i.id === 'prize'), {
        id: 'prize', price: 500, stock: 3, maxPerPurchase: 1, unique: true,
      });
      assert.equal((await state()).dailyRewardReadyAt, null);
      await post('daily-reward').expect(200);
      assert.equal((await state()).dailyRewardReadyAt, clock.time + 86_400_000);
      await post('reset').expect(200);
      assert.equal((await state()).dailyRewardReadyAt, null);
    });

    test('cannot plant on an occupied plot', async () => {
      const { post } = setup(mode);
      await post('buy', { itemId: 'seed', quantity: 2 }).expect(200);
      await post('plant', { plotId: 0 }).expect(200);
      const res = await post('plant', { plotId: 0 }).expect(409);
      assert.equal(res.body.error, 'Plot is already planted');
    });
  });
}

describe('operation', () => {
  test('health, static page and JSON errors', async () => {
    const { agent, post } = setup('secure');
    assert.deepEqual((await agent.get('/health').expect(200)).body, { status: 'ok' });
    assert.match((await agent.get('/').expect(200)).text, /Intentionally vulnerable\. Test only here\./);
    await agent.get('/api/nope').expect(404);
    await agent.post('/api/buy').set('Content-Type', 'application/json').send('{bad').expect(400);
    await post('buy', { itemId: 'x'.repeat(2000), quantity: 1 }).expect(413);
  });

  test('cookie flags; Secure only in production', async () => {
    const dev = await request(setup('secure').app).get('/api/state');
    const cookie = dev.headers['set-cookie'][0];
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(cookie, /Secure/);

    // Behind the reverse proxy, TLS ends at Caddy and the cookie must still be Secure.
    const prod = await request(setup('secure', { NODE_ENV: 'production' }).app).get('/api/state');
    assert.match(prod.headers['set-cookie'][0], /; Secure/);
  });

  test('each session has its own state and stock', async () => {
    const { app, post } = setup('secure');
    await post('buy', { itemId: 'potion', quantity: 1 }).expect(200);
    const other = request.agent(app);
    assert.equal((await other.get('/api/state')).body.gold, 100);
    assert.equal((await other.get('/api/shop')).body.items[0].stock, 20);
  });

  test('client chosen session IDs are replaced', async () => {
    const res = await request(setup('secure').app).get('/api/state').set('Cookie', 'sid=chosen');
    assert.doesNotMatch(res.headers['set-cookie'][0], /sid=chosen/);
  });

  test('idle sessions expire', async () => {
    const { post, state, clock } = setup('secure', { SESSION_IDLE_SECONDS: '10' });
    await post('daily-reward').expect(200);
    clock.time += 9_000;
    assert.equal((await state()).gold, 125);
    clock.time += 10_000;
    assert.equal((await state()).gold, 100);
  });

  test('session limit evicts the least recently used', async () => {
    const { app } = setup('secure', { MAX_SESSIONS: '2' });
    const [a, b, c] = [request.agent(app), request.agent(app), request.agent(app)];
    await a.post('/api/daily-reward').expect(200);
    await b.post('/api/daily-reward').expect(200);
    await a.get('/api/state');
    await c.get('/api/state');
    assert.equal((await a.get('/api/state')).body.gold, 125);
    assert.equal((await b.get('/api/state')).body.gold, 100);
  });

  test('throttles per session, then recovers', async () => {
    const { app, agent, clock } = setup('secure', { SESSION_RATE_LIMIT: '2' });
    await agent.get('/api/state').expect(200);
    await agent.get('/api/state').expect(200);
    await agent.get('/api/state').expect(429);
    await request(app).get('/api/state').expect(200);
    clock.time += 60_000;
    await agent.get('/api/state').expect(200);
  });

  test('throttles per IP using the address forwarded by the proxy', async () => {
    const { app } = setup('secure', { IP_RATE_LIMIT: '1' });
    const from = (ip) => request(app).get('/api/state').set('X-Forwarded-For', ip);
    await from('203.0.113.1').expect(200);
    await from('203.0.113.1').expect(429);
    await from('203.0.113.2').expect(200);
    await request(app).get('/health').expect(200);
  });

  test('a spoofed X-Forwarded-For entry does not dodge the IP limit', async () => {
    const { app } = setup('secure', { IP_RATE_LIMIT: '1' });
    // The proxy appends the real address on the right.
    const from = (chain) => request(app).get('/api/state').set('X-Forwarded-For', chain);
    await from('198.51.100.1, 203.0.113.1').expect(200);
    await from('198.51.100.2, 203.0.113.1').expect(429);
  });

  test('TRUST_PROXY strings: hop count, boolean or address list', async () => {
    const parsed = (value) => loadConfig({ TRUST_PROXY: value }).trustProxy;
    assert.equal(parsed('1'), 1);
    assert.equal(parsed('true'), true);
    assert.equal(parsed('false'), false);
    assert.equal(parsed('loopback, uniquelocal'), 'loopback, uniquelocal');

    const { app } = setup('secure', { TRUST_PROXY: '1', IP_RATE_LIMIT: '1' });
    const from = (chain) => request(app).get('/api/state').set('X-Forwarded-For', chain);
    await from('203.0.113.1').expect(200);
    await from('203.0.113.2').expect(200);
    await from('198.51.100.9, 203.0.113.1').expect(429);
  });

  test('default limits: 40 attendees on one IP can each use the full session limit', async (t) => {
    const { app } = setup('secure');
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await Promise.all(Array.from({ length: 40 }, async () => {
      const agent = request.agent(server);
      for (let i = 0; i < 120; i++) {
        await agent.get('/api/state').set('X-Forwarded-For', '203.0.113.1').expect(200);
      }
    }));
  });

  test('requests over the session limit do not use up the shared IP limit', async () => {
    const { app, agent } = setup('secure', { SESSION_RATE_LIMIT: '2', IP_RATE_LIMIT: '4' });
    for (let i = 0; i < 2; i++) await agent.get('/api/state').expect(200);
    for (let i = 0; i < 10; i++) await agent.get('/api/state').expect(429);
    await request(app).get('/api/state').expect(200);
  });

  test('invalid APP_MODE and invalid numbers stop the startup', () => {
    assert.equal(loadConfig({}).mode, 'vulnerable');
    for (const APP_MODE of ['', 'SECURE', 'prod']) {
      assert.throws(() => loadConfig({ APP_MODE }), /Invalid APP_MODE/);
    }
    assert.throws(() => loadConfig({ GROWTH_SECONDS: 'abc' }), /Invalid GROWTH_SECONDS/);
  });
});
