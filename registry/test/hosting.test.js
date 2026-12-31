// Two relays run by two people: a site moves from one to the other, brings a domain of its own, and nothing signed for one
// relay is worth anything at the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import WebSocket from 'ws';
import { unstable_dev } from 'wrangler';
import { hostOk } from '../src/host.js';

const hex = b => Buffer.from(b).toString('hex');
// Below the range the system hands out by itself, so no other test takes the port before the relay listens on it.
const freePort = () => new Promise(ok => { const port = 20000 + Math.floor(Math.random() * 12000), s = createServer(); s.once('error', () => ok(freePort())).listen(port, '127.0.0.1', () => s.close(() => ok(port))); });
const cwd = new URL('..', import.meta.url).pathname;
const A = 'pocketweb.party', B = 'other.example';

test('only public domain names are hosts', () => {
  for (const good of ['other.example', 'web.other.example', 'xn--bcher-kva.example', 'x.workers.dev']) assert.ok(hostOk(good), good);
  for (const bad of ['', 'localhost', 'router.local', 'a.internal', '10.0.0.1', '1.2.3.4', 'other.example:8080', 'Other.example', 'a..b', '-a.example', 'a/b.example', 'a@b.example', 'x.lan', 'a.example/']) assert.ok(!hostOk(bad), bad);
});

