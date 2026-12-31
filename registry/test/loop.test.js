import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { canonical, broughtCanonical, guestCanonical, knockCanonical, sendPush } from '../src/index.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hex = bytes => Buffer.from(bytes).toString('hex');

test('a push carries only the data it is given', async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----\n';
  const account = JSON.stringify({ project_id: 'p', client_email: 'a@p.iam.gserviceaccount.com', private_key: pem });
  let sent = null;
  const status = await sendPush(account, 'tok', async (url, init) => { if (url.includes('oauth2')) return Response.json({ access_token: 'x' }); sent = JSON.parse(init.body); return new Response('{}', { status: 200 }); }, { type: 'callback', kind: 'Reserve a table' });
  assert.equal(status, 200);
  assert.deepEqual(sent.message.data, { type: 'callback', kind: 'Reserve a table' });
});

// The loop between sites: the bar a site's visitors see shrinks once its owner brought a friend; a phone that is away hears of
// signed knocks, notes, requests and new friends by push; a note to a site whose guestbook is off is refused; followers ask for versions.
test('quiet bar after a friend, pushes while away, guestbook off, versions', async () => {
  const persist = mkdtempSync(join(tmpdir(), 'pocketweb-loop-'));
  const config = join(persist, 'wrangler.toml');
  writeFileSync(config, `
name = "pocketweb-registry"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
HOST_FROM = "x-test-host"
PUSH_ECHO = "1"
STATS_EVERY = "2"
FCM_SERVICE_ACCOUNT = '{"project_id":"t","client_email":"t@t.invalid","private_key":"none"}'
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000007"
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
      ws.addEventListener('message', event => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'get') ws.send(JSON.stringify({ type: 'file', id: msg.id, status: 200, mime: 'text/html; charset=utf-8', body: Buffer.from('<!doctype html><html><head><title>A</title></head><body><h1>Hi</h1></body></html>').toString('base64') }));
      });
      await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('socket')), { once: true }); });
      ws.send(JSON.stringify({ type: 'push', token: 'token-' + k.id.slice(0, 6) }));
      ws.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', ...status }));
      await settle();
      return ws;
    };
    const page = async k => (await relay.fetch('/s/' + k.id + '/', { headers: { accept: 'text/html' } })).text();
    const credit = async (k, by) => {
      const c = { public_key: k.pub, by: by.id, issued: now, signature: '' };
      c.signature = await sign(k, broughtCanonical(c));
      return relay.fetch('/v1/brought', { method: 'POST', body: JSON.stringify(c) });
    };
    const note = async (k, to, text) => {
      const c = { public_key: k.pub, site: to.id, issued: now, name: 'Friend ' + k.id.slice(0, 4), text, signature: '' };
      c.signature = await sign(k, guestCanonical(c));
      return relay.fetch('/v1/guest', { method: 'POST', body: JSON.stringify(c) });
    };
    const knock = async (k, to, name) => {
      const c = { public_key: k.pub, site: to.id, issued: now, name, signature: '' };
      c.signature = await sign(k, knockCanonical(c));
      return relay.fetch('/v1/knock', { method: 'POST', body: JSON.stringify(c) });
    };
    const owner = await fresh(), lia = await fresh(), sol = await fresh();
    const phone = await attach(owner, { site: 5, guestbook: false });
    // Counts reach a phone that is here at most every STATS_EVERY seconds, and what came within that time follows when it is
    // over: the phone never keeps "1 visitor today" while more came after it.
    const counts = [];
    phone.addEventListener('message', event => { const m = JSON.parse(event.data); if (m.type === 'stats') counts.push(m.stats); });
    for (const agent of ['a', 'b', 'c']) await relay.fetch('/s/' + owner.id + '/?' + agent, { headers: { accept: 'text/html', 'user-agent': 'Browser ' + agent } });
    await settle(3500);
    assert.equal(Object.values(counts.at(-1).days)[0].visitors, 3);
    // Before any friend: the bar with its button.
    const before = await page(owner);
    assert.equal(before.split('id="pw-bar"').length, 2);
    assert.doesNotMatch(before, /data-quiet/);
    // Followers ask for versions; this costs the site nothing and answers 0 for a site whose phone never said.
    const versions = await (await relay.fetch('/v1/versions?ids=' + owner.id + ',' + lia.id + ',nonsense')).json();
    assert.deepEqual(versions, { versions: { [owner.id]: 5, [lia.id]: 0 } });
    // A guestbook that is off takes no note, and says so.
    const refused = await note(lia, owner, 'Hello');
    assert.equal(refused.status, 409);
    assert.match((await refused.json()).error, /guestbook is turned off/);
    // A friend: the bar is one quiet line from the next visit on, still one bar, with the report link.
    assert.equal((await credit(lia, owner)).status, 200);
    await settle();
    const after = await page(owner);
    assert.equal(after.split('id="pw-bar"').length, 2);
    assert.match(after, /<div id="pw-bar" data-quiet role="region" aria-label="About this website" lang="en"/);
    assert.match(after, new RegExp('href="https://pocketweb\\.party/\\?from=' + owner.id + '"[^>]*>Make your own website</a>'));
    assert.match(after, new RegExp('href="https://pocketweb\\.party/report\\?site=' + owner.id + '"[^>]*>Report abuse</a>'));
    assert.doesNotMatch(after, /border-radius:999px/);
    // Nothing was pushed while the phone was here.
    assert.equal(pushes.length, 0);
    // The guestbook is on again, then the phone goes away.
    phone.send(JSON.stringify({ type: 'status', line: '', open: false, hours: '', site: 6, guestbook: true }));
    await settle();
    phone.close();
    await settle();
    const token = 'token-' + owner.id.slice(0, 6), of = type => pushes.filter(p => p.token === token && p.data.type === type).map(p => p.data);
    // A visitor's knock, then a signed one: both are pushed, the second with its name.
    assert.equal((await relay.fetch('/s/' + owner.id + '/knock', { method: 'POST', redirect: 'manual' })).status, 303);
    assert.equal((await knock(sol, owner, 'Sol Draws')).status, 200);
    // A note, a request and a new friend while away. Only who or what kind goes through the push service.
    assert.equal((await note(lia, owner, 'Lovely tables')).status, 200);
    const form = new URLSearchParams({ name: 'Rita', contact: 'rita@example.com', message: 'Table for four?', kind: 'Reserve a table' }).toString();
    assert.equal((await relay.fetch('/s/' + owner.id + '/callback', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form })).status, 200);
    assert.equal((await credit(sol, owner)).status, 200);
    await settle(500);
    assert.deepEqual(of('knock'), [{ type: 'knock' }, { type: 'knock', name: 'Sol Draws' }]);
    assert.deepEqual(of('guest'), [{ type: 'guest', name: 'Friend ' + lia.id.slice(0, 4) }]);
    assert.deepEqual(of('callback'), [{ type: 'callback', kind: 'Reserve a table' }]);
    assert.deepEqual(of('brought'), [{ type: 'brought', site: sol.id, n: '2' }]);
    assert.ok(!JSON.stringify(pushes).includes('Lovely tables') && !JSON.stringify(pushes).includes('Rita'));
    // A second request within a minute is not pushed again; it waits with the first for the phone.
    assert.equal((await relay.fetch('/s/' + owner.id + '/callback', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form })).status, 200);
    await settle();
    assert.equal(of('callback').length, 1);
  } finally {
    process.stderr.write = write;
    process.stdout.write = out;
    for (const ws of sockets) try { ws.close(); } catch {}
    await relay.stop();
  }
});
