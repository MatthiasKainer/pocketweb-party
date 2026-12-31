import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import worker, { canonical, nameCanonical, guestCanonical, scopeRoot } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('the per-address limit answers before the phone is asked', async () => {
  const asked = [];
  const env = {
    DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
    REGISTER_LIMIT: { limit: async ({ key }) => { asked.push(key); return { success: false }; } },
    PHONE: { idFromName: n => n, get: () => ({ fetch: async () => { throw new Error('asked the phone'); } }) },
  };
  const res = await worker.fetch(new Request('https://pocketweb.party/v1/guest', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' }, body: '{}' }), env, {});
  assert.equal(res.status, 429);
  assert.deepEqual(asked, ['guest:203.0.113.9']);
});

test('a signed guestbook note reaches a connected phone, or waits for it while it is away', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-guest-'));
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
database_id = "00000000-0000-4000-8000-000000000003"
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
    const target = await keys(), anna = await keys(), bert = await keys(), ghost = await keys();
    const record = await register(target);
    await claim(target, 'guest-house');
    await register(anna); await claim(anna, 'anna');
    await register(bert);
    const note = async (k, site, over = {}) => {
      const c = { public_key: k.pub, site, issued: now, name: 'Ann', text: 'Hello there', signature: '', ...over };
      if (!over.signature) c.signature = await sign(k, guestCanonical(c));
      return c;
    };
    const send = (c, headers = {}) => relay.fetch('/v1/guest', { method: 'POST', headers, body: typeof c === 'string' ? c : JSON.stringify(c) });
    const id = target.id;

    // The phone is away: the note waits for it (handed over when it connects), and the signer is told so.
    const away = await send(await note(anna, id, { text: 'While you were out' }));
    assert.equal(away.status, 200);
    assert.deepEqual(await away.json(), { ok: true, waiting: true });
    // A site the relay never saw gets nothing held.
    const nobody = await send(await note(anna, 'cd'.repeat(32)));
    assert.equal(nobody.status, 404);

    const ws = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
    sockets.push(ws);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
    const got = [];
    ws.addEventListener('message', event => { const m = JSON.parse(event.data); if (m.type === 'guest') got.push(m); });
    const settle = () => new Promise(resolve => setTimeout(resolve, 200));
    await settle();
    // The held note arrives as the same message, once.
    assert.equal(got.length, 1);
    assert.deepEqual([got[0].name, got[0].text, got[0].from], ['Ann', 'While you were out', anna.id]);
    got.length = 0;

    // A signer with a short name links to it; one without links to the address. A link in the request is ignored.
    const ok = await send({ ...await note(anna, id), link: 'https://evil.example/' });
    assert.equal(ok.status, 200);
    assert.equal((await send(await note(bert, id, { name: 'Bert', text: 'Hi' }))).status, 200);
    await settle();
    assert.equal(got.length, 2);
    const n0 = await note(anna, id);
    assert.deepEqual({ ...got[0], at: 0, issued: 0, signature: '' }, { type: 'guest', name: 'Ann', text: 'Hello there', at: 0, from: anna.id, link: 'https://anna.pocketweb.party/', gb: true, public_key: anna.pub, issued: 0, signature: '' });
    assert.ok(Math.abs(got[0].at - now) < 60);
    assert.equal(got[0].signature.length, 128);
    assert.equal(n0.site, id);
    assert.deepEqual([got[1].name, got[1].from, got[1].link], ['Bert', bert.id, 'https://pocketweb.party/s/' + bert.id + '/']);

    // Refused notes never travel.
    const refused = async (c, status, headers) => { const r = await send(c, headers); assert.equal(r.status, status, JSON.stringify(c).slice(0, 80)); assert.ok((await r.json()).error); };
    await refused(await note(ghost, id), 403);                                   // no site published
    await refused(await note(anna, id, { text: 'Tampered' , signature: (await note(anna, id)).signature }), 422);
    await refused(await note(anna, id, { signature: '00'.repeat(64) }), 422);
    await refused(await note(anna, id, { issued: now - 3600 }), 422);            // outside the window
    await refused(await note(anna, id, { text: 'x'.repeat(501) }), 422);
    await refused(await note(anna, id, { text: '' }), 422);
    await refused(await note(anna, id, { name: 'n'.repeat(41) }), 422);
    await refused(await note(anna, id, { text: 'two\nlines' }), 422);
    await refused(await note(target, id), 422);                                  // your own guestbook
    await refused('not json', 400);
    await refused(JSON.stringify({ text: 'x'.repeat(5000) }), 400);
    await refused(await note(anna, 'zz'), 422);
    await settle();
    assert.equal(got.length, 2);

    // A blocked signer or target. A daily cap per signer, in claim_log.
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${bert.id}','scam',${now})`]).status, 0);
    await refused(await note(bert, id), 403);
    assert.equal(wr(['--command', `DELETE FROM blocked`]).status, 0);
    assert.equal(wr(['--command', `INSERT OR REPLACE INTO claim_log (who,day,n) VALUES ('guest:${bert.id}','${new Date().toISOString().slice(0, 10)}',20)`]).status, 0);
    await refused(await note(bert, id), 429);
    assert.equal((await send(await note(anna, id, { text: 'Again' }))).status, 200);

    // The sign page, at both kinds of address, and only for sites that are not removed.
    for (const [path, headers] of [['/s/' + id + '/sign', {}], ['/sign', { 'x-test-host': 'guest-house.pocketweb.party' }]]) {
      const page = await relay.fetch(path, { headers });
      assert.equal(page.status, 200);
      const html = await page.text();
      // It says why only sites sign, opens the app, and leads someone without a site to make one.
      assert.ok(html.includes('signed by it') && html.includes('href="pocketweb://sign?site=' + id + '"') && html.includes('No site yet?') && html.includes('href="https://pocketweb.party/?from=' + id + '"'));
      assert.ok(html.includes('Back to the site</a>'));
    }
    // A note while away is handed over once: a second connection gets nothing again.
    const again = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
    sockets.push(again);
    const more = [];
    again.addEventListener('message', event => { const m = JSON.parse(event.data); if (m.type === 'guest') more.push(m); });
    await new Promise(resolve => again.addEventListener('open', resolve, { once: true }));
    await settle();
    assert.equal(more.length, 0);
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${id}','scam',${now})`]).status, 0);
    assert.equal((await relay.fetch('/s/' + id + '/sign')).status, 410);
    assert.equal((await relay.fetch('/sign', { headers: { 'x-test-host': 'guest-house.pocketweb.party' } })).status, 410);
    await refused(await note(anna, id, { text: 'To a removed site' }), 403);
    await settle();
    assert.equal(got.length, 3);
    // The anonymous endpoints are gone.
    assert.equal((await relay.fetch('/s/' + id + '/guestbook', { method: 'POST', body: 'message=hi' })).status, 404);
  } finally {
    for (const ws of sockets) try { ws.close(); } catch {}
    await relay.stop();
  }
});

test('the sign-this-guestbook link works on /s/<id>/ and at a name', () => {
  const html = '<a href="/sign">Sign this guestbook</a>';
  assert.equal(scopeRoot(html, '/s/abc'), '<a href="/s/abc/sign">Sign this guestbook</a>');
});
