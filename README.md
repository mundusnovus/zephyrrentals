# Zephyr Rentals

The website for the Old Town Lofts at 7858 E Glenrosa Ave, Scottsdale, Arizona: [zephyr.rentals](https://zephyr.rentals). Three lofts, a local guide, a daily journal with an event calendar, an AI concierge, and a private group chat for guests.

## What is on the site

| Part | Where | Needs |
| --- | --- | --- |
| The lofts, 154 photographs, booking handoff to Guesty | `/lofts`, `/gallery`, `/book` | nothing |
| Local guide: 33 dining picks, things to do, the stay guide | `/guide/*` | nothing |
| **The Zephyr Daily**: local news, the day's picks and an event calendar, rewritten every morning by Claude Opus with web search | `/journal`, `/journal/calendar` | database, `ANTHROPIC_API_KEY` |
| **Concierge**: a chat panel on every page, answered by Claude Sonnet from the site's own data, the forecast and the day's journal | every page | `ANTHROPIC_API_KEY` |
| **Guest lounge**: a group chat for guests with an account | `/lounge` | database, `SIGNUP_CODES` |
| Guest accounts: sign-up code, name, email, password, backup codes | `/lounge/join`, `/account` | database, `SIGNUP_CODES` |
| Welcome page for each loft, for the QR code on the in-loft card | `/welcome/1` to `/welcome/3` | nothing |

Only the lounge needs an account. Each feature switches itself off cleanly when its setting is missing, so the brochure pages and booking always work.

## Run it locally

Requires Node.js 22 or newer (production runs Node 24).

```sh
npm install
npm run build        # prerenders the static pages into dist/
npm start            # http://localhost:4347
```

That runs the brochure site. For accounts, the lounge and the journal, point it at Postgres and add the other settings (see `.env.example`):

```sh
DATABASE_URL=postgres://postgres@localhost:5432/zephyr \
SIGNUP_CODES=TRY-ME-123 \
ANTHROPIC_API_KEY=sk-ant-... \
npm start
```

The schema is created and upgraded automatically at start-up.

```sh
TEST_DATABASE_URL=postgres://postgres@localhost:5432/zephyr_test npm test
```

Tests that need Postgres are skipped when `TEST_DATABASE_URL` is unset. Claude is replaced by a stand-in in tests, so they cost nothing to run.

## Settings

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. |
| `ANTHROPIC_API_KEY` | Claude API key for the concierge and the journal. |
| `SIGNUP_CODES` | Comma-separated sign-up codes you give to guests. They never expire; remove one from the list to retire it. Case and punctuation are ignored, so `ZR1-K7QM-X3PD` and `zr1 k7qm x3pd` are the same code. |
| `HOST_SIGNUP_CODES` | Codes that create **host** accounts. Hosts get a badge in the lounge and can remove any message. |
| `ADMIN_TOKEN` | Protects the admin endpoints below. |
| `JOURNAL_HOUR` | Arizona hour after which the day's edition is written. Default `5`. |
| `CONCIERGE_DAILY_LIMIT` | Total concierge answers per day across all visitors, which caps what the concierge can cost. Default `600`. Each visitor is also limited to 50 a day. |
| `JOURNAL_MODEL`, `CONCIERGE_MODEL` | Default `claude-opus-5-5` and `claude-sonnet-5-5`. |

## How the pieces work

**Pages.** `scripts/build.mjs` prerenders every page that is the same for all visitors into `dist/`. The server (`src/app.mjs`) serves those compressed from memory and renders the journal and calendar per request from the database. Templates live in `src/pages/`, content in `data/`, browser code and styles in `public/`.

**The Zephyr Daily** (`src/journal/`). A timer in the web process checks every five minutes whether today's edition (Arizona date) exists. After `JOURNAL_HOUR` it writes one in two steps: Claude Opus researches with web search and returns notes with sources; a second call writes the edition from those notes into a fixed JSON shape. Everything is then cleaned in `edition.mjs` (plain web links only, real dates only, finished events dropped) before it is stored, and escaped again when shown. If a morning fails it is retried up to four times and yesterday's edition stays up. A new site writes its first edition as soon as it starts. Web search must be enabled for the API key's organisation in the Claude Console. The first live edition used 14 searches and about 775,000 input tokens, which is roughly $3 to $4 at current Opus prices, so budget around $100 a month. To spend less, lower `max_uses` or the research `effort` in `generate.mjs`.

**Concierge** (`src/concierge.mjs`). The prompt is built from the same data files as the website, plus the forecast and the current edition, so the concierge and the pages agree. Conversations are kept in the visitor's browser tab and are not stored on the server. It is limited per visitor and per day.

**Accounts** (`src/accounts.mjs`). A guest signs up with a sign-up code, name, email and password, and may opt in to marketing email (off by default, recorded with a timestamp in `users.marketing_opt_in`). No email is sent. Instead the guest is shown eight one-time backup codes; any one of them resets a forgotten password at `/lounge/recover`. Passwords are stored with scrypt, sessions and backup codes as SHA-256 hashes.

**Lounge** (`src/lounge.mjs`). One shared conversation. Messages arrive live over server-sent events. Guests can remove their own messages and hosts can remove any. The listener list is held in memory, so the service should stay at one replica.

**Weather** (`src/weather.mjs`). The US National Weather Service forecast for the address, cached in memory. No key needed.

## Hosting on Railway

The `Zephyr Rentals` project has two services: this site (built from the `Dockerfile`, health check `/api/health`) and Postgres. Set the variables above on the site service, with `DATABASE_URL` as `${{Postgres.DATABASE_URL}}`. Changing a variable redeploys the site, which is how sign-up codes are rotated.

A few endpoints help with operations. All need `Authorization: Bearer $ADMIN_TOKEN`:

```sh
# What is configured, guest and message counts, the last few editions and any error
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://zephyr.rentals/api/admin/status

# Rewrite today's edition now
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{}' \
  https://zephyr.rentals/api/admin/journal

# Every guest account, with email and marketing choice
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://zephyr.rentals/api/admin/guests

# Remove a guest (their account, sessions and lounge messages) by the id from the list
curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" https://zephyr.rentals/api/admin/guests/12
```

Sign-up codes do not expire and neither do accounts, so a past guest keeps lounge access until you remove them. Use long random codes: they are the only thing between the public and a lounge account.

Guest emails and marketing choices are in the `users` table, which you can browse or export from the Postgres service's Data tab in Railway.

## In-loft welcome cards

`scripts/print-cards.mjs` makes a 4×6 and a 5×7 print-ready PDF for each loft, with a QR code to that loft's welcome page and its sign-up code. See the comment at the top of the script.

## Media and licensing

See [content sources](docs/CONTENT-SOURCES.md) and [brand provenance](docs/BRAND.md). Source code is GPL-3.0. Property and venue photography are supplied business content; the code licence does not grant rights to those images.
