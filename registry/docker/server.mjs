// The relay outside Cloudflare: the same Worker (src/) in workerd, Cloudflare's open runtime, with everything it keeps in SQLite
// files under /data. A web server in front (compose.yml: Caddy) does https; nothing else may reach this port.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hostOk } from './src/host.js';

const env = process.env, src = new URL('./src/', import.meta.url).pathname;
const fail = text => { console.error(text); process.exit(1); };
const host = String(env.RELAY_HOST || '').trim().toLowerCase();
if (!hostOk(host)) fail('Set RELAY_HOST to the address of your relay, like host.example.');
if (host === 'pocketweb.party') fail('RELAY_HOST is the address of your own relay.');

const modules = [], walk = dir => { for (const f of readdirSync(join(src, dir), { withFileTypes: true })) { const p = join(dir, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) modules.push(p); } };
walk('');
const vars = { RELAY_HOST: host };
for (const k of ['RELAY_OPERATOR', 'RELAY_CONTACT', 'RELAY_RULES', 'RELAY_IPS', 'SHORT_NAMES', 'OWN_DOMAINS', 'IP_SALT']) if (env[k]) vars[k] = env[k];
if (!vars.IP_SALT) fail('Set IP_SALT to any long random text. Addresses are only ever kept scrambled with it.');

const mf = new Miniflare(convertV4MiniflareOptions({
  host: '0.0.0.0', port: Number(env.PORT || 8080), cf: false,
  modules: ['index.js', ...modules.filter(m => m !== 'index.js')].map(p => ({ type: 'ESModule', path: join(src, p) })), modulesRoot: src,
  compatibilityDate: '2026-10-01', bindings: vars,
  d1Databases: { DB: 'relay' }, durableObjects: { PHONE: { className: 'PhoneLink', useSQLite: true } },
  ratelimits: { REGISTER_LIMIT: { namespace_id: '1001', simple: { limit: 60, period: 60 } } },
  resourcePersistencePath: env.DATA_DIR || '/data', telemetry: { enabled: false },
}));
await mf.ready;
// The schema only adds what is missing, so a newer version of the relay brings its new tables along.
const db = await mf.getD1Database('DB');
for (const sql of readFileSync(new URL('./schema.sql', import.meta.url), 'utf8').replace(/^\s*--.*$/gm, '').split(';')) if (sql.trim()) await db.prepare(sql).run();

// What wrangler.toml calls triggers: nightly and hourly clean-up.
const worker = await mf.getWorker();
let last = '';
setInterval(() => {
  const now = new Date(), minute = now.toISOString().slice(0, 16);
  const cron = now.getUTCHours() === 3 && now.getUTCMinutes() === 17 ? '17 3 * * *' : now.getUTCMinutes() === 47 ? '47 * * * *' : '';
  if (!cron || minute === last) return;
  last = minute;
  worker.scheduled({ cron, scheduledTime: now }).catch(e => console.error('clean-up failed:', e.message));
}, 20_000);
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => mf.dispose().finally(() => process.exit(0)));
console.log(`PocketWeb relay for https://${host}/`);
