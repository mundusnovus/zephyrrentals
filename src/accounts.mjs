import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError, parseCookies, sendJson, serializeCookie } from './http.mjs';

const scryptAsync = promisify(scrypt);
const SESSION_COOKIE = 'zr_session';
// Readable by the page's script so signed-out visitors never trigger an account lookup.
const HINT_COOKIE = 'zr_guest';
const SESSION_DAYS = 60;
const BACKUP_CODE_COUNT = 8;
// No 0/O, 1/I/L or U, so codes survive being read aloud or copied by hand.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize('NFKC'), salt, 32, SCRYPT);
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, key] = String(stored).split('$');
  if (scheme !== 'scrypt' || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await scryptAsync(
    password.normalize('NFKC'),
    Buffer.from(salt, 'base64url'),
    expected.length,
    {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT.maxmem,
    },
  );
  return timingSafeEqual(actual, expected);
}

/** Sixteen random characters shown as XXXX-XXXX-XXXX-XXXX (about 78 bits). */
export function generateBackupCode() {
  let code = '';
  for (let index = 0; index < 16; index += 1)
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code.match(/.{4}/g).join('-');
}

const normalizeCode = (value) =>
  String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

function matchesAny(candidate, codes) {
  const given = Buffer.from(sha256(normalizeCode(candidate)), 'hex');
  let matched = false;
  for (const code of codes) {
    if (timingSafeEqual(given, Buffer.from(sha256(normalizeCode(code)), 'hex'))) matched = true;
  }
  return matched && normalizeCode(candidate).length > 0;
}

const cleanText = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Guests cannot take a name that reads as the hosts speaking.
const HOST_NAMES =
  /\b(hosts?|zephyr|admin(istrator)?|staff|management|manager|owner|support|concierge)\b/i;

function readName(value, { host = false } = {}) {
  const name = cleanText(value);
  if (!host && HOST_NAMES.test(name)) {
    throw new HttpError(400, 'That name is reserved for your hosts. Please choose another.', {
      field: 'name',
    });
  }
  if (name.length < 2 || name.length > 40) {
    throw new HttpError(
      400,
      'Enter the name you would like other guests to see (2 to 40 characters).',
      {
        field: 'name',
      },
    );
  }
  return name;
}

function readEmail(value) {
  const email = String(value ?? '').trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.', { field: 'email' });
  }
  return email;
}

function readPassword(value, field = 'password') {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 8 || password.length > 200) {
    throw new HttpError(400, 'Choose a password of at least 8 characters.', { field });
  }
  return password;
}

function readUnit(value) {
  if (value === null || value === undefined || value === '') return null;
  const unit = Number(value);
  if (![1, 2, 3].includes(unit))
    throw new HttpError(400, 'Choose Loft One, Two or Three.', { field: 'unit' });
  return unit;
}

export const publicUser = (row) => ({ id: row.id, name: row.name, unit: row.unit, role: row.role });
const privateUser = (row) => ({
  ...publicUser(row),
  email: row.email,
  marketingOptIn: row.marketing_opt_in,
  createdAt: row.created_at,
});

const BUSY = 'Too many attempts. Please wait a few minutes and try again.';
const emailKey = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 254);

/**
 * `onAccessEnded(userId)` is called whenever a guest's sessions are ended
 * (sign-out, password change, recovery, deletion) so open lounge connections
 * can be closed too.
 */
