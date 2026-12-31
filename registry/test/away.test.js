import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { awayPage, callable, canonical, cardLook, cardWays, dayInWords, feedPage, nameCanonical, knockCanonical, siteCard } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('the away page shows the owner\'s line and hours, escaped, and nothing without a status', async () => {
  const plain = await awayPage({ seen: Date.now(), id: 'abc' }).text();
  assert.ok(!plain.includes('class="said"') && !plain.includes('Open today'));
  const said = await awayPage({ seen: Date.now(), id: 'abc', status: { line: 'At the <b>market</b>, back "Saturday" 8:00', open: false, hours: '' } }).text();
  assert.match(said, /<h1>Away right now<\/h1><p class="said">&ldquo;At the &lt;b&gt;market&lt;\/b&gt;, back &quot;Saturday&quot; 8:00&rdquo;<\/p><p><small>In the owner&rsquo;s words\./);
  assert.ok(!said.includes('<b>market') && !said.includes('Open today'));
  const open = await awayPage({ seen: Date.now(), id: 'abc', status: { line: '', open: true, hours: '8:00 <i>to</i> 14:00' } }).text();
  assert.match(open, /<b>Open today<\/b>: 8:00 &lt;i&gt;to&lt;\/i&gt; 14:00/);
  assert.ok(!open.includes('class="said"'));
  assert.match(await awayPage({ seen: Date.now(), id: 'abc', status: { line: '', open: true, hours: '' } }).text(), /<b>Open today<\/b><\/p>/);
});

test('a site its owner took down says so, with the owner\'s note and no knock', async () => {
  const id = 'ab'.repeat(32);
  const res = awayPage({ seen: Date.now(), knock: true, id, status: { line: 'Closed for <the> winter', open: true, hours: '8 to 6', down: true } });
  assert.equal(res.status, 503);
  const html = await res.text();
  assert.match(html, /<h1>This website is offline for now<\/h1><p class="said">&ldquo;Closed for &lt;the&gt; winter&rdquo;/);
  assert.ok(!/Knock|knock|last here|Away right now|Open today/.test(html), html);
  assert.ok(!(await awayPage({ seen: Date.now(), knock: true, id, status: { line: '', open: false, hours: '', down: true } }).text()).includes('class="said"'));
});

test('the site card keeps only checked plain values', () => {
  const card = siteCard({ title: '  Bao <b>Noodles</b>\u202e\n ', bg: '#FFF8EE', ink: '#222222', accent: 'red', contact: [
    { kind: 'call', to: '+4366455512345' }, { kind: 'call', to: '06645551234">x' }, { kind: 'whatsapp', to: '+436645551234' }, { kind: 'whatsapp', to: '436645551234' },
    { kind: 'email', to: 'bao@noodles.example' }, { kind: 'email', to: 'x@y.z' }, { kind: 'sms', to: '0664555' }, { kind: 'email', to: 'a@b.example' }],
    form: '/pages/book.html', cover: 'media/abc-1.jpg', script: '<script>', extra: 1 });
  assert.deepEqual(card, { title: 'Bao <b>Noodles</b>', bg: '#fff8ee', ink: '#222222', contact: [{ kind: 'call', to: '+4366455512345' }, { kind: 'whatsapp', to: '436645551234' }, { kind: 'email', to: 'bao@noodles.example' }], form: '/pages/book.html', cover: 'media/abc-1.jpg' });
  for (const form of ['//evil.example/', '/pages/../x.html', 'https://x.example/', '/pages/a.html?x']) assert.equal(siteCard({ form }), null);
  for (const cover of ['media/../x.jpg', '/media/a.jpg', 'https://x/a.jpg', 'media/a.png']) assert.equal(siteCard({ cover }), null);
  for (const c of [null, 'x', [], {}, { title: '   ' }, { contact: 'tel:1' }]) assert.equal(siteCard(c), null);
  assert.equal(siteCard({ title: 'x'.repeat(100) }).title.length, 60);
  // Every way is escaped once more where it is written.
  assert.ok(!cardWays(siteCard({ contact: [{ kind: 'email', to: "o'reilly@x.example" }] })).includes("o'reilly"));
});

