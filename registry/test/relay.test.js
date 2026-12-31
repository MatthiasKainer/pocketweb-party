import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { LINES } from '../src/lines.js';
import { awayPage, canonical, nameCanonical, nameOk, scopeFeed, scopeRoot, sendKnock, verify } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('rss links become public site links', () => {
  const feed = '<link>/</link><link>/pages/about.html</link><link>https://example.com/</link>';
  const scoped = scopeFeed(feed, 'https://pocketweb.party/s/abc');
  assert.match(scoped, /<link>https:\/\/pocketweb\.party\/s\/abc\/<\/link>/);
  assert.match(scoped, /<link>https:\/\/pocketweb\.party\/s\/abc\/pages\/about\.html<\/link>/);
  assert.match(scoped, /<link>https:\/\/example\.com\/<\/link>/);
});

test('the away page says how long the phone has been gone', async () => {
  const now = Date.now();
  assert.match(await awayPage({ seen: now - 3 * 3600_000 }, now).text(), /last here 3 hours ago/);
  assert.match(await awayPage({ seen: now - 4 * 86400_000 }, now).text(), /last here 4 days ago/);
});

test('the away page offers a knock only when the phone can be told', async () => {
  const plain = await awayPage({ seen: Date.now() }).text();
  assert.ok(!plain.includes('<form'));
  const door = await awayPage({ seen: Date.now(), knock: true, id: 'abc' }).text();
  assert.match(door, /<form id="knock" method="post" action="\/s\/abc\/knock"><button>Knock<\/button>/);
});

test('after a knock the page shows how much of the ten minutes has passed, without any query flag', async () => {
  const now = Date.now();
  const waiting = await awayPage({ seen: now, knock: true, knocked: now - 90_000, id: 'abc' }, now).text();
  assert.match(waiting, /You knocked/);
  assert.match(waiting, /animation-delay:-90000ms/);
  assert.match(waiting, /<form id="knock" hidden method="post" action="\/s\/abc\/knock">/);
  // A reload thirty seconds later starts further along, never back.
  assert.match(await awayPage({ seen: now, knock: true, knocked: now - 90_000, id: 'abc' }, now + 30_000).text(), /animation-delay:-120000ms/);
  const over = await awayPage({ seen: now, knock: true, knocked: now - 600_001, id: 'abc' }, now).text();
  assert.ok(!over.includes('class="bar"'));
  assert.match(over, /<form id="knock" method="post" action="\/s\/abc\/knock"><button>Knock<\/button>/);
  assert.ok(!(await awayPage({ seen: now, knocked: now - 1000, id: 'abc' }, now).text()).includes('class="bar"'));
});

test('there are plenty of different status lines', () => {
  assert.ok(new Set(LINES).size >= 200);
});

test('a knock is one empty high-priority push signed by the service account', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----\n';
  const account = JSON.stringify({ project_id: 'door', client_email: 'knock@door.iam.gserviceaccount.com', private_key: pem });
  const calls = [];
  const status = await sendKnock(account, 'phone-token', async (url, init) => {
    calls.push({ url, init });
    return url.includes('oauth2') ? Response.json({ access_token: 'granted' }) : new Response('{}', { status: 200 });
  });
  assert.equal(status, 200);
  const [head, claims, signature] = new URLSearchParams(calls[0].init.body).get('assertion').split('.');
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, Buffer.from(signature, 'base64url'), new TextEncoder().encode(head + '.' + claims)));
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).iss, 'knock@door.iam.gserviceaccount.com');
  assert.equal(calls[1].url, 'https://fcm.googleapis.com/v1/projects/door/messages:send');
  assert.equal(calls[1].init.headers.authorization, 'Bearer granted');
  assert.deepEqual(JSON.parse(calls[1].init.body), { message: { token: 'phone-token', data: { type: 'knock' }, android: { priority: 'HIGH' } } });
  // A signed knock says which site knocked, so the notification can name it.
  calls.length = 0;
  await sendKnock(account, 'phone-token', async (url, init) => { calls.push({ url, init }); return url.includes('oauth2') ? Response.json({ access_token: 'granted' }) : new Response('{}', { status: 200 }); }, "Ada's Kitchen");
  assert.deepEqual(JSON.parse(calls[1].init.body).message.data, { type: 'knock', name: "Ada's Kitchen" });
});

test('a short name is a plain hostname label that is not one of ours', () => {
  for (const good of ['anna', 'le-petit-four', 'a1b']) assert.equal(nameOk(good), true, good);
  for (const bad of ['', 'ab', 'www', 'Anna', '-anna', 'anna-', 'an--na', 'a.b', 'x'.repeat(33)]) assert.equal(nameOk(bad), false, bad);
});

