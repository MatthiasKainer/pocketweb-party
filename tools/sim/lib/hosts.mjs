// Hosts.kt and HostMove.kt: where this site is hosted, where other sites are, and moving from one host to another.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hostOk } from '../../../registry/src/host.js';
import { isHex, num, parse, str } from './util.mjs';

export const PARTY = 'pocketweb.party', ARRIVING = 'host-arriving.json';
export const ok = hostOk, NAME = /^[a-z0-9-]{3,32}$/;
const readJ = (root, name) => { try { return JSON.parse(readFileSync(join(root, name), 'utf8')) || {}; } catch { return {}; } };
export const typed = raw => { const h = str(raw).trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0].replace(/\.+$/, '').replace(/^www\./, ''); return ok(h) ? h : ''; };
export const base = (host, id) => `https://${host}/s/${id}/`;
export const linkHost = link => { const h = str(link).replace(/^https:\/\//, '').split('/')[0]; return ok(h) ? h : PARTY; };
export function linkAt(host, link) {
  const long = 'https://' + host + '/s/', end = '.' + host + '/';
  return ok(host) && (link.startsWith(long) ? /^[0-9a-f]{64}\/$/.test(link.slice(long.length)) : link.startsWith('https://') && link.endsWith(end) && NAME.test(link.slice(8, -end.length)));
}
export const mine = root => readJ(root, 'host.json');
export const here = root => { const h = mine(root).host; return ok(h) ? h : PARTY; };
export const change = (root, body) => { const all = mine(root); body(all); writeFileSync(join(root, 'host.json'), JSON.stringify(all)); };
export const list = (all, key) => (all[key] || []).filter(ok);
export function settle(root, to, info, told) {
  change(root, all => {
    const from = ok(all.host) ? all.host : PARTY, before = [...new Set([from, ...list(all, 'before')])].filter(h => h !== to).slice(0, 5);
    Object.assign(all, { host: to, names: info.names !== false, push: !!info.push, before, pending: told ? before.filter(h => h !== from) : before, domain_live: false });
  });
}
const follows = (root, id) => { const f = readJ(root, 'following.json'); return Array.isArray(f) && f.some(s => s.id === id); };
export const of = (root, id) => { const h = readJ(root, 'site-hosts.json')[id]; return ok(h) ? h : PARTY; };
/** by: 'site' (the site or the owner), 'host' (handed over with a note), 'link' (anyone). */
export function learn(root, id, host, by) {
  if (!isHex(id, 64) || !ok(host) || (by !== 'site' && follows(root, id))) return;
  const all = readJ(root, 'site-hosts.json');
  if (all[id] === host || (by === 'link' && all[id])) return;
  all[id] = host;
  writeFileSync(join(root, 'site-hosts.json'), JSON.stringify(all));
}
export async function ask(host, id, get) {
  const got = await get(`https://${host}/.well-known/pocketweb` + (id ? '?site=' + id : ''), 16_384);
  const said = got && got[0] === 200 ? parse(got[1].toString('utf8')) : null;
  return said && said.pocketweb === 1 && ok(said.host) ? said : null;
}
/** Hosts.find: [host, id or '', short name or ''], or null when it is no address. */
export async function find(root, raw, get) {
  const text = str(raw).trim().toLowerCase().replace(/^https?:\/\//, '');
  if (isHex(text, 64)) return [of(root, text), text, ''];
  if (NAME.test(text)) return text === 'www' ? null : [here(root), '', text];
  const host = text.split(/[/?#]/)[0];
  if (!ok(host)) return null;
  const long = /^\/s\/([0-9a-f]{64})(?:[/?#].*)?$/.exec(text.slice(host.length));
  if (long) return [host, long[1], ''];
  if (host.endsWith('.' + PARTY)) { const n = host.slice(0, -PARTY.length - 1); return n !== 'www' && NAME.test(n) ? [PARTY, '', n] : null; }
  const said = await ask(host, '', get);
  if (!said) return [host, '', ''];
  const site = said.site || {};
  return [said.host, isHex(site.id, 64) ? site.id : '', NAME.test(str(site.name)) ? site.name : ''];
}

const tell = async (host, to, name, post, sign) => { const note = await sign('move-sign', { host, to, name }); return !note.error && (await post(`https://${host}/v1/move`, note))[0] === 200; };
/** HostMove.go: { why, name, told }. */
export async function move({ root, id, get, post, sign, arrive, leave }, to, name, online) {
  const from = here(root), no = why => ({ why });
  if (!ok(to) || to === from) return no('m.host.none');
  const there = await ask(to, id, get);
  if (!there || there.host !== to) return no('m.host.none');
  if (!online) { settle(root, to, there, true); return { why: '', name: '', told: true }; }
  if (!(await arrive(base(to, id)))) { await leave(); return no('m.host.notConnected'); }
  if (there.site && there.site.moved && !(await tell(to, '', '', post, sign))) { await leave(); return no('m.host.notConnected'); }
  let kept = '';
  if (there.names !== false) {
    if (name) { const claim = await sign('claim-name', { name, host: to }); if (!claim.error && (await post(`https://${to}/v1/name`, claim))[0] === 200) kept = name; }
    if (!kept) kept = str(there.site && there.site.name);
  }
  const domain = str(mine(root).domain);
  let taken = false;
  if (domain && there.domains) { const note = await sign('domain-sign', { host: to, domain }); taken = !note.error && (await post(`https://${to}/v1/domain`, note))[0] === 200; }
  const seen = await get(base(to, id), 2_000_000);
  if (!seen || seen[0] !== 200) { await leave(); return no('m.host.notSeen'); }
  const told = await tell(from, to, kept, post, sign);
  settle(root, to, there, told);
  change(root, all => Object.assign(all, { name: kept, domain_taken: taken }));
  return { why: '', name: kept, told };
}
/** HostMove.retry */
export async function retry(root, now, post, sign) {
  const all = mine(root), waiting = list(all, 'pending');
  if (!waiting.length) return true;
  if (now - num(all.tried) >= 0 && now - num(all.tried) < 1800) return false;
  const at = here(root), left = [];
  for (const h of waiting) if (!(await tell(h, at, str(all.name), post, sign))) left.push(h);
  change(root, x => { if (x.host === at) Object.assign(x, { pending: left, tried: now }); });
  return !left.length;
}
export async function domainLive(root, id, get) {
  const domain = mine(root).domain;
  if (!ok(domain)) return false;
  const said = await ask(domain, '', get);
  if (!said && !(await ask(here(root), '', get))) return !!mine(root).domain_live;
  const live = !!said && said.host === here(root) && !!said.site && said.site.id === id;
  change(root, all => { if (all.domain === domain) all.domain_live = live; });
  return live;
}
