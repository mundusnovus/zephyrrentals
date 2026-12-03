import { addDays, daysBetween, validDate } from '../time.mjs';

export const EVENT_CATEGORIES = [
  'Music',
  'Arts & culture',
  'Food & drink',
  'Outdoors',
  'Markets & shopping',
  'Sports',
  'Festivals',
  'Family',
  'Nightlife',
  'Community',
];

const text = (description) => ({ type: 'string', description });
const list = (description, properties) => ({
  type: 'array',
  description,
  items: {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  },
});

/** The shape Claude writes each edition in. Sent to the API as a structured-output schema. */
export const editionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'dek', 'editors_note', 'today', 'news', 'events', 'evergreen'],
  properties: {
    headline: text('A short, specific headline for today in Scottsdale. Under 70 characters.'),
    dek: text('One sentence that sets up the day for a guest.'),
    editors_note: text(
      'Two short paragraphs separated by a blank line: what kind of day it is and how a guest might spend it.',
    ),
    today: list('Two to four things worth doing today or tonight.', {
      title: text('Name of the thing to do.'),
      description: text('One or two sentences.'),
      when: text('Plain-language time, e.g. "Tonight, 6 to 9 PM". Empty if any time works.'),
      where: text('Venue or place name.'),
      url: text('Official page from the research notes, or empty.'),
    }),
    news: list('Four to seven local news items a visitor would care about.', {
      title: text('Headline, rewritten in your own words.'),
      summary: text('Two or three sentences, in your own words.'),
      source: text('Publication or organisation name.'),
      url: text('Link to the source article.'),
      published: text('Publication date as YYYY-MM-DD, or empty if the notes do not say.'),
    }),
    events: list('Upcoming events over roughly the next five weeks, soonest first.', {
      title: text('Event name.'),
      description: text('One or two sentences on what it is and why a guest might go.'),
      start_date: text('First day, YYYY-MM-DD.'),
      end_date: text(
        'Last day, YYYY-MM-DD. Same as start_date for one-day events. Empty for a weekly event with no announced end.',
      ),
      recurs_weekly: {
        type: 'boolean',
        description:
          'True when it repeats every week on the weekday of start_date (a weekly market or art walk).',
      },
      time: text('Plain-language hours, e.g. "7 to 9 PM". Empty if not known.'),
      venue: text('Venue name.'),
      area: text('Neighbourhood or city, e.g. "Old Town Scottsdale".'),
      category: { type: 'string', enum: EVENT_CATEGORIES },
      price: text('For example "Free" or "From $25". Empty if not known.'),
      url: text('Official event or ticket page from the research notes.'),
    }),
    evergreen: list('Three to five things that are always worth a guest’s time nearby.', {
      title: text('Name of the place or activity.'),
      description: text('One or two sentences.'),
      category: text('A short label such as "Outdoors" or "Coffee".'),
      url: text('Official page, or empty.'),
    }),
  },
};

const clean = (value, max) =>
  String(value ?? '')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max)
    // Cutting at a fixed length can split an emoji in two; the database rejects the stray half.
    .toWellFormed();
const line = (value, max) => clean(value, max).replace(/\s+/g, ' ');

/** Only plain web links are kept; anything else becomes an empty string. */
function link(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    return ['http:', 'https:'].includes(url.protocol) && url.href.length <= 600 ? url.href : '';
  } catch {
    return '';
  }
}

const slug = (value) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'event';

const items = (value) =>
  Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];

/**
 * Turns the model's draft into the edition that is stored and shown. Text is
 * trimmed, links are restricted to http(s), impossible or finished dates are
 * dropped. Nothing from the model reaches a page without passing through here.
 */
