import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { awayPage, siteCard } from '../src/index.js';

// What visitors see from the relay itself: the owner's own words for the request form, the front door while away, not-found pages.
const id = 'ab'.repeat(32);
// A relay with a phone object that answers with `card` and takes requests (`sent` collects them), and a D1 that knows the site.
const relay = (card, sent = []) => ({
  DB: { prepare: sql => ({ bind: () => ({ first: async () => (/first_seen/.test(sql) ? { id } : null), run: async () => ({}) }) }) },
  PHONE: { idFromName: n => n, get: () => ({ fetch: async r => {
    const u = new URL(r.url);
    if (u.pathname === '/card') return Response.json({ card });
    if (u.pathname === '/callback') { sent.push(await r.json()); return Response.json({ ok: true }); }
    return Response.json({});
  } }) },
});
const post = (env, body) => worker.fetch(new Request('https://pocketweb.party/s/' + id + '/callback', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }), env, { waitUntil() {} });

test('the card carries the owner\'s name for the request, its date question and the sign before the name, checked', () => {
  const card = siteCard({ title: 'Dario', mark: '⚡', form: '/pages/visit.html', ask: 'Ask for a visit', ask_name: ' Get a‮ <quote> ' + 'x'.repeat(60), ask_date: 'Needed\nby', date: true });
  assert.equal(card.ask_name, ('Get a <quote> ' + 'x'.repeat(60)).slice(0, 40));
  assert.equal(card.ask_date, 'Needed by');
  assert.equal(card.mark, '⚡');
  // Only with a kind from the list (the labels never stand alone), only strings, never empty.
  assert.deepEqual(siteCard({ form: '/', ask: 'Free money', ask_name: 'Get a quote' }), { form: '/' });
  assert.deepEqual(siteCard({ form: '/', ask: 'Order', ask_name: 7, ask_date: '   ' }), { form: '/', ask: 'Order' });
  assert.equal(siteCard({ ask_name: 'Get a quote', ask: 'Order' }), null);
  // A sign is a few characters with no spaces or tags, as the engine allows; a family emoji counts its parts.
  for (const mark of ['Ⓜ', '🛹', 'K&B', '👨‍👩‍👧']) assert.equal(siteCard({ mark }).mark, mark);
  for (const mark of ['', 'a b', '<b>', 'x'.repeat(13), 7, '‮']) assert.equal(siteCard({ mark }), null, String(mark));
});

test('away and offline forms use the owner\'s name for the request and their date question, escaped, in the site\'s language', async () => {
  for (const [lang, status] of [['en', null], ['de', { line: '', open: false, hours: '', down: true }]]) {
    const card = { title: 'Dario', mark: '⚡', lang, form: '/pages/visit.html', ask: 'Ask for a visit', ask_name: 'Get a <quote>', ask_date: 'Needed by', date: true };
    const html = await awayPage({ seen: Date.now(), knock: true, id, status, card }).text();
    assert.ok(html.includes('<h2>Get a &lt;quote&gt;</h2>') && html.includes('<button>Get a &lt;quote&gt;</button>'), lang);
    assert.ok(html.includes('<label for="r-date">Needed by</label>'));
    // The kind sent stays the fixed one the phone knows.
    assert.ok(html.includes('<input type="hidden" name="kind" value="Ask for a visit">'));
    // The front door: the sign and the name, and one line in place of the menu, in the site's language.
    assert.ok(html.includes('<p class="brand"><span aria-hidden="true">⚡</span> Dario</p>'));
    assert.ok(html.includes(lang === 'de' ? 'Sobald Dario zurück ist, siehst du hier wieder die Website.' : 'The pages are back when Dario is back.'));
  }
  // An older card (no labels, no sign) keeps the plain words.
  const old = await awayPage({ seen: Date.now(), knock: true, id, card: { title: 'Dario', form: '/', ask: 'Ask for a visit', date: true } }).text();
  assert.ok(old.includes('<h2>Ask for a visit</h2>') && old.includes('Preferred day (optional)') && old.includes('<p class="brand">Dario</p>'));
  // No name, no front door.
  assert.ok(!(await awayPage({ seen: Date.now(), id, card: { form: '/' } }).text()).includes('class="front"'));
});

