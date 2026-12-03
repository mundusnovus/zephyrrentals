// Makes the welcome cards that sit in each loft: a 4x6 and a 5x7 print-ready
// PDF per loft, with a QR code to that loft's welcome page and its sign-up code.
//
//   CARD_CODES="1=ZR1-AAAA-BBBB,2=ZR2-CCCC-DDDD,3=ZR3-EEEE-FFFF" node scripts/print-cards.mjs
//
// The codes must also be listed in SIGNUP_CODES on the server, or they will not
// work. Output goes to print/, which is not committed because it contains the
// codes. PDFs are made with Playwright's Chromium when it is installed
// (`npm install --no-save playwright`); otherwise the script writes HTML files
// you can open and print at "actual size" with no margins.
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import QRCode from 'qrcode';
import { company, units } from '../data/site.mjs';

const SITE = process.env.CARD_SITE || 'https://zephyr.rentals';
const SIZES = [
  { name: '4x6', width: 4, height: 6 },
  { name: '5x7', width: 5, height: 7 },
];

const codes = new Map(
  String(process.env.CARD_CODES || '')
    .split(',')
    .map((pair) => pair.split('=').map((part) => part.trim()))
    .filter(([unit, code]) => unit && code),
);
for (const unit of units) {
  if (!codes.has(String(unit.id))) {
    console.error(
      `CARD_CODES has no sign-up code for loft ${unit.id}. See the top of this script.`,
    );
    process.exit(1);
  }
}

const root = new URL('../', import.meta.url);
const logo = (await fs.readFile(new URL('public/assets/brand/zephyr-512.png', root))).toString(
  'base64',
);
const icons = await fs.readFile(new URL('public/icons.svg', root), 'utf8');
const escape = (value) =>
  String(value).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

/** Inlines one icon from the site's sprite so the card needs no other files. */
function icon(name) {
  const symbol = new RegExp(`<symbol id="${name}" viewBox="([^"]+)">(.*?)</symbol>`, 's').exec(
    icons,
  );
  return `<svg viewBox="${symbol[1]}" class="icon">${symbol[2]}</svg>`;
}

const reasons = [
  ['pin', 'Your stay guide', 'Parking, the TV, the thermostat and check-out'],
  ['sparkle', 'A concierge, any hour', 'Ask anything about the loft or Scottsdale'],
  ['calendar', 'Today in Scottsdale', 'Local news, daily picks and an event calendar'],
  ['kitchen', 'Where to eat and explore', 'Your hosts’ favourite tables and days out'],
  ['chat', 'The guest lounge', 'A private chat with your neighbours'],
];

async function card(unit, size) {
  const url = `${SITE}/welcome/${unit.id}`;
  const qr = await QRCode.toString(url, {
    type: 'svg',
    errorCorrectionLevel: 'Q',
    margin: 0,
    color: { dark: '#16293b', light: '#ffffff' },
  });
  // Type and spacing scale with the card, so both sizes share one layout.
  const scale = Math.min(size.width / 4, size.height / 6);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(unit.name)} welcome card, ${size.name}</title><style>
