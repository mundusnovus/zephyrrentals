import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEdition, occurrences, presentEdition } from '../src/journal/edition.mjs';
import { generateEdition } from '../src/journal/generate.mjs';
import { createJournal } from '../src/journal/index.mjs';
import {
  addDays,
  arizonaHour,
  arizonaToday,
  daysBetween,
  formatDay,
  validDate,
} from '../src/time.mjs';
import { createWeather } from '../src/weather.mjs';
import {
  fakeAnthropic,
  sampleDraft,
  scratchDatabase,
  skipWithoutDatabase,
  startApp,
  testConfig,
} from './helpers.mjs';

const TODAY = '2026-12-03'; // a Thursday

test('Arizona time and calendar arithmetic', () => {
  assert.equal(arizonaToday(new Date('2026-12-04T06:30:00Z')), '2026-12-03');
  assert.equal(arizonaHour(new Date('2026-12-04T06:30:00Z')), 23);
  assert.equal(arizonaHour(new Date('2026-12-04T07:00:00Z')), 0);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysBetween('2026-12-03', '2027-01-02'), 30);
  assert.equal(formatDay(TODAY), 'Thursday, December 3, 2026');
  assert.equal(validDate('2028-02-29'), true);
  assert.equal(validDate('2027-02-29'), false);
});

test('a draft edition is cleaned before it is stored', () => {
  const edition = normalizeEdition(sampleDraft(TODAY, addDays), TODAY);
  assert.equal(edition.date, TODAY);
  assert.equal(edition.editorsNote.length, 2);
  // Links that are not plain web addresses are removed; bad dates are blanked.
  assert.equal(edition.news[1].url, '');
  assert.equal(edition.news[1].published, '');
  assert.equal(edition.news[0].url, 'https://www.scottsdaleaz.gov/news/canal');
  // Finished and undated events are dropped; the rest are in date order with stable ids.
  assert.deepEqual(
    edition.events.map((event) => event.title),
    [
      'Winter exhibition',
      '<img src=x onerror=alert(1)> Jazz night',
      'Old Town Farmers Market',
      'Desert Lights Festival',
    ],
  );
  assert.equal(edition.events[1].category, 'Community');
  assert.equal(edition.events[2].id, 'old-town-farmers-market-2026-12-05');
  assert.throws(() => normalizeEdition({ headline: 'Nothing to say' }, TODAY), /too thin/);
  assert.throws(() => normalizeEdition(null, TODAY), /too thin/);
});

test('events land on the right calendar days', () => {
  const edition = normalizeEdition(sampleDraft(TODAY, addDays), TODAY);
  const [exhibition, jazz, market, festival] = edition.events;
  assert.deepEqual(occurrences(jazz, TODAY, '2027-01-17'), ['2026-12-04']);
  assert.deepEqual(occurrences(festival, TODAY, '2027-01-17'), [
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
  ]);
  assert.deepEqual(occurrences(market, TODAY, '2026-12-27'), [
    '2026-12-05',
    '2026-12-12',
    '2026-12-19',
    '2026-12-26',
  ]);
  // A weekly event that started earlier still shows on its weekday from today onward.
  assert.deepEqual(occurrences({ ...market, startDate: '2026-11-07' }, TODAY, '2026-12-13'), [
    '2026-12-05',
    '2026-12-12',
  ]);
  assert.deepEqual(occurrences(exhibition, TODAY, '2027-01-17'), []);

  const shown = presentEdition(edition, TODAY);
  assert.equal(shown.isToday, true);
  assert.deepEqual(
    shown.ongoing.map((event) => event.title),
    ['Winter exhibition'],
  );
  assert.deepEqual(
    shown.events.map((event) => event.days[0]),
    ['2026-12-04', '2026-12-05', '2026-12-08'],
  );
  // Read a few days later, finished events are gone and the market shows its next date.
  const later = presentEdition(edition, '2026-12-09');
  assert.equal(later.isToday, false);
  assert.deepEqual(
    later.events.map((event) => [event.title, event.days[0]]),
    [
      ['Desert Lights Festival', '2026-12-09'],
      ['Old Town Farmers Market', '2026-12-12'],
    ],
  );
});

