// Following.kt: the sites this owner follows, their cached feeds and thumbnails, all in the phone's root.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FEED_MAX_BYTES, parseFeed } from './feed.mjs';
import { isHex, num, str } from './util.mjs';

import * as Hosts from './hosts.mjs';

export const CAP = 100, EVERY = 1800, ASKED = 300, CHECK = 300, AGAIN = 15;
const baseOf = (root, id) => Hosts.base(Hosts.of(root, id), id);

const file = (root, name) => join(root, name);
const readJ = (root, name, fallback) => { try { return JSON.parse(readFileSync(file(root, name), 'utf8')); } catch { return fallback; } };
const sites = root => readJ(root, 'following.json', []);
const cache = root => readJ(root, 'following-cache.json', {});
const ids = root => sites(root).map(s => s.id);
const named = (root, id) => str((sites(root).find(s => s.id === id) || {}).name);
const sha = t => createHash('sha256').update(t).digest('hex');
const thumbFile = (root, id, url) => join(root, 'following-img', id.slice(0, 16) + '-' + sha(url).slice(0, 16) + '.jpg');

export function view(root) {
  const all = cache(root), listed = [], posts = [];
  for (const id of ids(root)) {
    const c = all[id] || {};
    const title = c.title || named(root, id) || 'A site not read yet';
    listed.push({ id, title, away: !!c.away, seen: num(c.ok), short: named(root, id), host: Hosts.of(root, id) });
    for (const p of c.posts || []) posts.push({ ...p, site: id, site_title: title, away: !!c.away, seen: num(c.ok) });
  }
  posts.sort((a, b) => num(b.at) - num(a.at) || num(b.seen) - num(a.seen));
  const out = posts.slice(0, 60).map((post, i) => {
    const image = post.image, more = Array.isArray(post.images) ? post.images : [];
    const f = i < 20 && image ? thumbFile(root, post.site, image) : null;
    delete post.image; delete post.images;
    const data = p => 'data:image/jpeg;base64,' + readFileSync(p).toString('base64');
    if (f && existsSync(f)) post.photo = data(f);
    // Following.STRIP: the post's next photos that were kept.
    const strip = i < 20 ? more.filter(u => u !== image).slice(0, 3).map(u => thumbFile(root, post.site, u)).filter(p => existsSync(p)).map(data) : [];
    if (strip.length) post.strip = strip;
    return post;
  });
  return { ok: true, sites: listed, posts: out };
}

function mark(root, id, change) {
  const all = cache(root), entry = all[id] || {};
  change(entry);
  all[id] = entry;
  writeFileSync(file(root, 'following-cache.json'), JSON.stringify(all));
}

async function asked(host, ids, get) {
  const got = await get(`https://${host}/v1/versions?ids=` + ids.slice(0, CAP).join(','), 60_000);
  if (!got || got[0] !== 200) return null;
  try { const said = JSON.parse(got[1].toString('utf8')); return said.versions && typeof said.versions === 'object' ? said : null; } catch { return null; }
}
const seen = (said, ids) => Object.fromEntries(ids.filter(id => id in said.versions).map(id => [id, num(said.versions[id])]));
const byHost = (root, list) => list.reduce((m, id) => { const h = Hosts.of(root, id); m.set(h, [...(m.get(h) || []), id]); return m; }, new Map());
/** Following.versions: each site at its own host; one that moved is followed to where its owner signed that it is. */
export async function versions(root, get, signedMove = async () => false) {
  const out = {}, went = [];
  let any = false;
  for (const [host, there] of byHost(root, ids(root))) {
    const said = await asked(host, there, get);
    if (!said) continue;
    any = true;
    Object.assign(out, seen(said, there));
    for (const id of there) if (said.moved && said.moved[id] && await moved(root, id, host, said.moved[id], signedMove)) went.push(id);
  }
  for (const [host, there] of byHost(root, went)) { for (const id of there) delete out[id]; const said = await asked(host, there, get); if (said) Object.assign(out, seen(said, there)); }
  return any || !ids(root).length ? out : null;
}
export async function moved(root, id, host, note, signedMove) {
  const to = str(note.to), issued = num(note.issued);
  if (note.host !== host || !Hosts.ok(to) || to === host || issued <= num((cache(root)[id] || {}).moved) || !(await signedMove(id, note))) return false;
  Hosts.learn(root, id, to, 'site');
  mark(root, id, e => { e.moved = issued; e.v = 0; for (const p of e.posts || []) p.link = str(p.link).replace(Hosts.base(host, id), Hosts.base(to, id)); });
  writeFileSync(file(root, 'following.json'), JSON.stringify(sites(root).map(s => (s.id === id ? { id, ...(note.name ? { name: note.name } : {}) } : s))));
  return true;
}

export async function check(root, now, get, thumb, every = EVERY, signedMove) {
  return refresh(root, now, get, thumb, every, await versions(root, get, signedMove));
}

