import { HttpError, sendJson } from './http.mjs';

export const MESSAGE_KINDS = ['chat', 'heads-up', 'question', 'tip'];
const MAX_LENGTH = 1500;
const PAGE_SIZE = 60;

/** Keeps line breaks, drops control and invisible direction characters. */
function cleanBody(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const toMessage = (row) => ({
  id: row.id,
  kind: row.kind,
  body: row.body,
  createdAt: row.created_at,
  author: { id: row.user_id, name: row.name, unit: row.unit, role: row.role },
});

const SELECT_MESSAGE = `
  select m.id, m.kind, m.body, m.created_at, m.user_id, u.name, u.unit, u.role
  from lounge_messages m join users u on u.id = m.user_id`;

/**
 * The guest lounge: one shared conversation for everyone staying at the lofts.
 * New messages reach open browsers over server-sent events. The site runs as a
 * single instance, so the list of listeners lives in memory.
 */
export function createLounge({ db, limiter }) {
  const listeners = new Set();

  function broadcast(event, data) {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const listener of listeners) listener.res.write(frame);
  }
  const presence = () => new Set([...listeners].map((listener) => listener.userId)).size;

  const heartbeat = setInterval(() => {
    for (const listener of listeners) listener.res.write(': keep-alive\n\n');
  }, 25_000);
  heartbeat.unref();

  async function list(ctx) {
    await ctx.requireUser();
    const before = Number(ctx.url.searchParams.get('before')) || null;
    const { rows } = await db.query(
      `${SELECT_MESSAGE} where m.deleted_at is null and ($1::bigint is null or m.id < $1)
       order by m.id desc limit $2`,
      [before, PAGE_SIZE + 1],
    );
    const hasMore = rows.length > PAGE_SIZE;
    sendJson(ctx.res, 200, {
      messages: rows.slice(0, PAGE_SIZE).reverse().map(toMessage),
      hasMore,
      online: presence(),
    });
  }

  async function post(ctx) {
    const user = await ctx.requireUser();
    limiter.take(
      'lounge-burst:' + user.id,
      5,
      10_000,
      'You are sending messages quickly. Give it a few seconds.',
    );
    limiter.take(
      'lounge:' + user.id,
      60,
      3600_000,
      'You have sent a lot of messages this hour. Please take a short break.',
    );
    const input = await ctx.body();
    const body = cleanBody(input.body);
    if (!body) throw new HttpError(400, 'Write a message first.');
    if (body.length > MAX_LENGTH)
      throw new HttpError(400, `Keep messages under ${MAX_LENGTH} characters.`);
    const kind = MESSAGE_KINDS.includes(input.kind) ? input.kind : 'chat';
    const { rows } = await db.query(
      'insert into lounge_messages (user_id, kind, body) values ($1, $2, $3) returning id, kind, body, created_at, user_id',
      [user.id, kind, body],
    );
    const message = toMessage({ ...rows[0], name: user.name, unit: user.unit, role: user.role });
    db.query('update users set last_seen_at = now() where id = $1', [user.id]).catch(() => {});
    broadcast('message', message);
    sendJson(ctx.res, 201, { message });
  }

  /** Guests can remove their own messages; hosts can remove any. */
  async function remove(ctx) {
    const user = await ctx.requireUser();
    const id = Number(ctx.params.id);
    const { rows } = await db.query(
      `update lounge_messages set deleted_at = now()
       where id = $1 and deleted_at is null and (user_id = $2 or $3) returning id`,
      [id, user.id, user.role === 'host'],
    );
    if (!rows[0]) throw new HttpError(404, 'That message is no longer here.');
    broadcast('remove', { id });
    sendJson(ctx.res, 200, { ok: true });
  }

  async function stream(ctx) {
    const user = await ctx.requireUser();
    if ([...listeners].filter((listener) => listener.userId === user.id).length >= 6) {
      throw new HttpError(429, 'The lounge is open in too many tabs.');
    }
    ctx.res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    ctx.res.write('retry: 4000\n\n');
    const listener = { res: ctx.res, userId: user.id };
    listeners.add(listener);
    broadcast('presence', { online: presence() });
    ctx.res.on('close', () => {
      listeners.delete(listener);
      broadcast('presence', { online: presence() });
    });
  }

  function register(route) {
    route('GET', '/api/lounge/messages', list);
    route('POST', '/api/lounge/messages', post);
    route('DELETE', /^\/api\/lounge\/messages\/(?<id>\d{1,15})$/, remove);
    route('GET', '/api/lounge/stream', stream);
  }

  function close() {
    clearInterval(heartbeat);
    for (const listener of listeners) listener.res.end();
    listeners.clear();
  }

  return { register, close, presence };
}
