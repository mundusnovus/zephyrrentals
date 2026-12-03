import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.mjs';
import { loadConfig } from '../src/config.mjs';
import { createDb } from '../src/db.mjs';

/** Tests that need Postgres run when TEST_DATABASE_URL points at a scratch database. */
export const databaseUrl = process.env.TEST_DATABASE_URL || '';
export const skipWithoutDatabase = databaseUrl
  ? false
  : 'set TEST_DATABASE_URL to run database tests';

/** A migrated database in its own schema, so test files never see each other's rows. */
export async function scratchDatabase() {
  const schema = 'test_' + randomBytes(6).toString('hex');
  const admin = createDb(databaseUrl);
  await admin.query(`create schema ${schema}`);
  const url = new URL(databaseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const db = createDb(url.href);
  await db.migrate();
  return {
    db,
    async drop() {
      await db.close();
      await admin.query(`drop schema ${schema} cascade`);
      await admin.close();
    },
  };
}

export const testConfig = (overrides = {}) => ({
  ...loadConfig({}),
  signupCodes: ['SUNNY-LOFT'],
  hostSignupCodes: ['HOST-KEY-77'],
  adminToken: 'test-admin-token',
  ...overrides,
});

/** Starts the app on a free port and returns helpers for calling it. */
export async function startApp(options = {}) {
  const { config, ...rest } = options;
  const app = createApp({ ...rest, config: testConfig(config) });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  return { app, base, close: () => app.close() };
}

/** A signed-in browser stand-in: remembers cookies between requests. */
export function client(base) {
  let cookie = '';
  return async function request(path, { method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = response.headers.getSetCookie();
    if (set.length) {
      const jar = new Map(
        cookie
          .split('; ')
          .filter(Boolean)
          .map((pair) => pair.split('=')),
      );
      for (const line of set) {
        const [name, value] = line.split(';')[0].split('=');
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      cookie = [...jar].map((pair) => pair.join('=')).join('; ');
    }
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Not every response is JSON.
    }
    return { status: response.status, json, text, headers: response.headers };
  };
}

/**
 * Stands in for the Anthropic SDK. `research` is a list of messages returned by
 * successive streaming calls, `draft` is what the structured-output call
 * parses to, and `reply` is streamed word by word for the concierge.
 */
export function fakeAnthropic({
  research = [],
  draft = null,
  reply = 'Hello from the concierge.',
  fail = null,
} = {}) {
  const calls = { stream: [], parse: [] };
  const queue = [...research];
  const usage = {
    input_tokens: 100,
    output_tokens: 50,
    server_tool_use: { web_search_requests: 3 },
  };
  return {
    calls,
    beta: {
      messages: {
        stream(params) {
          calls.stream.push(params);
          const listeners = [];
          const final = (async () => {
            await null;
            if (fail) throw fail;
            if (params.tools) {
              return (
                queue.shift() || {
                  stop_reason: 'end_turn',
                  content: [{ type: 'text', text: 'NOTES '.repeat(100) }],
                  usage,
                }
              );
            }
            for (const word of reply.split(/(?<= )/))
              for (const listener of listeners) listener(word);
            return { stop_reason: 'end_turn', content: [{ type: 'text', text: reply }], usage };
          })();
          final.catch(() => {});
          return {
            on(event, listener) {
              if (event === 'text') listeners.push(listener);
              return this;
            },
            finalMessage: () => final,
            abort() {},
          };
        },
        async parse(params) {
          calls.parse.push(params);
          if (fail) throw fail;
          return { stop_reason: 'end_turn', parsed_output: draft, usage };
        },
      },
    },
  };
}

/** A realistic edition draft, as Claude would return it. Dates are relative to `today`. */
export function sampleDraft(today, addDays) {
  return {
    headline: 'A bright, mild Thursday in Old Town',
    dek: 'Clear skies, a gallery walk tonight and a market on Saturday.',
    editors_note:
      'Mornings are cool and the afternoons are made for patios.\n\nStart on the Greenbelt, then wander the Arts District after dark.',
    today: [
      {
        title: 'Scottsdale ArtWalk',
        description: 'Galleries stay open late along Main Street.',
        when: 'Tonight, 6 to 9 PM',
        where: 'Scottsdale Arts District',
        url: 'https://scottsdalegalleries.com/artwalk',
      },
      {
        title: 'Sunset on the Greenbelt',
        description: 'An easy loop from the lofts.',
        when: '',
        where: 'Indian Bend Wash',
        url: '',
      },
    ],
    news: [
      {
        title: 'Canal path reopens after resurfacing',
        summary: 'The path along the Arizona Canal is open again.',
        source: 'City of Scottsdale',
        url: 'https://www.scottsdaleaz.gov/news/canal',
        published: today,
      },
      {
        title: 'New trolley hours for the season',
        summary: 'The free Old Town trolley now runs later on weekends.',
        source: 'Scottsdale Progress',
        url: 'javascript:alert(1)',
        published: 'yesterday',
      },
    ],
    events: [
      {
        title: 'Old Town Farmers Market',
        description: 'Local growers and bakers.',
        start_date: addDays(today, 2),
        end_date: '',
        recurs_weekly: true,
        time: '8 AM to 1 PM',
        venue: 'Old Town Farmers Market',
        area: 'Old Town Scottsdale',
        category: 'Markets & shopping',
        price: 'Free',
        url: 'https://example.org/market',
      },
      {
        title: 'Desert Lights Festival',
        description: 'Three evenings of light installations.',
        start_date: addDays(today, 5),
        end_date: addDays(today, 7),
        recurs_weekly: false,
        time: '6 to 10 PM',
        venue: 'Civic Center Park',
        area: 'Old Town Scottsdale',
        category: 'Festivals',
        price: 'From $15',
        url: 'https://example.org/lights',
      },
      {
        title: 'Winter exhibition',
        description: 'A season-long show.',
        start_date: addDays(today, -20),
        end_date: addDays(today, 40),
        recurs_weekly: false,
        time: '',
        venue: 'SMoCA',
        area: 'Scottsdale',
        category: 'Arts & culture',
        price: '',
        url: 'https://example.org/smoca',
      },
      {
        title: 'Already over',
        description: 'Finished last week.',
        start_date: addDays(today, -9),
        end_date: addDays(today, -7),
        recurs_weekly: false,
        time: '',
        venue: 'Somewhere',
        area: 'Scottsdale',
        category: 'Music',
        price: '',
        url: '',
      },
      {
        title: 'Bad date <script>alert(1)</script>',
        description: 'Should be dropped.',
        start_date: '2026-13-45',
        end_date: '',
        recurs_weekly: false,
        time: '',
        venue: '',
        area: '',
        category: 'Music',
        price: '',
        url: '',
      },
      {
        title: '<img src=x onerror=alert(1)> Jazz night',
        description: 'Markup must be shown as text.',
        start_date: addDays(today, 1),
        end_date: addDays(today, 1),
        recurs_weekly: false,
        time: '8 PM',
        venue: 'The Nash',
        area: 'Phoenix',
        category: 'Not a category',
        price: '$20',
        url: 'https://example.org/jazz',
      },
    ],
    evergreen: [
      {
        title: 'Desert Botanical Garden',
        description: 'Trails through the Sonoran desert.',
        category: 'Outdoors',
        url: 'https://dbg.org',
      },
    ],
  };
}
