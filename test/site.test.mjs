import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startApp } from './helpers.mjs';

const photos = JSON.parse(fs.readFileSync(new URL('../data/photos.json', import.meta.url)));

test('the complete supplied photo collection and restaurant imagery exist', () => {
  assert.equal(photos.length, 154);
  assert.equal(new Set(photos.map((p) => p.id)).size, 154);
  for (const p of photos) {
    assert.ok(p.alt);
    for (const src of [p.src, p.thumb])
      assert.ok(fs.existsSync(new URL('../public' + src, import.meta.url)), src);
  }
  const guide = JSON.parse(fs.readFileSync(new URL('../data/restaurants.json', import.meta.url)));
  assert.equal(guide.length, 33);
  for (const r of guide)
    assert.ok(fs.existsSync(new URL('../public' + r.image, import.meta.url)), r.name);
});

test('every icon a page or script asks for exists in the sprite', () => {
  const sprite = fs.readFileSync(new URL('../public/icons.svg', import.meta.url), 'utf8');
  const defined = new Set([...sprite.matchAll(/<symbol id="([a-z-]+)"/g)].map((match) => match[1]));
  const sources = [
    '../src/pages/site.mjs',
    '../src/pages/journal.mjs',
    '../src/pages/lounge.mjs',
    '../public/lounge.js',
    '../public/app.js',
    '../public/concierge.js',
    '../public/journal.js',
    '../public/account.js',
    '../data/site.mjs',
  ];
  for (const source of sources) {
    const text = fs.readFileSync(new URL(source, import.meta.url), 'utf8');
    for (const match of text.matchAll(/icon\('([a-z-]+)'/g))
      assert.ok(defined.has(match[1]), `${match[1]} in ${source}`);
  }
  for (const name of ['sun', 'moon']) assert.ok(defined.has(name), name);
});

test('pages, booking handoff, redirects and file isolation without a database', async () => {
  const { base, close } = await startApp();
  try {
    const pages = [
      '/',
      '/lofts',
      '/lofts/1',
      '/lofts/2',
      '/lofts/3',
      '/guide/restaurants',
      '/guide/explore',
      '/guide/your-stay',
      '/gallery',
      '/book',
      '/contact',
      '/privacy',
      '/lounge',
      '/lounge/join',
      '/lounge/sign-in',
      '/lounge/recover',
      '/account',
      '/welcome/1',
      '/welcome/2',
      '/welcome/3',
      '/journal',
      '/journal/calendar',
    ];
    for (const path of pages) {
      const r = await fetch(base + path);
      assert.equal(r.status, 200, path);
      const html = await r.text();
      assert.match(html, /<h1/, path);
      assert.match(html, /name="viewport"/, path);
      assert.match(html, /id="concierge-panel"/, path);
      // Every local link and asset a page references must resolve.
      for (const [, target] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
        if (target.startsWith('/reserve') || checked.has(target)) continue;
        checked.add(target);
        const linked = await fetch(base + target, { method: 'HEAD', redirect: 'manual' });
        assert.ok(linked.status < 400, `${target} linked from ${path} gave ${linked.status}`);
      }
    }
    assert.match(await (await fetch(base + '/journal')).text(), /first edition/i);

    assert.equal((await (await fetch(base + '/api/health')).json()).ok, true);
    const redirect = await fetch(base + '/reserve?unit=1&guests=2', { redirect: 'manual' });
    assert.equal(redirect.status, 303);
    assert.match(redirect.headers.get('location'), /69616531c5c0f4003b186ca4/);
    const refused = await fetch(base + '/reserve?guests=99');
    assert.equal(refused.status, 400);
    assert.match(await refused.text(), /guest count/);
    for (const p of [
      '/package.json',
      '/data/site.mjs',
      '/src/app.mjs',
      '/.env',
      '/missing',
      '/journal/2026-01-01',
      '/api/nothing',
    ]) {
      assert.equal((await fetch(base + p)).status, 404, p);
    }
    for (const [from, to] of [
      ['/otl/localrestaurants', '/guide/restaurants'],
      ['/blog', '/journal'],
      ['/chat', '/lounge'],
    ]) {
      const old = await fetch(base + from, { redirect: 'manual' });
      assert.equal(old.status, 301);
      assert.equal(old.headers.get('location'), to);
    }
    const head = await fetch(base + '/', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.match(head.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);

    // Accounts and the concierge explain themselves when their services are not configured.
    assert.deepEqual(await (await fetch(base + '/api/me')).json(), {
      user: null,
      signupOpen: false,
    });
    const noAccounts = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(noAccounts.status, 503);
    const noConcierge = await fetch(base + '/api/concierge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"messages":[{"role":"user","content":"hi"}]}',
    });
    assert.equal(noConcierge.status, 503);
    assert.equal((await fetch(base + '/api/admin/status')).status, 404);
  } finally {
    await close();
  }
});
const checked = new Set();

test('text is compressed, cached by content and revalidated', async () => {
  const { base, close } = await startApp();
  try {
    const page = await fetch(base + '/', { headers: { 'Accept-Encoding': 'br' } });
    assert.equal(page.headers.get('content-encoding'), 'br');
    assert.equal(page.headers.get('cache-control'), 'no-cache');
    const etag = page.headers.get('etag');
    assert.equal((await fetch(base + '/', { headers: { 'If-None-Match': etag } })).status, 304);
    const html = await page.text();
    const stylesheet = /href="(\/styles\.css\?v=[0-9a-f]+)"/.exec(html)[1];
    assert.match((await fetch(base + stylesheet)).headers.get('cache-control'), /immutable/);
    const photo = await fetch(base + '/assets/photos/001-small.webp');
    assert.equal(photo.headers.get('content-type'), 'image/webp');
    assert.equal(
      (await photo.arrayBuffer()).byteLength,
      Number(photo.headers.get('content-length')),
    );
  } finally {
    await close();
  }
});
