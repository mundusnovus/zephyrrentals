import Anthropic from '@anthropic-ai/sdk';
import { createApp } from './src/app.mjs';
import { loadConfig } from './src/config.mjs';
import { createDb } from './src/db.mjs';
import { createWeather } from './src/weather.mjs';

const config = loadConfig();

let db = null;
if (config.databaseUrl) {
  db = createDb(config.databaseUrl);
  await db.migrate();
} else {
  console.warn(
    'DATABASE_URL is not set: guest accounts, the lounge and the journal are switched off.',
  );
}

let anthropic = null;
if (config.anthropicApiKey) {
  anthropic = new Anthropic({ apiKey: config.anthropicApiKey });
} else {
  console.warn(
    'ANTHROPIC_API_KEY is not set: the concierge and the daily journal are switched off.',
  );
}
if (db && !config.signupCodes.length && !config.hostSignupCodes.length) {
  console.warn('SIGNUP_CODES is not set: nobody can create a guest account yet.');
}

const app = createApp({ config, db, anthropic, weather: createWeather() });
app.server.listen(config.port, '0.0.0.0', () => {
  console.log('Zephyr Rentals is ready at http://localhost:' + config.port);
  app.start();
});

// Railway sends SIGTERM before replacing a deployment; finish up and let go of the database.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    await app.close();
    await db?.close();
    process.exit(0);
  });
}
