import net from 'node:net';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

/** An error whose message is safe to show to the person using the site. */
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

/** Which compressed encoding the browser accepts, preferring Brotli. */
export function preferredEncoding(req) {
  const accepted = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(accepted)) return 'br';
  if (/\bgzip\b/.test(accepted)) return 'gzip';
  return '';
}

/** Sends a generated page, compressed when the browser allows it. */
export async function sendPage(req, res, status, html, headers = {}) {
  let body = Buffer.from(html);
  const encoding = body.length > 1024 ? preferredEncoding(req) : '';
  if (encoding === 'br') {
    body = await brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
  } else if (encoding === 'gzip') {
    body = await gzip(body);
  }
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
    Vary: 'Accept-Encoding',
    ...(encoding ? { 'Content-Encoding': encoding } : {}),
    ...headers,
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** Reads a small JSON request body, refusing anything else. */
export async function readJson(req, limit = 32 * 1024) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) {
    throw new HttpError(415, 'Send this request as JSON.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'That request is too large.');
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new HttpError(400, 'That request could not be read.');
  }
}

export function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      // A malformed cookie is simply ignored.
    }
  }
  return cookies;
}

export function serializeCookie(name, value, { maxAge, httpOnly = true, secure = false } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax'];
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.floor(maxAge)}`);
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/**
 * The visitor's address, used only to limit abuse. Behind Railway's edge the
 * socket is the proxy, so the edge's header is used. Anything that is not a
 * real IP address is ignored, and IPv6 visitors are grouped by /64 network,
 * since one household or phone is handed a whole /64 to choose addresses from.
 */
export function clientIp(req, trustProxy) {
  const candidates = [];
  if (trustProxy) {
    candidates.push(req.headers['x-real-ip']);
    candidates.push(
      String(req.headers['x-forwarded-for'] || '')
        .split(',')
        .pop(),
    );
  }
  candidates.push(req.socket.remoteAddress);
  for (const candidate of candidates) {
    const address = String(candidate || '')
      .trim()
      .replace(/^::ffff:/, '');
    const version = net.isIP(address);
    if (version === 4) return address;
    if (version === 6) return expandIPv6(address).slice(0, 4).join(':') + '::/64';
  }
  return 'unknown';
}

/** The eight groups of an IPv6 address, with any "::" filled in. */
function expandIPv6(address) {
  const [head, tail = ''] = address.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = address.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return groups.map((group) => group.toLowerCase().replace(/^0+(?=.)/, ''));
}

/**
 * Browsers attach Origin to cross-site writes. Requests that carry one must
 * come from this site; together with SameSite cookies and JSON-only bodies
 * this keeps other websites from acting as a signed-in guest.
 */
export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

const MAX_COUNTERS = 50_000;

/**
 * Fixed-window counters held in memory; one instance serves the whole app.
 *   take(key, ...)                 counts a request and throws a 429 once over the limit
 *   check(key, ...) + fail(key, ...)  for sign-in style limits that count only failures,
 *                                  so a guest's own correct password is never locked out
 *                                  by someone else's wrong guesses
 */
export function createRateLimiter({ now = Date.now } = {}) {
  const windows = new Map();

  function sweep() {
    const current = now();
    for (const [key, entry] of windows) if (entry.resetAt <= current) windows.delete(key);
    // Under a flood of made-up keys, forget the oldest rather than grow without bound.
    for (const key of windows.keys()) {
      if (windows.size <= MAX_COUNTERS) break;
      windows.delete(key);
    }
  }
  const timer = setInterval(sweep, 60_000);
  timer.unref();

  function entryFor(key, windowMs) {
    const current = now();
    let entry = windows.get(key);
    if (!entry || entry.resetAt <= current) {
      if (windows.size >= MAX_COUNTERS) sweep();
      entry = { count: 0, resetAt: current + windowMs };
      windows.set(key, entry);
    }
    return entry;
  }

  function refuse(entry, message) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now()) / 1000));
    throw new HttpError(429, message, { retryAfter });
  }

  const DEFAULT = 'Too many requests. Please wait a moment.';
  return {
    take(key, limit, windowMs, message = DEFAULT) {
      const entry = entryFor(key, windowMs);
      entry.count += 1;
      if (entry.count > limit) refuse(entry, message);
    },
    check(key, limit, message = DEFAULT) {
      const entry = windows.get(key);
      if (entry && entry.resetAt > now() && entry.count >= limit) refuse(entry, message);
    },
    fail(key, windowMs) {
      entryFor(key, windowMs).count += 1;
    },
    clear: (key) => windows.delete(key),
    stop: () => clearInterval(timer),
  };
}
