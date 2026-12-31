import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { canonical, knockCanonical } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

// The loop's rewards between sites: a visitor sent by a site's Friends block is counted once a day for both (the marker leaves the
// address), the owner of a site put on another hears of it, a heart reaches a post's owner once a day per post, an unfollow takes a
// name off quietly, and pages count their readers (people, not views).
test('people sent by a Friends block, friend and like knocks, unfollow, readers per page', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-sent-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
HOST_FROM = "x-test-host"
PUSH_ECHO = "1"
STATS_EVERY = "1"
FCM_SERVICE_ACCOUNT = '{"project_id":"t","client_email":"t@t.invalid","private_key":"none"}'
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000027"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const cwd = new URL('..', import.meta.url).pathname;
  const d1 = args => spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, ...args], { cwd, encoding: 'utf8' }).status;
  assert.equal(d1(['--file', 'schema.sql']), 0);
  const pushes = [];
  const write = process.stderr.write.bind(process.stderr), out = process.stdout.write.bind(process.stdout);
  const tap = chunk => { for (const m of String(chunk).matchAll(/pocketweb-push (\{.*\})/g)) pushes.push(JSON.parse(m[1])); };
  process.stderr.write = (chunk, ...rest) => { tap(chunk); return write(chunk, ...rest); };
  process.stdout.write = (chunk, ...rest) => { tap(chunk); return out(chunk, ...rest); };
  const sockets = [];
  const settle = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms));
  let relay = null;
  try {
    const now = Math.floor(Date.now() / 1000);
    const keys = [];
    for (let i = 0; i < 3; i++) {
      const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      keys.push({ pair, pub: hex(raw), id: hex(await crypto.subtle.digest('SHA-256', raw)) });
    }
    // Piotr's site has the short name "piotr" (written straight into the table, as a claim would).
    assert.equal(d1(['--command', `INSERT INTO names (name,id,claimed) VALUES ('piotr','${keys[0].id}',${now})`]), 0);
    relay = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
      config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
      experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
    });
    const sign = async (k, text) => hex(await crypto.subtle.sign('Ed25519', k.pair.privateKey, new TextEncoder().encode(text)));
    for (const k of keys) {
      k.record = { public_key: k.pub, sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + k.id + '/', onion: '', signature: '' };
      k.record.signature = await sign(k, canonical(k.record));
      assert.equal((await relay.fetch('/v1/register', { method: 'POST', body: JSON.stringify(k.record) })).status, 201);
    }
    const attach = async k => {
      const ws = new WebSocket('ws://127.0.0.1:' + relay.port + '/v1/attach?id=' + k.id, { headers: { 'x-pocket-record': JSON.stringify(k.record) } });
      sockets.push(ws);
      ws.got = [];
      ws.addEventListener('message', event => {
        const msg = JSON.parse(event.data);
        ws.got.push(msg);
        if (msg.type === 'get') ws.send(JSON.stringify({ type: 'file', id: msg.id, status: 200, mime: 'text/html; charset=utf-8', body: Buffer.from('<!doctype html><html><head><title>A</title></head><body><h1>Hi</h1></body></html>').toString('base64') }));
      });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      ws.send(JSON.stringify({ type: 'push', token: 'token-' + k.id.slice(0, 6) }));
      ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', site: 2, guestbook: true }));
      await settle();
      return ws;
    };
    const knock = async (k, to, name, kind, post) => {
      const c = { public_key: k.pub, site: to.id, issued: now, name, signature: '' };
      c.signature = await sign(k, knockCanonical(c));
      if (kind) c.kind = kind;
      if (post) c.post = post;
      return relay.fetch('/v1/knock', { method: 'POST', body: JSON.stringify(c) });
    };
    const [piotr, tom, ann] = keys;
    const pPhone = await attach(piotr), tPhone = await attach(tom);
    const stats = ws => (ws.got.filter(m => m.type === 'stats').at(-1) || {}).stats || {};
    const today = ws => Object.values(stats(ws).days || {}).at(-1) || {};
    // Two visitors go from Piotr's Friends block to Tom's site (one of them twice); the marker is taken off the address at once.
    const go = (agent, from) => relay.fetch('/s/' + tom.id + '/?pw-from=' + from, { redirect: 'manual', headers: { accept: 'text/html', 'user-agent': agent } });
    const first = await go('Browser a', 'piotr');
    assert.equal(first.status, 303);
    assert.equal(first.headers.get('location'), '/s/' + tom.id + '/');
    await go('Browser a', 'piotr');
    await go('Browser b', piotr.id);
    // Nothing for a site that sends to itself, an unknown name, or the owner's own browser.
    await relay.fetch('/s/' + piotr.id + '/?pw-from=piotr', { redirect: 'manual', headers: { 'user-agent': 'Browser c' } });
    await go('Browser c', 'nobody-here');
    await relay.fetch('/s/' + tom.id + '/?pw-from=piotr', { redirect: 'manual', headers: { 'user-agent': 'Browser d', cookie: 'pw_own=1' } });
    await settle(2500);
    assert.deepEqual(today(tPhone).came, { [piotr.id]: 2 });
    assert.equal(stats(tPhone).total.came, 2);
    assert.deepEqual(today(pPhone).sent, { [tom.id]: 2 });
    assert.equal(stats(pPhone).total.sent, 2);
    assert.equal(today(pPhone).came, undefined);
    // Readers: two people opened the posts page, one of them three times: 4 views, 2 readers.
    for (const agent of ['x', 'x', 'x', 'y']) await relay.fetch('/s/' + tom.id + '/pages/posts.html', { headers: { accept: 'text/html', 'user-agent': agent } });
    await settle(2500);
    assert.equal(today(tPhone).pages['/pages/posts.html'], 4);
    assert.equal(today(tPhone).readers['/pages/posts.html'], 2);
    // Piotr put Tom on his site: Tom hears it as a knock of kind "friend", which is not counted as a knock.
    assert.equal((await knock(piotr, tom, 'Piotr Valeting', 'friend')).status, 200);
    // A heart on one of Tom's posts, once a day per post; a heart needs the post's address on that site.
    assert.equal((await knock(piotr, tom, 'Piotr Valeting', 'like', '/pages/post-1700000000.html')).status, 200);
    assert.equal((await (await knock(piotr, tom, 'Piotr Valeting', 'like', '/pages/post-1700000000.html')).json()).again, true);
    assert.equal((await knock(piotr, tom, 'Piotr Valeting', 'like', '/pages/post-1700000001.html')).status, 200);
    assert.equal((await knock(piotr, tom, 'Piotr Valeting', 'like', '/elsewhere.html')).status, 400);
    assert.equal((await knock(piotr, tom, 'Piotr Valeting', 'like')).status, 400);
    await settle();
    const got = () => tPhone.got.filter(m => m.type === 'knocks').flatMap(m => m.list);
    assert.deepEqual(got().map(k => [k.kind, k.post || '']), [['friend', ''], ['like', '/pages/post-1700000000.html'], ['like', '/pages/post-1700000001.html']]);
    assert.equal(today(tPhone).knocks, undefined);
    // While Tom is away: a follow and a heart are pushed with their kind, an unfollow waits quietly for the phone.
    tPhone.close();
    await settle();
    assert.equal((await knock(ann, tom, 'Ann Reads', 'follow')).status, 200);
    assert.equal((await knock(ann, tom, 'Ann Reads', 'unfollow')).status, 200);
    assert.equal((await knock(ann, tom, 'Ann Reads', 'like', '/pages/post-1700000000.html')).status, 200);
    await settle(500);
    const token = 'token-' + tom.id.slice(0, 6);
    assert.deepEqual(pushes.filter(p => p.token === token).map(p => p.data), [{ type: 'knock', name: 'Ann Reads', kind: 'follow' }, { type: 'knock', name: 'Ann Reads', kind: 'like' }]);
    const back = await attach(tom);
    await settle();
    assert.deepEqual(back.got.filter(m => m.type === 'knocks').flatMap(m => m.list).map(k => k.kind), ['follow', 'unfollow', 'like']);
  } finally {
    process.stderr.write = write;
    process.stdout.write = out;
    for (const ws of sockets) try { ws.close(); } catch {}
    if (relay) await relay.stop();
  }
});
