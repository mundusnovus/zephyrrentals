import { formatDay } from '../time.mjs';
import { arrow, e, icon, page, photo } from './site.mjs';

const OLD_TOWN_CALENDAR = 'https://calendar.oldtownscottsdaleaz.com/scotaz';
const mapLink = (query) => 'https://maps.apple.com/?q=' + encodeURIComponent(query + ' Arizona');
const external = (url, label, cls = '') =>
  url
    ? `<a ${cls ? `class="${cls}" ` : ''}href="${e(url)}" target="_blank" rel="noopener noreferrer">${label} ${arrow}</a>`
    : '';
const safeJSON = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

function weatherChip(weather) {
  if (!weather?.periods?.length) return '';
  const [first, second] = weather.periods;
  const part = (period) =>
    `${e(period.name)} <strong>${period.temperature}°</strong> ${e(period.summary)}`;
  return `<p class="weather-chip">${icon(first.daytime ? 'sun' : 'moon')}<span>${part(first)}</span>${second ? `<span>${part(second)}</span>` : ''}</p>`;
}

/** Shown before the first edition exists, or when the journal is switched off. */
function emptyJournal(active, title) {
  return page({
    title,
    description:
      'Local news, daily picks and an event calendar for guests of the Old Town Lofts in Scottsdale.',
    path: active === 'calendar' ? '/journal/calendar' : '/journal',
    active: 'journal',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">THE ZEPHYR DAILY · SCOTTSDALE, ARIZONA</p><h1>The first edition<br> <span>is on its way.</span></h1><p>Each morning we gather the local news, the day’s best ideas and what’s coming up around the lofts.<br> Today’s edition is not out yet. Please look in again shortly.</p><div class="hero-actions"><a class="button primary" href="/guide/explore">Explore the local guide ${icon('arrow')}</a>${external(OLD_TOWN_CALENDAR, 'Old Town’s own calendar', 'text-link')}</div></section>`,
  });
}

function dateBlock(day) {
  return `<div class="event-date" data-event-date><span>${formatDay(day, { month: 'short' }).toUpperCase()}</span><strong>${formatDay(day, { day: 'numeric' })}</strong><small>${formatDay(day, { weekday: 'short' })}</small></div>`;
}

function eventWhen(event) {
  if (event.weekly) return `Every ${formatDay(event.startDate, { weekday: 'long' })}`;
  const last = event.days[event.days.length - 1];
  if (event.days.length > 1) {
    return `${formatDay(event.days[0], { month: 'short', day: 'numeric' })} to ${formatDay(last, { month: 'short', day: 'numeric' })}`;
  }
  return '';
}

function eventCard(event) {
  const meta = [eventWhen(event), event.time, event.price].filter(Boolean).map(e).join(' · ');
  const where = [event.venue, event.area].filter(Boolean).join(' · ');
  return `<li class="event-card" id="${e(event.id)}" data-event="${e(event.id)}" data-days="${event.days.join(' ')}" data-category="${e(event.category)}">${dateBlock(event.days[0])}<div class="event-body"><p class="event-meta"><span class="event-category" data-tone="${e(event.category)}">${e(event.category)}</span>${meta}</p><h3>${e(event.title)}</h3><p>${e(event.description)}</p>${where ? `<p class="event-where">${icon('pin')}${e(where)}</p>` : ''}<div class="event-actions">${external(event.url, 'Details')}<button type="button" data-add-to-calendar="${e(event.id)}">${icon('calendar')}Add to calendar</button>${event.venue ? `<a href="${mapLink(event.venue + ' ' + event.area)}" target="_blank" rel="noopener noreferrer">${icon('pin')}Map</a>` : ''}</div></div></li>`;
}

const ongoingCard = (event) =>
  `<article class="ongoing-card"><p class="event-meta"><span class="event-category" data-tone="${e(event.category)}">${e(event.category)}</span>Until ${formatDay(event.endDate, { month: 'long', day: 'numeric' })}</p><h3>${e(event.title)}</h3><p>${e(event.description)}</p><p class="event-where">${icon('pin')}${e([event.venue, event.area].filter(Boolean).join(' · '))}</p>${external(event.url, 'Details', 'text-link')}</article>`;

const aiNote = (edition) =>
  `<p class="guide-disclaimer journal-disclaimer">${icon('sparkle')}<span>The Zephyr Daily is researched and written each morning by Claude, an AI model made by Anthropic, from public sources on ${formatDay(edition.date, { month: 'long', day: 'numeric' })}. Schedules change and AI can make mistakes, so please confirm times, prices and tickets with the organiser before you set out.</span></p>`;

