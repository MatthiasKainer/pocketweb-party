import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { canonical, guestCanonical, knockCanonical } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

// Followers who chose to be named reach the owner as a knock marked "follow"; a note carries whether its writer's site takes notes;
// a browser the owner opened their site in from the app is left out of the counts and of "right now".
test('a follow is said with a knock, a note says if its writer takes notes, the owner\'s own views are not counted', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-follow-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
HOST_FROM = "x-test-host"
PUSH_ECHO = "1"
FCM_SERVICE_ACCOUNT = '{"project_id":"t","client_email":"t@t.invalid","private_key":"none"}'
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000017"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const cwd = new URL('..', import.meta.url).pathname;
  assert.equal(spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--file', 'schema.sql'], { cwd, encoding: 'utf8' }).status, 0);
  // The relay writes each push to its error log (PUSH_ECHO); collect them.
  const pushes = [];
  const write = process.stderr.write.bind(process.stderr), out = process.stdout.write.bind(process.stdout);
  const tap = chunk => { for (const m of String(chunk).matchAll(/pocketweb-push (\{.*\})/g)) pushes.push(JSON.parse(m[1])); };
  process.stderr.write = (chunk, ...rest) => { tap(chunk); return write(chunk, ...rest); };
  process.stdout.write = (chunk, ...rest) => { tap(chunk); return out(chunk, ...rest); };
  const relay = await unstable_dev(new URL('../src/index.js', import.meta.url).pathname, {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port: 0, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  const sockets = [];
  const settle = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms));
  try {
    const now = Math.floor(Date.now() / 1000);
    const sign = async (k, text) => hex(await crypto.subtle.sign('Ed25519', k.pair.privateKey, new TextEncoder().encode(text)));
    const fresh = async () => {
      const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      const k = { pair, pub: hex(raw), id: hex(await crypto.subtle.digest('SHA-256', raw)) };
      k.record = { public_key: k.pub, sequence: 1, issued: now, expires: now + 3600, direct: 'https://pocketweb.party/s/' + k.id + '/', onion: '', signature: '' };
      k.record.signature = await sign(k, canonical(k.record));
      assert.equal((await relay.fetch('/v1/register', { method: 'POST', body: JSON.stringify(k.record) })).status, 201);
      return k;
    };
    // A phone that answers every page with one page and says its version, its push token and whether it has a guestbook.
    const attach = async (k, status) => {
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
      ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', ...status }));
      await settle();
      return ws;
    };
    const note = async (k, to, text) => {
      const c = { public_key: k.pub, site: to.id, issued: now, name: 'Friend ' + k.id.slice(0, 4), text, signature: '' };
      c.signature = await sign(k, guestCanonical(c));
      return relay.fetch('/v1/guest', { method: 'POST', body: JSON.stringify(c) });
    };
    const knock = async (k, to, name, kind) => {
      const c = { public_key: k.pub, site: to.id, issued: now, name, signature: '' };
      c.signature = await sign(k, knockCanonical(c));
      if (kind) c.kind = kind;
      return relay.fetch('/v1/knock', { method: 'POST', body: JSON.stringify(c) });
    };
    const owner = await fresh(), lia = await fresh(), sol = await fresh();
    const phone = await attach(owner, { site: 5, guestbook: true });
    await attach(lia, { site: 3, guestbook: false });
    await attach(sol, { site: 4, guestbook: true });
    const knocks = () => phone.got.filter(m => m.type === 'knocks').flatMap(m => m.list);
    // A follow arrives as a knock with its kind; a knock the same day is still allowed, and a second follow is not said again.
    assert.equal((await knock(lia, owner, 'Lia Bakes', 'follow')).status, 200);
    assert.equal((await knock(lia, owner, 'Lia Bakes')).status, 200);
    const again = await knock(lia, owner, 'Lia Bakes', 'follow');
    assert.equal(again.status, 200);
    assert.equal((await again.json()).again, true);
    await settle();
    assert.deepEqual(knocks().map(k => [k.name, k.kind || '']), [['Lia Bakes', 'follow'], ['Lia Bakes', '']]);
    // Any other kind is an ordinary knock.
    assert.equal((await knock(sol, owner, 'Sol Draws', 'party')).status, 200);
    await settle();
    assert.equal(knocks().at(-1).kind, undefined);
    // A note says whether the writer's own site takes notes: Lia's guestbook is off, Sol's is on.
    await note(lia, owner, 'Hello from Lia');
    await note(sol, owner, 'Hello from Sol');
    await settle();
    const notes = phone.got.filter(m => m.type === 'guest');
    assert.deepEqual(notes.map(n => [n.text, n.gb]), [['Hello from Lia', false], ['Hello from Sol', true]]);
    // The owner's own views: ?pw-own remembers the browser and goes back to the page; with the cookie nothing is counted and the
    // phone is told the view is the owner's.
    const mark = await relay.fetch('/s/' + owner.id + '/about.html?pw-own', { redirect: 'manual' });
    assert.equal(mark.status, 303);
    assert.equal(mark.headers.get('location'), '/s/' + owner.id + '/about.html');
    assert.match(mark.headers.get('set-cookie'), new RegExp('^pw_own=1; Path=/s/' + owner.id + '/;'));
    const stats = () => phone.got.filter(m => m.type === 'stats').at(-1).stats;
    await relay.fetch('/s/' + owner.id + '/own.html', { headers: { accept: 'text/html', cookie: 'pw_own=1' } });
    await settle();
    const get = phone.got.filter(m => m.type === 'get').at(-1);
    assert.equal(get.path, '/own.html');
    assert.equal(get.own, true);
    assert.equal(stats().total.visits || 0, 0);
    await relay.fetch('/s/' + owner.id + '/', { headers: { accept: 'text/html', 'user-agent': 'visitor' } });
    await settle();
    assert.equal(phone.got.filter(m => m.type === 'get').at(-1).own, undefined);
    // A follow while the phone is away is pushed with its kind, apart from knocks.
    phone.close();
    await settle();
    assert.equal((await knock(sol, owner, 'Sol Draws', 'follow')).status, 200);
    await settle(500);
    const token = 'token-' + owner.id.slice(0, 6);
    assert.deepEqual(pushes.filter(p => p.token === token).map(p => p.data), [{ type: 'knock', name: 'Sol Draws', kind: 'follow' }]);
  } finally {
    process.stderr.write = write;
    process.stdout.write = out;
    for (const ws of sockets) try { ws.close(); } catch {}
    await relay.stop();
  }
});
