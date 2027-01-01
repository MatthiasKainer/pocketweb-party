import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { awayPage, dayInWords, siteCard } from '../src/index.js';
import { LANGS, chosen, pick, supported, words } from '../src/words.js';

const en = LANGS.en, id = 'ab'.repeat(32);
const db = { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) }), all: async () => ({ results: [] }), first: async () => null }) };
const get = (path, headers = {}) => worker.fetch(new Request('https://pocketweb.party' + path, { headers }), { DB: db }, { waitUntil() {} });
const holes = v => JSON.stringify(v).match(/\{\w+\}/g)?.sort() ?? [];
const text = html => html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');

test('every language has every key, with the same placeholders and shapes', () => {
  for (const lang of supported) {
    const cat = LANGS[lang];
    assert.deepEqual(Object.keys(cat).filter(k => !(k in en)), [], lang + ': keys English does not have');
    for (const [key, value] of Object.entries(en)) {
      assert.ok(key in cat, lang + ' lacks ' + key);
      const mine = cat[key];
      assert.equal(typeof mine, typeof value, lang + ' ' + key + ': shape');
      assert.equal(Array.isArray(mine), Array.isArray(value), lang + ' ' + key + ': list');
      if (typeof value === 'string' || (value && typeof value === 'object' && !Array.isArray(value))) assert.deepEqual(holes(mine), holes(value), lang + ' ' + key + ': placeholders');
      if (value && typeof value === 'object' && !Array.isArray(value)) assert.ok('one' in mine && 'other' in mine, lang + ' ' + key + ': plural forms');
    }
    assert.ok(cat.lines.length >= 20 && cat.lines.every(l => typeof l === 'string' && l), lang + ': knock lines');
  }
});

test('plurals, numbers and dates follow the language', () => {
  const de = words('de');
  assert.equal(de('ago.minutes', { n: 1 }), 'vor 1 Minute');
  assert.equal(de('ago.minutes', { n: 5 }), 'vor 5 Minuten');
  assert.equal(words('en')('ago.days', { n: 2 }), '2 days ago');
  assert.equal(de.num(12345), '12.345');
  assert.equal(words('en').num(12345), '12,345');
  assert.equal(dayInWords('2026-05-02', de), 'Samstag, 2. Mai 2026');
  assert.equal(dayInWords('2026-05-02', words('en')), 'Saturday 2 May 2026');
  // An unknown language and an unknown key fall back to English and to the key.
  assert.equal(words('fr').lang, 'en');
  assert.equal(pick('DE-at'), 'de');
  assert.equal(words('de')('no.such.key'), 'no.such.key');
});

test('the relay’s own pages pick ?lang, then the cookie, then Accept-Language, then English', () => {
  const at = (headers, q = '') => chosen(new Request('https://pocketweb.party/' + q, { headers }), new URL('https://pocketweb.party/' + q));
  assert.deepEqual(at({ 'accept-language': 'fr-FR,de;q=0.8,en;q=0.9' }), { lang: 'en', remember: '' });
  assert.deepEqual(at({ 'accept-language': 'fr-FR,de;q=0.9,en;q=0.8' }), { lang: 'de', remember: '' });
  assert.deepEqual(at({ 'accept-language': 'de;q=0,en' }), { lang: 'en', remember: '' });
  assert.deepEqual(at({}), { lang: 'en', remember: '' });
  assert.deepEqual(at({ 'accept-language': 'en', cookie: 'a=1; pw_lang=de' }), { lang: 'de', remember: '' });
  const asked = at({ 'accept-language': 'de', cookie: 'pw_lang=de' }, '?lang=en');
  assert.equal(asked.lang, 'en');
  assert.match(asked.remember, /^pw_lang=en; Path=\/; Max-Age=\d+; Secure; SameSite=Lax$/);
  assert.equal(at({ 'accept-language': 'de' }, '?lang=xx').lang, 'de');
});

test('the landing page and the rules speak German to a German browser, with a way back to English', async () => {
  for (const path of ['/', '/terms', '/near', '/waitlist/leave', '/examples']) {
    const res = await get(path, { 'accept-language': 'de-DE,de;q=0.9' }), html = await res.text();
    assert.match(html, /^<!doctype html><html lang="de">/, path);
    assert.equal(res.headers.get('vary'), 'accept-language, cookie', path);
    assert.match(html, /<link rel="alternate" hreflang="en" href="https:\/\/pocketweb\.party\/[^"]*lang=en">/, path);
    assert.match(html, /<link rel="alternate" hreflang="x-default"/, path);
    assert.match(html, /<a href="\/[^"]*\?lang=en" hreflang="en" lang="en">English<\/a>/, path);
    assert.equal(res.headers.get('set-cookie'), null, path);
    // Cheap check for English left in: no English sentence of the catalogue that German says differently.
    const seen = text(html);
    for (const [key, value] of Object.entries(en)) if (typeof value === 'string' && /\s\S+\s/.test(value) && value !== LANGS.de[key] && !/[<{&]/.test(value)) assert.ok(!seen.includes(value), path + ' still says “' + value + '”');
  }
  const en1 = await get('/', { 'accept-language': 'en-GB' });
  assert.match(await en1.text(), /<html lang="en">[\s\S]*<a href="\/\?lang=de" hreflang="de" lang="de">Deutsch<\/a>/);
  const chose = await get('/terms?lang=en', { 'accept-language': 'de' });
  assert.match(chose.headers.get('set-cookie'), /^pw_lang=en;/);
  assert.match(await chose.text(), /The German version<\/a> is the binding one/);
});

test('the German rules are the binding ones and carry the Impressum', async () => {
  const html = await (await get('/terms', { 'accept-language': 'de' })).text();
  assert.match(html, /Maßgeblich ist die deutsche Fassung\./);
  for (const part of ['Angaben gemäß § 5 DDG', 'Vertreten durch', 'Registereintrag', 'Kontakt', 'Amtsgericht Mannheim', 'HRB 755273', 'hello@psheets.fyi']) assert.ok(html.includes(part), part);
});

test('the pages that stand in for a site speak the site’s language, whatever the visitor’s browser says', async () => {
  const card = siteCard({ title: 'Fensterputzer Tom', lang: 'de', form: '/pages/anfrage.html', ask: 'Ask for a call back', contact: [{ kind: 'call', to: '+491712345678' }] });
  assert.equal(card.lang, 'de');
  assert.ok(!('lang' in siteCard({ title: 'x', lang: 'xx' })), 'an unknown language is dropped');
  const now = Date.now();
  const away = await awayPage({ seen: now - 3 * 3600_000, knock: true, id, card }, now).text();
  assert.match(away, /^<!doctype html><html lang="de">/);
  assert.match(away, /Fensterputzer Tom ist gerade nicht da/);
  assert.match(away, /vor 3 Stunden/);
  assert.match(away, />Anklopfen</);
  assert.match(away, /Rückruf anfragen/);
  assert.ok(!/[?&]lang=/.test(away), 'no language switch on a site’s page');
  const off = await awayPage({ seen: now, id, card, status: { down: true } }, now).text();
  assert.match(off, /vorerst offline/);
  // An old card (no language) and an English site stay English, on any phone and for any visitor.
  for (const c of [{ title: 'Tom' }, { title: 'Tom', lang: 'en' }]) {
    const html = await awayPage({ seen: now, knock: true, id, card: siteCard(c) }, now).text();
    assert.match(html, /^<!doctype html><html lang="en">[\s\S]*Tom is away right now/);
  }
});
