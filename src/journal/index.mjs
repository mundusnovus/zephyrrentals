import { arizonaHour, arizonaToday } from '../time.mjs';
import { presentEdition } from './edition.mjs';
import { generateEdition } from './generate.mjs';

const MAX_ATTEMPTS_PER_DAY = 4;
const RETRY_MINUTES = 20;
const TICK_MS = 5 * 60_000;

/**
 * Stores the daily editions and writes a new one each morning.
 *
 * The scheduler is a timer inside the web process. Every few minutes it asks:
 * is there a published edition for today's Arizona date? If not, and the
 * morning hour has passed, it claims the date in the database and generates
 * one. A failed attempt is retried a few times, and yesterday's edition stays
 * up in the meantime.
 */
export function createJournal({
  db,
  anthropic,
  config,
  weather,
  now = () => new Date(),
  generate = generateEdition,
}) {
  let timer = null;
  let running = null;
  let lastError = null;

  async function latestRow() {
    const { rows } = await db.query(
      'select edition_date, content, published_at from journal_editions where content is not null order by edition_date desc limit 1',
    );
    return rows[0] || null;
  }

  /** The newest edition, prepared for display today. Null before the first one exists. */
  async function latest() {
    const row = await latestRow();
    return row ? presentEdition(row.content, arizonaToday(now())) : null;
  }

  async function byDate(date) {
    const { rows } = await db.query(
      'select content from journal_editions where edition_date = $1 and content is not null',
      [date],
    );
    return rows[0] ? presentEdition(rows[0].content, rows[0].content.date) : null;
  }

  /** Recent editions for the archive list: [{ date, headline }]. */
  async function recent(limit = 10) {
    const { rows } = await db.query(
      `select edition_date as date, content->>'headline' as headline from journal_editions
       where content is not null order by edition_date desc limit $1`,
      [limit],
    );
    return rows;
  }

  /** Claims `date` for this process. Returns false if another attempt holds it or it is done. */
  async function claim(date, force) {
    const { rows } = await db.query(
      `insert into journal_editions as edition (edition_date, status, attempts)
       values ($1, 'generating', 1)
       on conflict (edition_date) do update
         set status = 'generating', attempts = case when $2 then 1 else edition.attempts + 1 end, started_at = now(), error = null
         where edition.status = 'failed'
            or (edition.status = 'generating' and edition.started_at < now() - interval '30 minutes')
            or ($2 and edition.status = 'published')
       returning attempts`,
      [date, force],
    );
    return rows.length > 0;
  }

  async function run(date, force) {
    if (!(await claim(date, force))) return false;
    console.log(`Journal: writing the ${date} edition with ${config.journalModel}…`);
    try {
      const forecast = weather ? await weather.refresh().catch(() => null) : null;
      const { edition, usage } = await generate({
        anthropic,
        model: config.journalModel,
        date,
        weather: forecast,
      });
      await db.query(
        `update journal_editions set status = 'published', content = $2, model = $3, usage = $4, error = null, published_at = now()
         where edition_date = $1`,
        [date, JSON.stringify(edition), config.journalModel, JSON.stringify(usage)],
      );
      lastError = null;
      console.log(
        `Journal: published ${date} (${edition.news.length} news, ${edition.events.length} events, ${usage.webSearches} searches, ${usage.inputTokens + usage.outputTokens} tokens).`,
      );
      return true;
    } catch (error) {
      lastError = { date, message: String(error?.message || error), at: now().toISOString() };
      console.error(`Journal: the ${date} edition failed: ${lastError.message}`);
      await db
        .query(
          `update journal_editions set status = 'failed', error = $2 where edition_date = $1`,
          [date, lastError.message],
        )
        .catch(() => {});
      return false;
    }
  }

  /** Generates today's edition now. With `force`, replaces one already published. */
  function generateNow({ force = false } = {}) {
    if (!anthropic) return Promise.resolve(false);
    if (!running) {
      running = run(arizonaToday(now()), force).finally(() => {
        running = null;
      });
    }
    return running;
  }

  /** One pass of the scheduler. Exposed so tests can drive it directly. */
  async function tick() {
    if (!anthropic || running) return false;
    const current = now();
    const today = arizonaToday(current);
    const { rows } = await db.query(
      `select status, attempts, extract(epoch from now() - started_at) / 60 as minutes_ago
       from journal_editions where edition_date = $1`,
      [today],
    );
    const row = rows[0];
    if (row?.status === 'published') return false;
    if (row && (row.attempts >= MAX_ATTEMPTS_PER_DAY || row.minutes_ago < RETRY_MINUTES))
      return false;
    // Before the morning hour, yesterday's edition is still the current one.
    // On a brand-new site there is nothing to show, so write the first edition straight away.
    if (arizonaHour(current) < config.journalHour && (await latestRow())) return false;
    return generateNow();
  }

  function start() {
    if (!anthropic || timer) return;
    const safeTick = () =>
      tick().catch((error) => console.error('Journal scheduler error:', error.message));
    setTimeout(safeTick, 5_000).unref();
    timer = setInterval(safeTick, TICK_MS);
    timer.unref();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  async function status() {
    const { rows } = await db.query(
      `select edition_date as date, status, attempts, model, usage, error, published_at
       from journal_editions order by edition_date desc limit 5`,
    );
    return { enabled: Boolean(anthropic), generating: Boolean(running), lastError, editions: rows };
  }

  return {
    latest,
    byDate,
    recent,
    tick,
    generateNow,
    start,
    stop,
    status,
    isWriting: () => Boolean(running),
  };
}
