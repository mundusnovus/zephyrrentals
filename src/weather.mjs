// Forecast for the lofts from the US National Weather Service (api.weather.gov),
// a free public service that needs no key. Coordinates are 7858 E Glenrosa Ave.
const POINT = 'https://api.weather.gov/points/33.4990,-111.9110';
const HEADERS = { 'User-Agent': 'zephyr-rentals-guest-guide', Accept: 'application/geo+json' };
const FRESH_MS = 45 * 60_000;
const USABLE_MS = 6 * 3600_000;

/**
 * Keeps a recent forecast in memory. `current()` never waits on the network:
 * it returns what is cached and refreshes in the background when that is stale,
 * so a slow weather service cannot slow a page down.
 */
export function createWeather({ fetchImpl = fetch, now = Date.now } = {}) {
  let forecastUrl = null;
  let cached = null;
  let pending = null;

  async function getJson(url) {
    const response = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error('Weather service responded ' + response.status);
    return response.json();
  }

  async function load() {
    forecastUrl ||= (await getJson(POINT)).properties.forecast;
    const forecast = await getJson(forecastUrl);
    const periods = forecast.properties.periods.slice(0, 6).map((period) => ({
      name: String(period.name),
      daytime: Boolean(period.isDaytime),
      temperature: Math.round(Number(period.temperature)),
      unit: period.temperatureUnit === 'C' ? 'C' : 'F',
      summary: String(period.shortForecast).slice(0, 80),
      rainChance: Number(period.probabilityOfPrecipitation?.value) || 0,
    }));
    if (!periods.length || !Number.isFinite(periods[0].temperature))
      throw new Error('Weather forecast was empty');
    cached = { fetchedAt: now(), periods };
    return cached;
  }

  /** Fetches a fresh forecast, sharing one request between concurrent callers. */
  function refresh() {
    pending ||= load().finally(() => {
      pending = null;
    });
    return pending;
  }

  /** The latest forecast we hold, or null. Triggers a background refresh when stale. */
  function current() {
    const age = cached ? now() - cached.fetchedAt : Infinity;
    if (age > FRESH_MS) refresh().catch(() => {});
    return age < USABLE_MS ? cached : null;
  }

  return { current, refresh };
}
