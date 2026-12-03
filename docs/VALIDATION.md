# Release validation

Checked for the 2.0 release (accounts, lounge, journal, concierge).

## Automated (`npm test`, 43 tests)

- Booking: calendar dates, the Arizona day boundary, all three Guesty listing IDs, rejected dates, guests and units.
- Site: every page returns 200 and every local link and asset on every page resolves; legacy redirects; source files are not served; Brotli, ETag revalidation and long-lived caching of hashed assets; every icon used exists in the sprite.
- Accounts: sign-up code required; field validation; eight one-time backup codes; passwords and codes stored only as hashes; duplicate emails; sign-in and sign-out; cross-site and non-JSON writes refused; profile, password and backup-code changes; recovery with a backup code works once and signs out other sessions; account deletion removes the guest's messages.
- Lounge: sign-in required; message cleaning and limits; guests remove only their own messages, hosts any; live delivery over server-sent events.
- Journal: draft cleaning (links, dates, categories); weekly, multi-day and long-running events on the right calendar days; the research and writing calls, including a paused search turn; the schedule (first edition at once, later ones after the morning hour, retry after failure with yesterday's edition kept up); pages escape model text.
- Concierge: streamed answers; the prompt contains the site's data with the unchanging part cacheable; malformed conversations refused; daily limit; failures end politely.

- Hardening, from an independent review before release: visitor addresses taken only from real IPs with IPv6 grouped by network; wrong guesses from elsewhere cannot lock a guest out; open lounge connections close when a session ends; cancelled photo downloads release their files; long and slash-filled addresses answered quickly; the concierge's daily cap survives a restart; reserved host names; guest removal by the hosts.

Claude is replaced by a stand-in in tests. Database tests run against Postgres 16.

## In a browser (Chromium, 1280px and 390px)

- Sign-up with a wrong code (error shown on the field) and a right one; backup codes shown with copy, download and print; "Continue" stays disabled until the guest confirms they are saved.
- Two guests in two browsers: messages, kinds, host badge, loft badge and live presence; a host removing a guest's message disappears from the guest's screen without a reload.
- Account page, sign-out, and password recovery with a backup code.
- Concierge: opens, streams, renders bold, lists and links, and keeps the conversation across page changes. Full-screen on a phone.
- Journal and calendar: month grid, day and category filters, "add to calendar" downloads a valid `.ics` file.
- No console errors on any page.

## On the live site, after deploy

- Every page returns 200 on zephyr.rentals. Railway's edge overwrites `X-Real-IP`, so per-visitor limits cannot be dodged by sending that header.
- The first edition of the journal was researched and written by Claude Opus on the first attempt (7 news items, 31 dated events, 9 long-running ones).
- The concierge answered a real question through Claude Sonnet, using the guide and the forecast.
- All three in-loft sign-up codes created accounts; a wrong code was refused; lounge posting and backup-code recovery worked. The throwaway accounts were removed afterwards.
