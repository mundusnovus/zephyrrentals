// Scottsdale keeps Mountain Standard Time all year. Every "today" on the site is an Arizona day.
const ZONE = 'America/Phoenix';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});
const clockFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  weekday: 'long',
  hour: 'numeric',
  minute: '2-digit',
});

/** Today's calendar date in Arizona, as YYYY-MM-DD. */
export const arizonaToday = (date = new Date()) => dayFormat.format(date);
/** The current hour in Arizona, 0 to 23. */
export const arizonaHour = (date = new Date()) => Number(hourFormat.format(date));
/** For example "Thursday 7:42 AM". */
export const arizonaClock = (date = new Date()) => clockFormat.format(date);

/** True for a real calendar date written as YYYY-MM-DD. */
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T12:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

// Calendar arithmetic is done at noon UTC so it can never slip across a day boundary.
const atNoon = (day) => new Date(day + 'T12:00:00Z');

export function addDays(day, count) {
  const date = atNoon(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export const daysBetween = (from, to) => Math.round((atNoon(to) - atNoon(from)) / 86_400_000);

/** Formats a YYYY-MM-DD day, e.g. formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' }). */
export function formatDay(
  day,
  options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(atNoon(day));
}
