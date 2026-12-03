import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { company } from '../../data/site.mjs';
import { formatDay } from '../time.mjs';
import { editionSchema, normalizeEdition } from './edition.mjs';

// If Claude's safety classifiers decline a request, the API retries it on its
// recommended fallback model rather than returning nothing.
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
const PLACE = `${company.property}, ${company.address}, ${company.city}, ${company.state} ${company.zip}`;
const MAX_CONTINUATIONS = 6;

const RESEARCH_SYSTEM = `You research the morning edition of The Zephyr Daily, a local guide read by guests staying at ${PLACE}. The lofts sit beside the Indian Bend Wash Greenbelt, a short drive or rideshare from Old Town Scottsdale.

Guests are visitors: couples, friends and families in town for a few days, deciding what to do today and this week. Your notes are handed to an editor who writes the edition from them and cannot search, so everything the edition needs must be in your notes.

Search the web for what is current. Prefer primary and official sources: the City of Scottsdale, Experience Scottsdale, Old Town Scottsdale, Scottsdale Arts, venue and organiser pages, and established local newsrooms covering Scottsdale and the Phoenix area. Read dates from the pages themselves. An event listing from a previous year is a common trap, so confirm the year. If you cannot confirm a date, leave the item out.

Gather:
1. Local news from the last few days that matters to a visitor: openings and closures, road and transit changes, weather, city and neighbourhood news, sport and culture. Leave out crime-blotter items and partisan politics unless they change what a visitor can do.
2. What is on today and tonight.
3. Events over the next five weeks within easy reach of the lofts: Old Town, Scottsdale, and the best of the Phoenix area. Include recurring fixtures that are currently running, such as a weekly art walk or farmers' market, and note that they recur.
4. A few evergreen things that are good on any day this time of year.

Write your findings as plain notes under the headings NEWS, TODAY, EVENTS and EVERGREEN. For every item give the facts, exact dates as YYYY-MM-DD, times, venue, price if stated, and the URL of the page that confirms it. Breadth matters: aim for at least five news items and fifteen dated events when the sources support it.`;

const WRITER_SYSTEM = `You are the editor of The Zephyr Daily, the morning guide for guests at ${PLACE}.

Write today's edition from the research notes you are given. The notes are your only source: every news item, event, date, time, price and link must come from them. If the notes are thin in a section, write a shorter section. Do not fill gaps from memory, and never invent a link.

Voice: a well-travelled friend who lives nearby. Warm, calm and specific. Plain sentences, no hype, no exclamation marks, no emoji. Rewrite news in your own words and name the source.

Guests read this on their phones over coffee, so lead with what is most useful today.`;

const usageOf = (message) => ({
  input: (message.usage?.input_tokens || 0) + (message.usage?.cache_read_input_tokens || 0),
  output: message.usage?.output_tokens || 0,
  searches: message.usage?.server_tool_use?.web_search_requests || 0,
});

function weatherLine(weather) {
  if (!weather?.periods?.length) return '';
  const periods = weather.periods
    .slice(0, 3)
    .map((period) => `${period.name}: ${period.summary}, ${period.temperature}°${period.unit}`)
    .join('. ');
  return `\n\nNational Weather Service forecast for the lofts: ${periods}.`;
}

/** Step one: Claude searches the web and returns research notes with sources. */
async function research({ anthropic, model, date, weather }) {
  const messages = [
    {
      role: 'user',
      content: `Today is ${formatDay(date)} (${date}), Arizona time. Research today's edition.${weatherLine(weather)}`,
    },
  ];
  const usage = { input: 0, output: 0, searches: 0 };
  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn += 1) {
    const stream = anthropic.beta.messages.stream({
      ...FALLBACK,
      model,
      max_tokens: 32_000,
      output_config: { effort: 'high' },
      system: RESEARCH_SYSTEM,
      tools: [
        {
          type: 'web_search_20260209',
          name: 'web_search',
          max_uses: 14,
          user_location: {
            type: 'approximate',
            city: company.city,
            region: company.state,
            country: 'US',
            timezone: 'America/Phoenix',
          },
        },
      ],
      messages,
    });
    const message = await stream.finalMessage();
    const used = usageOf(message);
    for (const key of Object.keys(usage)) usage[key] += used[key];

    if (message.stop_reason === 'refusal') throw new Error('The research request was declined.');
    // A long search turn can pause; sending it back lets the server continue where it stopped.
    if (message.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: message.content });
      continue;
    }
    const notes = message.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
      .trim();
    if (notes.length < 400) throw new Error('The research came back empty.');
    return { notes, usage };
  }
  throw new Error('The research did not finish.');
}

/** Step two: Claude writes the edition from the notes, in the edition schema. */
async function write({ anthropic, model, date, weather, notes }) {
  const message = await anthropic.beta.messages.parse({
    ...FALLBACK,
    model,
    max_tokens: 16_000,
    output_config: { effort: 'medium', format: jsonSchemaOutputFormat(editionSchema) },
    system: WRITER_SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Today is ${formatDay(date)} (${date}), Arizona time.${weatherLine(weather)}\n\n<research_notes>\n${notes}\n</research_notes>\n\nWrite today's edition.`,
      },
    ],
  });
  if (message.stop_reason === 'refusal') throw new Error('The writing request was declined.');
  if (message.stop_reason === 'max_tokens' || !message.parsed_output) {
    throw new Error('The edition draft was incomplete.');
  }
  return { draft: message.parsed_output, usage: usageOf(message) };
}

/**
 * Researches and writes the edition for `date`. Returns the normalized edition
 * plus token usage. Throws if either step fails; the scheduler retries later.
 */
export async function generateEdition({ anthropic, model, date, weather }) {
  const researched = await research({ anthropic, model, date, weather });
  const written = await write({ anthropic, model, date, weather, notes: researched.notes });
  return {
    edition: normalizeEdition(written.draft, date),
    usage: {
      inputTokens: researched.usage.input + written.usage.input,
      outputTokens: researched.usage.output + written.usage.output,
      webSearches: researched.usage.searches,
    },
  };
}