export async function title(root, id, now, get) {
  if (!isHex(id, 64)) return '';
  const c = cache(root)[id];
  if (c && c.title) return c.title;
  const kept = readJ(root, 'site-titles.json', {})[id];
  if (kept && now - num(kept.at) < 7 * 86400 && (kept.title || now - num(kept.at) < 600)) return str(kept.title);
  const got = await get(baseOf(root, id) + 'feed.xml', FEED_MAX_BYTES);
  const t = got && got[0] === 200 ? str((parseFeed(got[1].toString('utf8'), baseOf(root, id)) || {}).title) : '';
  const all = readJ(root, 'site-titles.json', {});
  all[id] = { title: t, at: now };
  writeFileSync(file(root, 'site-titles.json'), JSON.stringify(all));
  return t;
}

async function read(root, id, now, get, thumb, version = 0) {
  mark(root, id, e => { e.tried = now; });
  const got = await get(baseOf(root, id) + 'feed.xml' + (version > 0 ? '?v=' + version : ''), FEED_MAX_BYTES);
  if (!got) return null;
  if (got[0] === 503) mark(root, id, e => { e.away = true; });
  else if (got[0] === 200) {
    const feed = parseFeed(got[1].toString('utf8'), baseOf(root, id));
    if (!feed) return 0;
    mark(root, id, e => {
      const known = new Map((e.posts || []).map(p => [p.link, num(p.found)]));
      for (const p of feed.posts) p.found = known.has(p.link) ? known.get(p.link) : 'ok' in e ? now : p.at;
      e.title = feed.title; e.posts = feed.posts; e.ok = now; e.away = false;
      if (version > 0) e.v = version;
    });
    const wanted = new Set();
    for (const post of feed.posts.slice(0, 6)) { // Following.PHOTOS
      if (!post.image) continue;
      // The first photo, and a few more of a post with several (Following.STRIP).
      for (const url of [post.image, ...(post.images || []).filter(u => u !== post.image).slice(0, 3)]) {
        const f = thumbFile(root, id, url);
        wanted.add(f.split('/').pop());
        if (existsSync(f)) continue;
        const img = await get(url, 700_000);
        const small = img && img[0] === 200 ? await thumb(img[1]) : null;
        if (!small) continue;
        mkdirSync(join(root, 'following-img'), { recursive: true });
        writeFileSync(f, small);
      }
    }
    try { for (const n of readdirSync(join(root, 'following-img'))) if (n.startsWith(id.slice(0, 16) + '-') && !wanted.has(n)) rmSync(join(root, 'following-img', n)); } catch {}
  }
  return got[0];
}

export async function refresh(root, now, get, thumb, every = EVERY, versions = null) {
  const tried = cache(root);
  const known = id => (versions && num(versions[id]) > 0 ? num(versions[id]) : null);
  const since = id => now - num((tried[id] || {}).tried);
  const due = ids(root).filter(id => (known(id) !== null ? known(id) !== num((tried[id] || {}).v) && since(id) >= AGAIN : since(id) >= every));
  const unchanged = ids(root).filter(id => known(id) !== null && known(id) === num((tried[id] || {}).v)).length;
  let away = 0;
  await Promise.race([Promise.all(due.map(id => read(root, id, now, get, thumb, known(id) || 0).then(s => { if (s === 503) away++; }).catch(() => null))), new Promise(r => setTimeout(r, 25_000))]);
  const out = view(root), after = cache(root);
  const fresh = out.posts.filter(p => num(p.found) === now && due.includes(p.site));
  const next = ids(root).reduce((m, id) => Math.min(m, Math.max(0, every - (now - num((after[id] || {}).tried)))), Infinity);
  return { ...out, checked: due.length, unchanged, away, fresh, next: Number.isFinite(next) ? next : 0 };
}

export async function follow(root, id, now, get, thumb, name = '') {
  if (!isHex(id, 64)) return { error: 'That is not a PocketWeb address.' };
  const here = sites(root);
  if (here.some(s => s.id === id)) return { error: 'You already follow that site.' };
  if (here.length >= CAP) return { error: `You can follow up to ${CAP} sites. Unfollow one first.` };
  here.push(name ? { id, name } : { id });
  writeFileSync(file(root, 'following.json'), JSON.stringify(here));
  let status = null;
  try { status = await read(root, id, now, get, thumb); } catch {}
  if (status !== 200 && status !== 503) {
    unfollow(root, id);
    return { error: status === null ? 'That site could not be reached.' : 'No PocketWeb site with a feed was found there.' };
  }
  return { ...view(root), followed: id };
}

export function unfollow(root, id) {
  writeFileSync(file(root, 'following.json'), JSON.stringify(sites(root).filter(s => s.id !== id)));
  const all = cache(root);
  delete all[id];
  writeFileSync(file(root, 'following-cache.json'), JSON.stringify(all));
  try { for (const n of readdirSync(join(root, 'following-img'))) if (n.startsWith(id.slice(0, 16) + '-')) rmSync(join(root, 'following-img', n)); } catch {}
  return view(root);
}
export { str };
