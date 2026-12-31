import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { awayPage, bar, canonical, isProtected, nameCanonical } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('protected names: brands, account words, and brands inside a name', () => {
  for (const bad of ['paypal', 'cocacola', 'coca-cola', 'login', 'secure', 'paypal-login', 'my-google', 'netflix-support']) assert.equal(isProtected(bad), true, bad);
  // Short brands and account words only count as the whole name.
  for (const good of ['anna', 'le-petit-four', 'visa-anna', 'my-login-page', 'annas-bakery']) assert.equal(isProtected(good), false, good);
});

test('the away page pitches PocketWeb and offers a report', async () => {
  const page = await awayPage({ seen: Date.now(), knock: true, id: 'ab'.repeat(32) }).text();
  assert.match(page, /<a href="https:\/\/pocketweb\.party\/\?from=abab[0-9a-f]*">Make your own<\/a>/);
  assert.match(page, /href="https:\/\/pocketweb\.party\/report\?site=abab/);
  assert.match(page, /action="\/s\/abab[0-9a-f]*\/knock"/);
});

test('spread, reports, blocking, protected names and claim limits', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-abuse-'));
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
database_id = "00000000-0000-4000-8000-000000000002"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const cwd = new URL('..', import.meta.url).pathname;
  const schema = () => spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--file', 'schema.sql'], { cwd, encoding: 'utf8' });
  assert.equal(schema().status, 0);
  assert.equal(schema().status, 0, 'schema can be applied twice');
  const worker = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  const sockets = [];
  try {
    const now = Math.floor(Date.now() / 1000);
    const site = async () => {
      const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      const id = hex(await crypto.subtle.digest('SHA-256', raw));
      const record = { public_key: hex(raw), sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + id + '/', onion: '', signature: '' };
      record.signature = hex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(canonical(record))));
      const claim = async name => {
        const c = { public_key: record.public_key, name, issued: now, signature: '' };
        c.signature = hex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(nameCanonical(c))));
        return worker.fetch('/v1/name', { method: 'POST', body: JSON.stringify(c) });
      };
      const register = () => worker.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) });
      return { id, record, claim, register };
    };
    const origin = 'ws://127.0.0.1:' + worker.port;
    // A phone that answers every page with a fixed page, an image tag and a stylesheet.
    const phone = async (s, html) => {
      const ws = new WebSocket(origin + '/v1/attach?id=' + s.id, { headers: { 'x-pocket-record': JSON.stringify(s.record) } });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      ws.addEventListener('message', event => {
        const msg = JSON.parse(event.data);
        if (msg.type !== 'get') return;
        const css = msg.path.endsWith('.css');
        ws.send(JSON.stringify({ type: 'file', id: msg.id, status: 200, mime: css ? 'text/css' : 'text/html; charset=utf-8', body: Buffer.from(css ? 'body{color:red}' : html).toString('base64') }));
      });
      sockets.push(ws);
      return ws;
    };

    // Landing and terms
    const landing = await worker.fetch('/');
    assert.equal(landing.status, 200);
    const landingText = await landing.text();
    assert.match(landingText, /Your phone hosts it/);
    // The waiting list: an email and a mobile number, checked, and a way off the list.
    assert.match(landingText, /<form[^>]*action="\/waitlist"[\s\S]*name="email"[\s\S]*name="phone"/);
    const enlist = (body, path = '/waitlist') => worker.fetch(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }).then(r => r.text());
    assert.match(await enlist({ email: 'Maya@Example.com', phone: '+49 151 234-5678', device: 'iphone' }), /You are on the list/);
    assert.match(await enlist({ email: 'maya@example.com', phone: '0151 2345678' }), /You are on the list/);
    assert.match(await enlist({ email: 'not an email', phone: '+491512345678' }), /That email does not look right/);
    assert.match(await enlist({ email: 'a@example.com', phone: 'call me <b>' }), /That number does not look right/);
    assert.match(await enlist({ email: 'bot@example.com', phone: 'x', website: 'http://spam.example' }), /You are on the list/);
    // The number is optional and says why it is asked; an email alone joins, kept with an empty number (the column stays NOT NULL).
    assert.ok(!/id="w-phone"[^>]*required/.test(landingText) && /Mobile number \(optional\)/.test(landingText) && landingText.includes('aria-describedby="w-phone-why"'));
    assert.match(await enlist({ email: 'noor@example.com', device: 'android' }), /You are on the list/);
    const noor = spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--json', '--command', "SELECT phone FROM waitlist WHERE email='noor@example.com'"], { cwd, encoding: 'utf8' });
    assert.equal(JSON.parse(noor.stdout)[0].results[0].phone, '');
    assert.match(await enlist({ email: 'maya@example.com' }, '/waitlist/leave'), /You are off the list/);
    assert.match(await (await worker.fetch('/waitlist/leave')).text(), /Take me off the list/);
    // The newest signed app, from the address that always answers with the latest release.
    assert.match(landingText, /id="get"><a class="btn" href="https:\/\/github\.com\/MatthiasKainer\/pocketweb-party\/releases\/latest\/download\/pocketweb\.apk">/);
    assert.ok(!landingText.includes('no download') && !landingText.includes('You came from'));
    assert.match(landingText, /href="https:\/\/pocketweb\.party\/terms"/);
    assert.match(await (await worker.fetch('/terms')).text(), /scams or phishing/);

    // Spread
    const a = await site();
    assert.equal((await a.register()).status, 201);
    await phone(a, '<!doctype html><html><head><title>A</title><meta property="og:image" content="/pages/cover.png"></head><body><h1>Hi</h1><img src="/pages/cover.png"></body></html>');
    const page = await (await worker.fetch('/s/' + a.id + '/')).text();
    assert.equal(page.split('id="pw-bar"').length, 2);
    // Where the site comes from is a link to how it works and the rules, in both variants; following leads, making your own is not bold.
    assert.match(page, /<a href="https:\/\/pocketweb\.party\/terms"[^>]*>Made on a phone with PocketWeb<\/a>/);
    assert.match(bar(a.id, true), /<a href="https:\/\/pocketweb\.party\/terms"[^>]*>Made with PocketWeb<\/a>/);
    assert.ok(page.indexOf('>Follow this site<') < page.indexOf('>Make your own website<') && !/font-weight[^>]*>Make your own/.test(page));
    assert.ok(bar(a.id, true).indexOf('>Follow<') < bar(a.id, true).indexOf('>Make your own website<'));
    // Quiet: no band of its own colour, the site's own text colour, and no line of it wider than a phone needs.
    const shown = page.slice(page.indexOf('<div id="pw-bar"'));
    assert.ok(shown.includes('color:inherit') && shown.includes('background:none'));
    assert.equal(shown.split('<p ').length - 1, 2);
    // The one-line variant keeps all three links in a single paragraph.
    const small = bar(a.id, true);
    assert.equal(small.split('<p ').length - 1, 1);
    for (const href of ['?from=', 'follow?site=', 'report?site=']) assert.ok(small.includes('https://pocketweb.party/' + href + a.id), href);
    // The bar is a labelled region of its own, in English whatever the site's language.
    assert.match(page, /<div id="pw-bar" role="region" aria-label="About this website" lang="en"/);
    assert.match(page, /href="https:\/\/pocketweb\.party\/\?from=[0-9a-f]{64}"[^>]*>Make your own website</);
    assert.match(page, new RegExp('href="https://pocketweb\\.party/report\\?site=' + a.id + '"[^>]*>Report abuse<'));
    // Follow goes to a page that explains following and then opens the app, on the /s/ page and on the name host.
    assert.match(page, new RegExp('href="https://pocketweb\\.party/follow\\?site=' + a.id + '"[^>]*>Follow this site<'));
    const follow = await (await worker.fetch('/follow?site=' + a.id)).text();
    assert.ok(follow.includes('href="pocketweb://follow?site=' + a.id + '"') && follow.includes('feed.xml') && follow.includes('href="https://pocketweb.party/?from=' + a.id + '#get"'));
    // What a visitor without the app can do comes first; the app link says the app asks once more. No waiting list in the frame,
    // and the header leads back to the site.
    assert.ok(follow.indexOf('Without the app') < follow.indexOf('With the PocketWeb app'));
    // Bookmarking first, then its news page (the feed, which a browser gets as a page) and the feed address in small print, then the
    // app, and getting the app third.
    assert.ok(follow.indexOf('Bookmark') < follow.indexOf('feed.xml') && /<small>[^<]*feed reader[^<]*<code>[^<]*feed\.xml<\/code><\/small>/.test(follow));
    assert.match(follow, new RegExp('<a href="https://pocketweb\\.party/s/' + a.id + '/feed\\.xml">its news page</a>'));
    assert.ok(follow.indexOf('feed.xml') < follow.indexOf('pocketweb://follow') && follow.indexOf('pocketweb://follow') < follow.indexOf('?from=' + a.id));
    assert.ok(follow.indexOf('pocketweb://follow') < follow.indexOf('No app yet?') && follow.includes('>Get PocketWeb</a>'));
    assert.ok(!follow.includes('You have PocketWeb') && !follow.includes('RSS') && follow.includes('asks once more'));
    assert.ok(!follow.includes('Join the list') && !follow.includes('Leave the list'));
    // It stands in for the site: no PocketWeb mark at the top, the way back to the site first.
    assert.match(follow, new RegExp('<nav aria-label="Main"><a class="back" href="https://pocketweb\\.party/s/' + a.id + '/">← Back to the site</a></nav>'));
    assert.ok(!follow.includes('class="mark"'));
    assert.equal((await worker.fetch('/follow?site=zz')).status, 400);
    // Sent by a site: the page names it first (its listing title, else its short name; escaped), or says a site made with PocketWeb.
    const sent = await (await worker.fetch('/?from=' + a.id)).text();
    assert.ok(sent.indexOf('You came from a site made with PocketWeb.') > 0 && sent.indexOf('You came from') < sent.indexOf('<h1>'));
    assert.equal(spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--command', `INSERT INTO names (name,id,claimed) VALUES ('came-from','${'cd'.repeat(32)}',${now})`], { cwd, encoding: 'utf8' }).status, 0);
    assert.match(await (await worker.fetch('/?from=' + 'cd'.repeat(32))).text(), /You came from <a href="https:\/\/came-from\.pocketweb\.party\/">came-from\.pocketweb\.party<\/a>, a site made with PocketWeb\./);
    assert.match(page, /<\/div><\/body>/);
    // The address the visitor used (the local dev proxy answers as http://placeholder).
    assert.match(page, new RegExp('<meta property="og:url" content="https?://[^/"]+/s/' + a.id + '/">'));
    assert.match(page, new RegExp('<meta property="og:image" content="https?://[^/"]+/s/' + a.id + '/pages/cover.png">'));
    // Served again from the edge copy: still one bar, one og:url.
    const again = await (await worker.fetch('/s/' + a.id + '/')).text();
    assert.equal(again.split('id="pw-bar"').length, 2);
    assert.equal(again.split('og:url').length, 2);
    assert.ok(!(await (await worker.fetch('/s/' + a.id + '/style.css')).text()).includes('pw-bar'));
    // A page without a picture of its own shows the site's top photo (from its card) in a link preview; a page with one keeps its own.
    const c = await site();
    assert.equal((await c.register()).status, 201);
    const cws = await phone(c, '<!doctype html><html><head><title>C</title><meta property="og:title" content="C"><meta name="twitter:card" content="summary"></head><body><h1>C</h1></body></html>');
    cws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', site: 7, card: { title: 'C', cover: 'media/top-1.jpg' } }));
    await new Promise(r => setTimeout(r, 300));
    const covered = await (await worker.fetch('/s/' + c.id + '/')).text();
    assert.match(covered, new RegExp('<meta property="og:image" content="https?://[^/"]+/s/' + c.id + '/media/top-1\\.jpg"></head>'));
    assert.ok(covered.includes('<meta name="twitter:card" content="summary_large_image">') && covered.split('og:image').length === 2 && covered.split('og:title').length === 2);
    cws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', site: 8, card: { title: 'C' } }));
    await new Promise(r => setTimeout(r, 300));
    const bare = await (await worker.fetch('/s/' + c.id + '/?again')).text();
    assert.ok(!bare.includes('og:image') && bare.includes('content="summary"'));
    assert.equal(page.split('og:image').length, 2);
    // A name host: image path stays as the site's own path, on the visitor's host.
    assert.equal((await a.claim('petit-bakery')).status, 200);
    const named = await (await worker.fetch('/', { headers: { 'x-test-host': 'petit-bakery.pocketweb.party' } })).text();
    assert.ok(named.includes('<meta property="og:url" content="https://petit-bakery.pocketweb.party/">'));
    assert.ok(named.includes('<meta property="og:image" content="https://petit-bakery.pocketweb.party/pages/cover.png">'));
    assert.equal(named.split('id="pw-bar"').length, 2);
    assert.ok(named.includes('href="https://pocketweb.party/follow?site=' + a.id + '"'));
    // No name page pitches too
    assert.match(await (await worker.fetch('/', { headers: { 'x-test-host': 'nobody-here.pocketweb.party' } })).text(), /Make your own/);

    // Protected names and claim limits
    const b = await site();
    assert.equal((await b.claim('paypal-login')).status, 422);
    assert.equal((await b.claim('paypal')).status, 422);
    assert.deepEqual(await (await worker.fetch('/v1/name/paypal')).json(), { name: 'paypal', free: false, id: null, kept: true });
    assert.equal((await b.claim('free-name')).status, 403, 'a site the registry does not know cannot claim');
    assert.equal((await b.register()).status, 201);
    assert.equal((await b.claim('free-name')).status, 200);
    assert.equal((await b.claim('free-name-two')).status, 200);
    // petit-bakery, free-name, free-name-two are three claims from this address today.
    assert.equal((await b.claim('free-name-three')).status, 429);

    // Reports
    assert.equal((await worker.fetch('/report?site=nope')).status, 400);
    const form = await (await worker.fetch('/report?site=' + a.id)).text();
    assert.match(form, /<form class="card" method="post" action="\/v1\/report">/);
    assert.match(form, /maxlength="500"/);
    assert.match(form, /href="https:\/\/pocketweb\.party\/terms#rules"/);
    const report = body => worker.fetch('/v1/report', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' }, body: JSON.stringify(body) });
    assert.equal((await report({ site: a.id, reason: 'scam', note: 'fake login' })).status, 201);
    assert.equal((await report({ site: 'abc', reason: 'scam' })).status, 400);
    assert.equal((await report({ site: a.id, reason: 'nonsense' })).status, 400);
    assert.equal((await report({ site: a.id, reason: 'other', note: 'x'.repeat(501) })).status, 400);
    const posted = await worker.fetch('/v1/report', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ site: a.id, reason: 'harassment', note: '' }).toString() });
    assert.equal(posted.status, 201);
    assert.match(await posted.text(), /Thank you/);
    const rows = spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--json', '--command', 'SELECT site, reason, note, reporter FROM reports ORDER BY id'], { cwd, encoding: 'utf8' });
    const stored = JSON.parse(rows.stdout)[0].results;
    assert.equal(stored.length, 2);
    assert.equal(stored[0].note, 'fake login');
    assert.match(stored[0].reporter, /^[0-9a-f]{64}$/);
    assert.ok(!rows.stdout.includes('203.0.113.7'));

    // Blocking: what the operator command writes, as SQL
    const sql = command => assert.equal(spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--command', command], { cwd, encoding: 'utf8' }).status, 0);
    sql(`INSERT OR REPLACE INTO blocked (id,reason,created) VALUES ('${a.id}','scam',${now}); UPDATE names SET id='held:'||name WHERE id='${a.id}'`);
    const gone = await worker.fetch('/s/' + a.id + '/', { headers: { accept: 'text/html' } });
    assert.equal(gone.status, 410);
    assert.match(await gone.text(), /This site was removed/);
    const goneName = await worker.fetch('/', { headers: { 'x-test-host': 'petit-bakery.pocketweb.party' } });
    assert.equal(goneName.status, 404, 'its name is held, with no site behind it');
    const knock = await worker.fetch('/s/' + a.id + '/knock', { method: 'POST', redirect: 'manual' });
    assert.equal(knock.status, 410);
    assert.equal((await a.register()).status, 403);
    assert.equal((await a.claim('another-one')).status, 403);
    const refused = new WebSocket(origin + '/v1/attach?id=' + a.id, { headers: { 'x-pocket-record': JSON.stringify(a.record) } });
    assert.equal(await new Promise(resolve => { refused.addEventListener('open', () => resolve('open'), { once: true }); refused.addEventListener('error', () => resolve('refused'), { once: true }); }), 'refused');
    sql(`DELETE FROM blocked WHERE id='${a.id}'`);
    assert.equal((await a.register()).status, 409, 'unblocked: the register call reaches the sequence check again');
  } finally {
    for (const ws of sockets) try { ws.close(); } catch {}
    await worker.stop();
  }
});
