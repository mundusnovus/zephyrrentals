import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { company, units, amenities, experiences, faqs } from '../../data/site.mjs';

const publicFile = (name) => fs.readFileSync(new URL('../../public/' + name, import.meta.url));
const digest = (...buffers) => {
  const hash = createHash('sha256');
  for (const buffer of buffers) hash.update(buffer);
  return hash.digest('hex').slice(0, 12);
};

export const photos = JSON.parse(
  fs.readFileSync(new URL('../../data/photos.json', import.meta.url)),
);
export const restaurants = JSON.parse(
  fs.readFileSync(new URL('../../data/restaurants.json', import.meta.url)),
);

// Stylesheets and scripts are requested as /file?v=<hash>, so browsers can keep
// them forever and still pick up every change.
const STYLES = ['styles.css', 'features.css'];
const SCRIPTS = ['app.js', 'concierge.js'];
const PAGE_SCRIPTS = ['account.js', 'lounge.js', 'journal.js'];
const assetVersion = digest(
  ...[...STYLES, ...SCRIPTS, ...PAGE_SCRIPTS, 'icons.svg'].map(publicFile),
);

const safeJSON = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/** Photos, places and lofts used by the gallery and saved-places features, shipped as one cached script. */
export const siteDataScript =
  'window.ZEPHYR_DATA=' +
  safeJSON({
    photos: photos.map(({ original, ...photo }) => photo),
    places: [...restaurants, ...experiences],
    units,
  }) +
  ';';
const dataVersion = digest(Buffer.from(siteDataScript));

/** Escapes text for use in HTML. */
export const e = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const icon = (name, cls = '') =>
  `<svg class="icon ${cls}" aria-hidden="true"><use href="/icons.svg#${name}"></use></svg>`;
export const arrow = icon('up-right');
export function photo(id, { className = '', large = false, lazy = true } = {}) {
  const p = photos.find((p) => p.id === id);
  if (!p) throw Error('Unknown photo ' + id);
  const prefix = p.src.replace('.webp', '');
  return `<img class="${className}" src="${prefix}${large ? '-large' : ''}.webp" ${large ? '' : `srcset="${prefix}-small.webp 540w, ${p.src} 1440w" sizes="(max-width:700px) 100vw, 60vw"`} alt="${e(p.alt)}" width="${p.width}" height="${p.height}" ${lazy ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">`;
}
const galleryLink = (unit = 0, label = 'See all photos', cls = 'button glass') =>
  `<a href="/gallery?unit=${unit}" data-gallery="${unit}" class="${cls}">${icon('grid')}${label}</a>`;
