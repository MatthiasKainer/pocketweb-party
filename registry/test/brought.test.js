import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { canonical, nameCanonical, broughtCanonical } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('a site brought by another raises its daily budget, once, from new sites only', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-brought-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
HOST_FROM = "x-test-host"
BUDGET_DAY = "3"
BUDGET_VIDEO = "2"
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
  assert.equal(wr(['--file', 'schema.sql']).status, 0); // safe to run again
  const relay = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  const sockets = [];
  try {
    const now = Math.floor(Date.now() / 1000), today = new Date().toISOString().slice(0, 10);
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
    const fresh = async () => { const k = await keys(); k.record = await register(k); return k; };
    // The bringer's phone: stays connected and keeps the last stats it was sent.
    const attach = async k => {
      const ws = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + k.id, { headers: { 'x-pocket-record': JSON.stringify(k.record) } });
      sockets.push(ws);
      const phone = { stats: null, close: () => ws.close() };
      ws.addEventListener('message', event => { const m = JSON.parse(event.data); if (m.type === 'stats') phone.stats = m.stats; });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      await settle();
      return phone;
    };
    const settle = () => new Promise(resolve => setTimeout(resolve, 250));
    const record = async (k, by, over = {}) => {
      const c = { public_key: k.pub, by, issued: now, signature: '', ...over };
      if (!over.signature) c.signature = await sign(k, broughtCanonical(c));
      return c;
    };
    // The landing page passes the site on to the app, and only a real address.
    assert.match(await (await relay.fetch('/?from=' + 'ab'.repeat(32))).text(), new RegExp('href="pocketweb://brought\\?by=' + 'ab'.repeat(32) + '"'));
    assert.doesNotMatch(await (await relay.fetch('/?from=%22%3E%3Cscript%3E')).text(), /brought|script>/);
    const send = (c, headers = {}) => relay.fetch('/v1/brought', { method: 'POST', headers, body: typeof c === 'string' ? c : JSON.stringify(c) });
    const refused = async (c, status) => { const r = await send(c); assert.equal(r.status, status, JSON.stringify(c).slice(0, 60)); assert.ok((await r.json()).error); };

    const bringer = await fresh(), rival = await fresh();
    const name = 'bringer';
    const c0 = { public_key: bringer.pub, name, issued: now, signature: '' };
    c0.signature = await sign(bringer, nameCanonical(c0));
    assert.equal((await relay.fetch('/v1/name', { method: 'POST', body: JSON.stringify(c0) })).status, 200);
    const phone = await attach(bringer);
    assert.equal(phone.stats.budget.limit, 3);
    assert.equal(phone.stats.budget.brought, 0);

    // A new site names the site that brought it: credited, and the phone is told at once.
    const s1 = await fresh(), s2 = await fresh(), s3 = await fresh(), s4 = await fresh();
    const ok = await send(await record(s1, bringer.id));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true, by: bringer.id, link: 'https://bringer.pocketweb.party/' });
    await settle();
    assert.equal(phone.stats.budget.limit, 1003);
    assert.equal(phone.stats.budget.videoLimit, 302);
    assert.equal(phone.stats.budget.brought, 1);
    assert.deepEqual(phone.stats.budget.sites, [{ id: s1.id, link: 'https://pocketweb.party/s/' + s1.id + '/' }]);
    assert.equal(wr(['--command', `SELECT count(*) AS n FROM brought WHERE site='${s1.id}' AND bringer='${bringer.id}'`]).stdout.includes('1'), true);

    // The limit really is used: more than the old 3 requests get through.
    phone.close();
    const live = await attach(bringer);
    assert.equal(live.stats.budget.limit, 1003);

    // One bringer, ever: a second record from the same site is refused, also for another site.
    await refused(await record(s1, bringer.id), 409);
    await refused(await record(s1, rival.id), 409);
    // Refused: yourself, a stranger, a site that is not here, a bad signature, an old record.
    await refused(await record(s2, s2.id), 422);
    await refused(await record(s2, '00'.repeat(32)), 404);
    await refused(await record(s2, bringer.id, { signature: '00'.repeat(64) }), 422);
    await refused(await record(s2, bringer.id, { issued: now - 3600 }), 422);
    await refused(await record(s2, bringer.id, { by: rival.id, signature: (await record(s2, bringer.id)).signature }), 422);
    await refused('not json', 400);
    const ghost = await keys();
    await refused(await record(ghost, bringer.id), 403);
    // An old site cannot say who brought it.
    const old = await fresh();
    assert.equal(wr(['--command', `UPDATE first_seen SET first=${now - 15 * 86400} WHERE id='${old.id}'`]).status, 0);
    await refused(await record(old, bringer.id), 403);
    // A removed signer or bringer.
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${s2.id}','scam',${now}),('${rival.id}','scam',${now})`]).status, 0);
    await refused(await record(s2, bringer.id), 403);
    await refused(await record(s3, rival.id), 403);
    assert.equal(wr(['--command', `DELETE FROM blocked`]).status, 0);
    // The nightly cleanup of nodes does not touch who brought whom or when a site was first seen.
    assert.equal(wr(['--command', `UPDATE first_seen SET first=${now - 100} WHERE id='${s1.id}'; DELETE FROM nodes WHERE id='${s1.id}'; SELECT (SELECT count(*) FROM brought) AS b, (SELECT count(*) FROM first_seen WHERE id='${s1.id}') AS f`]).stdout.match(/"b": 1/) !== null, true);
    await register(s1); // coming back does not make it new again
    assert.equal(wr(['--command', `SELECT first FROM first_seen WHERE id='${s1.id}'`]).stdout.includes(String(now - 100)), true);

    // At most three credited sites a day from one address.
    assert.equal((await send(await record(s2, bringer.id))).status, 200);
    assert.equal((await send(await record(s3, bringer.id))).status, 200);
    await refused(await record(s4, bringer.id), 429);
    assert.equal(wr(['--command', `DELETE FROM claim_log`]).status, 0);
    assert.equal((await send(await record(s4, bringer.id))).status, 200);
    await settle();
    assert.equal(live.stats.budget.brought, 4);
    assert.equal(live.stats.budget.limit, 4003);

    // A removed site stops counting at the bringer's next connection; a restored one counts again.
    assert.equal(wr(['--command', `INSERT INTO blocked (id,reason,created) VALUES ('${s2.id}','scam',${now})`]).status, 0);
    live.close();
    const again = await attach(bringer);
    assert.equal(again.stats.budget.brought, 3);
    assert.equal(again.stats.budget.limit, 3003);
    assert.equal(again.stats.budget.sites.some(s => s.id === s2.id), false);
    assert.equal(wr(['--command', `DELETE FROM blocked`]).status, 0);

    // The bonus stops at +10,000 requests and +3,000 video slices; the list at ten sites.
    const rows = Array.from({ length: 12 }, (_, i) => `('${(i + 1).toString(16).padStart(64, '0')}','${bringer.id}',${now + i})`).join(',');
    assert.equal(wr(['--command', `INSERT INTO brought (site,bringer,created) VALUES ${rows}`]).status, 0);
    again.close();
    const capped = await attach(bringer);
    assert.equal(capped.stats.budget.limit, 10003);
    assert.equal(capped.stats.budget.videoLimit, 3002);
    assert.equal(capped.stats.budget.brought, 16);
    assert.equal(capped.stats.budget.sites.length, 10);
    // Nobody else got anything.
    const other = await attach(rival);
    assert.equal(other.stats.budget.limit, 3);
    assert.equal(other.stats.budget.brought, 0);
  } finally {
    for (const ws of sockets) ws.close();
    await relay.stop();
  }
});
