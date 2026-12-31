import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import worker, { canonical, nameCanonical, listingCanonical, townKey, CATEGORIES } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('a town is looked up without accents, case, punctuation or extra spaces', () => {
  assert.equal(townKey('  Sankt  Pölten! '), 'sankt-polten');
  assert.equal(townKey('KÖLN'), 'koln');
  assert.equal(townKey('Koeln'), 'koeln');
  assert.equal(townKey("St. John's"), 'st-john-s');
  assert.equal(townKey('São Paulo'), 'sao-paulo');
  assert.equal(townKey('Straße'), 'strasse');
  assert.equal(townKey('Łódź'), 'lodz');
  assert.equal(townKey('!!'), '');
  assert.equal(CATEGORIES.length, 29);
});

test('the app offers and the engine signs exactly the categories the directory takes', () => {
  const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  const app = /var LIST_CATEGORIES = \[([^\]]*)\]/.exec(read('android/app/src/main/assets/ui/app.js'))[1];
  const engine = /const LISTING_CATEGORIES: \[&str; \d+\] = \[([^\]]*)\]/.exec(read('mobile-core/src/lib.rs'))[1];
  assert.deepEqual(JSON.parse('[' + app.replace(/'/g, '"') + ']'), CATEGORIES);
  assert.deepEqual(JSON.parse('[' + engine + ']'), CATEGORIES);
  assert.ok(CATEGORIES.includes('Car care'));
});

test('the per-address limit answers before anything is read', async () => {
  const asked = [];
  const env = { DB: { prepare: () => { throw new Error('read the database'); } }, REGISTER_LIMIT: { limit: async ({ key }) => { asked.push(key); return { success: false }; } } };
  const res = await worker.fetch(new Request('https://pocketweb.party/v1/listing', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' }, body: '{}' }), env, {});
  assert.equal(res.status, 429);
  assert.deepEqual(asked, ['listing:203.0.113.9']);
});

test('listings are signed, replaced, removed, grouped and shown escaped, and blocked or stale sites are not', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-listing-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000005"
`);
  const cwd = new URL('..', import.meta.url).pathname;
  const wr = args => spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, ...args], { cwd, encoding: 'utf8' });
  assert.equal(wr(['--file', 'schema.sql']).status, 0);
  const relay = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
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
    };
    const claim = async (k, name) => {
      const c = { public_key: k.pub, name, issued: now, signature: '' };
      c.signature = await sign(k, nameCanonical(c));
      assert.equal((await relay.fetch('/v1/name', { method: 'POST', body: JSON.stringify(c) })).status, 200);
    };
    const [anna, bert, cleo, ghost] = [await keys(), await keys(), await keys(), await keys()];
    for (const k of [anna, bert, cleo]) await register(k);
    await claim(anna, 'anna-bakery');
    const listing = async (k, over = {}) => {
      const c = { public_key: k.pub, issued: now, category: 'Bakery', country: 'DE', town: 'Köln', line: 'Bread from the oven', title: 'Anna\'s Bakery', signature: '', ...over };
      if (!over.signature) c.signature = await sign(k, listingCanonical(c));
      return c;
    };
    const post = c => relay.fetch('/v1/listing', { method: 'POST', body: typeof c === 'string' ? c : JSON.stringify(c) });
    const page = async path => { const r = await relay.fetch(path, { redirect: 'manual' }); return [r.status, await r.text(), r]; };
    const sql = text => assert.equal(wr(['--command', text]).status, 0);
    const refused = async (c, status) => { const r = await post(c); assert.equal(r.status, status, JSON.stringify(c).slice(0, 90)); assert.ok((await r.json()).error); };

    // Accept: the town key is made by the relay, never taken from the request.
    const ok = await post({ ...await listing(anna), town_key: 'evil' });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true, listed: true, town_key: 'koln', town_keys: ['koln'] });
    assert.equal((await post(await listing(bert, { category: 'Plumber', town: 'koln', line: 'Pipes <b>fixed</b> & <script>alert(1)</script>', title: 'Bert "the" <i>Plumber</i>' }))).status, 200);
    assert.equal((await post(await listing(cleo, { category: 'Bakery', town: 'KÖLN', line: 'Cakes, orders 0221 1234567', title: 'Cleo Cakes' }))).status, 200);

    // Town page: normalised address, categories with counts, grouped, escaped, short address when there is a name.
    const [s1, html] = await page('/near/DE/koln');
    assert.equal(s1, 200);
    assert.ok(html.includes('Bakery (2)') && html.includes('Plumber (1)'));
    assert.ok(html.indexOf('<h2>Bakery</h2>') < html.indexOf('Cleo Cakes') && html.indexOf('Cleo Cakes') < html.indexOf('<h2>Plumber</h2>'));
    assert.ok(html.includes('href="https://anna-bakery.pocketweb.party/"') && html.includes('href="https://pocketweb.party/s/' + bert.id + '/"'));
    assert.ok(html.includes('href="/report?site=' + bert.id + '"'));
    assert.ok(html.includes('Pipes &lt;b&gt;fixed&lt;/b&gt; &amp; &lt;script&gt;alert(1)&lt;/script&gt;') && html.includes('Bert &quot;the&quot; &lt;i&gt;Plumber&lt;/i&gt;'));
    // A number the owner wrote into their line can be called; the listing has no phone field of its own.
    assert.ok(html.includes('<p>Cakes, orders <a href="tel:02211234567">0221 1234567</a></p>'));
    assert.ok(!html.includes('<script>alert') && !html.includes('<i>Plumber'));
    const [sc, only] = await page('/near/DE/koln?c=Plumber');
    assert.ok(sc === 200 && only.includes('Bert') && !only.includes('Cleo Cakes'), sc + only);
    // Other spellings reach the same page; another town or country is empty.
    for (const path of ['/near/de/K%C3%B6ln', '/near/DE/KOLN']) { const [st, , r] = await page(path); assert.equal(st, 301); assert.equal(r.headers.get('location'), '/near/DE/koln'); }
    assert.ok((await page('/near/AT/koln'))[1].includes('No one is listed here yet'));
    assert.equal((await page('/near/DEU/koln'))[0], 404);
    // The form sends a typed town to its page; the front page lists the towns.
    const [sg, , go] = await page('/near?country=de&town=K%C3%B6ln');
    assert.equal(sg, 303); assert.equal(go.headers.get('location'), '/near/DE/koln');
    const [sf, front] = await page('/near');
    assert.ok(sf === 200 && /href="\/near\/DE\/koln">[^<]+, DE \(3\)<\/a>/.test(front) && front.includes('kept by the directory'));

    // Replace: one row per site, and the old town is empty. Up to three towns: the listing is found under each, once.
    const towns = await post(await listing(cleo, { category: 'Café', town: 'Bonn, Bad Godesberg, bonn', line: 'Coffee', title: 'Cleo Café' }));
    assert.deepEqual(await towns.json(), { ok: true, listed: true, town_key: 'bonn', town_keys: ['bonn', 'bad-godesberg'] });
    assert.ok((await page('/near/DE/koln'))[1].includes('Bakery (1)') && !(await page('/near/DE/koln'))[1].includes('Cleo'));
    assert.ok((await page('/near/DE/bonn'))[1].includes('Cleo Café') && (await page('/near/DE/bonn'))[1].includes('Café (1)'));
    const [, other] = await page('/near/DE/bad-godesberg');
    assert.ok(other.includes('<h1>Bad Godesberg, DE</h1>') && other.includes('Cleo Café'), other);
    assert.ok(/href="\/near\/DE\/bad-godesberg">Bad Godesberg, DE \(1\)<\/a>/.test((await page('/near'))[1]));
    // An owner's link with all their towns looks up the first.
    assert.equal((await page('/near?country=DE&town=Bonn%2C%20Bad%20Godesberg'))[2].headers.get('location'), '/near/DE/bonn');
    // Remove: an empty category takes it down.
    const gone = await post(await listing(cleo, { category: '', country: '', town: '', line: '', title: '' }));
    assert.deepEqual(await gone.json(), { ok: true, listed: false, town_key: null });
    assert.ok((await page('/near/DE/bonn'))[1].includes('No one is listed here yet') && (await page('/near/DE/bad-godesberg'))[1].includes('No one is listed here yet'));

    // Refused: bad signature, tampering, window, shapes, unknown category, unregistered site, a removal with words left in it.
    await refused(await listing(anna, { signature: '00'.repeat(64) }), 422);
    await refused(await listing(anna, { line: 'Tampered', signature: (await listing(anna)).signature }), 422);
    await refused(await listing(anna, { issued: now - 3600 }), 422);
    for (const bad of [{ category: 'Spaceship' }, { country: 'DEU' }, { country: 'de' }, { town: 'K' }, { town: '!!' }, { town: 'T'.repeat(41) }, { town: 'Köln, Bonn, Aachen, Düren' }, { town: 'Köln, K' }, { town: 'Köln,, Bonn' }, { town: 'Köln, ' }, { line: '' }, { line: 'x'.repeat(81) }, { line: 'two\nlines' }, { title: 't'.repeat(61) }, { title: '' }, { category: '', country: 'DE' }]) await refused(await listing(anna, bad), 422);
    await refused(await listing(ghost), 403);
    await refused('not json', 400);
    await refused(JSON.stringify({ line: 'x'.repeat(3000) }), 400);

    // Five changes a day for one site.
    sql(`INSERT OR REPLACE INTO claim_log (who,day,n) VALUES ('listing:${anna.id}','${new Date().toISOString().slice(0, 10)}',5)`);
    await refused(await listing(anna, { line: 'Sixth change' }), 429);
    sql('DELETE FROM claim_log');

    // A blocked site disappears at once; a site not seen for 30 days is hidden, and comes back when seen again.
    sql(`INSERT INTO blocked (id,reason,created) VALUES ('${bert.id}','scam',${now})`);
    assert.ok(!(await page('/near/DE/koln'))[1].includes('Bert'));
    await refused(await listing(bert), 403);
    sql(`DELETE FROM blocked`);
    assert.ok((await page('/near/DE/koln'))[1].includes('Bert'));
    sql(`UPDATE listings SET seen=${now - 31 * 86400} WHERE id='${bert.id}'`);
    const stale = (await page('/near/DE/koln'))[1];
    assert.ok(!stale.includes('Bert') && stale.includes('Anna'));
    sql(`UPDATE listings SET seen=${now} WHERE id='${bert.id}'`);
    assert.ok((await page('/near/DE/koln'))[1].includes('Bert'));

    // Pagination at 50.
    const values = Array.from({ length: 55 }, (_, i) => `('${String(i).padStart(64, '0')}','Shop','NL','Delft','delft','Line','Shop ${String(i).padStart(2, '0')}',${now},${now})`).join(',');
    sql(`INSERT INTO listings (id,category,country,town,town_key,line,title,updated,seen) VALUES ${values}`);
    const [, one] = await page('/near/NL/delft');
    assert.equal((one.match(/class="entry"/g) || []).length, 50);
    assert.ok(one.includes('Shop (55)') && one.includes('page=2'));
    const [, two] = await page('/near/NL/delft?page=2');
    assert.equal((two.match(/class="entry"/g) || []).length, 5);
    assert.ok(!two.includes('page=3'));

    // The front page of the directory and the bar both link to /near.
    assert.ok((await (await relay.fetch('/')).text()).includes('href="https://pocketweb.party/near"'));
    assert.ok((await (await relay.fetch('/robots.txt')).text()).includes('Allow: /near'));
    assert.equal(wr(['--command', 'SELECT 1 FROM listings']).status, 0);
  } finally {
    await relay.stop();
  }
});

test('the nightly job hides nothing it should keep and deletes listings unseen for 90 days or of removed sites', async () => {
  const runs = [];
  const env = { DB: { prepare: text => ({ bind: (...a) => ({ run: async () => runs.push([text, a]) }), run: async () => runs.push([text, []]) }) } };
  await worker.scheduled({}, env);
  const del = runs.find(([t]) => /DELETE FROM listings/.test(t));
  assert.ok(del && /seen<\?/.test(del[0]) && /blocked/.test(del[0]));
  assert.ok(Math.abs(del[1][0] - (Date.now() / 1000 - 90 * 86400)) < 60);
  assert.ok(runs.some(([t]) => /UPDATE listings SET seen=MAX\(seen/.test(t)));
});