const bookingForm = (unit = '', prefix = 'stay') =>
  `<form class="booking-form" action="/reserve" method="get" data-booking-form><input type="hidden" name="unit" value="${unit}"><label for="${prefix}-in">Check-in<input type="date" id="${prefix}-in" name="checkIn" aria-label="Check-in date"></label><span class="booking-dash" aria-hidden="true">→</span><label for="${prefix}-out">Check-out<input type="date" id="${prefix}-out" name="checkOut" aria-label="Check-out date"></label><label for="${prefix}-guests">Guests<select id="${prefix}-guests" name="guests">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n} ${n === 1 ? 'guest' : 'guests'}</option>`).join('')}</select></label><button class="button primary" type="submit">Find your stay ${icon('arrow')}</button><p class="form-feedback" role="status"></p></form>`;
const unitCard = (u) =>
  `<article class="loft-card"><a class="loft-photo" href="/lofts/${u.id}">${photo(u.cover)}<span class="photo-badge">Old Town Lofts · Unit ${u.id}</span></a><div class="loft-card-copy"><p class="eyebrow">${u.eyebrow}</p><h3><a href="/lofts/${u.id}">${u.name}</a></h3><p>${u.summary}</p><div class="loft-facts"><span>${icon('bed')}2 bedrooms</span><span>${icon('bath')}2 bathrooms</span><span>${icon('leaf')}Private patio</span></div><div class="card-actions"><a class="text-link" href="/lofts/${u.id}">Take a look ${icon('arrow')}</a><a class="round-link" href="/book?unit=${u.id}" aria-label="Check availability for ${u.name}">${icon('calendar')}</a></div></div></article>`;
export const placeCard = (r, { experience = false } = {}) =>
  `<article class="place-card" data-place="${e(r.id)}" data-category="${e(r.category)}" data-search="${e(r.name + ' ' + r.category + ' ' + (r.area || '') + ' ' + r.description)}"><div class="place-image"><img src="${r.image}" alt="${e(r.imageAlt)}" width="800" height="600" loading="lazy" decoding="async"><button class="save-place" type="button" data-save="${r.id}" aria-label="Save ${e(r.name)}" aria-pressed="false">${icon('heart')}</button><span class="place-category">${e(r.category)}</span></div><div class="place-copy"><div class="place-topline"><h3>${e(r.name)}</h3>${r.area ? `<span>${e(r.area)}</span>` : ''}</div><p>${e(r.description)}</p><div class="place-actions"><a href="${e(r.url)}" target="_blank" rel="noopener noreferrer">${experience ? 'Explore' : 'Official website'} ${arrow}</a><a href="https://maps.apple.com/?q=${encodeURIComponent(r.map || r.name + ' ' + (r.area || 'Scottsdale') + ' Arizona')}" target="_blank" rel="noopener noreferrer" aria-label="Find ${e(r.name)} in Maps">${icon('pin')}Map</a></div></div></article>`;
function footer() {
  return `<footer class="site-footer"><div class="footer-main"><a class="brand" href="/" aria-label="Zephyr Rentals home"><img src="/assets/brand/zephyr-mark.webp" alt=""><span>Zephyr<small>RENTALS</small></span></a><p>Thoughtfully chosen.<br> Lovely to come home to.</p><div><a href="/lofts">The lofts</a><a href="/guide/restaurants">Eat & drink</a><a href="/guide/explore">Explore Scottsdale</a><a href="/journal">The Zephyr Daily</a><a href="/journal/calendar">Event calendar</a></div><div><a href="/guide/your-stay">Your stay</a><a href="/lounge">Guest lounge</a><a href="/book">Book a stay</a><a href="/contact">Get in touch</a></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Zephyr Rentals · Old Town Lofts, Scottsdale, Arizona</span><a href="/privacy">Privacy</a><a href="https://zephyrstr.guestybookings.com/en/terms" target="_blank" rel="noopener noreferrer">Booking terms ${arrow}</a><span class="footer-credit">Built by Cohnsoft</span></div></footer>`;
}

const navLinks = [
  ['lofts', '/lofts', 'The lofts'],
  ['restaurants', '/guide/restaurants', 'Eat & drink'],
  ['explore', '/guide/explore', 'Explore'],
  ['journal', '/journal', 'Journal'],
  ['lounge', '/lounge', 'Lounge'],
  ['stay', '/guide/your-stay', 'Your stay'],
];

function nav(active) {
  const links = navLinks
    .map(
      ([key, href, label]) =>
        `<a href="${href}" ${active === key ? 'aria-current="page"' : ''}>${label}</a>`,
    )
    .join('');
  return `<a class="skip-link" href="#main">Skip to content</a><header class="site-header"><nav class="nav-inner" aria-label="Main navigation"><a class="brand" href="/" aria-label="Zephyr Rentals home"><img src="/assets/brand/zephyr-mark.webp" alt=""><span>Zephyr<small>RENTALS</small></span></a><div class="nav-links" id="main-navigation">${links}</div><div class="nav-actions"><button class="nav-saved" type="button" data-open-saved aria-label="Open your saved places">${icon('heart')}<span class="saved-count" hidden>0</span></button><a class="nav-account" href="/lounge/sign-in" data-account-link aria-label="Sign in to the guest lounge">${icon('user')}<span data-account-name hidden></span></a><a class="button primary nav-book" href="/book">Book your stay ${arrow}</a><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="main-navigation" aria-label="Open navigation">${icon('menu')}</button></div></nav></header>`;
}

function dialogs() {
  return `<dialog id="gallery-dialog" class="gallery-dialog" aria-labelledby="gallery-title"><div class="gallery-dialog-header"><div><p class="eyebrow">OLD TOWN LOFTS</p><h2 id="gallery-title">A closer look.</h2></div><button class="circle-button" data-close-dialog aria-label="Close gallery">${icon('close')}</button></div><div class="gallery-toolbar"><div class="segmented" id="gallery-units" aria-label="Select loft photos"><button data-gallery-unit="1" type="button">Loft One</button><button data-gallery-unit="2" type="button">Loft Two</button><button data-gallery-unit="3" type="button">Loft Three</button><button data-gallery-unit="0" type="button">Around the lofts</button></div><div id="gallery-categories" class="filter-chips"></div></div><div id="gallery-grid" class="gallery-grid"></div></dialog><dialog id="lightbox-dialog" class="lightbox-dialog" aria-labelledby="lightbox-caption"><button class="circle-button lightbox-close" data-close-dialog aria-label="Close photo">${icon('close')}</button><button class="circle-button lightbox-prev" data-photo-step="-1" aria-label="Previous photo">${icon('chevron')}</button><figure><img id="lightbox-image" alt=""><figcaption id="lightbox-caption"></figcaption></figure><button class="circle-button lightbox-next" data-photo-step="1" aria-label="Next photo">${icon('chevron')}</button><span class="lightbox-count"></span></dialog><dialog id="saved-dialog" class="saved-dialog" aria-labelledby="saved-title"><header><div><p class="eyebrow">YOUR LITTLE SCOTTSDALE LIST</p><h2 id="saved-title">Keep a few favorites.</h2></div><button class="circle-button" data-close-dialog aria-label="Close saved places">${icon('close')}</button></header><p class="muted">A few places to look forward to. Saved in this browser, without an account.</p><div id="saved-list"></div><button class="button primary" id="export-favorites" type="button">Save your list as a file ${icon('arrow')}</button><p id="saved-status" role="status"></p></dialog><div class="toast" role="status" aria-live="polite"></div>`;
}

const conciergePrompts = [
  'What should we do tonight?',
  'Where is a good brunch nearby?',
  'How does check-in work?',
  'Which loft suits two couples?',
];

/** The concierge launcher and chat panel, present on every page. concierge.js brings it to life. */
function concierge() {
  return `<button class="concierge-launcher" type="button" data-concierge-open aria-haspopup="dialog" aria-controls="concierge-panel">${icon('sparkle')}<span>Ask the concierge</span></button><section class="concierge-panel" id="concierge-panel" role="dialog" aria-modal="false" aria-labelledby="concierge-title" hidden><header class="concierge-header"><span class="concierge-avatar">${icon('sparkle')}</span><div><h2 id="concierge-title">Zephyr concierge</h2><p>AI assistant · answers in seconds</p></div><button class="circle-button" type="button" data-concierge-reset aria-label="Start a new conversation" hidden>${icon('refresh')}</button><button class="circle-button" type="button" data-concierge-close aria-label="Close the concierge">${icon('close')}</button></header><div class="concierge-log" data-concierge-log aria-live="polite" tabindex="0"><div class="concierge-welcome"><p><strong>Hello, and welcome.</strong> Ask me anything about the lofts, your stay, or what to eat, see and do in Scottsdale.</p><div class="concierge-prompts">${conciergePrompts.map((prompt) => `<button type="button" data-concierge-prompt>${e(prompt)}</button>`).join('')}</div></div></div><form class="concierge-form" data-concierge-form><label class="sr-only" for="concierge-input">Your question</label><textarea id="concierge-input" name="question" rows="1" maxlength="2000" placeholder="Ask about the lofts or Scottsdale…" autocomplete="off" required></textarea><button class="concierge-send" type="submit" aria-label="Send your question">${icon('send')}</button></form><p class="concierge-note">Powered by Claude. It can make mistakes, so check details that matter. For your booking, <a href="/contact">contact your hosts</a>.</p></section>`;
}

function head({ title, description, path, robots, scripts }) {
  const script = (name) => `<script src="/${name}?v=${assetVersion}" defer></script>`;
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#f2f7fd"><title>${e(title)} · Zephyr Rentals</title><meta name="description" content="${e(description)}">${robots ? `<meta name="robots" content="${robots}">` : ''}<link rel="canonical" href="https://zephyr.rentals${path}"><meta property="og:type" content="website"><meta property="og:site_name" content="Zephyr Rentals"><meta property="og:title" content="${e(title)} · Zephyr Rentals"><meta property="og:description" content="${e(description)}"><meta property="og:image" content="https://zephyr.rentals/assets/photos/012-large.webp"><meta property="og:url" content="https://zephyr.rentals${path}"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/assets/brand/zephyr-64.png"><link rel="apple-touch-icon" href="/assets/brand/zephyr-180.png"><link rel="manifest" href="/site.webmanifest">${STYLES.map((name) => `<link rel="stylesheet" href="/${name}?v=${assetVersion}">`).join('')}<script src="/site-data.js?v=${dataVersion}" defer></script>${[...SCRIPTS, ...scripts].map(script).join('')}`;
}

