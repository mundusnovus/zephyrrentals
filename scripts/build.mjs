// Prerenders the pages that are the same for everyone into dist/, next to a copy
// of public/. The journal and calendar are rendered per request by the server.
import fs from 'node:fs/promises';
import { units } from '../data/site.mjs';
import {
  accountPage,
  joinPage,
  loungePage,
  recoverPage,
  signInPage,
  welcomePage,
} from '../src/pages/lounge.mjs';
import {
  bookPage,
  collection,
  contactPage,
  explorePage,
  galleryPage,
  home,
  notFoundPage,
  privacyPage,
  restaurantPage,
  siteDataScript,
  stayPage,
  unitPage,
} from '../src/pages/site.mjs';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
await fs.rm(dist, { recursive: true, force: true });
await fs.mkdir(dist, { recursive: true });
await fs.cp(new URL('public/', root), dist, { recursive: true });

const pages = [
  ['/', home()],
  ['/lofts', collection()],
  ...units.map((unit) => ['/lofts/' + unit.id, unitPage(unit)]),
  ['/guide/restaurants', restaurantPage()],
  ['/guide/explore', explorePage()],
  ['/guide/your-stay', stayPage()],
  ['/book', bookPage()],
  ['/gallery', galleryPage()],
  ['/contact', contactPage()],
  ['/privacy', privacyPage()],
  ['/lounge', loungePage()],
];
// Account pages are built too, but kept out of the sitemap.
const privatePages = [
  ['/lounge/join', joinPage()],
  ['/lounge/sign-in', signInPage()],
  ['/lounge/recover', recoverPage()],
  ['/account', accountPage()],
  // Guests reach these from the QR code on the card in their loft.
  ...units.map((unit) => ['/welcome/' + unit.id, welcomePage(unit)]),
];

for (const [url, html] of [...pages, ...privatePages]) {
  const target = new URL('.' + url.replace(/\/$/, '') + '/index.html', dist);
  await fs.mkdir(new URL('.', target), { recursive: true });
  await fs.writeFile(target, html);
}
await fs.writeFile(new URL('404.html', dist), notFoundPage());
await fs.writeFile(new URL('site-data.js', dist), siteDataScript);

const sitemap = [...pages.map(([url]) => url), '/journal', '/journal/calendar'];
await fs.writeFile(
  new URL('sitemap.xml', dist),
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    sitemap.map((url) => `<url><loc>https://zephyr.rentals${url}</loc></url>`).join('') +
    '</urlset>',
);
await fs.writeFile(
  new URL('robots.txt', dist),
  'User-agent: *\nAllow: /\nDisallow: /reserve\nDisallow: /api/\nDisallow: /account\nSitemap: https://zephyr.rentals/sitemap.xml\n',
);
await fs.writeFile(
  new URL('site.webmanifest', dist),
  JSON.stringify({
    name: 'Zephyr Rentals · Old Town Lofts',
    short_name: 'Zephyr',
    description:
      'Your Old Town Lofts stay: the lofts, the local guide, today’s events and your concierge.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f7f9fc',
    theme_color: '#f2f7fd',
    icons: [
      { src: '/assets/brand/zephyr-256.png', sizes: '256x256', type: 'image/png' },
      { src: '/assets/brand/zephyr-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }),
);

console.log(`Built ${pages.length + privatePages.length} pages into dist/.`);