test('a site moves between relays and brings its own domain', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pocketweb-hosting-')), relays = {}, ports = { [A]: await freePort(), [B]: await freePort() }, sockets = [];
  // The world outside: DNS over HTTPS and Cloudflare's certificates.
  const txt = {}, certs = new Map(), asked = [];
  const world = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); let body = '';
    req.on('data', d => { body += d; }).on('end', () => {
      asked.push(req.method + ' ' + u.pathname);
      if (u.pathname === '/dns') return res.end(JSON.stringify({ Answer: (txt[u.searchParams.get('name')] || []).map(data => ({ type: 16, data: '"' + data + '"' })) }));
      if (req.headers.authorization !== 'Bearer secret') { res.writeHead(403); return res.end('{}'); }
      if (req.method === 'POST') { const { hostname } = JSON.parse(body); certs.set(hostname, 'c' + certs.size); }
      if (req.method === 'DELETE') for (const [k, v] of certs) if (u.pathname.endsWith('/' + v)) certs.delete(k);
      res.end(JSON.stringify({ result: [...certs].filter(([h]) => h === u.searchParams.get('hostname')).map(([hostname, id]) => ({ hostname, id })) }));
    });
  });
  await new Promise(ok => world.listen(0, '127.0.0.1', ok));
  const out = 'http://127.0.0.1:' + world.address().port;
  const start = async (host, n, vars) => {
    const persist = join(dir, 'r' + n), config = join(dir, 'wrangler' + n + '.toml');
    writeFileSync(config, `name = "relay${n}"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
HOST_FROM = "x-test-host"
RELAY_HOST = "${host}"
DOH_URL = "${out}/dns"
PEERS = '${JSON.stringify(Object.fromEntries(Object.entries(ports).map(([h, p]) => [h, 'http://127.0.0.1:' + p])))}'
${vars}
[[d1_databases]]
binding = "DB"
database_name = "relay${n}"
database_id = "00000000-0000-4000-8000-00000000002${n}"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
    const made = spawnSync(join('node_modules', '.bin', 'wrangler'), ['d1', 'execute', 'relay' + n, '--local', '--persist-to', persist, '--config', config, '--file', 'schema.sql'], { cwd, encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    relays[host] = await unstable_dev(join(cwd, 'src/index.js'), { config, persistTo: persist, local: true, ip: '127.0.0.1', port: ports[host], inspectorPort: 0, logLevel: 'error', experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false } });
  };
  try {
    await start(A, 1, '');
    await start(B, 2, `OWN_DOMAINS = "on"\nRELAY_IPS = "192.0.2.7"\nRELAY_OPERATOR = "Ada & friends"\nRELAY_CONTACT = "ada@other.example"\nCF_API = "${out}/cf"\nCF_ZONE_ID = "z"\nCF_API_TOKEN = "secret"`);
    const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']), raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const pub = hex(raw), id = hex(await crypto.subtle.digest('SHA-256', raw)), now = Math.floor(Date.now() / 1000);
    const signed = async (head, body) => ({ ...body, public_key: pub, signature: hex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(head))) });
    const at = (relay, path, init = {}, host = relay) => relays[relay].fetch(path, { redirect: 'manual', ...init, headers: { 'x-test-host': host, ...init.headers } });
    const post = async (relay, path, body) => { const r = await at(relay, path, { method: 'POST', body: JSON.stringify(body) }); return [r.status, await r.json()]; };
    let sequence = 0;
    const record = async host => { const r = { sequence: ++sequence, issued: now, expires: now + 3600, direct: `https://${host}/s/${id}/`, onion: '' }; return signed(`pocketweb-registry-v1\n${pub}\n${r.sequence}\n${r.issued}\n${r.expires}\n${r.direct}\n\n`, r); };
    const attach = (relay, rec) => new Promise((ok, fail) => {
      const ws = new WebSocket(`ws://127.0.0.1:${ports[relay]}/v1/attach?id=${id}`, { headers: { 'X-Pocket-Record': JSON.stringify(rec), 'x-test-host': relay } });
      sockets.push(ws);
      ws.on('open', () => ok(ws)).on('error', fail).on('message', d => { const m = JSON.parse(d); if (m.type === 'get') ws.send(JSON.stringify({ type: 'file', id: m.id, status: 200, mime: 'text/html', body: Buffer.from('<html><head></head><body><a href="/pages/a.html">hello from the phone</a></body></html>').toString('base64') })); });
    });
    const name = (host, n, t = now) => signed((host === A ? 'pocketweb-name-v1\n' : `pocketweb-name-v2\n${host}\n`) + `${pub}\n${n}\n${t}\n`, { name: n, issued: t });
    const move = (from, to, n = '') => signed(`pocketweb-move-v1\n${pub}\n${from}\n${to}\n${n}\n${now}\n`, { host: from, to, name: n, issued: now });
    const domain = (host, d) => signed(`pocketweb-domain-v2\n${host}\n${pub}\n${d}\n${now}\n`, { domain: d, issued: now });

    // What each says about itself.
    const about = await (await at(B, '/.well-known/pocketweb')).json();
    assert.deepEqual([about.pocketweb, about.host, about.names, about.domains, about.points, about.push, about.operator], [1, B, true, true, ['192.0.2.7'], false, 'Ada & friends']);
    const front = await (await at(B, '/')).text(), rules = await (await at(B, '/terms')).text();
    assert.ok(front.includes(B) && front.includes('Ada &amp; friends') && !front.includes('waitlist') && !front.includes('id="list"'));
    assert.ok(rules.includes('Ada &amp; friends') && rules.includes('mailto:ada@other.example') && !rules.includes('Bretten'), 'the makers’ legal notice is not another operator’s');
    assert.equal((await at(B, '/waitlist', { method: 'POST', body: 'email=a@b.example' })).status, 404);
    assert.ok((await (await at(A, '/terms')).text()).includes('Bretten'));

    // At home on the first relay.
    assert.equal((await post(A, '/v1/register', await record(A)))[0], 201);
    await attach(A, await record(A));
    assert.equal((await post(A, '/v1/name', await name(A, 'maya')))[0], 200);
    assert.equal((await at(A, `/s/${id}/`)).status, 200);
    // A record or a name claim made for one relay is refused by the other, in both directions.
    assert.equal((await post(B, '/v1/register', await record(A)))[0], 422);
    await assert.rejects(attach(B, await record(A)));
    assert.equal((await post(B, '/v1/name', await name(A, 'maya')))[0], 422);
    assert.equal((await post(A, '/v1/name', await name(B, 'stolen')))[0], 422);
    // A record with a plain address of its own names no relay: it may be listed, but it opens no socket.
    const loose = await signed(`pocketweb-registry-v1\n${pub}\n99\n${now}\n${now + 3600}\nhttps://maya.example/\n\n`, { sequence: 99, issued: now, expires: now + 3600, direct: 'https://maya.example/', onion: '' });
    await assert.rejects(attach(B, loose));

    // No move before the site is there: old links must never lead nowhere.
    assert.equal((await post(A, '/v1/move', await move(A, B)))[0], 409);
    assert.equal((await post(A, '/v1/move', await move(A, 'nobody.invalid')))[0], 502);
    assert.equal((await at(A, `/s/${id}/`)).status, 200);

    // On both relays for a moment, then the old one sends everybody on.
    assert.equal((await post(B, '/v1/register', await record(B)))[0], 201);
    await attach(B, await record(B));
    assert.equal((await post(B, '/v1/name', await name(B, 'maya')))[0], 200);
    const page = await (await at(B, '/', {}, 'maya.' + B)).text();
    assert.ok(page.includes('hello from the phone') && page.includes(`https://${B}/report?site=${id}`) && !page.includes(A), 'nothing on the page leads to the first relay');
    assert.equal((await post(A, '/v1/move', { ...await move(A, B, 'maya'), name: 'eve' }))[0], 422, 'a changed note is no note');
    assert.equal((await post(A, '/v1/move', await move(A, B, 'other-name')))[0], 409, 'not a name the site has there');
    assert.deepEqual(await post(A, '/v1/move', await move(A, B, 'maya')), [200, { ok: true, to: 'https://maya.other.example/' }]);
    const to = async (path, host = A, init = {}) => { const r = await at(A, path, init, host); return [r.status, r.headers.get('location')]; };
    assert.deepEqual(await to(`/s/${id}/pages/a.html?x=1`), [301, 'https://maya.other.example/pages/a.html?x=1']);
    assert.deepEqual(await to('/', 'maya.' + A), [301, 'https://maya.other.example/']);
    assert.deepEqual(await to(`/s/${id}/callback`, A, { method: 'POST', body: 'name=x', headers: { 'content-type': 'application/x-www-form-urlencoded' } }), [307, 'https://maya.other.example/callback']);
    assert.deepEqual(await to(`/follow?site=${id}`), [302, `https://${B}/follow?site=${id}`]);
    // Followers get the signed note itself.
    const { moved } = await (await at(A, '/v1/versions?ids=' + id)).json();
    const note = moved[id];
    assert.ok(await crypto.subtle.verify('Ed25519', pair.publicKey, Buffer.from(note.signature, 'hex'), new TextEncoder().encode(`pocketweb-move-v1\n${note.public_key}\n${note.host}\n${note.to}\n${note.name}\n${note.issued}\n`)));
    assert.equal((await (await at(A, '/v1/name/maya')).json()).moved.to, B);
    assert.equal((await (await at(A, '/v1/name?id=' + id)).json()).moved.to, B);

    // A domain of its own: only with the TXT record, and only at a relay that takes domains.
    assert.equal((await at(B, '/', {}, 'maya-garden.example')).status, 200, 'an unknown domain is the relay itself');
    assert.equal((await at(B, '/v1/host-ok?domain=maya-garden.example')).status, 404);
    assert.equal((await post(B, '/v1/domain', await domain(B, 'maya-garden.example')))[0], 409);
    assert.equal(certs.size, 0);
    txt['_pocketweb.maya-garden.example'] = ['v=something', 'pocketweb-site=' + id];
    assert.deepEqual(await post(B, '/v1/domain', await domain(B, 'maya-garden.example')), [200, { ok: true, domain: 'maya-garden.example' }]);
    assert.ok(certs.has('maya-garden.example'));
    assert.equal((await at(B, '/v1/host-ok?domain=maya-garden.example')).status, 200);
    assert.equal((await at(B, '/v1/host-ok?domain=maya.' + B)).status, 200);
    assert.equal((await at(B, '/v1/host-ok?domain=nobody.' + B)).status, 404);
    const own = await (await at(B, '/', {}, 'maya-garden.example')).text();
    assert.ok(own.includes('hello from the phone') && own.includes('content="https://maya-garden.example/"') && own.includes('href="/pages/a.html"'));
    assert.equal((await (await at(B, '/.well-known/pocketweb', {}, 'maya-garden.example')).json()).site.id, id);
    for (const bad of [B, 'maya.' + B, 'router.local', '10.0.0.1']) assert.equal((await post(B, '/v1/domain', await domain(B, bad)))[0], 422, bad);
    assert.equal((await post(A, '/v1/domain', await signed(`pocketweb-domain-v1\n${pub}\nx.example\n${now}\n`, { domain: 'x.example', issued: now })))[0], 404);
    assert.deepEqual(await post(B, '/v1/domain', await domain(B, '')), [200, { ok: true, domain: '' }]);
    assert.equal(certs.size, 0);

    // And back again: the first relay forgets the note, then the second one sends people on.
    assert.equal((await post(B, '/v1/move', await move(B, A, 'maya')))[0], 409, 'not in a circle');
    assert.equal((await post(A, '/v1/move', await move(A, '')))[0], 200);
    assert.equal((await post(B, '/v1/move', await move(B, A, 'maya')))[0], 200);
    assert.equal((await at(A, '/', {}, 'maya.' + A)).status, 200);
    assert.equal((await at(B, `/s/${id}/`)).headers.get('location'), 'https://maya.pocketweb.party/');
  } finally {
    for (const ws of sockets) ws.terminate();
    await Promise.all(Object.values(relays).map(r => r.stop()));
    world.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