const lodgingBusiness = {
  '@context': 'https://schema.org',
  '@type': 'LodgingBusiness',
  name: 'Zephyr Rentals — Old Town Lofts',
  url: 'https://zephyr.rentals',
  image: 'https://zephyr.rentals/assets/photos/012-large.webp',
  telephone: company.phone,
  email: company.email,
  address: {
    '@type': 'PostalAddress',
    streetAddress: company.address,
    addressLocality: company.city,
    addressRegion: 'AZ',
    postalCode: company.zip,
    addressCountry: 'US',
  },
};

/**
 * Wraps page content in the shared layout: head, navigation, footer, dialogs and concierge.
 *   active      which navigation link to highlight
 *   scripts     extra page scripts from /public, e.g. ['lounge.js']
 *   structured  true for the default business data, or an object of schema.org data
 *   robots      e.g. 'noindex' for account pages
 */
export function page({
  title,
  description,
  path = '/',
  active = '',
  body,
  structured = true,
  robots = '',
  scripts = [],
}) {
  const data = structured === true ? lodgingBusiness : structured;
  return `<!doctype html><html lang="en"><head>${head({ title, description, path, robots, scripts })}${data ? `<script type="application/ld+json">${safeJSON(data)}</script>` : ''}</head><body class="page-${active || 'home'}">${nav(active)}<main id="main">${body}</main>${footer()}${dialogs()}${concierge()}</body></html>`;
}

/** A short standalone message with a few links, used for errors. */
export function messagePage({ title, heading, message, actions = [] }) {
  return page({
    title,
    description: message,
    path: '/',
    structured: false,
    robots: 'noindex',
    body: `<section class="section-wrap page-intro"><h1>${e(heading)}</h1><p>${e(message)}</p><div class="hero-actions">${actions.map(([href, label], index) => `<a class="button ${index ? 'secondary' : 'primary'}" href="${href}">${e(label)}</a>`).join('')}</div></section>`,
  });
}

