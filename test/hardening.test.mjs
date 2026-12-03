// Regression tests for problems found in review before the first release.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, createRateLimiter } from '../src/http.mjs';
import { normalizeEdition } from '../src/journal/edition.mjs';
import { addDays } from '../src/time.mjs';
import {
  client,
  fakeAnthropic,
  sampleDraft,
  scratchDatabase,
  skipWithoutDatabase,
  startApp,
} from './helpers.mjs';

const request = (headers, remoteAddress = '10.0.0.1') => ({ headers, socket: { remoteAddress } });

test('visitor addresses come only from real IPs, with IPv6 grouped by network', () => {
  assert.equal(clientIp(request({ 'x-real-ip': '203.0.113.9' }), true), '203.0.113.9');
  assert.equal(
    clientIp(request({ 'x-real-ip': '203.0.113.9' }), false),
    '10.0.0.1',
    'headers ignored when not behind the proxy',
  );
  assert.equal(
    clientIp(request({ 'x-real-ip': 'x'.repeat(5000) }), true),
    '10.0.0.1',
    'junk is not used as a key',
  );
  assert.equal(
    clientIp(request({ 'x-forwarded-for': '1.1.1.1, 198.51.100.7' }), true),
    '198.51.100.7',
  );
  assert.equal(clientIp(request({}, '::ffff:192.0.2.4'), false), '192.0.2.4');
  const one = clientIp(request({ 'x-real-ip': '2001:db8:12:34:aaaa:bbbb:cccc:dddd' }), true);
  const two = clientIp(request({ 'x-real-ip': '2001:0db8:0012:0034::1' }), true);
  assert.equal(one, '2001:db8:12:34::/64');
  assert.equal(one, two, 'addresses in one /64 share a limit');
});

test('the rate limiter counts failures separately and cannot grow without bound', () => {
  let clock = 0;
  const limiter = createRateLimiter({ now: () => clock });
  for (let count = 0; count < 3; count += 1) limiter.take('a', 3, 1000);
  assert.throws(() => limiter.take('a', 3, 1000), { status: 429 });
  clock = 1001;
  limiter.take('a', 3, 1000);

  limiter.check('fail', 2);
  limiter.fail('fail', 1000);
  limiter.check('fail', 2);
  limiter.fail('fail', 1000);
  assert.throws(() => limiter.check('fail', 2), { status: 429 });
  limiter.clear('fail');
  limiter.check('fail', 2);

  for (let count = 0; count < 60_000; count += 1) limiter.fail('made-up-' + count, 3600_000);
  // The oldest keys were forgotten to make room, so this is counted from zero again.
  limiter.check('made-up-0', 1);
  assert.throws(() => limiter.check('made-up-59999', 1), { status: 429 });
  limiter.stop();
});

test('an emoji cut in half by a length limit does not reach the database', () => {
  const draft = sampleDraft('2026-12-03', addDays);
  draft.headline = 'x'.repeat(119) + '🌵';
  const edition = normalizeEdition(draft, '2026-12-03');
  assert.equal(edition.headline.isWellFormed(), true);
  assert.equal(edition.headline.length, 120);
});

test('long or slash-filled addresses are answered quickly', async () => {
  const { base, close } = await startApp();
  try {
    assert.equal((await fetch(base + '/a' + '/'.repeat(1900) + 'x')).status, 404);
    assert.equal((await fetch(base + '/lofts///')).status, 200);
    assert.equal((await fetch(base + '/a' + '/'.repeat(4000))).status, 414);
  } finally {
    await close();
  }
});

