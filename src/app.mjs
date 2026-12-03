import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createAccounts } from './accounts.mjs';
import { reservationURL } from './booking.mjs';
import { createConcierge } from './concierge.mjs';
import {
  HttpError,
  clientIp,
  createRateLimiter,
  isSameOrigin,
  readJson,
  sendJson,
  sendPage,
} from './http.mjs';
import { createJournal } from './journal/index.mjs';
import { createLounge } from './lounge.mjs';
import { calendarPage, journalPage } from './pages/journal.mjs';
import { messagePage } from './pages/site.mjs';
import { createStaticFiles } from './static.mjs';
import { arizonaToday, validDate } from './time.mjs';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

// Addresses from the previous website, kept working for old links and bookmarks.
const legacyPaths = {
  '/otl': '/lofts',
  '/otl/': '/lofts',
  '/otl/book': '/book',
  '/otl/localrestaurants': '/guide/restaurants',
  '/otl/fun': '/guide/explore',
  '/otl/instructions': '/guide/your-stay',
  '/restaurants': '/guide/restaurants',
  '/explore': '/guide/explore',
  '/instructions': '/guide/your-stay',
  '/blog': '/journal',
  '/events': '/journal/calendar',
  '/calendar': '/journal/calendar',
  '/chat': '/lounge',
  '/login': '/lounge/sign-in',
  '/signup': '/lounge/join',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self' https://zephyrstr.guestybookings.com",
].join('; ');

/**
 * Builds the whole site as one HTTP server. Everything it depends on is passed
 * in, so tests can run it against a scratch database and a stand-in for Claude.
 *
 *   db         Postgres access, or null to run the brochure pages only.
 *   anthropic  Anthropic SDK client, or null to switch the AI features off.
 *   weather    Forecast source, or null.
 */
