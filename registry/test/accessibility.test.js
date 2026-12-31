import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { awayPage } from '../src/index.js';

const id = 'ab'.repeat(32);
const note = async path => (await worker.fetch(new Request('https://pocketweb.party' + path), {}, { waitUntil() {} })).text();
const common = (html, what) => {
  assert.match(html, /^<!doctype html><html lang="en">/, what);
  assert.match(html, /<meta name="viewport" content="width=device-width,initial-scale=1">/, what);
  assert.match(html, /<title>[^<]+<\/title>/, what);
  assert.equal(html.match(/<h1[ >]/g)?.length, 1, what + ': one h1');
  assert.equal(html.match(/<main[ >]/g)?.length, 1, what + ': one main');
  assert.match(html, /a:focus-visible/, what + ': focus ring');
};

test('the away page has a language, title, landmark, focus ring and honours reduced motion', async () => {
  const now = Date.now();
  for (const state of [{ seen: now }, { seen: now, knock: true, id }, { seen: now, knock: true, knocked: now - 90_000, id }, { seen: 0, knock: true, id, at: '' }]) {
    const html = await awayPage(state, now).text();
    common(html, JSON.stringify(state));
    assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{\.bar i\{animation-play-state:paused\}\}/);
    // Nothing reloads the page by surprise: the refresh is only for visitors without scripts, the script reloads only once the site is open.
    assert.ok(!/<meta http-equiv="refresh"/.test(html.replace(/<noscript>[\s\S]*?<\/noscript>/, '')));
    assert.match(html, /<noscript><meta http-equiv="refresh" content="30"><\/noscript>/);
    assert.match(html, /if\(r\.status!==503\)location\.reload\(\)/);
    assert.match(html, /<p id="live" role="status"><\/p>/);
    assert.match(html, /<a href="">Look now<\/a>/);
  }
});

test('the waiting bar is hidden from screen readers and can be paused', async () => {
  const now = Date.now();
  const html = await awayPage({ seen: now, knock: true, knocked: now - 90_000, id }, now).text();
  assert.match(html, /<div class="bar" aria-hidden="true">/);
  assert.match(html, /<button type="button" id="pause" aria-pressed="false" hidden>Pause animation<\/button>/);
  // The rotating line does not advance while paused, and starts paused for visitors who ask for less motion.
  assert.match(html, /matchMedia\("\(prefers-reduced-motion:reduce\)"\)\.matches/);
  assert.match(html, /if\(!p&&\+\+i<l\.length\)/);
  // The knock itself is unchanged.
  assert.match(html, /<form id="knock" hidden method="post" action="\/s\/abab[0-9a-f]*\/knock"><button>Knock<\/button>/);
});

test('note pages have a language, title, one h1, labelled form controls and a visible focus ring', async () => {
  for (const path of ['/', '/terms', '/report?site=' + id, '/report?site=zz']) common(await note(path), path);
  const form = await note('/report?site=' + id);
  assert.match(form, /<label for="reason">[^<]+<\/label><select id="reason"/);
  assert.match(form, /<label for="note">[^<]+<\/label><textarea id="note"/);
  assert.match(form, /overflow-wrap:anywhere/);
});

test('the waiting list is on the landing page only; /terms starts with a short summary and explains its two words', async () => {
  assert.match(await note('/'), /Join the list<\/a><\/nav>[\s\S]*Leave the list/);
  for (const path of ['/terms', '/report?site=' + id]) {
    const html = await note(path);
    assert.ok(!html.includes('Join the list') && !html.includes('Leave the list'), path);
  }
  const terms = await note('/terms');
  const at = word => terms.indexOf(word);
  assert.ok(at('In short') > 0 && at('In short') < at('id="rules"'));
  assert.ok(at('We call that service <b>the relay</b>') > 0 && at('relay') > at('We call that service'));
  assert.ok(at('Cloudflare is the company') > 0 && at('Cloudflare is the company') - at('Cloudflare') < 120);
});

test('the rules page says who runs PocketWeb and what it costs, and every relay page links there', async () => {
  const terms = await note('/terms');
  assert.match(terms, /id="who"[^]*Matthias Kainer Holding UG \(haftungsbeschränkt\)[^]*75015 Bretten[^]*HRB 755273/);
  assert.match(terms, /What it costs:<\/b> nothing for now/);
  for (const path of ['/', '/terms']) assert.match(await note(path), /href="https:\/\/pocketweb\.party\/terms#who">Who runs it \(Impressum\)<\/a>/, path);
  assert.match(await note('/'), /test version, and it is free\./);
});
