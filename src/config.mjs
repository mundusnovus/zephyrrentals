const list = (value) =>
  String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const number = (value, fallback) => {
  const parsed = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * Everything the server reads from the environment, in one place.
 * Features switch themselves off when their setting is missing, so the
 * brochure pages and booking handoff run with no configuration at all.
 */
export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  return {
    production,
    port: number(env.PORT, 4347),
    databaseUrl: env.DATABASE_URL || '',
    anthropicApiKey: env.ANTHROPIC_API_KEY || '',
    // Codes hosts hand to guests; HOST_SIGNUP_CODES create host accounts that can moderate.
    signupCodes: list(env.SIGNUP_CODES),
    hostSignupCodes: list(env.HOST_SIGNUP_CODES),
    adminToken: env.ADMIN_TOKEN || '',
    journalModel: env.JOURNAL_MODEL || 'claude-opus-5-5',
    conciergeModel: env.CONCIERGE_MODEL || 'claude-sonnet-5-5',
    // Hour of the day, Arizona time, after which the day's edition is written.
    journalHour: number(env.JOURNAL_HOUR, 5),
    conciergeDailyLimit: number(env.CONCIERGE_DAILY_LIMIT, 1500),
    secureCookies: production,
    trustProxy: production,
  };
}