export function journalPage({ edition, recent = [], weather = null, archived = false }) {
  if (!edition) return emptyJournal('journal', 'The Zephyr Daily');
  const path = archived ? '/journal/' + edition.date : '/journal';
  const comingUp = edition.events.slice(0, 6);
  const archive = recent.filter((entry) => entry.date !== edition.date).slice(0, 7);

  const picks = edition.today
    .map(
      (item) =>
        `<article class="pick-card"><p class="eyebrow">${e((item.when || 'Any time today').toUpperCase())}</p><h3>${e(item.title)}</h3><p>${e(item.description)}</p><div class="pick-foot">${item.where ? `<span>${icon('pin')}${e(item.where)}</span>` : '<span></span>'}${external(item.url, 'Details')}</div></article>`,
    )
    .join('');
  const news = edition.news
    .map(
      (item) =>
        `<article class="news-item"><h3>${item.url ? `<a href="${e(item.url)}" target="_blank" rel="noopener noreferrer">${e(item.title)}</a>` : e(item.title)}</h3><p>${e(item.summary)}</p><p class="news-source">${e(item.source)}${item.published ? ` · ${formatDay(item.published, { month: 'short', day: 'numeric' })}` : ''}${item.url ? ` · ${external(item.url, 'Read the story')}` : ''}</p></article>`,
    )
    .join('');
  const evergreen = edition.evergreen
    .map(
      (item) =>
        `<li><p class="eyebrow">${e(item.category.toUpperCase())}</p><h3>${item.url ? `<a href="${e(item.url)}" target="_blank" rel="noopener noreferrer">${e(item.title)}</a>` : e(item.title)}</h3><p>${e(item.description)}</p></li>`,
    )
    .join('');
  const upcoming = comingUp
    .map(
      (event) =>
        `<li><a href="/journal/calendar#${e(event.id)}">${dateBlock(event.days[0])}<span><strong>${e(event.title)}</strong><small>${e([event.venue, event.time].filter(Boolean).join(' · '))}</small></span></a></li>`,
    )
    .join('');

  const banner = archived
    ? `<p class="journal-banner">You are reading a past edition. <a href="/journal">Read today’s ${icon('arrow')}</a></p>`
    : edition.isToday
      ? ''
      : `<p class="journal-banner">Today’s edition is being written. This is the most recent one.</p>`;

  return page({
    title: `${edition.headline} · The Zephyr Daily`,
    description:
      edition.dek ||
      'Local news, daily picks and upcoming events around the Old Town Lofts in Scottsdale.',
    path,
    active: 'journal',
    structured: {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: edition.headline,
      description: edition.dek,
      datePublished: edition.date,
      mainEntityOfPage: 'https://zephyr.rentals' + path,
      image: 'https://zephyr.rentals/assets/photos/128-large.webp',
      author: { '@type': 'Organization', name: 'Zephyr Rentals' },
      publisher: { '@type': 'Organization', name: 'Zephyr Rentals' },
    },
    body: `<section class="section-wrap journal-masthead">${banner}<p class="eyebrow">THE ZEPHYR DAILY · SCOTTSDALE, ARIZONA</p><div class="journal-dateline"><time datetime="${edition.date}">${formatDay(edition.date)}</time>${archived ? '' : weatherChip(weather)}</div><h1>${e(edition.headline)}</h1><p class="journal-dek">${e(edition.dek)}</p></section>
<section class="section-wrap journal-layout"><div class="journal-main"><div class="journal-note"><div class="journal-note-photo">${photo(128, { large: true, lazy: false })}</div><div class="journal-note-copy"><p class="eyebrow">THIS MORNING</p>${edition.editorsNote.map((paragraph) => `<p>${e(paragraph)}</p>`).join('')}<button class="text-link" type="button" data-concierge-open data-concierge-ask="What would you suggest we do today?">Ask the concierge for a plan ${icon('sparkle')}</button></div></div>${picks ? `<div class="journal-section-title"><p class="eyebrow">TODAY’S PICKS</p><h2>Worth your time today.</h2></div><div class="pick-grid">${picks}</div>` : ''}${news ? `<div class="journal-section-title"><p class="eyebrow">AROUND TOWN</p><h2>Local news.</h2></div><div class="news-list">${news}</div>` : ''}</div>
<aside class="journal-side">${upcoming ? `<div class="glass-panel side-card"><p class="eyebrow">COMING UP</p><h2>On the calendar.</h2><ul class="upcoming-list">${upcoming}</ul><a class="button secondary" href="/journal/calendar">${icon('calendar')}Open the event calendar</a></div>` : ''}${evergreen ? `<div class="side-card evergreen"><p class="eyebrow">ALWAYS A GOOD IDEA</p><h2>Any day of the week.</h2><ul>${evergreen}</ul></div>` : ''}${archive.length ? `<div class="side-card archive"><p class="eyebrow">PAST EDITIONS</p><ul>${archive.map((entry) => `<li><a href="/journal/${entry.date}"><time datetime="${entry.date}">${formatDay(entry.date, { weekday: 'short', month: 'short', day: 'numeric' })}</time>${e(entry.headline)}</a></li>`).join('')}</ul></div>` : ''}</aside></section>
<section class="section-wrap">${aiNote(edition)}</section>
<section class="section-wrap small-cta"><h2>A good day out.<br> A lovely place to come back to.</h2><a href="/lofts" class="button primary">Meet your loft ${icon('arrow')}</a></section>`,
  });
}