@page { size: ${size.width}in ${size.height}in; margin: 0; }
* { box-sizing: border-box; margin: 0; }
html { font-size: ${scale * 8.2}pt; }
body { width: ${size.width}in; height: ${size.height}in; font-family: -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #16293b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.card { height: 100%; padding: ${0.27 * scale}in ${0.3 * scale}in ${0.22 * scale}in; display: flex; flex-direction: column; align-items: center; text-align: center; background: linear-gradient(180deg, #eef6ff 0%, #ffffff 34%); }
.brand { display: flex; align-items: center; gap: 0.07in; }
.brand img { width: 0.42in; height: 0.42in; }
.brand b { font-size: 1.75rem; font-weight: 600; letter-spacing: -0.03em; line-height: 1; text-align: left; }
.brand small { display: block; font-size: 0.5rem; letter-spacing: 0.3em; font-weight: 600; color: #5e7b96; margin-top: 0.03in; }
.eyebrow { font-size: 0.64rem; letter-spacing: 0.24em; font-weight: 650; color: #6c86a0; margin-top: 1.3rem; }
h1 { font-size: 3rem; font-weight: 600; letter-spacing: -0.045em; line-height: 1.05; margin-top: 0.3rem; }
h1 span { color: #1378e0; }
.lede { font-size: 0.98rem; line-height: 1.45; color: #4a627a; margin-top: 0.5rem; }
.scan { margin-top: 1rem; padding: 0.8rem; border-radius: 0.16in; background: #fff; border: 1px solid #d6e4f2; box-shadow: 0 0.04in 0.16in #1d3f6318; }
.scan svg { display: block; width: ${1.2 * scale}in; height: ${1.2 * scale}in; }
.url { font-size: 0.86rem; font-weight: 600; color: #1378e0; margin-top: 0.6rem; }
ul { list-style: none; padding: 0; margin: 1rem auto 0.9rem; display: grid; gap: 0.48rem; text-align: left; }
li { display: grid; grid-template-columns: auto 1fr; gap: 0.8rem; align-items: center; }
.icon { width: 1.5rem; height: 1.5rem; fill: none; stroke: #1378e0; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
li b { display: block; font-size: 0.88rem; font-weight: 600; letter-spacing: -0.01em; }
li span { display: block; font-size: 0.74rem; color: #5b738b; line-height: 1.3; }
.code { margin-top: auto; width: 100%; padding: 0.7rem 1rem 0.8rem; border-radius: 1rem; border: 1.5px dashed #9cc4ee; background: #f3f9ff; }
.code small { display: block; font-size: 0.58rem; letter-spacing: 0.2em; font-weight: 650; color: #6c86a0; }
.code strong { display: block; font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 1.7rem; letter-spacing: 0.06em; margin: 0.2rem 0 0.1rem; }
.code span { font-size: 0.72rem; color: #4a627a; }
footer { margin-top: 0.7rem; font-size: 0.7rem; color: #6c86a0; }
</style></head><body><div class="card">
<div class="brand"><img src="data:image/png;base64,${logo}" alt=""><b>Zephyr<small>RENTALS</small></b></div>
<p class="eyebrow">WELCOME TO OLD TOWN LOFTS · UNIT ${unit.id}</p>
<h1>${escape(unit.name.replace(/ \S+$/, ''))} <span>${escape(unit.name.split(' ').pop())}.</span></h1>
<p class="lede">Scan for everything you need for your stay.</p>
<div class="scan">${qr}</div>
<p class="url">${escape(url.replace('https://', ''))}</p>
<ul>${reasons.map(([name, title, text]) => `<li>${icon(name)}<div><b>${title}</b><span>${text}</span></div></li>`).join('')}</ul>
<div class="code"><small>YOUR GUEST LOUNGE SIGN-UP CODE</small><strong>${escape(codes.get(String(unit.id)))}</strong><span>Create your account at zephyr.rentals/lounge</span></div>
<footer>Your hosts: ${escape(company.phoneLabel)} · ${escape(company.email)}</footer>
</div></body></html>`;
}

const out = new URL('print/', root);
await fs.mkdir(out, { recursive: true });

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.warn('Playwright is not installed, so HTML files are written instead of PDFs.');
}
const browser = chromium ? await chromium.launch() : null;

for (const unit of units) {
  for (const size of SIZES) {
    const name = `zephyr-loft-${unit.id}-welcome-card-${size.name}`;
    const html = await card(unit, size);
    if (!browser) {
      await fs.writeFile(new URL(name + '.html', out), html);
      continue;
    }
    const page = await browser.newPage({
      viewport: { width: size.width * 96, height: size.height * 96 },
      deviceScaleFactor: 3,
    });
    await page.setContent(html);
    const overflow = await page.evaluate(() => {
      const element = document.querySelector('.card');
      return element.scrollHeight - element.clientHeight;
    });
    if (overflow > 0)
      throw new Error(`${name}: the content is ${overflow}px too tall for the card.`);
    await page.pdf({
      path: new URL(name + '.pdf', out).pathname,
      width: size.width + 'in',
      height: size.height + 'in',
      printBackground: true,
      pageRanges: '1',
    });
    await page.screenshot({ path: new URL(name + '.png', out).pathname });
    await page.close();
    console.log('Wrote print/' + name + '.pdf');
  }
}
await browser?.close();
