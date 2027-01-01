import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { sites } from '../src/examples.js';
import { from } from '../src/examples/pages.js';
import { words } from '../src/words.js';

const db = { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) }), all: async () => ({ results: [] }), first: async () => null }) };
const get = (path, { env = {}, host = 'pocketweb.party', method = 'GET', headers = {} } = {}) => worker.fetch(new Request('https://' + host + path, { headers, method }), { DB: db, ...env }, { waitUntil() {} });

test('the pages the relay ships are built from the plans as they are now', () => {
  const plans = readFileSync(new URL('../../tools/examples/sites.mjs', import.meta.url));
  assert.equal(from, createHash('sha256').update(plans).digest('hex'), 'run node tools/examples/build.mjs');
});

test('every page of every example says so, belongs to the ring, and each address in it answers', async () => {
  const seen = new Map();
  const status = async path => { if (!seen.has(path)) seen.set(path, (await get(path)).status); return seen.get(path); };
  for (const [i, site] of sites.entries()) {
    const w = words(site.lang), root = '/examples/' + site.slug + '/', next = sites[(i + 1) % sites.length];
    for (const file of Object.keys(site.files)) {
      const res = await get(root + (file === '/index.html' ? '' : file.slice(1))), text = await res.text();
      assert.equal(res.status, 200, root + file);
      assert.match(res.headers.get('content-security-policy'), /^default-src 'self'/);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex');
      for (const [, path] of text.matchAll(/(?:href|src)="(\/[^"#]*)"/g)) assert.ok([200, 302].includes(await status(path)), root + file + ' leads to ' + path);
      for (const [, path] of text.matchAll(/url\(["']?(\/[^"')]*)/g)) assert.equal(await status(path), 200, root + file + ' loads ' + path);
      for (const [, path] of text.matchAll(/href="https:\/\/pocketweb\.party(\/examples\/[^"]*)"/g)) assert.equal(await status(path), 200, root + file + ' leads to ' + path);
      if (!file.endsWith('.html')) continue;
      assert.ok(text.indexOf(w('ex.note')) > 0 && text.indexOf(w('ex.note')) < text.indexOf('<main'), root + file + ': the note comes first');
      assert.equal(text.split(w('ex.note')).length, 2);
      assert.ok(text.includes('href="/examples/' + next.slug + '/" rel="next"'), root + file);
      assert.ok(!/<nav[^>]*>(?:(?!<\/nav>).)*\/examples\/random/.test(text), root + file + ': the ring is not dressed as the menu of the site');
      // Nobody is behind an example: nothing to call, write to or send.
      assert.ok(!/href="(?:tel|mailto|sms):|wa\.me|<form/.test(text), root + file);
    }
  }
});

test('the shelf, the pictures and the random one', async () => {
  for (const lang of ['en', 'de']) {
    const html = await (await get('/examples', { headers: { 'accept-language': lang } })).text();
    assert.match(html, new RegExp('<html lang="' + lang + '">'));
    for (const s of sites) assert.ok(html.includes('href="/examples/' + s.slug + '/"') && html.includes(words(lang)('ex.' + s.slug)) && !words(lang)('ex.' + s.slug).startsWith('ex.'), s.slug);
  }
  for (const s of sites) {
    const res = await get('/examples/' + s.slug + '/preview.jpg');
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual([...new Uint8Array(await res.arrayBuffer()).slice(0, 2)], [0xff, 0xd8]);
  }
  const any = await get('/examples/random');
  assert.equal(any.status, 302);
  assert.ok(sites.some(s => any.headers.get('location') === '/examples/' + s.slug + '/'));
  assert.equal((await get('/examples/toast')).headers.get('location'), '/examples/toast/');
  const head = await get('/examples/toast/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  for (const path of ['/examples/nobody/', '/examples/toast/nothing.html', '/examples/toast/constructor', '/examplesque']) assert.equal((await get(path)).status, 404, path);
});

test('the front page and an empty directory lead to the examples, on pocketweb.party only', async () => {
  assert.match(await (await get('/')).text(), /href="\/examples"/);
  for (const path of ['/near', '/near/DE/mannheim']) assert.match(await (await get(path)).text(), /<a href="https:\/\/pocketweb\.party\/examples">look at/, path);
  const other = { host: 'relay.example', env: { RELAY_HOST: 'relay.example' } };
  for (const path of ['/examples', '/examples/toast/']) assert.equal((await get(path, other)).status, 404, path);
  for (const path of ['/', '/near']) assert.ok(!(await (await get(path, other)).text()).includes('/examples'), path);
});