test('an edition is researched with web search, then written to the schema', async () => {
  const usage = { input_tokens: 10, output_tokens: 5, server_tool_use: { web_search_requests: 2 } };
  const anthropic = fakeAnthropic({
    research: [
      {
        stop_reason: 'pause_turn',
        content: [{ type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: {} }],
        usage,
      },
      {
        stop_reason: 'end_turn',
        content: [
          { type: 'text', text: 'NEWS\n' + 'Canal path reopens. https://example.org '.repeat(20) },
        ],
        usage,
      },
    ],
    draft: sampleDraft(TODAY, addDays),
  });
  const weather = { periods: [{ name: 'Today', summary: 'Sunny', temperature: 72, unit: 'F' }] };
  const { edition, usage: total } = await generateEdition({
    anthropic,
    model: 'claude-opus-5-5',
    date: TODAY,
    weather,
  });

  assert.equal(edition.headline, 'A bright, mild Thursday in Old Town');
  assert.deepEqual(
    total,
    { inputTokens: 120, outputTokens: 60, webSearches: 4 },
    'both research turns plus the writing call',
  );
  const [first, resumed] = anthropic.calls.stream;
  assert.equal(first.model, 'claude-opus-5-5');
  assert.equal(first.tools[0].type, 'web_search_20260209');
  assert.match(first.messages[0].content, /Thursday, December 3, 2026/);
  assert.match(first.messages[0].content, /Sunny, 72°F/);
  // A paused search turn is sent back so the server can continue it.
  assert.equal(resumed.messages.at(-1).role, 'assistant');
  assert.equal(resumed.messages.at(-1).content[0].type, 'server_tool_use');
  const [written] = anthropic.calls.parse;
  assert.match(written.messages[0].content, /<research_notes>\nNEWS/);
  assert.equal(written.output_config.format.type, 'json_schema');

  const declined = fakeAnthropic({ research: [{ stop_reason: 'refusal', content: [], usage }] });
  await assert.rejects(
    generateEdition({ anthropic: declined, model: 'm', date: TODAY }),
    /declined/,
  );
});

test('weather is cached and failures never throw into a page', async () => {
  let requests = 0;
  let healthy = true;
  let clock = 0;
  const fetchImpl = async (url) => {
    requests += 1;
    if (!healthy) return { ok: false, status: 503 };
    const body = url.includes('/points/')
      ? { properties: { forecast: 'https://api.weather.gov/gridpoints/PSR/1,1/forecast' } }
      : {
          properties: {
            periods: [
              {
                name: 'Today',
                isDaytime: true,
                temperature: 71.6,
                temperatureUnit: 'F',
                shortForecast: 'Sunny',
                probabilityOfPrecipitation: { value: null },
              },
            ],
          },
        };
    return { ok: true, json: async () => body };
  };
  const weather = createWeather({ fetchImpl, now: () => clock });
  assert.equal(weather.current(), null);
  await weather.refresh();
  assert.deepEqual(weather.current().periods[0], {
    name: 'Today',
    daytime: true,
    temperature: 72,
    unit: 'F',
    summary: 'Sunny',
    rainChance: 0,
  });
  assert.equal(requests, 2, 'concurrent callers share one lookup and one forecast request');
  healthy = false;
  clock = 2 * 3600_000;
  assert.equal(weather.current().periods[0].temperature, 72, 'a stale forecast is still shown');
  await assert.rejects(weather.refresh());
  clock = 7 * 3600_000;
  assert.equal(weather.current(), null, 'but not a very old one');
});