test('account and lounge hardening', { skip: skipWithoutDatabase }, async (t) => {
  const scratch = await scratchDatabase();
  const anthropic = fakeAnthropic({});
  const options = {
    db: scratch.db,
    anthropic,
    config: { trustProxy: true, conciergeDailyLimit: 2 },
  };
  const { base, close } = await startApp(options);
  t.after(async () => {
    await close();
    await scratch.drop();
  });
  const from = (ip) => ({ 'X-Real-IP': ip });
  const owner = client(base);
  const details = {
    signupCode: 'SUNNY-LOFT',
    name: 'Priya Raman',
    email: 'priya@example.com',
    password: 'correct horse',
  };
  const admin = { Authorization: 'Bearer test-admin-token' };

  await t.test('guests cannot take a name that reads as the hosts', async () => {
    for (const name of ['Zephyr Hosts', 'Admin', 'the host']) {
      const refused = await owner('/api/auth/signup', {
        method: 'POST',
        body: { ...details, name },
        headers: from('198.51.100.7'),
      });
      assert.equal(refused.status, 400, name);
      assert.equal(refused.json.field, 'name');
    }
    assert.equal(
      (
        await owner('/api/auth/signup', {
          method: 'POST',
          body: details,
          headers: from('198.51.100.7'),
        })
      ).status,
      201,
    );
    assert.equal(
      (await owner('/api/account', { method: 'PATCH', body: { name: 'Zephyr Support' } })).status,
      400,
    );
    assert.equal(
      (await owner('/api/account', { method: 'PATCH', body: { name: 'Priya (Ghost Ranch fan)' } }))
        .status,
      200,
    );
  });

  await t.test('wrong guesses from elsewhere do not lock the owner out', async () => {
    const attacker = client(base);
    for (let count = 0; count < 10; count += 1) {
      const guess = await attacker('/api/auth/login', {
        method: 'POST',
        body: { email: details.email, password: 'guess ' + count },
        headers: from('203.0.113.9'),
      });
      assert.equal(guess.status, count < 6 ? 401 : 429, 'attempt ' + count);
    }
    const signedIn = await client(base)('/api/auth/login', {
      method: 'POST',
      body: { email: details.email, password: details.password },
      headers: from('198.51.100.7'),
    });
    assert.equal(signedIn.status, 200);
  });

  await t.test('an open lounge closes when the guest signs out', async () => {
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...from('198.51.100.8') },
      body: JSON.stringify({ email: details.email, password: details.password }),
    });
    const cookie = login.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; ');
    const stream = await fetch(base + '/api/lounge/stream', { headers: { Cookie: cookie } });
    assert.equal(stream.status, 200);
    assert.equal(
      (await fetch(base + '/api/lounge/stream', { method: 'HEAD', headers: { Cookie: cookie } }))
        .status,
      405,
    );
    const reader = stream.body.getReader();
    await reader.read();
    await fetch(base + '/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: '{}',
    });
    let ended = false;
    while (!ended) ended = (await reader.read()).done;
    assert.equal(
      (await fetch(base + '/api/lounge/stream', { headers: { Cookie: cookie } })).status,
      401,
    );
  });

  await t.test('odd paging values and oversized messages are handled', async () => {
    for (const before of ['1.5', '1e30', '1e400', '-4', 'abc']) {
      assert.equal((await owner('/api/lounge/messages?before=' + before)).status, 200, before);
    }
    assert.equal(
      (await owner('/api/lounge/messages', { method: 'POST', body: { body: ' '.repeat(30_000) } }))
        .status,
      400,
    );
    assert.equal(
      (await owner('/api/lounge/messages', { method: 'POST', body: {} })).json.error,
      'Write a message first.',
    );
  });

  await t.test('the concierge daily cap survives a restart', async () => {
    const ask = (target) =>
      fetch(target + '/api/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'Hi' }] }),
      });
    assert.equal((await ask(base)).status, 200);
    assert.equal((await ask(base)).status, 200);
    assert.equal((await ask(base)).status, 429);
    const restarted = await startApp(options);
    try {
      assert.equal((await ask(restarted.base)).status, 429);
    } finally {
      await restarted.close();
    }
  });

  await t.test('hosts can list and remove guests with the admin token', async () => {
    assert.equal((await owner('/api/admin/guests')).status, 404);
    const listed = await owner('/api/admin/guests', { headers: admin });
    assert.deepEqual(
      listed.json.guests.map((guest) => [guest.name, guest.email, guest.marketing_opt_in]),
      [['Priya (Ghost Ranch fan)', 'priya@example.com', false]],
    );
    const id = listed.json.guests[0].id;
    assert.equal(
      (await owner('/api/admin/guests/' + id, { method: 'DELETE', headers: admin })).status,
      200,
    );
    assert.equal(
      (await owner('/api/admin/guests/' + id, { method: 'DELETE', headers: admin })).status,
      404,
    );
    assert.equal((await owner('/api/account')).status, 401);
  });
});