test('the away page at a short name knocks at that name', async () => {
  assert.match(await awayPage({ seen: Date.now(), knock: true, id: 'abc', at: '' }).text(), /action="\/knock"/);
});

test('root links stay under the public site path', () => {
  const html = '<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/pages/about.css"><a href="/pages/about.html">About</a>';
  const scoped = scopeRoot(html, '/s/abc');
  assert.match(scoped, /href="\/s\/abc\/style.css"/);
  assert.match(scoped, /href="\/s\/abc\/pages\/about.css"/);
  assert.match(scoped, /href="\/s\/abc\/pages\/about.html"/);
  assert.equal(scopeRoot('url(/fonts/a.woff2)', '/s/abc'), 'url(/s/abc/fonts/a.woff2)');
});

test('a connected phone is listed and its page is served on pocketweb.party', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-registry-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
HOST_FROM = "x-test-host"
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000001"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const setup = spawnSync(join('node_modules', '.bin', 'wrangler'), [
    'd1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist,
    '--config', config, '--file', 'schema.sql',
  ], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  assert.equal(setup.status, 0, setup.stderr || setup.stdout);

  const worker = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config,
    persistTo: persist,
    local: true,
    ip: '127.0.0.1',
    port: 0,
    inspectorPort: 0,
    logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  try {
    const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const id = hex(await crypto.subtle.digest('SHA-256', raw));
    const now = Math.floor(Date.now() / 1000);
    const record = {
      public_key: hex(raw), sequence: 1, issued: now, expires: now + 3600,
      direct: 'https://pocketweb.party/s/' + id + '/', onion: '', signature: '',
    };
    record.signature = hex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(canonical(record))));
    assert.equal(await verify(record), id);

    const offline = await worker.fetch('/s/' + id + '/');
    assert.equal(offline.status, 503);
    const never = await worker.fetch('/s/' + id + '/', { headers: { accept: 'text/html' } });
    assert.equal(never.status, 503);
    assert.match(await never.text(), /No phone has opened a website at this address yet/);

    const registered = await worker.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) });
    assert.equal(registered.status, 201, await registered.clone().text());
    const listed = await (await worker.fetch('/v1/nodes?limit=20')).json();
    assert.equal(listed.nodes.length, 1);
    assert.equal(listed.nodes[0].direct, record.direct);
    assert.equal(listed.nodes[0].id, id);

    const origin = 'ws://127.0.0.1:' + worker.port;
    const unsigned = new WebSocket(origin + '/v1/attach?id=' + id);
    assert.equal(await new Promise((resolve) => {
      unsigned.addEventListener('open', () => resolve('open'), { once: true });
      unsigned.addEventListener('error', () => resolve('refused'), { once: true });
    }), 'refused');
    const ws = new WebSocket(origin + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
    let firstStats = null;
    let page = '<!doctype html><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/pages/home.css"><body data-pw-style="page-background"><h1>Le Petit Four</h1></body>';
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('phone socket failed')), { once: true });
    });
    const clip = Buffer.alloc(1_300_000, 7);
    for (let i = 0; i < clip.length; i += 1000) clip[i] = i / 1000 % 251;
    const asked = [];
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'stats') firstStats = msg.stats;
      if (msg.type !== 'get') return;
      if (msg.path.endsWith('.mp4')) {
        asked.push(msg);
        const slice = clip.subarray(msg.start, msg.start + msg.length);
        return ws.send(JSON.stringify(msg.start >= clip.length ? { type: 'file', id: msg.id, status: 416, total: clip.length } : { type: 'file', id: msg.id, status: 206, mime: 'video/mp4', body: slice.toString('base64'), total: clip.length }));
      }
      const feed = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Le Petit Four</title><description></description><link>/</link><item><title>Croissants are back</title><link>/pages/post-1.html</link><guid>urn:pocketweb:post-1</guid><description>x</description></item></channel></rss>';
      const body = msg.path === '/style.css' ? 'body{color:#123326;background:var(--pw-page-background)}' : msg.path === '/pages/home.css' ? 'body{--pw-page-background:#000000}' : msg.path === '/feed.xml' ? feed : page;
      const mime = msg.path.endsWith('.css') ? 'text/css; charset=utf-8' : msg.path.endsWith('.xml') ? 'application/rss+xml' : 'text/html; charset=utf-8';
      ws.send(JSON.stringify({
        type: 'file', id: msg.id, status: 200, mime,
        body: Buffer.from(body).toString('base64'),
      }));
    });

    const site = await worker.fetch('/s/' + id + '/');
    assert.equal(site.status, 200, await site.clone().text());
    const html = await site.text();
    assert.match(html, /Le Petit Four/);
    assert.match(html, new RegExp('href="/s/' + id + '/style.css"'));
    const css = await (await worker.fetch('/s/' + id + '/style.css')).text();
    assert.match(css, /#123326/);
    assert.match(html, new RegExp('href="/s/' + id + '/pages/home.css"'));
    const palette = await worker.fetch('/s/' + id + '/pages/home.css');
    assert.equal(palette.status, 200);
    assert.match(palette.headers.get('content-type'), /text\/css/);
    assert.match(await palette.text(), /--pw-page-background:#000000/);
    assert.ok(!html.replace(/<div id="pw-bar"[\s\S]*?<\/div>/, '').includes(' style='));
    const again = await worker.fetch('/s/' + id + '/', { headers: { 'user-agent': 'another browser' } });
    assert.equal(again.status, 200, await again.clone().text());
    assert.match(await again.text(), /Le Petit Four/);
    // A browser keeps no copy of a page (files keep a minute), so a reload asks the relay.
    assert.equal(again.headers.get('cache-control'), 'no-cache');
    assert.equal(palette.headers.get('cache-control'), 'public, max-age=60');
    // The edge keeps a page under the site's version: the same version gives the kept copy, a new one (sent with the
    // status when the site changes, say after a post) gives the new page at once.
    page = page.replace('<h1>Le Petit Four</h1>', '<h1>Le Petit Four</h1><p>A new post</p>');
    assert.ok(!(await (await worker.fetch('/s/' + id + '/')).text()).includes('A new post'));
    ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', site: 2 }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.ok((await (await worker.fetch('/s/' + id + '/')).text()).includes('A new post'));
    // The news feed: a browser (a person who tapped "News feed") gets a page with the posts as links; a feed reader, a reader that
    // also takes HTML, and the app ("PocketWeb", whatever it accepts) get the feed itself, also from the edge copy.
    const browser = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
    const readable = await worker.fetch('/s/' + id + '/feed.xml', { headers: { accept: browser, 'user-agent': 'Mozilla/5.0' } });
    assert.match(readable.headers.get('content-type'), /^text\/html/);
    const readableText = await readable.text();
    assert.ok(readableText.includes('This is the news feed of Le Petit Four'), readableText);
    assert.match(readableText, new RegExp('<a href="[^"]*/s/' + id + '/pages/post-1\\.html">Croissants are back</a>'));
    for (const headers of [{}, { accept: 'application/rss+xml, application/xml;q=0.9, text/html;q=0.5' }, { accept: '*/*' }, { accept: 'text/html, image/gif, image/jpeg, *; q=.2, */*; q=.2', 'user-agent': 'PocketWeb' }, { accept: browser, 'user-agent': 'PocketWeb' }]) {
      const raw = await worker.fetch('/s/' + id + '/feed.xml', { headers });
      assert.match(raw.headers.get('content-type'), /rss\+xml/, JSON.stringify(headers));
      assert.match(await raw.text(), /<rss version="2.0">[\s\S]*Croissants are back/);
    }
    // A video comes in slices of at most 512 KiB, whatever the browser asked for, and is never kept at the edge or counted.
    const first = await worker.fetch('/s/' + id + '/media/a.mp4');
    assert.equal(first.status, 206);
    assert.equal(first.headers.get('content-range'), 'bytes 0-524287/1300000');
    assert.equal(first.headers.get('accept-ranges'), 'bytes');
    assert.equal(first.headers.get('content-length'), '524288');
    assert.equal(first.headers.get('content-type'), 'video/mp4');
    assert.equal(first.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(Buffer.from(await first.arrayBuffer()).equals(clip.subarray(0, 524288)));
    const middle = await worker.fetch('/s/' + id + '/media/a.mp4', { headers: { range: 'bytes=600000-600999' } });
    assert.equal(middle.status, 206);
    assert.equal(middle.headers.get('content-range'), 'bytes 600000-600999/1300000');
    assert.ok(Buffer.from(await middle.arrayBuffer()).equals(clip.subarray(600000, 601000)));
    const tail = await worker.fetch('/s/' + id + '/media/a.mp4', { headers: { range: 'bytes=1200000-' } });
    assert.equal(tail.headers.get('content-range'), 'bytes 1200000-1299999/1300000');
    assert.equal((await worker.fetch('/s/' + id + '/media/a.mp4', { headers: { range: 'bytes=1300000-' } })).status, 416);
    assert.equal(asked.length, 4);
    assert.equal(asked[1].start, 600000);
    assert.equal(asked[1].length, 1000);
    assert.equal(asked[2].length, 524288);
    // A short name: the site signs for it, and then answers at <name>.pocketweb.party with its links left alone.
    const claim = async (name, key = pair, publicKey = record.public_key) => {
      const c = { public_key: publicKey, name, issued: now, signature: '' };
      c.signature = hex(await crypto.subtle.sign('Ed25519', key.privateKey, new TextEncoder().encode(nameCanonical(c))));
      return worker.fetch('/v1/name', { method: 'POST', body: JSON.stringify(c) });
    };
    const named = { 'x-test-host': 'petit-four.pocketweb.party', 'user-agent': 'testbot' };
    assert.equal((await worker.fetch('/', { headers: named })).status, 404);
    assert.deepEqual(await (await worker.fetch('/v1/name/petit-four')).json(), { name: 'petit-four', free: true, id: null });
    assert.equal((await claim('www')).status, 422);
    // Names nobody may claim say so, so the app can tell the owner why before publishing.
    assert.deepEqual(await (await worker.fetch('/v1/name/www')).json(), { name: 'www', free: false, id: null, kept: true });
    assert.deepEqual(await (await worker.fetch('/v1/name/paypal-login')).json(), { name: 'paypal-login', free: false, id: null, kept: true });
    const claimed = await claim('petit-four');
    assert.equal(claimed.status, 200, await claimed.clone().text());
    assert.equal((await claimed.json()).url, 'https://petit-four.pocketweb.party/');
    const byName = await worker.fetch('/', { headers: named });
    assert.equal(byName.status, 200, await byName.clone().text());
    assert.match(await byName.text(), /href="\/style.css"/);
    const other = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const otherKey = hex(new Uint8Array(await crypto.subtle.exportKey('raw', other.publicKey)));
    // A name needs a site the registry has heard of.
    assert.equal((await claim('mille-feuille', other, otherKey)).status, 403);
    const otherRecord = { public_key: otherKey, sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + hex(await crypto.subtle.digest('SHA-256', Buffer.from(otherKey, 'hex'))) + '/', onion: '', signature: '' };
    otherRecord.signature = hex(await crypto.subtle.sign('Ed25519', other.privateKey, new TextEncoder().encode(canonical(otherRecord))));
    assert.equal((await worker.fetch('/v1/register', { method: 'POST', body: JSON.stringify(otherRecord) })).status, 201);
    assert.equal((await claim('petit-four', other, otherKey)).status, 409);
    assert.deepEqual(await (await worker.fetch('/v1/name?id=' + id)).json(), { id, name: 'petit-four' });
    // Taking another name gives the first one back.
    assert.equal((await claim('le-four')).status, 200);
    assert.equal((await (await worker.fetch('/v1/name/petit-four')).json()).free, true);
    assert.equal((await claim('petit-four', other, otherKey)).status, 200);
    // Three new names today from this address: a free name says beforehand that it cannot be claimed today.
    assert.deepEqual(await (await worker.fetch('/v1/name/eclair')).json(), { name: 'eclair', free: true, id: null, limited: true });
    assert.equal((await claim('eclair')).status, 429);
    const stale = await worker.fetch('/v1/register', { method: 'POST', body: JSON.stringify({ ...record, issued: now - 601 }) });
    assert.equal(stale.status, 422);
    ws.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const knocked = await worker.fetch('/s/' + id + '/knock', { method: 'POST', redirect: 'manual' });
    assert.equal(knocked.status, 303);
    assert.equal(knocked.headers.get('location'), '/s/' + id + '/');
    const away = await worker.fetch('/s/' + id + '/pages/later.html', { headers: { accept: 'text/html' } });
    assert.equal(away.status, 503);
    assert.match(await away.text(), /Away right now[\s\S]*It was last here a moment ago/);
    // A page the edge still keeps is not shown while the phone is away: the visitor gets the away page and the knock.
    const kept = await worker.fetch('/s/' + id + '/', { headers: { accept: 'text/html' } });
    assert.equal(kept.status, 503);
    assert.match(await kept.text(), /Away right now/);

    // Back online: the phone is told what happened, including while it was away.
    assert.deepEqual(firstStats.total, { away: 1 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const back = new WebSocket(origin + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
    const stats = await new Promise((resolve) => back.addEventListener('message', (event) => resolve(JSON.parse(event.data).stats), { once: true }));
    const today = stats.days[new Date().toISOString().slice(0, 10)];
    // Six reads of the news feed above (a page for the browser, the feed for the others), each a read, none a visit.
    assert.deepEqual(today, { visitors: 2, visits: 4, pages: { '/': 4 }, readers: { '/': 2 }, away: 1, feed: 6 });
    assert.deepEqual(stats.total, { visitors: 2, visits: 4, away: 1, feed: 6 });
    back.close();
  } finally {
    await worker.stop();
  }
});