test(
  'the journal schedule, pages and failure handling',
  { skip: skipWithoutDatabase },
  async (t) => {
    const scratch = await scratchDatabase();
    t.after(() => scratch.drop());
    let clock = new Date('2026-12-03T11:00:00Z'); // 4 AM in Arizona
    let draft = sampleDraft(TODAY, addDays);
    let failure = null;
    const anthropic = fakeAnthropic({});
    const generate = async ({ date }) => {
      if (failure) throw failure;
      return {
        edition: normalizeEdition(draft, date),
        usage: { inputTokens: 1, outputTokens: 1, webSearches: 1 },
      };
    };
    const journal = createJournal({
      db: scratch.db,
      anthropic,
      config: testConfig(),
      weather: null,
      now: () => clock,
      generate,
    });

    await t.test('a new site writes its first edition straight away', async () => {
      assert.equal(await journal.latest(), null);
      assert.equal(await journal.tick(), true);
      assert.equal((await journal.latest()).headline, 'A bright, mild Thursday in Old Town');
      assert.equal(await journal.tick(), false, 'published editions are not rewritten');
    });

    await t.test('the next day waits for the morning hour, then publishes', async () => {
      clock = new Date('2026-12-04T11:59:00Z'); // 4:59 AM on the 4th
      assert.equal(await journal.tick(), false);
      assert.equal((await journal.latest()).isToday, false);
      clock = new Date('2026-12-04T12:01:00Z'); // 5:01 AM
      draft = {
        ...sampleDraft('2026-12-04', addDays),
        headline: 'Friday, and the weekend is close',
      };
      assert.equal(await journal.tick(), true);
      const latest = await journal.latest();
      assert.equal(latest.date, '2026-12-04');
      assert.equal(latest.isToday, true);
      assert.deepEqual(
        (await journal.recent()).map((entry) => entry.date),
        ['2026-12-04', '2026-12-03'],
      );
    });

    await t.test('a failed morning keeps yesterday up and retries later', async () => {
      clock = new Date('2026-12-05T13:00:00Z');
      failure = new Error('overloaded');
      assert.equal(await journal.tick(), false);
      assert.equal((await journal.latest()).date, '2026-12-04');
      const status = await journal.status();
      assert.equal(status.editions[0].status, 'failed');
      assert.equal(status.editions[0].error, 'overloaded');
      failure = null;
      assert.equal(await journal.tick(), false, 'not retried within the back-off window');
      await scratch.db.query(
        `update journal_editions set started_at = now() - interval '25 minutes' where edition_date = '2026-12-05'`,
      );
      assert.equal(await journal.tick(), true);
      assert.equal((await journal.latest()).date, '2026-12-05');
    });

    await t.test('journal and calendar pages show the edition and escape its text', async () => {
      const { base, close } = await startApp({ db: scratch.db, anthropic, now: () => clock });
      try {
        const home = await (await fetch(base + '/journal')).text();
        assert.match(home, /<h1>Friday, and the weekend is close<\/h1>/);
        assert.match(home, /Canal path reopens after resurfacing/);
        assert.match(home, /href="\/journal\/2026-12-04"/);
        const calendar = await (await fetch(base + '/journal/calendar')).text();
        assert.match(calendar, /Desert Lights Festival/);
        assert.match(calendar, /&lt;img src=x onerror=alert\(1\)&gt; Jazz night/);
        assert.ok(!calendar.includes('<img src=x'), 'model text never becomes markup');
        const embedded =
          /<script type="application\/json" id="journal-events">(.*?)<\/script>/s.exec(calendar)[1];
        assert.ok(!embedded.includes('<'), 'embedded data cannot close its script tag');
        assert.equal(JSON.parse(embedded).events.length, 3);

        const archived = await fetch(base + '/journal/2026-12-03');
        assert.equal(archived.status, 200);
        assert.match(await archived.text(), /past edition/);
        const current = await fetch(base + '/journal/2026-12-05', { redirect: 'manual' });
        assert.equal(current.headers.get('location'), '/journal');
        assert.equal((await fetch(base + '/journal/2026-11-01')).status, 404);

        const summary = await (await fetch(base + '/api/journal/today')).json();
        assert.equal(summary.edition.date, '2026-12-05');
        assert.equal(summary.concierge, true);

        const admin = {
          Authorization: 'Bearer test-admin-token',
          'Content-Type': 'application/json',
        };
        assert.equal(
          (
            await fetch(base + '/api/admin/journal', {
              method: 'POST',
              body: '{}',
              headers: { 'Content-Type': 'application/json' },
            })
          ).status,
          404,
        );
        assert.equal(
          (await fetch(base + '/api/admin/journal', { method: 'POST', body: '{}', headers: admin }))
            .status,
          202,
        );
      } finally {
        await close();
      }
    });
  },
);