test('the card carries button words, the request kind, whether it asks a day and named fonts, all checked', () => {
  const card = siteCard({ contact: [{ kind: 'email', to: 'ann@club.example', label: ' Email the chair,\u202e Ann <Hale> ' + 'x'.repeat(80) }, { kind: 'call', to: '+4930123456', label: 7 }],
    form: '/pages/join.html', ask: 'Join us', date: true, head: 'handwritten', text: 'Comic Sans; } body{display:none' });
  assert.equal(card.contact[0].label, ('Email the chair, Ann <Hale> ' + 'x'.repeat(80)).slice(0, 60));
  assert.ok(!('label' in card.contact[1]) && card.ask === 'Join us' && card.date === true && card.head === 'handwritten' && !('text' in card));
  // A kind outside the list, a day that is not `true`, or no form page: none of it is kept.
  assert.deepEqual(siteCard({ form: '/', ask: 'Free money', date: 'yes' }), { form: '/' });
  assert.equal(siteCard({ ask: 'Join us', date: true }), null);
  // The words are escaped where they are written; without words, the plain ones.
  const ways = cardWays(card);
  assert.ok(ways.includes('>Email the chair, Ann &lt;Hale&gt; ') && ways.includes('>Call +4930123456</a>'));
  // Fonts by name only, as the engine's stacks; a card without them keeps the plain pages' type.
  assert.match(cardLook({ head: 'serif', text: 'mono' }), /^:root\{--serif:Georgia,serif;--sans:ui-monospace,monospace;\}$/);
  assert.match(cardLook({ bg: '#ffffff', head: 'classic' }), /--serif:"Times New Roman",serif;[\s\S]*--bg:#ffffff/);
  assert.equal(dayInWords('2027-06-19'), 'Saturday 19 June 2027');
  assert.equal(dayInWords('2026-12-31'), 'Thursday 31 December 2026');
});

test('away and offline pages offer the site\'s request form again, with its kind and day, posting to the relay', async () => {
  const id = 'ab'.repeat(32), card = { title: 'Piotr <Valeting>', form: '/pages/book.html', ask: 'Ask for a visit', date: true, contact: [{ kind: 'call', to: '+447700900123', label: 'Ring Piotr' }] };
  for (const [status, at, door] of [[{ line: 'On holiday until 3 March', open: false, hours: '' }, undefined, '/s/' + id], [{ line: 'Closed for winter', open: false, hours: '', down: true }, '', ''], [null, undefined, '/s/' + id]]) {
    const html = await awayPage({ seen: Date.now(), knock: true, id, at, status, card }).text();
    assert.ok(html.includes('<form class="card ask" method="post" action="' + door + '/callback"><h2>Ask for a visit</h2>'), html);
    assert.ok(html.includes('reaches Piotr &lt;Valeting&gt; when their site is back online'));
    assert.ok(html.includes('name="name"') && html.includes('name="contact"') && html.includes('<label for="r-date">Preferred day (optional)</label><input type="date" id="r-date" name="date">') && html.includes('name="message"'));
    assert.ok(html.includes('<input type="hidden" name="kind" value="Ask for a visit">') && html.includes('<p class="hp" aria-hidden="true"><label>Leave this empty <input name="website"'));
    assert.ok(html.includes('>Ring Piotr</a>') && html.indexOf('class="ways"') < html.indexOf('class="card ask"'));
    // The knock waits are kept apart from the request form.
    assert.equal(html.includes('<form id="knock" method="post" action="' + door + '/knock">'), !status?.down);
  }
  // A join form asks no day; a site without a form gets none; an older card (form, no kind) a plain one.
  const join = await awayPage({ seen: Date.now(), id, card: { form: '/', ask: 'Join us' } }).text();
  assert.ok(join.includes('<h2>Join us</h2>') && !join.includes('name="date"') && join.includes('reaches the owner'));
  assert.ok(!(await awayPage({ seen: Date.now(), id, card: { title: 'x' } }).text()).includes('class="card ask"'));
  assert.ok((await awayPage({ seen: Date.now(), id, card: { form: '/' } }).text()).includes('<h2>Send a request</h2>'));
});

test('a news feed opened in a browser is a page with its posts as links, only into the site', async () => {
  const base = 'https://ann.pocketweb.party';
  const xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>Ann &amp; <Co></title><link>' + base + '/</link>' +
    '<item><title>Penguin &lt;first&gt; editions</title><link>' + base + '/pages/post-1.html</link><pubDate>Sat, 19 Jun 2027 07:00:00 +0000</pubDate></item>' +
    '<item><title>Elsewhere</title><link>https://evil.example/x</link></item><item><title></title><link>' + base + '/pages/post-2.html" onclick="x</link></item></channel></rss>';
  const res = feedPage(xml, base, 'ab'.repeat(32), { title: 'ignored', bg: '#ffffff', head: 'serif' });
  const html = await res.text();
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(res.headers.get('vary'), 'accept');
  assert.ok(html.includes('<h1>Ann &amp; &lt;Co&gt;</h1>') && html.includes('It is meant for apps'));
  assert.ok(html.includes('<a href="' + base + '/pages/post-1.html">Penguin &lt;first&gt; editions</a> <small>19 June 2027</small>'), html);
  assert.ok(html.includes('<li>Elsewhere</li>') && !html.includes('evil.example') && !html.includes('onclick') && html.includes('<li>A post</li>'));
  assert.ok(html.includes('follow?site=' + 'ab'.repeat(32)) && html.includes('<code>' + base + '/feed.xml</code>') && html.includes('--serif:Georgia,serif'));
  assert.ok((await feedPage('<rss><channel><title>T</title></channel></rss>', base, 'ab'.repeat(32)).text()).includes('No posts yet.'));
});

test('the site\'s colours stay readable', () => {
  // Dark text that was given on a light page is kept; a pale grey on white becomes black; light-on-dark pages get white words.
  assert.match(cardLook({ bg: '#f4edff', ink: '#37244c', accent: '#7045a0' }), /--ink:#37244c;.*--forest:#7045a0;--on-primary:#ffffff/);
  assert.match(cardLook({ bg: '#ffffff', ink: '#dddddd' }), /--ink:#161616/);
  assert.match(cardLook({ bg: '#101010', accent: '#ffd400' }), /--ink:#ffffff;.*--forest:#ffd400;--on-primary:#161616/);
  // The same look in dark mode (a site has one); nothing without a background.
  assert.equal(cardLook({ bg: '#101010' }).split('--bg:#101010').length, 3);
  assert.equal(cardLook({ title: 'x' }), '');
  assert.equal(cardLook(null), '');
});

test('the away and offline pages say whose site it is, in its colours, with the ways to reach the owner', async () => {
  const id = 'ab'.repeat(32), card = { title: 'Bao & Noodles', bg: '#fff8ee', ink: '#2b1d0e', accent: '#b23a1d', contact: [{ kind: 'call', to: '+4930123456' }, { kind: 'whatsapp', to: '4930123456' }, { kind: 'email', to: 'bao@noodles.example' }], form: '/pages/book.html', cover: 'media/a.jpg' };
  for (const status of [{ line: 'At the market', open: false, hours: '' }, { line: 'Closed for winter', open: false, hours: '', down: true }, null]) {
    const html = await awayPage({ seen: Date.now(), knock: true, id, status, card }).text();
    const heading = status?.down ? 'Bao &amp; Noodles is offline for now' : 'Bao &amp; Noodles is away right now';
    // The name is the front door's header (in the site's heading font), so the heading under it does not say it again.
    assert.ok(html.includes('<h1>' + (status?.down ? 'Offline for now' : 'Away right now') + '</h1>') && html.includes('<title>' + heading + '</title>'), heading);
    assert.ok(html.includes('<header class="front"><p class="brand">Bao &amp; Noodles</p><p class="soon">The pages are back when Bao &amp; Noodles is back.</p></header><h1>'));
    assert.ok(html.includes('<meta property="og:title" content="Bao &amp; Noodles">'));
    assert.ok(html.includes('href="tel:+4930123456">Call +4930123456</a>') && html.includes('href="https://wa.me/4930123456">WhatsApp</a>') && html.includes('href="mailto:bao@noodles.example">Email bao@noodles.example</a>'));
    assert.ok(html.includes('--bg:#fff8ee') && html.includes('--forest:#b23a1d'));
    // The ways come under the owner's words; no picture, no form link (the form lives on the phone that is away).
    if (status) assert.ok(html.indexOf('class="said"') < html.indexOf('class="ways"'));
    assert.ok(!html.includes('media/a.jpg') && !html.includes('book.html') && !html.includes('<img'));
  }
  // No card (an app from before): the pages are as they were.
  for (const status of [{ line: 'x', open: false, hours: '' }, { line: 'x', open: false, hours: '', down: true }]) {
    const html = await awayPage({ seen: Date.now(), id, status }).text();
    assert.ok(/<h1>(Away right now|This website is offline for now)<\/h1>/.test(html) && !html.includes('class="ways"') && !html.includes('og:title'));
  }
});

test('a phone number in the owner\'s note can be tapped to call; times, dates and hours stay text', async () => {
  const cases = [
    ['Back Monday, call 0151 2345678', 'Back Monday, call <a href="tel:01512345678">0151 2345678</a>'],
    ['Notfall <b>+49 (0)30 1234567</b>', 'Notfall &lt;b&gt;<a href="tel:+49301234567">+49 (0)30 1234567</a>&lt;/b&gt;'],
    ['Tél. 01 23 45 67 89 ou 06-12-34-56-78', 'Tél. <a href="tel:0123456789">01 23 45 67 89</a> ou <a href="tel:0612345678">06-12-34-56-78</a>'],
    ['Emergencies: (555) 123-4567', 'Emergencies: <a href="tel:5551234567">(555) 123-4567</a>'],
    ['Tierarzt 030/1234567', 'Tierarzt <a href="tel:0301234567">030/1234567</a>'],
  ];
  for (const [line, want] of cases) assert.equal(callable(line), want);
  for (const line of ['Open 08-12 14-18', 'Away till 12/12/2026', 'Back 2026-12-24', 'Closed 24.12.-02.01.', 'Sat 0900-1300', 'Call 12345', 'x+0151 2345678'])
    assert.equal(callable(line), line);
  const id = 'ab'.repeat(32);
  for (const status of [{ line: 'Ring 0151 2345678', open: false, hours: '' }, { line: 'Ring 0151 2345678', open: false, hours: '', down: true }]) {
    const html = await awayPage({ seen: Date.now(), id, status }).text();
    // The owner's words come first and the number calls; PocketWeb's explanation comes after them, small, and there is no mark at the top.
    assert.ok(html.includes('<a href="tel:01512345678">0151 2345678</a>'));
    const said = html.indexOf('class="said"'), why = html.indexOf(status.down ? '<p><small>Its owner has taken' : '<p><small>This website lives');
    assert.ok(said > 0 && said < why, status.down ? 'down' : 'away');
    assert.ok(!html.includes('class="mark"') && html.includes('href="https://pocketweb.party/terms"'));
  }
});

test('the away page offers a secondary link to knock as your own site', async () => {
  const id = 'ab'.repeat(32);
  const door = await awayPage({ seen: Date.now(), knock: true, id }).text();
  assert.ok(door.includes('<button>Knock</button></form>'));
  assert.ok(door.includes('<a href="pocketweb://knock?site=' + id + '">Knock as your site</a> in the app'));
  assert.ok(!(await awayPage({ seen: Date.now(), id }).text()).includes('pocketweb://knock'));
});

test('status, signed knocks and the away page work through the relay', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-away-'));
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
database_id = "00000000-0000-4000-8000-000000000004"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const cwd = new URL('..', import.meta.url).pathname;
  const wr = args => spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, ...args], { cwd, encoding: 'utf8' });
  assert.equal(wr(['--file', 'schema.sql']).status, 0);
  const relay = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  const sockets = [];
  try {
    const now = Math.floor(Date.now() / 1000);
    const keys = async () => {
      const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      return { pair, pub: hex(raw), id: hex(await crypto.subtle.digest('SHA-256', raw)) };
    };
    const sign = async (k, text) => hex(await crypto.subtle.sign('Ed25519', k.pair.privateKey, new TextEncoder().encode(text)));
    const register = async k => {
      const record = { public_key: k.pub, sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + k.id + '/', onion: '', signature: '' };
      record.signature = await sign(k, canonical(record));
      assert.equal((await relay.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) })).status, 201);
      return record;
    };
    const claim = async (k, name) => {
      const c = { public_key: k.pub, name, issued: now, signature: '' };
      c.signature = await sign(k, nameCanonical(c));
      assert.equal((await relay.fetch('/v1/name', { method: 'POST', body: JSON.stringify(c) })).status, 200);
    };
    const target = await keys(), anna = await keys(), bert = await keys(), cora = await keys(), ghost = await keys();
    const record = await register(target);
    await register(anna); await claim(anna, 'anna');
    await register(bert); await register(cora);
    const id = target.id;
    const knock = async (k, site, over = {}) => {
      const c = { public_key: k.pub, site, issued: now, name: 'Anna', signature: '', ...over };
      if (!over.signature) c.signature = await sign(k, knockCanonical(c));
      return c;
    };
    const send = c => relay.fetch('/v1/knock', { method: 'POST', body: typeof c === 'string' ? c : JSON.stringify(c) });
    const refused = async (c, status) => { const r = await send(c); assert.equal(r.status, status, JSON.stringify(c).slice(0, 90)); assert.ok((await r.json()).error); };
    const settle = () => new Promise(resolve => setTimeout(resolve, 250));
    const attach = async () => {
      const ws = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
      sockets.push(ws);
      ws.got = [];
      ws.addEventListener('message', event => {
        const m = JSON.parse(event.data);
        if (m.type === 'get') ws.send(JSON.stringify({ type: 'file', id: m.id, status: 200, mime: 'text/html; charset=utf-8', body: Buffer.from('<html><body>Hello visitor</body></html>').toString('base64') }));
        else ws.got.push(m);
      });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      await settle();
      return ws;
    };
    let visits = 0;
    const page = async () => (await relay.fetch('/s/' + id + '/?v=' + ++visits, { headers: { accept: 'text/html' } })).text();

    // Signed knocks while the phone is away wait in the relay, and a signer's link is worked out there.
    assert.equal((await send({ ...await knock(anna, id), link: 'https://evil.example/' })).status, 200);
    assert.equal((await send(await knock(bert, id, { name: 'Bert' }))).status, 200);
    let ws = await attach();
    assert.deepEqual(ws.got.map(m => m.type), ['stats', 'knocks']);
    const list = ws.got[1].list;
    assert.deepEqual(list.map(k => [k.name, k.link, k.from]), [['Anna', 'https://anna.pocketweb.party/', anna.id], ['Bert', 'https://pocketweb.party/s/' + bert.id + '/', bert.id]]);
    assert.ok(Math.abs(list[0].at - now) < 60);
    // They are handed over once.
    ws.close(); await settle();
    ws = await attach();
    assert.deepEqual(ws.got.map(m => m.type), ['stats']);

    // A phone that is here gets a knock at once.
    assert.equal((await send(await knock(cora, id, { name: 'Cora' }))).status, 200);
    await settle();
    assert.deepEqual(ws.got.filter(m => m.type === 'knocks').map(m => m.list.map(k => k.name)), [['Cora']]);

    // Refused knocks.
    await refused(await knock(anna, id), 429);                                   // once a day per pair
    await refused(await knock(ghost, id), 403);                                  // no site published
    await refused(await knock(anna, id, { signature: '00'.repeat(64) }), 422);
    await refused(await knock(anna, id, { name: 'Eve', signature: (await knock(anna, id)).signature }), 422);
    await refused(await knock(anna, id, { issued: now - 3600 }), 422);
    await refused(await knock(anna, id, { name: '' }), 422);
    await refused(await knock(anna, id, { name: 'n'.repeat(41) }), 422);
    await refused(await knock(anna, id, { name: 'two\nlines' }), 422);
    await refused(await knock(target, id), 422);                                 // your own site
    await refused(await knock(bert, 'ab'.repeat(32)), 404);                     // a site that is not here
    await refused(await knock(anna, 'zz'), 422);
    await refused('not json', 400);
    await refused(JSON.stringify({ name: 'x'.repeat(5000) }), 400);
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${bert.id}','scam',${now})`]).status, 0);
    await refused(await knock(bert, id), 403);                                   // blocked signer
    assert.equal(wr(['--command', `DELETE FROM blocked`]).status, 0);
    ws.close(); await settle();

    // Away status: stored by the relay, shown escaped and capped, cleared by an empty one.
    ws = await attach();
    assert.ok(!(await page()).includes('class="said"'));
    ws.send(JSON.stringify({ type: 'status', line: 'At the <b>market</b>\u0007\n, back "Saturday" 8:00', open: true, hours: '8:00 to 14:00' }));
    await settle();
    ws.close(); await settle();
    let html = await page();
    assert.ok(html.includes('&ldquo;At the &lt;b&gt;market&lt;/b&gt; , back &quot;Saturday&quot; 8:00&rdquo;') && html.includes('<b>Open today</b>: 8:00 to 14:00'), html);
    assert.ok(!/<b>market|\u0007/.test(html));
    assert.match(html, /It was last here/);
    ws = await attach();
    html = await page();                                                          // connected: nothing changes for visitors
    assert.ok(html.includes('Hello visitor') && !html.includes('class="said"') && !html.includes('Away right now'));
    ws.send(JSON.stringify({ type: 'status', line: 'x'.repeat(300), open: true, hours: 'h'.repeat(100) }));
    await settle(); ws.close(); await settle();
    html = await page();
    assert.ok(html.includes('&ldquo;' + 'x'.repeat(160) + '&rdquo;') && !html.includes('x'.repeat(161)) && html.includes(': ' + 'h'.repeat(40) + '</p>'));
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: 'ignored' }));
    await settle(); ws.close(); await settle();
    html = await page();
    assert.ok(!html.includes('class="said"') && !html.includes('Open today'));
    // The site's card comes with the status, is kept while the phone is away and checked again; an app that sends none changes nothing.
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: 'Back at 3', open: false, hours: '', card: { title: 'Target <Plumbing>', bg: '#eef4ff', accent: '#1d4ed8', contact: [{ kind: 'call', to: '+49301234567' }, { kind: 'call', to: 'javascript:x' }], form: '/pages/visit.html', cover: 'media/van.jpg' } }));
    await settle(); ws.close(); await settle();
    html = await page();
    assert.ok(html.includes('<p class="brand">Target &lt;Plumbing&gt;</p>') && html.includes('href="tel:+49301234567"') && !html.includes('javascript:') && html.includes('--bg:#eef4ff'), html);
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: 'Back at 3', open: false, hours: '' }));
    await settle(); ws.close(); await settle();
    assert.ok((await page()).includes('Target &lt;Plumbing&gt; is away right now'));
    // A visitor without the app is told first what they can do: keep the address, use the site's own form, call.
    const signing = await (await relay.fetch('/s/' + id + '/sign')).text();
    const without = signing.indexOf('<h2>Without the app</h2>');
    assert.ok(without > 0 && without < signing.indexOf('Sign with the PocketWeb app') && signing.includes('only works on a phone with the PocketWeb app') && signing.includes('href="/s/' + id + '/pages/visit.html">the request form on the site</a>') && signing.includes('class="btn way soft" href="tel:+49301234567"'), signing);
    const following = await (await relay.fetch('/follow?site=' + id)).text();
    assert.ok(following.includes('pages/visit.html">the request form on the site</a>') && following.indexOf('Without the app') < following.indexOf('Follow in the app') && following.includes('feed.xml'));
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', card: {} }));
    await settle(); ws.close(); await settle();
    html = await page();
    assert.ok(html.includes('<h1>Away right now</h1>') && !html.includes('class="ways"'));
    const plainSign = await (await relay.fetch('/s/' + id + '/sign')).text();
    assert.ok(plainSign.includes('Without the app') && !plainSign.includes('request form') && !plainSign.includes('class="btn way'));

    // Taken down: the last status says so and is kept without a line; the next ordinary status (published again) clears it.
    // The directory leaves the listing out while the site is down and shows it again when it is back.
    assert.equal(wr(['--command', `INSERT INTO listings (id,category,country,town,town_key,line,title,updated,seen) VALUES ('${id}','Plumber','DE','Köln','koln','Leaks fixed','Target Plumbing',${now},${now})`]).status, 0);
    const listed = async () => (await (await relay.fetch('/near/DE/koln')).text()).includes('Target Plumbing');
    assert.ok(await listed());
    // A browser asks again every time, so a copy from before the take-down is never shown.
    for (const path of ['/near', '/near/DE/koln']) assert.equal((await relay.fetch(path)).headers.get('cache-control'), 'no-cache');
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', down: true }));
    await settle(); ws.close(); await settle();
    html = await page();
    assert.ok(html.includes('This website is offline for now') && !html.includes('Knock'));
    assert.ok(!await listed());
    assert.ok(!(await (await relay.fetch('/near')).text()).includes('Köln, DE'));
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '' }));
    await settle(); ws.close(); await settle();
    assert.ok((await page()).includes('Away right now'));
    assert.ok(await listed());
    assert.equal(wr(['--command', `DELETE FROM listings`]).status, 0);

    // A removed site still gets only the removed page.
    ws = await attach();
    ws.send(JSON.stringify({ type: 'status', line: 'Back soon', open: false, hours: '' }));
    await settle(); ws.close(); await settle();
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${id}','scam',${now})`]).status, 0);
    const gone = await relay.fetch('/s/' + id + '/', { headers: { accept: 'text/html' } });
    assert.equal(gone.status, 410);
    assert.ok(!(await gone.text()).includes('Back soon'));
    await refused(await knock(anna, id, { name: 'Again' }), 403);
  } finally {
    for (const ws of sockets) try { ws.close(); } catch {}
    await relay.stop();
  }
});