export function createAccounts({ db, config, limiter, onAccessEnded = () => {} }) {
  const cookieOptions = { secure: config.secureCookies };

  function sessionCookies(token) {
    const maxAge = SESSION_DAYS * 86400;
    return [
      serializeCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge }),
      serializeCookie(HINT_COOKIE, '1', { ...cookieOptions, maxAge, httpOnly: false }),
    ];
  }
  const clearedCookies = () => [
    serializeCookie(SESSION_COOKIE, '', { ...cookieOptions, maxAge: 0 }),
    serializeCookie(HINT_COOKIE, '', { ...cookieOptions, maxAge: 0, httpOnly: false }),
  ];

  async function startSession(userId, run = db.query) {
    const token = randomBytes(32).toString('base64url');
    await run(
      `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
      [sha256(token), userId, SESSION_DAYS],
    );
    return token;
  }

  async function issueBackupCodes(userId, run) {
    const codes = Array.from({ length: BACKUP_CODE_COUNT }, generateBackupCode);
    await run('delete from backup_codes where user_id = $1', [userId]);
    await run('insert into backup_codes (user_id, code_hash) select $1, unnest($2::text[])', [
      userId,
      codes.map((code) => sha256(normalizeCode(code))),
    ]);
    return codes;
  }

  /** The signed-in guest for this request, or null. */
  async function authenticate(req) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) return null;
    const { rows } = await db.query(
      `select users.* from sessions join users on users.id = sessions.user_id
       where sessions.token_hash = $1 and sessions.expires_at > now()`,
      [sha256(token)],
    );
    return rows[0] || null;
  }

  async function confirmPassword(user, password) {
    if (typeof password !== 'string' || !(await verifyPassword(password, user.password_hash))) {
      throw new HttpError(403, 'That password is not correct.', { field: 'currentPassword' });
    }
  }

  async function signup(ctx) {
    limiter.take(
      'signup:' + ctx.ip,
      10,
      3600_000,
      'Too many sign-up attempts. Please try again in an hour.',
    );
    // A ceiling for the whole site, so guessing codes from many addresses gets nowhere.
    limiter.take('signup-all', 300, 3600_000, BUSY);
    const body = await ctx.body();
    const isHost = matchesAny(body.signupCode, config.hostSignupCodes);
    if (!isHost && !matchesAny(body.signupCode, config.signupCodes)) {
      throw new HttpError(
        403,
        'That sign-up code is not recognised. Check the code your hosts sent you.',
        {
          field: 'signupCode',
        },
      );
    }
    const name = readName(body.name, { host: isHost });
    const email = readEmail(body.email);
    const password = readPassword(body.password);
    const unit = readUnit(body.unit);
    const marketing = body.marketingOptIn === true;
    const passwordHash = await hashPassword(password);

    const result = await db.transaction(async (run) => {
      const inserted = await run(
        `insert into users (email, email_normalized, name, unit, role, password_hash, marketing_opt_in, marketing_opt_in_at, last_seen_at)
         values ($1, $2, $3, $4, $5, $6, $7, case when $7 then now() end, now())
         on conflict (email_normalized) do nothing returning *`,
        [
          email,
          email.toLowerCase(),
          name,
          unit,
          isHost ? 'host' : 'guest',
          passwordHash,
          marketing,
        ],
      );
      const user = inserted.rows[0];
      if (!user) return null;
      const backupCodes = await issueBackupCodes(user.id, run);
      const token = await startSession(user.id, run);
      return { user, backupCodes, token };
    });
    if (!result) {
      throw new HttpError(409, 'An account with that email already exists. Sign in instead.', {
        field: 'email',
      });
    }
    sendJson(
      ctx.res,
      201,
      { user: privateUser(result.user), backupCodes: result.backupCodes },
      { 'Set-Cookie': sessionCookies(result.token) },
    );
  }

  async function login(ctx) {
    limiter.take('login:' + ctx.ip, 12, 900_000, BUSY);
    limiter.take('login-all', 600, 900_000, BUSY);
    const body = await ctx.body();
    const email = emailKey(body.email);
    // Only wrong guesses count against an email, and mostly per visitor, so
    // nobody can lock a guest out of their own account by guessing at it.
    const here = `login-fail:${email}|${ctx.ip}`;
    const anywhere = `login-fail:${email}`;
    limiter.check(here, 6, BUSY);
    limiter.check(anywhere, 60, BUSY);
    const { rows } = await db.query('select * from users where email_normalized = $1', [email]);
    const user = rows[0];
    // Hash even when the account is unknown so the response time does not reveal which emails exist.
    const valid =
      typeof body.password === 'string' &&
      (await verifyPassword(body.password, user?.password_hash || (await dummyHash)));
    if (!user || !valid) {
      limiter.fail(here, 900_000);
      limiter.fail(anywhere, 900_000);
      throw new HttpError(401, 'That email and password do not match an account.');
    }
    limiter.clear(here);
    const token = await startSession(user.id);
    await db.query('update users set last_seen_at = now() where id = $1', [user.id]);
    sendJson(ctx.res, 200, { user: privateUser(user) }, { 'Set-Cookie': sessionCookies(token) });
  }
  const dummyHash = hashPassword(randomBytes(12).toString('hex'));

  async function logout(ctx) {
    const token = parseCookies(ctx.req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      const ended = await db.query('delete from sessions where token_hash = $1 returning user_id', [
        sha256(token),
      ]);
      if (ended.rows[0]) onAccessEnded(ended.rows[0].user_id);
    }
    ctx.res.writeHead(204, { 'Set-Cookie': clearedCookies(), 'Cache-Control': 'no-store' });
    ctx.res.end();
  }

  /** Forgotten password: a saved backup code stands in for email confirmation. */
  async function recover(ctx) {
    limiter.take('recover:' + ctx.ip, 8, 3600_000, BUSY);
    limiter.take('recover-all', 200, 3600_000, BUSY);
    const body = await ctx.body();
    const email = emailKey(body.email);
    const here = `recover-fail:${email}|${ctx.ip}`;
    const anywhere = `recover-fail:${email}`;
    limiter.check(here, 6, BUSY);
    limiter.check(anywhere, 40, BUSY);
    const password = readPassword(body.newPassword, 'newPassword');
    const passwordHash = await hashPassword(password);
    const result = await db.transaction(async (run) => {
      const used = await run(
        `update backup_codes set used_at = now()
         where used_at is null and code_hash = $2
           and user_id = (select id from users where email_normalized = $1)
         returning user_id`,
        [email, sha256(normalizeCode(body.backupCode))],
      );
      if (!used.rows[0]) return null;
      const userId = used.rows[0].user_id;
      const updated = await run(
        'update users set password_hash = $2, last_seen_at = now() where id = $1 returning *',
        [userId, passwordHash],
      );
      await run('delete from sessions where user_id = $1', [userId]);
      const remaining = await run(
        'select count(*)::int as count from backup_codes where user_id = $1 and used_at is null',
        [userId],
      );
      const token = await startSession(userId, run);
      return { user: updated.rows[0], token, remaining: remaining.rows[0].count };
    });
    if (!result) {
      limiter.fail(here, 3600_000);
      limiter.fail(anywhere, 3600_000);
      throw new HttpError(
        401,
        'That email and backup code do not match. Each backup code works once.',
      );
    }
    limiter.clear(here);
    onAccessEnded(result.user.id);
    sendJson(
      ctx.res,
      200,
      { user: privateUser(result.user), backupCodesRemaining: result.remaining },
      { 'Set-Cookie': sessionCookies(result.token) },
    );
  }

  async function me(ctx) {
    const user = await ctx.user();
    sendJson(ctx.res, 200, {
      user: user ? publicUser(user) : null,
      signupOpen: config.signupCodes.length + config.hostSignupCodes.length > 0,
    });
  }

  async function account(ctx) {
    const user = await ctx.requireUser();
    const { rows } = await db.query(
      'select count(*)::int as count from backup_codes where user_id = $1 and used_at is null',
      [user.id],
    );
    sendJson(ctx.res, 200, { user: privateUser(user), backupCodesRemaining: rows[0].count });
  }

  async function updateAccount(ctx) {
    const user = await ctx.requireUser();
    const body = await ctx.body();
    const name =
      body.name === undefined ? user.name : readName(body.name, { host: user.role === 'host' });
    const unit = body.unit === undefined ? user.unit : readUnit(body.unit);
    const marketing =
      body.marketingOptIn === undefined ? user.marketing_opt_in : body.marketingOptIn === true;
    const { rows } = await db.query(
      `update users set name = $2, unit = $3, marketing_opt_in = $4,
         marketing_opt_in_at = case when $4 and not marketing_opt_in then now() when $4 then marketing_opt_in_at end
       where id = $1 returning *`,
      [user.id, name, unit, marketing],
    );
    sendJson(ctx.res, 200, { user: privateUser(rows[0]) });
  }

  async function changePassword(ctx) {
    const user = await ctx.requireUser();
    limiter.take('password:' + user.id, 8, 900_000);
    const body = await ctx.body();
    await confirmPassword(user, body.currentPassword);
    const passwordHash = await hashPassword(readPassword(body.newPassword, 'newPassword'));
    const token = await db.transaction(async (run) => {
      await run('update users set password_hash = $2 where id = $1', [user.id, passwordHash]);
      await run('delete from sessions where user_id = $1', [user.id]);
      return startSession(user.id, run);
    });
    onAccessEnded(user.id);
    sendJson(ctx.res, 200, { ok: true }, { 'Set-Cookie': sessionCookies(token) });
  }

  async function renewBackupCodes(ctx) {
    const user = await ctx.requireUser();
    limiter.take('password:' + user.id, 8, 900_000);
    await confirmPassword(user, (await ctx.body()).currentPassword);
    const backupCodes = await db.transaction((run) => issueBackupCodes(user.id, run));
    sendJson(ctx.res, 200, { backupCodes });
  }

  async function deleteAccount(ctx) {
    const user = await ctx.requireUser();
    limiter.take('password:' + user.id, 8, 900_000);
    await confirmPassword(user, (await ctx.body()).currentPassword);
    await db.query('delete from users where id = $1', [user.id]);
    onAccessEnded(user.id);
    ctx.res.writeHead(204, { 'Set-Cookie': clearedCookies(), 'Cache-Control': 'no-store' });
    ctx.res.end();
  }

  function register(route) {
    route('POST', '/api/auth/signup', signup);
    route('POST', '/api/auth/login', login);
    route('POST', '/api/auth/logout', logout);
    route('POST', '/api/auth/recover', recover);
    route('GET', '/api/me', me);
    route('GET', '/api/account', account);
    route('PATCH', '/api/account', updateAccount);
    route('POST', '/api/account/password', changePassword);
    route('POST', '/api/account/backup-codes', renewBackupCodes);
    route('DELETE', '/api/account', deleteAccount);
  }

  /** Housekeeping: drop sessions that have expired. */
  const sweepSessions = () => db.query('delete from sessions where expires_at < now()');

  return { register, authenticate, sweepSessions };
}
