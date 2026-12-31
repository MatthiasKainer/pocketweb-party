import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import worker, { canonical, nameCanonical } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('the per-address limit answers before the phone is asked', async () => {
  const asked = [];
  const env = {
    DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
    REGISTER_LIMIT: { limit: async ({ key }) => { asked.push(key); return { success: false }; } },
    PHONE: { idFromName: n => n, get: () => ({ fetch: async () => { throw new Error('asked the phone'); } }) },
  };
  const id = 'a'.repeat(64);
  const res = await worker.fetch(new Request('https://pocketweb.party/s/' + id + '/callback', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9', 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=A' }), env, {});
  assert.equal(res.status, 429);
  assert.deepEqual(asked, ['callback:203.0.113.9']);
});

test('a call back request reaches a connected phone or waits in the object, and nothing else is kept', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-callback-'));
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
    const sign = async (k, text) => hex(await crypto.subtle.sign('Ed25519', k.pair.privateKey, new TextEncoder().encode(text)));
    const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const k = { pair, pub: hex(raw), id: hex(await crypto.subtle.digest('SHA-256', raw)) };
    const record = { public_key: k.pub, sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + k.id + '/', onion: '', signature: '' };
    record.signature = await sign(k, canonical(record));
    assert.equal((await relay.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) })).status, 201);
    const c = { public_key: k.pub, name: 'maria-cafe', issued: now, signature: '' };
    c.signature = await sign(k, nameCanonical(c));
    assert.equal((await relay.fetch('/v1/name', { method: 'POST', body: JSON.stringify(c) })).status, 200);
    const id = k.id;
    const form = (fields, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams({ name: 'Ann', contact: '0170 1234567', message: 'Please call me about the stall', website: '', ...fields }).toString() });
    const send = (fields, headers, path = '/s/' + id + '/callback') => relay.fetch(path, form(fields, headers));
    const settle = () => new Promise(resolve => setTimeout(resolve, 200));
    const connect = async got => {
      const ws = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
      sockets.push(ws);
      ws.addEventListener('message', event => { const m = JSON.parse(event.data); if (m.type === 'callbacks') got.push(...m.list); });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      await settle();
      return ws;
    };

    // Phone away: the request waits, at most twenty, and is handed over once when the phone connects.
    // The visitor is told it waits, not that it is on its way. A phone gone longer than its record (on holiday) still takes them.
    const waits = await (await send({ message: 'Away first' })).text();
    assert.ok(waits.includes('is away right now. Your request waits here and reaches them when their site is back online') && !waits.includes('on its way'), waits);
    assert.equal(wr(['--command', `DELETE FROM nodes`]).status, 0);
    for (let i = 1; i < 22; i++) assert.equal((await send({ message: 'Away ' + i })).status, 200);
    assert.equal((await relay.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) })).status, 201);
    const first = [];
    const ws = await connect(first);
    assert.equal(first.length, 20);
    assert.deepEqual([first[0].message, first[19].message], ['Away 2', 'Away 21']);
    ws.close(); await settle();
    const again = [];
    await connect(again);
    assert.equal(again.length, 0);

    // Connected phone: delivered at once, at a name and at the long address. Control characters are gone, line breaks stay in the message.
    const got = [];
    ws.close(); await settle();
    await connect(got);
    const ok = await send({ name: 'An\u0007n‮', contact: 'a@b.example', message: 'Line one\r\nLine two\u0000!' });
    assert.equal(ok.status, 200);
    const html = await ok.text();
    assert.ok(html.includes('they will get back to you') && html.includes('kept on their phone only'));
    // The page stands in for the site: plain, no PocketWeb mark or directory link at the top, the way back first and named by the
    // short name the relay knows; a listed site goes by its listing's title, escaped.
    assert.ok(!html.includes('class="mark"') && !html.includes('Local businesses') && !html.includes('Find a local business'));
    assert.match(html, new RegExp('<header class="wrap"><nav aria-label="Main"><a class="back" href="/s/' + id + '/">← Back to maria-cafe\\.pocketweb\\.party</a></nav></header>'));
    assert.ok(html.includes('on its way to the owner,') && html.includes('href="https://pocketweb.party/terms"'));
    assert.equal(wr(['--command', `INSERT INTO listings (id,category,country,town,town_key,line,title,updated,seen) VALUES ('${id}','Café','DE','Köln','koln','Coffee','Maria <Café>',${now},${now})`]).status, 0);
    const listedThanks = await (await send({ message: 'Named' }, { 'x-test-host': 'maria-cafe.pocketweb.party' }, '/callback')).text();
    assert.ok(listedThanks.includes('<a class="back" href="/">← Back to Maria &lt;Café&gt;</a>') && listedThanks.includes('<a href="/">Back to Maria &lt;Café&gt;</a>') && listedThanks.includes('on its way to Maria &lt;Café&gt;,'));
    assert.equal(wr(['--command', `DELETE FROM listings; UPDATE claim_log SET n=n-1`]).status, 0);
    // Refused requests are plain too and lead back the same way.
    const refused = await (await send({ message: '' })).text();
    assert.ok(refused.includes('<h1>Not sent</h1>') && !refused.includes('class="mark"') && refused.includes('Back to maria-cafe.pocketweb.party</a>'));
    // The visitor sees what they sent, escaped, with the line break kept.
    assert.ok(html.includes('<h2>What you sent</h2>') && html.includes('Line one<br>Line two'));
    assert.equal((await send({ message: 'At the name' }, { 'x-test-host': 'maria-cafe.pocketweb.party' }, '/callback')).status, 200);
    await settle();
    assert.equal(got.length, 3);
    got.splice(1, 1);
    assert.deepEqual({ ...got[0], at: 0 }, { name: 'An n', contact: 'a@b.example', message: 'Line one\nLine two !', at: 0 });
    assert.ok(Math.abs(got[0].at - now) < 60);
    assert.equal(got[1].message, 'At the name');

    // The kind of enquiry is one of a fixed list and passes through; anything else is dropped and the request still arrives.
    assert.equal((await send({ kind: 'Reserve a table', message: 'Table for two' })).status, 200);
    assert.equal((await send({ kind: '<script>alert(1)</script>', message: 'Odd kind' })).status, 200);
    assert.equal((await send({ kind: 'Order', message: 'Long address kind' }, {}, '/s/' + id + '/callback')).status, 200);
    await settle();
    assert.deepEqual(got.slice(2).map(g => [g.message, g.kind]), [['Table for two', 'Reserve a table'], ['Odd kind', undefined], ['Long address kind', 'Order']]);
    assert.equal('kind' in got[3], false);
    got.length = 2;

    // A reservation's day, time and number of people join the message; the record keeps its four fields. Malformed ones are dropped.
    assert.equal((await send({ kind: 'Reserve a table', date: '2027-03-14', time: '19:30', guests: '4', message: '' })).status, 200);
    assert.equal((await send({ kind: 'Send an enquiry', date: '2027-08-01', time: '<b>', guests: '0', message: 'Wedding' })).status, 200);
    await settle();
    assert.deepEqual(got.slice(2).map(g => [g.message, Object.keys(g).sort().join()]), [['Day: 2027-03-14 · Time: 19:30 · People: 4', 'at,contact,kind,message,name'], ['Day: 2027-08-01\nWedding', 'at,contact,kind,message,name']]);
    got.length = 2;
    // A visit someone marked as urgent says so first.
    const urgent = await send({ kind: 'Ask for a visit', date: '2027-08-02', urgent: 'yes', message: 'Leak under the sink' });
    assert.equal(urgent.status, 200);
    // The thank-you page says the day in words; the phone gets it as written.
    assert.ok((await urgent.text()).includes('Urgent · Day: Monday 2 August 2027<br>Leak under the sink'));
    await settle();
    assert.deepEqual([got[2].message, got[2].kind], ['Urgent · Day: 2027-08-02\nLeak under the sink', 'Ask for a visit']);
    got.length = 2;
    assert.equal(wr(['--command', `DELETE FROM claim_log`]).status, 0);

    // Honeypot: told all is well, nothing delivered, nothing counted. Sizes and empty fields are refused.
    assert.equal((await send({ website: 'http://spam.example' })).status, 200);
    for (const bad of [{ name: 'n'.repeat(41) }, { contact: 'c'.repeat(81) }, { message: 'x'.repeat(501) }, { name: '' }, { contact: '  ' }, { message: '' }]) assert.equal((await send(bad)).status, 400, JSON.stringify(bad).slice(0, 40));
    assert.equal((await relay.fetch('/s/' + id + '/callback', { method: 'POST', body: JSON.stringify({ name: 'x' }) })).status, 400);
    assert.equal((await relay.fetch('/s/' + id + '/callback', form({ message: 'y'.repeat(9000) }))).status, 400);
    assert.equal((await send({ message: 'é'.repeat(500) })).status, 200);
    await settle();
    assert.equal(got.length, 3);

    // The thank-you page is headed with the site's title and in its colours once its app said them, also while the phone is away.
    const shows = await connect([]);
    shows.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', card: { title: 'Maria <Café>', bg: '#fff3e0', ink: '#3e2723', accent: '#bf360c' } }));
    await settle(); shows.close(); await settle();
    const thanked = await (await send({ message: 'A table for two?' })).text();
    assert.ok(thanked.includes('<p class="tag">Maria &lt;Café&gt;</p><h1>Thank you</h1>') && thanked.includes('Maria &lt;Café&gt; is away right now') && thanked.includes('--bg:#fff3e0') && thanked.includes('Back to Maria &lt;Café&gt;'), thanked);
    // A refusal is plain (no extra lookup for it).
    assert.ok(!(await (await send({ name: '' })).text()).includes('--bg:#fff3e0'));

    // A site that is not here, then thirty a day.
    assert.equal((await relay.fetch('/s/' + 'b'.repeat(64) + '/callback', form({}))).status, 503);
    const day = new Date().toISOString().slice(0, 10);
    assert.equal(wr(['--command', `INSERT OR REPLACE INTO claim_log (who,day,n) VALUES ('callback:${id}','${day}',30)`]).status, 0);
    const full = await send({ message: 'One too many' });
    assert.equal(full.status, 429);
    assert.match(await full.text(), /tomorrow/);
    assert.equal(wr(['--command', `DELETE FROM claim_log`]).status, 0);

    // A removed site refuses at once, at both addresses; GET is not the form's business.
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${id}','scam',${now})`]).status, 0);
    assert.equal((await send({})).status, 410);
    assert.equal((await send({}, { 'x-test-host': 'maria-cafe.pocketweb.party' }, '/callback')).status, 410);
    await settle();
    assert.equal(got.length, 3);
    assert.equal((await relay.fetch('/s/' + id + '/callback')).status, 410);
  } finally {
    for (const ws of sockets) try { ws.close(); } catch {}
    await relay.stop();
  }
});