function contactLinks() {
  return `<div class="contact-actions"><a class="button primary" href="mailto:${company.email}">${icon('mail')}Email your hosts</a><a class="button secondary" href="tel:${company.phone}">${icon('phone')}${company.phoneLabel}</a></div>`;
}
export function home() {
  return page({
    title: 'A little more room to exhale',
    description:
      'Meet the Old Town Lofts: three thoughtfully appointed, two-level Scottsdale stays beside the Greenbelt. Discover Zephyr Rentals.',
    body: `<section class="hero section-wrap"><div class="hero-copy"><p class="location-kicker">${icon('pin')}OLD TOWN LOFTS · SCOTTSDALE, ARIZONA</p><h1>A little more room<br> to <span>exhale.</span></h1><p>Beautifully considered spaces. A neighborhood worth wandering.<br> A Scottsdale stay that feels a little more like you.</p><div class="hero-actions"><a href="/lofts" class="button primary">Find your Scottsdale escape ${icon('arrow')}</a><a href="/guide/explore" class="text-link">Get to know the neighborhood ${arrow}</a></div></div><div class="hero-mosaic"><a href="/lofts/1" class="hero-photo main-photo">${photo(12, { large: true, lazy: false })}<span class="glass-caption"><small>YOUR SCOTTSDALE CHAPTER</small>Loft living. Considered details. ${icon('arrow')}</span></a><a href="/guide/explore" class="hero-photo aerial-photo">${photo(128, { large: true, lazy: false })}<span class="photo-label">A little closer to the outdoors ${arrow}</span></a><a href="/lofts/3" class="hero-photo patio-photo">${photo(104, { lazy: false })}<span class="photo-label">Your own sunny corner ${arrow}</span></a><span class="mosaic-note">Three individual lofts. One inviting place to begin.</span></div><div class="booking-tray glass-panel"><div class="booking-intro">Let’s make a little<br> <strong>room for your stay.</strong></div>${bookingForm('', 'home')}</div><p class="booking-reassurance">Live availability and final pricing on our secure Guesty booking site. No charge to explore.</p></section><section class="section-wrap today-strip" data-today hidden><div class="glass-panel today-panel"><div class="today-copy"><p class="eyebrow">THE ZEPHYR DAILY · <span data-today-date></span></p><h2 data-today-headline></h2><p data-today-dek></p><a class="button secondary" href="/journal">Read today’s edition ${arrow}</a></div><ul class="today-list" data-today-list></ul></div></section><section class="collection section-wrap" id="the-lofts"><div class="section-heading"><div><p class="eyebrow">A SMALL COLLECTION. EXCEPTIONAL CARE.</p><h2>Three lofts.<br> Find your place to unwind.</h2></div><p>Different details, the same considered welcome. Two bedrooms, two bathrooms, a private patio, and space to settle into your own rhythm.</p></div><div class="loft-grid">${units.map(unitCard).join('')}</div></section><section class="considered-section section-wrap"><div class="considered-intro"><p class="eyebrow">THE ZEPHYR WAY</p><h2>The difference is<br> in the <span>little things.</span></h2><p>A real kitchen for slow mornings. Your own patio for the space between plans. Room to unpack, spread out, and feel at home. We choose spaces around the way a good stay should feel.</p><a href="/lofts" class="text-link">Meet the Old Town Lofts ${icon('arrow')}</a></div><div class="detail-photo">${photo(45, { large: true })}<span class="detail-photo-note">Coffee tastes better with nowhere to rush.</span></div></section><section class="amenities-section section-wrap"><div class="section-heading compact"><div><p class="eyebrow">FEEL AT HOME, A LITTLE FURTHER FROM HOME</p><h2>Thought through.<br> So you can think about less.</h2></div></div><div class="amenity-grid">${amenities.map(([i, t, d]) => `<article>${icon(i)}<h3>${t}</h3><p>${d}</p></article>`).join('')}</div></section><section class="neighborhood-story"><div class="section-wrap neighborhood-inner"><div class="neighborhood-photo">${photo(128, { large: true })}<span class="image-credit">The Greenbelt, photographed from the neighborhood.</span></div><div><p class="eyebrow">A VERY GOOD PLACE TO WANDER</p><h2>Go out.<br> Find a little wonder.<br> Come home.</h2><p>Start with the Greenbelt beside you. Follow a trail, find a gallery, take the long way to lunch. Old Town’s restaurants, shops, and evenings are a short drive or rideshare away. Your loft is the lovely pause between it all.</p><a class="button primary" href="/guide/explore">Explore your Scottsdale ${arrow}</a></div></div></section><section class="section-wrap guide-preview"><div class="section-heading"><div><p class="eyebrow">THE LOCAL EDIT</p><h2>Good days start<br> with good ideas.</h2></div><p>A few places to eat, a few things to try, and all the freedom to make the day your own.</p></div><div class="guide-preview-grid"><a class="guide-tile" href="/guide/restaurants"><img src="/assets/guide/restaurant-01.webp" alt="The Mission restaurant, from Zephyr’s local guide" loading="lazy"><div><span class="tile-icon">${icon('kitchen')}</span><h3>A table worth finding.</h3><p>33 local dining & nightlife picks</p><span class="round-link">${arrow}</span></div></a><a class="guide-tile" href="/guide/explore"><img src="/assets/guide/experience-03.webp" alt="Gallery artwork from Zephyr’s ArtWalk guide" loading="lazy"><div><span class="tile-icon">${icon('sun')}</span><h3>Let the day unfold.</h3><p>Outdoors, art & a little discovery</p><span class="round-link">${arrow}</span></div></a><a class="guide-tile stay-tile" href="/guide/your-stay">${photo(40)}<div><span class="tile-icon">${icon('leaf')}</span><h3>Settle right in.</h3><p>Your stay, made simple</p><span class="round-link">${arrow}</span></div></a></div></section><section class="section-wrap companions"><div class="section-heading"><div><p class="eyebrow">A LITTLE MORE THAN A PLACE TO STAY</p><h2>Good company,<br> whenever you want it.</h2></div><p>A morning paper for the neighbourhood, a concierge who never sleeps, and a lounge for saying hello to the neighbours.</p></div><div class="companion-grid"><a class="companion-card glass-panel" href="/journal"><span class="tile-icon">${icon('news')}</span><h3>The Zephyr Daily.</h3><p>Local news, the day’s picks and an event calendar, written fresh every morning.</p><span class="text-link">Read today’s edition ${icon('arrow')}</span></a><button class="companion-card glass-panel" type="button" data-concierge-open><span class="tile-icon">${icon('sparkle')}</span><h3>Your concierge.</h3><p>Ask about the lofts, your stay, or where to find the best tacos at ten at night.</p><span class="text-link">Ask a question ${icon('arrow')}</span></button><a class="companion-card glass-panel" href="/lounge"><span class="tile-icon">${icon('chat')}</span><h3>The guest lounge.</h3><p>A private group chat for guests of the lofts. Share a heads-up or a good find.</p><span class="text-link">Step inside ${icon('arrow')}</span></a></div></section><section class="section-wrap faq-section"><div><p class="eyebrow">A FEW LITTLE THINGS TO KNOW</p><h2>Before you<br> make yourself at home.</h2></div><div class="accordion">${faqs
      .slice(0, 5)
      .map(([q, a]) => `<details><summary>${q}<span>+</span></summary><p>${a}</p></details>`)
      .join(
        '',
      )}</div></section><section class="closing section-wrap"><img src="/assets/brand/zephyr-mark.webp" alt="" class="closing-mark"><p class="eyebrow">YOUR NEXT CHAPTER, A LITTLE LIGHTER</p><h2>Come for Scottsdale.<br> Stay for the feeling.</h2><a href="/book" class="button primary">Find your stay ${icon('arrow')}</a></section>`,
  });
}
export function collection() {
  return page({
    title: 'The Old Town Lofts',
    description:
      'Explore three individual two-bedroom, two-bathroom Scottsdale lofts with private patios, in-unit laundry, and covered parking.',
    path: '/lofts',
    active: 'lofts',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">THE OLD TOWN LOFTS COLLECTION</p><h1>A place for<br> <span>your kind of stay.</span></h1><p>Three homes. Three personalities. One thoughtful base for your Scottsdale days.</p><div class="address-pill">${icon('pin')}7858 E Glenrosa Ave · Scottsdale, AZ 85251</div></section><section class="section-wrap"><div class="loft-grid">${units.map(unitCard).join('')}</div><div class="collection-note glass-panel"><div><h2>Better together.<br> With room to be apart.</h2><p>Traveling with friends or family? The three lofts share a building, so you can keep your own space while staying close. Check each loft separately or get in touch to plan.</p></div><a href="/contact" class="button secondary">Talk through your plans ${arrow}</a></div></section><section class="section-wrap shared-gallery"><div class="section-heading"><div><p class="eyebrow">GET TO KNOW YOUR LITTLE CORNER</p><h2>Around the lofts.</h2></div>${galleryLink(0, 'View the neighborhood & exterior photos', 'button secondary')}</div><div class="three-photo-grid">${[4, 114, 128].map((n) => `<a href="/gallery?unit=0" data-gallery="0">${photo(n)}</a>`).join('')}</div></section><section class="section-wrap amenity-grid">${amenities.map(([i, t, d]) => `<article>${icon(i)}<h3>${t}</h3><p>${d}</p></article>`).join('')}</section><section class="section-wrap practical-note"><h2>Know before you go.</h2><p>Each loft has two levels connected by a spiral staircase. Please review the current Guesty listing for guest suitability, pet rules, fees, and cancellation terms before reserving.</p><a href="/guide/your-stay" class="text-link">Read the stay guide ${icon('arrow')}</a></section>`,
  });
}
export function unitPage(u) {
  return page({
    title: u.name + ' · Old Town Lofts',
    description: u.summary + ' Two bedrooms, two bathrooms, and a private patio in Scottsdale.',
    path: '/lofts/' + u.id,
    active: 'lofts',
    body: `<section class="section-wrap unit-intro"><a class="back-link" href="/lofts">← All lofts</a><div class="unit-title"><div><p class="eyebrow">OLD TOWN LOFTS · UNIT ${u.id}</p><h1>${u.headline}</h1></div>${galleryLink(u.id, 'All ' + photos.filter((p) => p.unit === u.id).length + ' photos', 'button secondary')}</div><div class="unit-mosaic"><a class="unit-main-photo" href="/gallery?unit=${u.id}" data-gallery="${u.id}">${photo(u.cover, { lazy: false })}</a><a href="/gallery?unit=${u.id}" data-gallery="${u.id}">${photo(u.bedroom, { lazy: false })}</a><a href="/gallery?unit=${u.id}" data-gallery="${u.id}">${photo(u.patio, { lazy: false })}</a></div><div class="unit-layout"><article class="unit-details"><p class="eyebrow">${u.name.toUpperCase()} · SCOTTSDALE, ARIZONA</p><h2>Your own little<br> Scottsdale story.</h2><div class="loft-facts"><span>${icon('bed')}2 bedrooms</span><span>${icon('bath')}2 bathrooms</span><span>${icon('leaf')}Private patio</span></div><p class="large-copy">${u.description}</p><div class="detail-amenities">${amenities.map(([i, t]) => `<div>${icon(i)}<span>${t}</span></div>`).join('')}</div><h3>A little more to look forward to.</h3><div class="unit-highlight-photos">${u.featured
      .slice(3, 7)
      .map(
        (n) =>
          `<a href="/gallery?unit=${u.id}&photo=${n}" data-gallery="${u.id}" data-start-photo="${n}">${photo(n)}</a>`,
      )
      .join(
        '',
      )}</div><div class="practical-note"><h3>A thoughtful heads-up.</h3><p>The upper level is reached by a spiral staircase, and the loft sleeping area is open to the living space below. Review guest suitability and current house rules on the booking page before reserving.</p></div></article><aside class="reservation-card glass-panel"><p class="eyebrow">MAKE A LITTLE ROOM FOR YOUR STAY</p><h3>${u.name}</h3><p>Find your dates. We’ll take care of the welcome.</p>${bookingForm(u.id, 'unit-' + u.id)}<p class="small-note">Continue to Guesty for live availability, final pricing, fees, and booking terms. Your reservation is confirmed there.</p><hr><a href="mailto:${company.email}?subject=${encodeURIComponent('A question about ' + u.name)}" class="text-link">A question before you book? ${icon('mail')}</a></aside></div></section><section class="section-wrap other-lofts"><div class="section-heading"><div><p class="eyebrow">ANOTHER KIND OF LOVELY</p><h2>Meet the other lofts.</h2></div></div><div class="loft-grid two">${units
      .filter((x) => x.id !== u.id)
      .map(unitCard)
      .join('')}</div></section>`,
  });
}
export function restaurantPage() {
  const categories = [...new Set(restaurants.map((r) => r.category))];
  return page({
    title: 'A table worth finding · Eat & drink',
    description:
      'Explore all 33 restaurants, brunch spots, bars, and nightlife recommendations from the Zephyr Old Town Lofts guide.',
    path: '/guide/restaurants',
    active: 'restaurants',
    body: `<section class="section-wrap page-intro guide-intro"><p class="eyebrow">THE ZEPHYR LOCAL GUIDE · EAT & DRINK</p><h1>A table worth finding.<br> <span>A little taste of Scottsdale.</span></h1><p>Slow breakfasts. Long dinners. One more story over drinks.<br> Keep a few favorites, and let the day lead you to the rest.</p></section><section class="section-wrap directory" data-directory><div class="directory-tools glass-panel"><label class="directory-search">${icon('search')}<span class="sr-only">Find a restaurant or a kind of evening</span><input type="search" id="place-search" placeholder="A name, a craving, a kind of evening…" autocomplete="off"></label><button class="button secondary" type="button" data-open-saved>${icon('heart')}Your little list <span class="saved-count">0</span></button></div><div class="filter-chips" role="group" aria-label="Filter restaurants"><button type="button" data-filter="all" aria-pressed="true">All the good things</button>${categories.map((c) => `<button type="button" data-filter="${e(c)}" aria-pressed="false">${e(c)}</button>`).join('')}<button type="button" data-filter="saved" aria-pressed="false">${icon('heart')}Saved</button></div><p class="result-count" role="status">33 places from the Zephyr guide</p><div class="place-grid">${restaurants.map((r) => placeCard(r)).join('')}</div><div class="empty-state" hidden><h2>A little more room to discover.</h2><p>No places match those filters. Try another word or choose all the good things.</p><button class="button secondary" data-reset-filters type="button">Show all places</button></div><div class="guide-disclaimer"><p>Good places evolve. These picks come from the original Zephyr guide; check each venue’s official website for current hours, menus, location, and reservations. Photos are retained from that guide. Links open the venue’s website or Maps.</p><a class="text-link" href="mailto:${company.email}?subject=A%20little%20Scottsdale%20recommendation">Found a lovely new place? Tell us ${icon('mail')}</a></div></section><section class="section-wrap small-cta"><h2>A good meal.<br> A lovely place to come back to.</h2><a href="/lofts" class="button primary">Meet your loft ${icon('arrow')}</a></section>`,
  });
}
export function explorePage() {
  return page({
    title: 'Let the day unfold · Explore Scottsdale',
    description:
      'Discover the Greenbelt, e-bike rentals, ArtWalk, tours, Civic Center Park, and the Old Town Scottsdale map in Zephyr’s local guide.',
    path: '/guide/explore',
    active: 'explore',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">THE ZEPHYR LOCAL GUIDE · EXPLORE</p><h1>Let the day<br> <span>unfold.</span></h1><p>A trail with no hurry. A gallery with an open door.<br> A little discovery, just beyond your plans.</p></section><section class="section-wrap experience-feature"><a href="${experiences[0].url}" target="_blank" rel="noopener noreferrer">${photo(128, { large: true, lazy: false })}</a><div class="glass-panel"><p class="eyebrow">START RIGHT HERE</p><h2>A morning on<br> the Greenbelt.</h2><p>Before the reservations and the evening plans, there’s this: a path, a little fresh air, and time to see where the morning goes. The Scottsdale Greenbelt is the loveliest place to begin.</p><a href="${experiences[0].url}" target="_blank" rel="noopener noreferrer" class="text-link">Plan a little time outside ${arrow}</a></div></section><section class="section-wrap"><div class="section-heading"><div><p class="eyebrow">A FEW VERY GOOD IDEAS</p><h2>Choose your<br> kind of day.</h2></div><p>Our original leisure guide, brought together with a little more room to explore. Save the places that speak to you.</p></div><div class="place-grid experiences">${experiences
      .slice(1)
      .map((r) => placeCard(r, { experience: true }))
      .join(
        '',
      )}</div><div class="calendar-panel glass-panel"><div>${icon('calendar')}<h3>What’s happening while you’re here?</h3><p>Our event calendar is refreshed every morning with music, markets, art and reasons to head out.</p></div><a class="button secondary" href="/journal/calendar">Open the event calendar ${icon('arrow')}</a></div><p class="guide-disclaimer">Event schedules and tour availability change. Check the linked organizer before setting out. The original guide’s sunset photograph shows the Phoenix skyline; it is not a view from the lofts.</p></section>`,
  });
}
export function stayPage() {
  return page({
    title: 'Settle right in · Your stay',
    description:
      'Useful details for your Old Town Lofts stay: arrival, smart TV, thermostat, parking, and how to contact your Zephyr hosts.',
    path: '/guide/your-stay',
    active: 'stay',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">YOUR OLD TOWN LOFTS GUIDEBOOK</p><h1>Settle<br> <span>right in.</span></h1><p>A few helpful details, all in one calm little place.<br> So you can spend less time figuring things out—and more time being here.</p></section><section class="section-wrap stay-dashboard"><a class="stay-quick-card" href="#arrival">${icon('pin')}<h2>A lovely arrival</h2><p>Address, parking & check-in</p>${icon('arrow')}</a><a class="stay-quick-card" href="#tv">${icon('laptop')}<h2>A little downtime</h2><p>Your Samsung Smart TV</p>${icon('arrow')}</a><a class="stay-quick-card" href="#comfort">${icon('sun')}<h2>Just your temperature</h2><p>Thermostat essentials</p>${icon('arrow')}</a><a class="stay-quick-card" href="#help">${icon('mail')}<h2>A little help</h2><p>Your hosts are a message away</p>${icon('arrow')}</a></section><section class="section-wrap stay-content"><article id="arrival" class="guide-article"><div class="guide-article-title">${icon('pin')}<div><p class="eyebrow">01 · ARRIVE A LITTLE LIGHTER</p><h2>Make yourself at home.</h2></div></div><div class="arrival-grid"><div><h3>Your destination</h3><address>Old Town Lofts<br> 7858 E Glenrosa Ave<br> Scottsdale, AZ 85251</address><p>Your reservation identifies your unit. Use the unit number in your host’s message when you arrive.</p><a class="text-link" href="https://maps.apple.com/?q=7858+E+Glenrosa+Ave+Scottsdale+AZ+85251" target="_blank" rel="noopener noreferrer">Open directions ${arrow}</a></div><div><h3>Check-in & check-out</h3><p><strong>Arrive from ${company.checkIn}</strong><br> <strong>Check out by ${company.checkOut}</strong></p><p>Follow the final times and access instructions in your reservation confirmation. Entry codes and Wi-Fi credentials are shared privately by your host.</p></div><div><h3>Park, unpack, exhale.</h3><p>Assigned covered parking is included. Your host’s arrival message explains your space and access. Please use only the parking assigned to your unit.</p><p>The lofts have two levels linked by a spiral staircase. Review the listing’s suitability notes before arrival.</p></div></div></article><article class="guide-article" id="tv"><div class="guide-article-title">${icon('laptop')}<div><p class="eyebrow">02 · A LITTLE DOWNTIME</p><h2>Your Samsung Smart TV.</h2></div></div><div class="instruction-layout"><img src="/assets/guide/instructions-01.webp" alt="Smart TV remote photograph from the original Zephyr stay guide" loading="lazy"><div><ol class="step-list"><li><span>1</span><div><h3>Switch on. Settle in.</h3><p>Use the remote to open the TV’s home screen and choose the app you want.</p></div></li><li><span>2</span><div><h3>Use your own account.</h3><p>Some Samsung services and streaming apps may ask you to sign in. Use your own account and subscription where needed; availability varies by app.</p></div></li><li><span>3</span><div><h3>Leave your accounts with you.</h3><p>Before checking out, sign out of any personal accounts you used on the TV.</p></div></li></ol><a class="text-link" href="https://account.samsung.com/membership/auth/sign-up" target="_blank" rel="noopener noreferrer">Samsung account help & sign-up ${arrow}</a></div></div></article><article class="guide-article" id="comfort"><div class="guide-article-title">${icon('sun')}<div><p class="eyebrow">03 · JUST YOUR TEMPERATURE</p><h2>Find your comfort zone.</h2></div></div><p class="large-copy">The original loft guide includes this fourth-generation Nest thermostat walkthrough. If the controls in your unit look different, contact your host before changing unfamiliar settings.</p><div class="accordion thermostat-steps"><details open><summary>Wake the display & adjust the temperature <span>+</span></summary><p>Turn the outer dial to wake the thermostat, then rotate it to adjust the set temperature. The screen shows the room and set temperatures.</p></details><details><summary>Choose heat, cool, or a range <span>+</span></summary><p>Press the bottom of the thermostat to open the menu. Turn the dial to Mode and choose Heat, Cool, Heat•Cool, or Off, as appropriate.</p></details><details><summary>Understand Hold & Eco <span>+</span></summary><p>Hold temporarily maintains a chosen temperature until the selected time. Eco uses energy-saving settings when appropriate. Follow any unit-specific guidance from your host.</p></details><details><summary>Sensors & the fan <span>+</span></summary><p>If available in your unit, the sensor menu chooses which room temperature to prioritize. Fan mode circulates air. Ask your host if you are unsure about the setup.</p></details></div><a class="button secondary" href="https://www.youtube.com/watch?v=oprKdt5x5ow" target="_blank" rel="noopener noreferrer">Watch the thermostat walkthrough ${arrow}</a></article><article class="guide-article" id="help"><p class="eyebrow">04 · A LITTLE HELP, WHEN YOU NEED IT</p><h2>Good hosts are<br> a conversation away.</h2><p>If something doesn’t feel quite right, let us know. For reservation-specific questions, you can also reply to your existing booking conversation.</p>${contactLinks()}</article><article class="guide-article" id="company"><p class="eyebrow">05 · A LITTLE COMPANY</p><h2>Ask anything.<br> Say hello.</h2><div class="companion-grid two"><button class="companion-card glass-panel" type="button" data-concierge-open><span class="tile-icon">${icon('sparkle')}</span><h3>Ask the concierge.</h3><p>How the thermostat works, where to park, what is on tonight. Answers in seconds, any hour.</p><span class="text-link">Ask a question ${icon('arrow')}</span></button><a class="companion-card glass-panel" href="/lounge"><span class="tile-icon">${icon('chat')}</span><h3>Join the guest lounge.</h3><p>A group chat for everyone staying at the lofts. You will need the sign-up code from your hosts.</p><span class="text-link">Step inside ${icon('arrow')}</span></a></div></article><div class="accordion">${faqs
      .slice(3)
      .map(([q, a]) => `<details><summary>${q}<span>+</span></summary><p>${a}</p></details>`)
      .join('')}</div></section>`,
  });
}
export function bookPage() {
  return page({
    title: 'Make a little room for your stay',
    description:
      'Choose your Old Town Lofts dates and continue to Zephyr’s secure Guesty booking site for live availability and final pricing.',
    path: '/book',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">YOUR SCOTTSDALE CHAPTER STARTS HERE</p><h1>Make a little<br> <span>room for your stay.</span></h1><p>Choose your dates. Find your loft.<br> A good stay starts here.</p></section><section class="section-wrap book-layout"><div class="book-photo">${photo(12, { large: true, lazy: false })}<div class="book-photo-caption"><p class="eyebrow">OLD TOWN LOFTS</p><h2>Your place<br> in Scottsdale.</h2><span>7858 E Glenrosa Ave · Scottsdale, AZ 85251</span></div></div><div class="book-panel glass-panel"><h2>Find your Scottsdale escape.</h2><form action="/reserve" method="get" data-booking-form class="booking-form full-booking"><label for="booking-unit">Your loft<select id="booking-unit" name="unit"><option value="">Show all three lofts</option>${units.map((u) => `<option value="${u.id}">${u.name} · Unit ${u.id}</option>`).join('')}</select></label><div class="date-row"><label for="booking-in">Check-in<input id="booking-in" name="checkIn" type="date"></label><label for="booking-out">Check-out<input id="booking-out" name="checkOut" type="date"></label></div><label for="booking-guests">Guests<select id="booking-guests" name="guests">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n} ${n === 1 ? 'guest' : 'guests'}</option>`).join('')}</select></label><p class="form-feedback" role="status"></p><button type="submit" class="button primary">Check availability ${icon('arrow')}</button></form><p class="small-note">You’ll continue to our Guesty booking site. Availability, the complete price, fees, house rules, and cancellation terms are confirmed there. No reservation or payment is taken on this page.</p><div class="booking-assurances"><span>${icon('check')}Choose a specific loft</span><span>${icon('check')}See the total before reserving</span><span>${icon('check')}Book with your Zephyr hosts</span></div><hr><a class="text-link" href="/contact">A question first? We’re here. ${icon('mail')}</a></div></section><section class="section-wrap faq-section"><div><p class="eyebrow">GOOD TO KNOW</p><h2>A few details,<br> before you decide.</h2></div><div class="accordion">${faqs
      .slice(1, 6)
      .map(([q, a]) => `<details><summary>${q}<span>+</span></summary><p>${a}</p></details>`)
      .join('')}</div></section>`,
  });
}
export function galleryPage() {
  return page({
    title: 'A closer look · All loft photos',
    description:
      'Explore the complete new photography collection for Zephyr’s three Old Town Lofts and the surrounding Scottsdale neighborhood.',
    path: '/gallery',
    active: 'lofts',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">THE OLD TOWN LOFTS PHOTO COLLECTION</p><h1>A closer<br> <span>look.</span></h1><p>Explore all 154 photographs of the lofts and their surroundings.</p><div class="gallery-page-actions">${[...units.map((u) => [u.id, u.name]), [0, 'Around the lofts']].map(([n, label]) => galleryLink(n, label, 'button secondary')).join('')}</div></section><section class="section-wrap gallery-grid standalone-gallery">${photos.map((p) => `<a href="${p.src}" data-lightbox-photo="${p.id}"><img src="${p.thumb}" alt="${e(p.alt)}" width="540" height="360" loading="lazy"><span>${e(p.alt)}</span></a>`).join('')}</section>`,
  });
}
export function contactPage() {
  return page({
    title: 'A conversation away · Contact',
    description:
      'Get in touch with your Zephyr Rentals hosts about Old Town Lofts, group stays, and your Scottsdale plans.',
    path: '/contact',
    body: `<section class="section-wrap page-intro"><p class="eyebrow">A LITTLE CONVERSATION GOES A LONG WAY</p><h1>We’re a message<br> <span>away.</span></h1><p>A question about a loft? Planning a stay with friends?<br> Tell us a little about what you have in mind.</p>${contactLinks()}</section><section class="section-wrap contact-grid"><article class="glass-panel"><h2>Your Zephyr hosts.</h2><a href="mailto:${company.email}">${company.email}</a><a href="tel:${company.phone}">${company.phoneLabel}</a><p>For an existing reservation, replying to your booking conversation helps us find the details of your stay.</p><a class="text-link" href="https://zephyrstr.guestybookings.com/en/contact" target="_blank" rel="noopener noreferrer">Use the booking site’s contact form ${arrow}</a></article><article class="glass-panel"><h2>Your Scottsdale address.</h2><address>Old Town Lofts<br> 7858 E Glenrosa Ave<br> Scottsdale, AZ 85251</address><a class="text-link" href="https://maps.apple.com/?q=7858+E+Glenrosa+Ave+Scottsdale+AZ+85251" target="_blank" rel="noopener noreferrer">Find your way here ${arrow}</a></article></section>`,
  });
}
export function privacyPage() {
  return page({
    title: 'Privacy, simply',
    description:
      'How the Zephyr Rentals website handles guest accounts, the lounge, the AI concierge, saved places and booking links.',
    path: '/privacy',
    structured: false,
    body: `<section class="section-wrap page-intro"><p class="eyebrow">A LITTLE CLARITY</p><h1>Privacy,<br> <span>simply.</span></h1><p>A useful website should feel calm about your information, too.</p></section><section class="section-wrap legal-copy"><h2>This website</h2><p>You can browse the lofts, photographs, local guide, daily journal and event calendar, and use the concierge, without creating an account. We do not add advertising trackers or third-party analytics. The hosting provider processes normal connection data, such as your IP address, to serve and protect the site, and we use it briefly to limit abuse.</p><h2>Guest accounts</h2><p>An account is only needed for the guest lounge. When you create one we store your name, your email address, the loft you chose to show (if any), a scrambled version of your password that cannot be read back, and scrambled versions of your backup codes. We do not send confirmation or password-reset emails; your backup codes are how you recover access.</p><p>We keep a record of whether you agreed to receive news and offers from Zephyr Rentals. That choice is optional, off unless you tick it, and you can change it at any time on your <a href="/account">account page</a>. We do not sell or share your details.</p><p>Signing in sets two cookies: one that keeps you signed in and one that tells the page you have an account. They are not used for tracking. You can delete your account on your account page, which removes your details and your lounge messages.</p><h2>The guest lounge</h2><p>Messages you post in the lounge are visible, with your name and loft if you chose to show it, to other signed-in guests and to the hosts. Please do not post door codes, Wi-Fi passwords or private information. You can remove your own messages, and hosts can remove any message.</p><h2>The concierge</h2><p>The concierge is an AI assistant powered by Claude, a model made by Anthropic. When you ask a question, your conversation is sent to Anthropic to produce the reply. We do not store concierge conversations on our servers; the conversation is kept in your browser for the current tab so it survives moving between pages. Please do not share payment details, passwords or door codes with it. It can make mistakes, so check anything important with your hosts.</p><h2>The Zephyr Daily</h2><p>The journal and event calendar are researched and written each morning by Claude from public sources. Weather comes from the US National Weather Service. Reading them does not send any information about you to those services.</p><h2>Your saved places</h2><p>When you save a place, its identifier is stored locally in your browser so your little list is there when you come back. Saved places are not sent to Zephyr. You can remove items using the heart button or clear your browser’s site data.</p><h2>Booking and external links</h2><p>When you check availability, the loft, dates, and guest count you select are sent to our existing Guesty booking site. Guesty handles availability, reservations, payment, and its own privacy and booking policies. Links to venues, maps, news sources, Samsung, and YouTube open external services with their own policies.</p><h2>Getting in touch</h2><p>Email links open your email application with a draft; you choose whether to send it. Please do not email payment card details, passwords, or entry codes.</p><h2>Questions?</h2><p>Contact <a href="mailto:${company.email}">${company.email}</a>.</p></section>`,
  });
}
export function notFoundPage() {
  return page({
    title: 'A little off the path',
    description: 'Find your way back to Zephyr Rentals and the Old Town Lofts.',
    path: '/404',
    structured: false,
    body: `<section class="section-wrap page-intro"><p class="eyebrow">A LITTLE OFF THE PATH</p><h1>Let’s find<br> <span>your way back.</span></h1><p>That page isn’t here. Your little Scottsdale escape still is.</p><a class="button primary" href="/">Back to Zephyr ${icon('arrow')}</a></section>`,
  });
}