export function createApp({
  config,
  db = null,
  anthropic = null,
  weather = null,
  distDir = DIST,
  now = () => new Date(),
}) {
  const files = createStaticFiles(distDir);
  const limiter = createRateLimiter();
  const accounts = db ? createAccounts({ db, config, limiter }) : null;
  const lounge = db ? createLounge({ db, limiter }) : null;
  const journal = db ? createJournal({ db, anthropic, config, weather, now }) : null;
  const concierge = createConcierge({ anthropic, config, limiter, weather, journal, now });

  const routes = [];
  /** Registers a handler. `pattern` is an exact path or a RegExp with named groups. */
  const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

  route('GET', '/api/health', (ctx) =>
    sendJson(ctx.res, 200, { ok: true, service: 'zephyr-rentals' }),
  );

  if (accounts) {
    accounts.register(route);
    lounge.register(route);
  } else {
    route('GET', '/api/me', (ctx) => sendJson(ctx.res, 200, { user: null, signupOpen: false }));
    route('*', /^\/api\/(auth|account|lounge)\b/, () => {
      throw new HttpError(503, 'Guest accounts are not available right now.');
    });
  }
  concierge.register(route);

  // ---- The daily journal -------------------------------------------------

  const journalView = async () => ({
    edition: journal ? await journal.latest() : null,
    recent: journal ? await journal.recent(8) : [],
    weather: weather?.current() || null,
    today: arizonaToday(now()),
  });

  route('GET', '/journal', async (ctx) =>
    sendPage(ctx.req, ctx.res, 200, journalPage(await journalView())),
  );
  route('GET', '/journal/calendar', async (ctx) =>
    sendPage(ctx.req, ctx.res, 200, calendarPage(await journalView())),
  );
  route('GET', /^\/journal\/(?<date>\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    const edition =
      journal && validDate(ctx.params.date) ? await journal.byDate(ctx.params.date) : null;
    if (!edition) return notFound(ctx);
    const view = await journalView();
    // The newest edition lives at /journal; its dated address is for the archive.
    if (view.edition?.date === edition.date) return redirect(ctx.res, 302, '/journal');
    return sendPage(ctx.req, ctx.res, 200, journalPage({ ...view, edition, archived: true }));
  });

  /** A small summary for the home page and the concierge panel. */
  route('GET', '/api/journal/today', async (ctx) => {
    const { edition, weather: forecast } = await journalView();
    sendJson(
      ctx.res,
      200,
      {
        weather: forecast ? forecast.periods.slice(0, 2) : null,
        edition: edition && {
          date: edition.date,
          headline: edition.headline,
          dek: edition.dek,
          today: edition.today
            .slice(0, 3)
            .map(({ title, when, where }) => ({ title, when, where })),
          events: edition.events.slice(0, 4).map(({ id, title, days, venue, category }) => ({
            id,
            title,
            day: days[0],
            venue,
            category,
          })),
        },
        concierge: concierge.enabled,
      },
      { 'Cache-Control': 'public, max-age=300' },
    );
  });

  // ---- Host administration (requires ADMIN_TOKEN) --------------------------

  function requireAdmin(ctx) {
    const given = String(ctx.req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const digest = (value) => createHash('sha256').update(value).digest();
    if (!config.adminToken || !timingSafeEqual(digest(given), digest(config.adminToken))) {
      throw new HttpError(404, 'Not found.');
    }
  }

  route('GET', '/api/admin/status', async (ctx) => {
    requireAdmin(ctx);
    const counts = db
      ? (
          await db.query(
            `select (select count(*)::int from users) as guests,
                    (select count(*)::int from users where marketing_opt_in) as marketing_opt_ins,
                    (select count(*)::int from lounge_messages where deleted_at is null) as lounge_messages`,
          )
        ).rows[0]
      : null;
    sendJson(ctx.res, 200, {
      database: Boolean(db),
      claude: Boolean(anthropic),
      signupCodes: config.signupCodes.length,
      hostSignupCodes: config.hostSignupCodes.length,
      counts,
      loungeOnline: lounge?.presence() ?? 0,
      journal: journal ? await journal.status() : null,
      weather: weather?.current() || null,
    });
  });

  /** Rewrites today's edition on demand, for example after correcting a setting. */
  route('POST', '/api/admin/journal', async (ctx) => {
    requireAdmin(ctx);
    if (!journal || !anthropic)
      throw new HttpError(503, 'The journal needs a database and ANTHROPIC_API_KEY.');
    journal.generateNow({ force: true }).catch(() => {});
    sendJson(ctx.res, 202, { started: true });
  });

  // ---- Booking handoff -----------------------------------------------------

  route('GET', '/reserve', (ctx) => {
    ctx.res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const destination = reservationURL(ctx.url.searchParams);
      ctx.res.writeHead(303, { Location: destination.href, 'Cache-Control': 'no-store' });
      ctx.res.end();
    } catch (error) {
      return sendPage(
        ctx.req,
        ctx.res,
        400,
        messagePage({
          title: 'A little detail to check',
          heading: 'A little detail to check.',
          message: error.message,
          actions: [
            ['/book', 'Choose your stay'],
            ['/lofts', 'Explore the lofts'],
          ],
        }),
        { 'Cache-Control': 'no-store' },
      );
    }
  });

  // ---- Request handling ----------------------------------------------------

  function redirect(res, status, location) {
    res.writeHead(status, { Location: location });
    res.end();
  }

  function notFound(ctx) {
    if (ctx.url.pathname.startsWith('/api/'))
      return sendJson(ctx.res, 404, { error: 'Not found.' });
    if (!files.serve(ctx.req, ctx.res, ctx.url, { status: 404, pathname: '/404.html' })) {
      ctx.res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      ctx.res.end('Not found');
    }
  }

  function match(method, pathname) {
    let pathKnown = false;
    for (const entry of routes) {
      const found =
        typeof entry.pattern === 'string'
          ? entry.pattern === pathname && {}
          : entry.pattern.exec(pathname);
      if (!found) continue;
      pathKnown = true;
      const wanted = method === 'HEAD' ? 'GET' : method;
      if (entry.method === '*' || entry.method === wanted)
        return { handler: entry.handler, params: found.groups || {} };
    }
    return pathKnown ? { handler: null } : null;
  }

  async function handle(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    if (config.production)
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    let url;
    let pathname;
    try {
      url = new URL(req.url, 'http://localhost');
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }

    let cachedUser;
    const ctx = {
      req,
      res,
      url,
      params: {},
      ip: clientIp(req, config.trustProxy),
      body: (limit) => readJson(req, limit),
      user: () => (cachedUser ??= accounts ? accounts.authenticate(req) : Promise.resolve(null)),
      async requireUser() {
        const user = await ctx.user();
        if (!user) throw new HttpError(401, 'Sign in to continue.');
        return user;
      },
    };

    try {
      const matched = match(req.method, pathname);
      if (matched) {
        if (!matched.handler) {
          res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Method not allowed');
          return;
        }
        if (!['GET', 'HEAD'].includes(req.method) && !isSameOrigin(req)) {
          throw new HttpError(403, 'This request did not come from the Zephyr website.');
        }
        ctx.params = matched.params;
        await matched.handler(ctx);
        return;
      }

      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method not allowed');
        return;
      }
      if (legacyPaths[pathname]) return redirect(res, 301, legacyPaths[pathname] + url.search);
      if (pathname.includes('\0') || pathname.split('/').some((part) => part.startsWith('.')))
        return notFound(ctx);
      if (!files.serve(req, res, url, { pathname })) notFound(ctx);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof HttpError) {
        const headers = error.extra.retryAfter
          ? { 'Retry-After': String(error.extra.retryAfter) }
          : {};
        sendJson(res, error.status, { error: error.message, ...error.extra }, headers);
        return;
      }
      console.error(`${req.method} ${pathname} failed:`, error);
      if (pathname.startsWith('/api/')) {
        sendJson(res, 500, { error: 'Something went wrong on our side. Please try again.' });
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Something went wrong. Please try again.');
      }
    }
  }

  const server = http.createServer(handle);
  let housekeeping = null;

  return {
    server,
    journal,
    /** Starts the background work: the morning edition, the forecast and session cleanup. */
    start() {
      journal?.start();
      weather?.refresh().catch(() => {});
      if (accounts) {
        housekeeping = setInterval(() => accounts.sweepSessions().catch(() => {}), 6 * 3600_000);
        housekeeping.unref();
      }
    },
    async close() {
      clearInterval(housekeeping);
      journal?.stop();
      lounge?.close();
      limiter.stop();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
