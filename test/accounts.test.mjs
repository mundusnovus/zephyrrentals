import test from 'node:test';
import assert from 'node:assert/strict';
import { client, scratchDatabase, skipWithoutDatabase, startApp } from './helpers.mjs';

const guest = {
  signupCode: 'sunny loft',
  name: 'Maya Okafor',
  email: 'Maya@Example.com',
  password: 'correct horse',
  unit: 2,
  marketingOptIn: true,
};

test('guest accounts and the lounge', { skip: skipWithoutDatabase }, async (t) => {
  const scratch = await scratchDatabase();
  const { base, close } = await startApp({ db: scratch.db });
  t.after(async () => {
    await close();
    await scratch.drop();
  });
  const maya = client(base);
  let backupCodes;

  await t.test('sign-up needs a valid code and valid details', async () => {
    assert.equal((await maya('/api/me')).json.signupOpen, true);
    const wrong = await maya('/api/auth/signup', {
      method: 'POST',
      body: { ...guest, signupCode: 'nope' },
    });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.json.field, 'signupCode');
    assert.equal(
      (await maya('/api/auth/signup', { method: 'POST', body: { ...guest, signupCode: '' } }))
        .status,
      403,
    );
    for (const [field, value] of [
      ['name', 'M'],
      ['email', 'not-an-email'],
      ['password', 'short'],
      ['unit', 9],
    ]) {
      const bad = await maya('/api/auth/signup', {
        method: 'POST',
        body: { ...guest, [field]: value },
      });
      assert.equal(bad.status, 400, field);
      assert.equal(bad.json.field, field);
    }
  });

  await t.test('sign-up returns one-time backup codes and signs the guest in', async () => {
    const created = await maya('/api/auth/signup', { method: 'POST', body: guest });
    assert.equal(created.status, 201);
    assert.deepEqual(
      {
        name: created.json.user.name,
        unit: created.json.user.unit,
        role: created.json.user.role,
        marketing: created.json.user.marketingOptIn,
      },
      { name: 'Maya Okafor', unit: 2, role: 'guest', marketing: true },
    );
    backupCodes = created.json.backupCodes;
    assert.equal(backupCodes.length, 8);
    assert.equal(new Set(backupCodes).size, 8);
    for (const code of backupCodes) assert.match(code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    assert.match(
      created.headers.getSetCookie().join('\n'),
      /zr_session=[^;]+; Path=\/; SameSite=Lax; Max-Age=\d+; HttpOnly/,
    );
    assert.equal((await maya('/api/me')).json.user.name, 'Maya Okafor');
    const account = await maya('/api/account');
    assert.equal(account.json.user.email, 'Maya@Example.com');
    assert.equal(account.json.backupCodesRemaining, 8);
    // Nothing readable is stored: passwords and codes are kept as hashes.
    const stored = await scratch.db.query('select password_hash, marketing_opt_in_at from users');
    assert.match(stored.rows[0].password_hash, /^scrypt\$/);
    assert.ok(stored.rows[0].marketing_opt_in_at);
    const codes = await scratch.db.query('select code_hash from backup_codes');
    for (const row of codes.rows) assert.match(row.code_hash, /^[0-9a-f]{64}$/);
    const again = await client(base)('/api/auth/signup', {
      method: 'POST',
      body: { ...guest, email: 'MAYA@example.com' },
    });
    assert.equal(again.status, 409);
  });

  await t.test('signing in and out', async () => {
    const other = client(base);
    assert.equal(
      (
        await other('/api/auth/login', {
          method: 'POST',
          body: { email: guest.email, password: 'wrong password' },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await other('/api/auth/login', {
          method: 'POST',
          body: { email: 'nobody@example.com', password: 'correct horse' },
        })
      ).status,
      401,
    );
    assert.equal((await other('/api/account')).status, 401);
    assert.equal(
      (
        await other('/api/auth/login', {
          method: 'POST',
          body: { email: 'maya@example.com', password: guest.password },
        })
      ).status,
      200,
    );
    assert.equal((await other('/api/account')).status, 200);
    assert.equal((await other('/api/auth/logout', { method: 'POST', body: {} })).status, 204);
    assert.equal((await other('/api/account')).status, 401);
  });

  await t.test('writes from other websites and non-JSON bodies are refused', async () => {
    const crossSite = await maya('/api/lounge/messages', {
      method: 'POST',
      body: { body: 'hi' },
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(crossSite.status, 403);
    const form = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=a',
    });
    assert.equal(form.status, 415);
  });

  const host = client(base);
  await t.test('the lounge: posting, reading and removing', async () => {
    assert.equal((await client(base)('/api/lounge/messages')).status, 401);
    const hostAccount = await host('/api/auth/signup', {
      method: 'POST',
      body: {
        signupCode: 'HOST-KEY-77',
        name: 'Zephyr Hosts',
        email: 'hosts@example.com',
        password: 'a long password',
      },
    });
    assert.equal(hostAccount.json.user.role, 'host');

    assert.equal(
      (await maya('/api/lounge/messages', { method: 'POST', body: { body: '   ' } })).status,
      400,
    );
    assert.equal(
      (await maya('/api/lounge/messages', { method: 'POST', body: { body: 'x'.repeat(1501) } }))
        .status,
      400,
    );
    const first = await maya('/api/lounge/messages', {
      method: 'POST',
      body: {
        body: '  Parking gate is sticking \u202e today\r\n\r\n\r\n\r\nUse the side entrance.  ',
        kind: 'heads-up',
      },
    });
    assert.equal(first.status, 201);
    assert.equal(
      first.json.message.body,
      'Parking gate is sticking  today\n\nUse the side entrance.',
    );
    assert.deepEqual(first.json.message.author, {
      id: first.json.message.author.id,
      name: 'Maya Okafor',
      unit: 2,
      role: 'guest',
    });
    const reply = await host('/api/lounge/messages', {
      method: 'POST',
      body: { body: 'Thanks, we are on it.', kind: 'made-up' },
    });
    assert.equal(reply.json.message.kind, 'chat');

    const listed = await maya('/api/lounge/messages');
    assert.deepEqual(
      listed.json.messages.map((message) => message.body.slice(0, 7)),
      ['Parking', 'Thanks,'],
    );
    assert.equal(listed.json.hasMore, false);

    // A guest cannot remove someone else's message; the author and hosts can.
    assert.equal(
      (await maya('/api/lounge/messages/' + reply.json.message.id, { method: 'DELETE' })).status,
      404,
    );
    assert.equal(
      (await host('/api/lounge/messages/' + first.json.message.id, { method: 'DELETE' })).status,
      200,
    );
    assert.equal(
      (await host('/api/lounge/messages/' + first.json.message.id, { method: 'DELETE' })).status,
      404,
    );
    assert.equal((await maya('/api/lounge/messages')).json.messages.length, 1);
  });

  await t.test('new messages reach an open lounge live', async () => {
    const controller = new AbortController();
    // Sign in separately to get a raw cookie for the streaming request.
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: guest.email, password: guest.password }),
    });
    const session = login.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; ');
    const stream = await fetch(base + '/api/lounge/stream', {
      headers: { Cookie: session },
      signal: controller.signal,
    });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    let received = '';
    const until = async (pattern) => {
      while (!pattern.test(received)) received += decoder.decode((await reader.read()).value);
    };
    await until(/event: presence/);
    await host('/api/lounge/messages', {
      method: 'POST',
      body: { body: 'Farmers market is on Saturday.', kind: 'tip' },
    });
    await until(/event: message\ndata: .*Farmers market/);
    controller.abort();
  });

  await t.test('account changes', async () => {
    const updated = await maya('/api/account', {
      method: 'PATCH',
      body: { name: 'Maya O.', unit: null, marketingOptIn: false },
    });
    assert.deepEqual(
      [updated.json.user.name, updated.json.user.unit, updated.json.user.marketingOptIn],
      ['Maya O.', null, false],
    );
    assert.equal(
      (
        await maya('/api/account/password', {
          method: 'POST',
          body: { currentPassword: 'wrong', newPassword: 'another password' },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await maya('/api/account/password', {
          method: 'POST',
          body: { currentPassword: guest.password, newPassword: 'another password' },
        })
      ).status,
      200,
    );
    assert.equal((await maya('/api/account')).status, 200, 'this browser stays signed in');
    const renewed = await maya('/api/account/backup-codes', {
      method: 'POST',
      body: { currentPassword: 'another password' },
    });
    assert.equal(renewed.json.backupCodes.length, 8);
    assert.ok(!renewed.json.backupCodes.includes(backupCodes[0]));
    backupCodes = renewed.json.backupCodes;
  });

  await t.test('a backup code resets a forgotten password exactly once', async () => {
    const visitor = client(base);
    const attempt = (backupCode, newPassword = 'brand new password') =>
      visitor('/api/auth/recover', {
        method: 'POST',
        body: { email: 'maya@example.com', backupCode, newPassword },
      });
    assert.equal((await attempt('AAAA-BBBB-CCCC-DDDD')).status, 401);
    assert.equal((await attempt(backupCodes[0], 'short')).status, 400);
    const recovered = await attempt(backupCodes[0].toLowerCase().replaceAll('-', ' '));
    assert.equal(recovered.status, 200);
    assert.equal(recovered.json.backupCodesRemaining, 7);
    assert.equal((await visitor('/api/account')).status, 200);
    assert.equal((await maya('/api/account')).status, 401, 'older sessions are signed out');
    assert.equal((await attempt(backupCodes[0])).status, 401, 'a used code does not work again');
    assert.equal(
      (
        await client(base)('/api/auth/login', {
          method: 'POST',
          body: { email: guest.email, password: 'another password' },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await maya('/api/auth/login', {
          method: 'POST',
          body: { email: guest.email, password: 'brand new password' },
        })
      ).status,
      200,
    );
  });

  await t.test('the admin status endpoint needs the admin token', async () => {
    assert.equal((await host('/api/admin/status')).status, 404);
    const status = await host('/api/admin/status', {
      headers: { Authorization: 'Bearer test-admin-token' },
    });
    assert.equal(status.status, 200);
    assert.deepEqual(status.json.counts, { guests: 2, marketing_opt_ins: 0, lounge_messages: 2 });
  });

  await t.test('deleting an account removes the guest and their messages', async () => {
    await maya('/api/lounge/messages', { method: 'POST', body: { body: 'Goodbye for now.' } });
    assert.equal(
      (await maya('/api/account', { method: 'DELETE', body: { currentPassword: 'nope' } })).status,
      403,
    );
    assert.equal(
      (
        await maya('/api/account', {
          method: 'DELETE',
          body: { currentPassword: 'brand new password' },
        })
      ).status,
      204,
    );
    assert.equal((await maya('/api/me')).json.user, null);
    const left = await scratch.db.query(
      `select (select count(*)::int from users) as users, (select count(*)::int from lounge_messages) as messages, (select count(*)::int from backup_codes) as codes`,
    );
    assert.deepEqual(left.rows[0], { users: 1, messages: 2, codes: 8 });
  });
});