export function calendarPage({ edition, weather = null }) {
  if (!edition) return emptyJournal('calendar', 'Event calendar');
  const events = edition.events;
  const categories = [...new Set(events.map((event) => event.category))];
  const eventData = {
    from: edition.calendarFrom,
    to: edition.calendarTo,
    events: events.map(
      ({
        id,
        title,
        description,
        days,
        weekly,
        startDate,
        endDate,
        time,
        venue,
        area,
        category,
        price,
        url,
      }) => ({
        id,
        title,
        description,
        days,
        weekly,
        startDate,
        endDate,
        time,
        venue,
        area,
        category,
        price,
        url,
      }),
    ),
  };

  return page({
    title: 'Event calendar · What’s on in Scottsdale',
    description: `Upcoming events near the Old Town Lofts in Scottsdale: music, art, markets, food and festivals, updated every morning.`,
    path: '/journal/calendar',
    active: 'journal',
    scripts: ['journal.js'],
    structured: {
      '@context': 'https://schema.org',
      '@graph': events.slice(0, 30).map((event) => ({
        '@type': 'Event',
        name: event.title,
        description: event.description,
        startDate: event.days[0],
        endDate: event.weekly ? event.days[0] : event.days[event.days.length - 1],
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: {
          '@type': 'Place',
          name: event.venue || event.area || 'Scottsdale',
          address: {
            '@type': 'PostalAddress',
            addressLocality: event.area || 'Scottsdale',
            addressRegion: 'AZ',
            addressCountry: 'US',
          },
        },
        ...(event.url ? { url: event.url } : {}),
      })),
    },
    body: `<section class="section-wrap page-intro"><p class="eyebrow">THE ZEPHYR DAILY · EVENT CALENDAR</p><h1>What’s on,<br> <span>while you’re here.</span></h1><p>Music, art, markets and a few good reasons to head out.<br> Refreshed every morning for the weeks ahead.</p>${weatherChip(weather)}</section>
<section class="section-wrap calendar-layout" data-calendar><div class="calendar-board glass-panel"><div class="calendar-head"><button class="circle-button" type="button" data-calendar-step="-1" aria-label="Previous month">${icon('chevron', 'flip')}</button><h2 data-calendar-month aria-live="polite">${formatDay(edition.calendarFrom, { month: 'long', year: 'numeric' })}</h2><button class="circle-button" type="button" data-calendar-step="1" aria-label="Next month">${icon('chevron')}</button></div><div class="calendar-weekdays" aria-hidden="true">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => `<span>${day}</span>`).join('')}</div><div class="calendar-grid" data-calendar-grid></div><p class="calendar-hint">Choose a day to see what’s on.</p></div>
<div class="calendar-events"><div class="filter-chips" role="group" aria-label="Filter events by kind"><button type="button" data-event-filter="all" aria-pressed="true">Everything</button>${categories.map((category) => `<button type="button" data-event-filter="${e(category)}" aria-pressed="false">${e(category)}</button>`).join('')}</div><div class="calendar-events-head"><h2 data-calendar-heading>Coming up</h2><button class="text-link" type="button" data-calendar-reset hidden>Show every day</button></div><ol class="event-list" data-event-list>${events.map(eventCard).join('')}</ol><div class="empty-state" data-calendar-empty hidden><h2>A quiet day on the calendar.</h2><p>Nothing listed for that choice. Try another day, or ask the concierge for an idea.</p><button class="button secondary" type="button" data-concierge-open data-concierge-ask="What could we do in Scottsdale on a quiet day?">${icon('sparkle')}Ask the concierge</button></div></div></section>
${edition.ongoing.length ? `<section class="section-wrap"><div class="section-heading"><div><p class="eyebrow">ON NOW</p><h2>Running all month.</h2></div><p>Exhibitions and seasonal runs you can drop into on any day that suits.</p></div><div class="ongoing-grid">${edition.ongoing.map(ongoingCard).join('')}</div></section>` : ''}
<section class="section-wrap"><div class="calendar-panel glass-panel"><div>${icon('news')}<h3>Read today’s edition.</h3><p>Local news and the day’s picks, alongside the calendar.</p></div><a class="button secondary" href="/journal">Open The Zephyr Daily ${arrow}</a></div>${aiNote(edition)}</section>
<script type="application/json" id="journal-events">${safeJSON(eventData)}</script>`,
  });
}