test('only the twenty most recent signed knocks wait for a phone that is away', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-away-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000005"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const cwd = new URL('..', import.meta.url).pathname;
  const wr = args => spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, ...args], { cwd, encoding: 'utf8' });
  assert.equal(wr(['--file', 'schema.sql']).status, 0);
  const relay = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  let ws;
  try {
    const now = Math.floor(Date.now() / 1000);
    const keys = async () => {
      const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      return { pair, pub: hex(raw), id: hex(await crypto.subtle.digest('SHA-256', raw)) };
    };
    const sign = async (k, text) => hex(await crypto.subtle.sign('Ed25519', k.pair.privateKey, new TextEncoder().encode(text)));
    const register = async k => {
      const record = { public_key: k.pub, sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + k.id + '/', onion: '', signature: '' };
      record.signature = await sign(k, canonical(record));
      assert.equal((await relay.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) })).status, 201);
      return record;
    };
    const target = await keys();
    const record = await register(target);
    for (let i = 0; i < 22; i++) {
      const k = await keys();
      await register(k);
      const c = { public_key: k.pub, site: target.id, issued: now, name: 'N' + i, signature: '' };
      c.signature = await sign(k, knockCanonical(c));
      assert.equal((await relay.fetch('/v1/knock', { method: 'POST', body: JSON.stringify(c) })).status, 200);
    }
    ws = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + target.id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
    const got = [];
    ws.addEventListener('message', event => got.push(JSON.parse(event.data)));
    await new Promise(resolve => setTimeout(resolve, 600));
    const names = got.find(m => m.type === 'knocks').list.map(k => k.name);
    assert.equal(names.length, 20);
    assert.deepEqual([names[0], names.at(-1)], ['N2', 'N21']);
  } finally {
    try { ws.close(); } catch {}
    await relay.stop();
  }
});