export function normalizeEdition(raw, editionDate) {
  const draft = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();

  const events = items(draft.events)
    .map((event) => {
      const start = clean(event.start_date, 10);
      if (!validDate(start)) return null;
      const weekly = event.recurs_weekly === true;
      let end = clean(event.end_date, 10);
      if (!validDate(end) || end < start) end = weekly ? '' : start;
      return {
        title: line(event.title, 120),
        description: line(event.description, 420),
        startDate: start,
        endDate: end,
        weekly,
        time: line(event.time, 80),
        venue: line(event.venue, 100),
        area: line(event.area, 80),
        category: EVENT_CATEGORIES.includes(event.category) ? event.category : 'Community',
        price: line(event.price, 60),
        url: link(event.url),
      };
    })
    .filter((event) => event && event.title)
    // Finished before this edition, or too far off to be useful yet.
    .filter(
      (event) =>
        (event.endDate === '' || event.endDate >= editionDate) &&
        daysBetween(editionDate, event.startDate) <= 75,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title))
    .slice(0, 40)
    .map((event) => {
      let id = slug(event.title) + '-' + event.startDate;
      while (seen.has(id)) id += '-2';
      seen.add(id);
      return { id, ...event };
    });

  const edition = {
    date: editionDate,
    headline: line(draft.headline, 120),
    dek: line(draft.dek, 260),
    editorsNote: clean(draft.editors_note, 1400)
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3),
    today: items(draft.today)
      .map((item) => ({
        title: line(item.title, 120),
        description: line(item.description, 420),
        when: line(item.when, 80),
        where: line(item.where, 100),
        url: link(item.url),
      }))
      .filter((item) => item.title && item.description)
      .slice(0, 5),
    news: items(draft.news)
      .map((item) => ({
        title: line(item.title, 160),
        summary: line(item.summary, 600),
        source: line(item.source, 80),
        url: link(item.url),
        published: validDate(clean(item.published, 10)) ? clean(item.published, 10) : '',
      }))
      .filter((item) => item.title && item.summary)
      .slice(0, 8),
    events,
    evergreen: items(draft.evergreen)
      .map((item) => ({
        title: line(item.title, 120),
        description: line(item.description, 420),
        category: line(item.category, 40),
        url: link(item.url),
      }))
      .filter((item) => item.title && item.description)
      .slice(0, 6),
  };

  if (!edition.headline || edition.news.length + edition.events.length + edition.today.length < 3) {
    throw new Error('The drafted edition was too thin to publish.');
  }
  return edition;
}

/** An event that runs for more than a week is listed as "on now" rather than on every day. */
export const isOngoing = (event) =>
  !event.weekly && daysBetween(event.startDate, event.endDate || event.startDate) > 6;

/** The days, between `from` and `to` inclusive, on which an event should appear in the calendar. */
export function occurrences(event, from, to) {
  if (isOngoing(event)) return [];
  const last = event.endDate && event.endDate < to ? event.endDate : to;
  const days = [];
  if (event.weekly) {
    let day = event.startDate;
    if (day < from) day = addDays(day, Math.ceil(daysBetween(day, from) / 7) * 7);
    for (; day <= last; day = addDays(day, 7)) days.push(day);
    return days;
  }
  const end = event.endDate || event.startDate;
  for (
    let day = event.startDate < from ? from : event.startDate;
    day <= end && day <= to;
    day = addDays(day, 1)
  ) {
    days.push(day);
  }
  return days;
}

const CALENDAR_DAYS = 45;

/**
 * Prepares a stored edition for display on `today`. If the newest edition is a
 * day or two old, events that have already finished are left out.
 */
export function presentEdition(edition, today) {
  const from = today > edition.date ? today : edition.date;
  const to = addDays(from, CALENDAR_DAYS);
  const dated = [];
  const ongoing = [];
  for (const event of edition.events) {
    if (isOngoing(event)) {
      if (event.endDate >= from && event.startDate <= to) ongoing.push(event);
      continue;
    }
    const days = occurrences(event, from, to);
    if (days.length) dated.push({ ...event, days });
  }
  dated.sort((a, b) => a.days[0].localeCompare(b.days[0]) || a.title.localeCompare(b.title));
  return {
    ...edition,
    isToday: edition.date === today,
    calendarFrom: from,
    calendarTo: to,
    events: dated,
    ongoing,
  };
}