test('the thank-you page names the request and the day as the owner does, from the card and never from the post', async () => {
  const card = { title: 'Dario', form: '/pages/visit.html', ask: 'Ask for a visit', ask_name: 'Get a quote', ask_date: 'Needed by', date: true };
  const sent = [];
  const html = await (await post(relay(card, sent), { name: 'Sam', contact: '07700 900456', message: 'Kitchen', date: '2027-03-04', kind: 'Ask for a visit', ask_name: '<b>Free money</b>' })).text();
  assert.ok(html.includes('<b>Get a quote</b><br>Sam · 07700 900456') && html.includes('Needed by: Thursday 4 March 2027'), html);
  assert.ok(!html.includes('Free money'));
  // The phone still gets the fixed kind and its "Day:" marker.
  assert.equal(sent[0].kind, 'Ask for a visit');
  assert.equal(sent[0].message, 'Day: 2027-03-04\nKitchen');
  // A form of another kind than the card's (a second form on the site) keeps the plain words.
  const other = await (await post(relay(card), { name: 'Sam', contact: 'x@y.example', message: 'Hi', date: '2027-03-04', kind: 'Order' })).text();
  assert.ok(other.includes('<b>Order</b>') && other.includes('Day: Thursday 4 March 2027') && !other.includes('Get a quote'));
  // A German site says it in German; an old card without labels says the kind.
  const de = await (await post(relay({ ...card, lang: 'de', ask_name: 'Angebot anfragen', ask_date: 'Bis wann' }), { name: 'Sam', contact: 'x@y.example', message: 'Hi', date: '2027-03-04', kind: 'Ask for a visit' })).text();
  assert.ok(de.includes('<b>Angebot anfragen</b>') && de.includes('Bis wann: Donnerstag, 4. März 2027'));
  const plain = await (await post(relay({ title: 'Dario', form: '/', ask: 'Ask for a visit' }), { name: 'Sam', contact: 'x@y.example', message: 'Hi', kind: 'Ask for a visit' })).text();
  assert.ok(plain.includes('<b>Ask for a visit</b>'));
});

test('an address of the relay that is nothing gets a page with the way to the front page, in the visitor\'s language', async () => {
  const env = relay(null), get = (path, headers = {}) => worker.fetch(new Request('https://pocketweb.party' + path, { headers }), env, { waitUntil() {} });
  for (const [path, lang, words] of [['/nonexistent-page', 'en', 'There is nothing at this address.'], ['/s/abc', 'de', 'Unter dieser Adresse gibt es nichts.']]) {
    const res = await get(path, { accept: 'text/html', 'accept-language': lang });
    assert.equal(res.status, 404);
    const html = await res.text();
    assert.ok(html.includes(words) && html.includes('<a href="https://pocketweb.party/">') && html.includes('<html lang="' + lang + '"'), path);
  }
  // The API keeps answering in JSON.
  for (const [path, headers] of [['/nonexistent-page', {}], ['/v1/nothing', { accept: 'text/html' }]]) {
    const res = await get(path, headers);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not found' });
  }
  // A short name nobody has: the page leads to the front page and the directory.
  const none = await worker.fetch(new Request('https://nobody-here.pocketweb.party/'), { ...env, DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } }, {});
  assert.equal(none.status, 404);
  const html = await none.text();
  assert.ok(html.includes('No website here') && html.includes('href="https://pocketweb.party/near"') && html.includes('href="https://pocketweb.party/"'));
});

test('a page the phone does not have passes through as its own 404, never kept', async () => {
  let asked = 0;
  const put = [];
  globalThis.caches = { default: { match: async () => undefined, put: async (k, v) => { put.push(k); } } };
  const env = {
    DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
    PHONE: { idFromName: n => n, get: () => ({ fetch: async r => {
      const u = new URL(r.url);
      if (u.pathname === '/here') return Response.json({ here: true, v: 5 });
      if (u.pathname === '/get') { asked++; return new Response('<!doctype html><title>Not found</title><h1>Not here</h1>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }); }
      return Response.json({});
    } }) },
  };
  try {
    for (let i = 0; i < 2; i++) {
      const res = await worker.fetch(new Request('https://pocketweb.party/s/' + id + '/nonexistent-page', { headers: { accept: 'text/html' } }), env, { waitUntil() {} });
      assert.equal(res.status, 404);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.ok((await res.text()).includes('<h1>Not here</h1>'));
    }
    assert.equal(asked, 2, 'the phone is asked each time');
    assert.deepEqual(put, [], 'nothing kept at the edge');
  } finally { delete globalThis.caches; }
});
