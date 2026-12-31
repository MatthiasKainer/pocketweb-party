import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { canonical } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('a site has a daily budget of relayed requests, videos have their own, and robots.txt is the relay\'s', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-budget-'));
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
  const sql = args => spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, ...args], { cwd, encoding: 'utf8' });
  assert.equal(sql(['--file', 'schema.sql']).status, 0);
  const worker = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  const sockets = [];
  try {
    const now = Math.floor(Date.now() / 1000);
    // A phone that answers every question and remembers what it was asked.
    const phone = async () => {
      const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      const id = hex(await crypto.subtle.digest('SHA-256', raw));
      const record = { public_key: hex(raw), sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + id + '/', onion: '', signature: '' };
      record.signature = hex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(canonical(record))));
      assert.equal((await worker.fetch('/v1/register', { method: 'POST', body: JSON.stringify(record) })).status, 201);
      const ws = new WebSocket('ws://127.0.0.1:' + worker.port + '/v1/attach?id=' + id, { headers: { 'x-pocket-record': JSON.stringify(record) } });
      sockets.push(ws);
      const asked = [], got = { stats: null };
      ws.addEventListener('message', event => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'stats') got.stats = msg.stats;
        if (msg.type !== 'get') return;
        asked.push(msg.path);
        ws.send(JSON.stringify(msg.start === undefined
          ? { type: 'file', id: msg.id, status: 200, mime: 'text/plain', body: Buffer.from('hi').toString('base64') }
          : { type: 'file', id: msg.id, status: 206, mime: 'video/mp4', body: Buffer.from('v').toString('base64'), total: 100 }));
      });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      return { id, asked, got };
    };
    const a = await phone();
    const get = (id, path, headers = {}) => worker.fetch('/s/' + id + path, { headers });
    // Three requests that reach the phone use the budget; the same page again comes from the edge and uses nothing.
    for (const n of [1, 2, 3]) assert.equal((await get(a.id, '/p' + n)).status, 200);
    assert.equal((await get(a.id, '/p1')).status, 200);
    assert.deepEqual(a.asked, ['/p1', '/p2', '/p3']);
    // The fourth is turned away with a friendly page, and the phone is not asked.
    const rest = await get(a.id, '/p4', { accept: 'text/html' });
    assert.equal(rest.status, 429);
    assert.ok(Number(rest.headers.get('retry-after')) > 0 && Number(rest.headers.get('retry-after')) <= 86400);
    const text = await rest.text();
    assert.match(text, /resting/);
    assert.match(text, /midnight \(UTC\)/);
    assert.match(text, /Make your own/);
    assert.equal(a.asked.length, 3);
    // Videos are on their own budget, even while pages are resting.
    assert.equal((await get(a.id, '/a.mp4')).status, 206);
    assert.equal((await get(a.id, '/a.mp4', { range: 'bytes=5-9' })).status, 206);
    assert.equal((await get(a.id, '/a.mp4')).status, 429);
    assert.equal(a.asked.length, 5);
    // A new UTC day starts again at zero.
    assert.equal((await get(a.id, '/p5', { 'x-test-day': '2099-01-01' })).status, 200);
    assert.equal((await get(a.id, '/a.mp4', { 'x-test-day': '2099-01-01' })).status, 206);
    // Knocks are not part of it.
    assert.equal((await worker.fetch('/s/' + a.id + '/knock', { method: 'POST', redirect: 'manual' })).status, 303);
    // The owner's phone is told today's use and the limits.
    await new Promise(resolve => setTimeout(resolve, 100));
    const b = await phone();
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual(b.got.stats.budget, { day: new Date().toISOString().slice(0, 10), used: 0, video: 0, limit: 3, videoLimit: 2, brought: 0, ask: true, sites: [], step: 1000, top: 10003 });
    // Another site is not touched by the first one's use, and a blocked site is removed, not resting.
    assert.equal((await get(b.id, '/q1')).status, 200);
    assert.equal(sql(['--command', "INSERT INTO blocked (id,reason,created) VALUES ('" + a.id + "','test'," + now + ")"]).status, 0);
    assert.equal((await get(a.id, '/p6')).status, 410);
    // robots.txt comes from the relay on all three kinds of address and never asks the phone.
    const before = b.asked.length;
    const apex = await worker.fetch('/robots.txt');
    const named = await worker.fetch('/robots.txt', { headers: { 'x-test-host': 'anna.pocketweb.party' } });
    const long = await get(b.id, '/robots.txt');
    for (const r of [apex, named, long]) {
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /^text\/plain/);
      const body = await r.text();
      assert.match(body, /^User-agent: \*\nAllow: \/\n/);
      assert.match(body, /Crawl-delay: 10/);
      assert.match(body, /Disallow: \/v1\//);
      assert.match(body, /Disallow: \/s\/\*\/knock/);
    }
    assert.equal(b.asked.length, before);
  } finally {
    for (const ws of sockets) ws.close();
    await worker.stop();
  }
});
