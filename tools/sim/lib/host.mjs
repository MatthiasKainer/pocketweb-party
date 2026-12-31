// What runs in HostService's own process on Android: LocalPublisher (the Wi-Fi server), DirectoryLink (the phone's
// socket to the relay) and the service wrapper itself. Hosting survives the app screen closing, as on Android.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, openSync, readSync, closeSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import WebSocket from 'ws';
import { Blocked, CallbackInbox, GuestInbox, KnockInbox, Likes, ViewLog } from './inbox.mjs';
import { Followers, Weekly } from './loop.mjs';
import * as Following from './following.mjs';
import * as Hosts from './hosts.mjs';
import { num, parse, sleep, str } from './util.mjs';
import { words } from './words.mjs';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; media-src 'self'; img-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://open.spotify.com";
const mimes = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', mp4: 'video/mp4', json: 'application/json', xml: 'application/xml' };
const mimeOf = rel => mimes[rel.split('.').pop()] || 'application/octet-stream';
const relOk = rel => /^[A-Za-z0-9_./-]{1,125}$/.test(rel) && !rel.split('/').some(p => p === '..' || p.startsWith('.'));
const pageAddress = rel => !rel.split('/').pop().includes('.') || rel.endsWith('.html');

// Served.kt: visitors get live/, the last published copy, never the working copy in site/. Photos stay in site/media and
// only those listed in live/'s signed manifest are served.
function resolveInside(root, rel) {
  if (rel.startsWith('media/')) {
    let files = {};
    try { files = JSON.parse(readFileSync(join(root, 'live/manifest.json'), 'utf8')).payload.files || {}; } catch {}
    if (!Object.prototype.hasOwnProperty.call(files, rel)) return null;
  }
  const base = resolve(root, rel.startsWith('media/') ? 'site' : 'live');
  const file = resolve(base, rel);
  return file.startsWith(base + sep) ? file : null;
}

/** LocalPublisher.kt: the signed site over plain HTTP. Bound to 127.0.0.1 in the simulator (Android binds all interfaces). */
export class LocalPublisher {
  constructor(root, port, onVisit = () => {}) {
    this.root = root; this.port = port; this.onVisit = onVisit;
    this.server = null; this.localUrl = null; this.linkToken = null; this.startedAt = 0;
    this.bytes = 0; this.visitors = new Set();
  }
  async start(token) {
    if (this.server && this.linkToken === (token || null) && this.localUrl) return this.localUrl;
    await this.stop();
    if (!existsSync(join(this.root, 'live', 'manifest.json'))) throw new Error(words('en')('lp.signYourWebsiteBefore'));
    this.server = createServer((req, res) => this.respond(req, res));
    await new Promise((ok, fail) => { this.server.once('error', fail); this.server.listen(this.port, '127.0.0.1', ok); })
      .catch(() => { throw new Error('This phone is already serving on port ' + this.port + '. Wait a moment and publish again.'); });
    this.linkToken = token || null; this.startedAt = Date.now(); this.bytes = 0; this.visitors.clear();
    this.localUrl = 'http://127.0.0.1:' + this.port + '/' + (this.linkToken ? '?k=' + this.linkToken : '');
    return this.localUrl;
  }
  snapshot() {
    const up = !this.startedAt || !this.server ? 0 : Math.floor((Date.now() - this.startedAt) / 1000);
    return { hosting: !!this.server, url: this.localUrl || '', visitors: this.visitors.size, bytes_served: this.bytes, uptime_secs: up };
  }
  async stop() {
    const s = this.server;
    this.server = null; this.localUrl = null; this.linkToken = null; this.startedAt = 0;
    if (s) { s.closeAllConnections?.(); await new Promise(r => s.close(r)); }
  }
  respond(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return req.destroy();
    const u = new URL(req.url, 'http://x');
    if (this.linkToken && u.searchParams.get('k') !== this.linkToken) {
      const body = Buffer.from('This link needs its key.');
      res.writeHead(401, { 'content-type': 'text/plain; charset=utf-8', 'content-length': body.length, connection: 'close' });
      return res.end(body);
    }
    const p = decodeURIComponent(u.pathname);
    const rel = p === '/' || p === '' ? 'index.html' : p.slice(1);
    if (!relOk(rel)) return req.destroy();
    const file = resolveInside(this.root, rel);
    if (!file || !existsSync(file) || !statSync(file).isFile() || statSync(file).size > 100_000_000) {
      const page = pageAddress(rel) ? resolveInside(this.root, '404.html') : null;
      const has = page && existsSync(page) && statSync(page).isFile();
      const body = has ? readFileSync(page) : Buffer.from('Not found');
      res.writeHead(404, { ...(has ? { 'content-type': 'text/html; charset=utf-8' } : {}), 'content-length': body.length, connection: 'close' });
      return res.end(body);
    }
    const size = statSync(file).size;
    let from = 0, to = size - 1, partial = false;
    const m = /^bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (m && size > 0) {
      const start = Number(m[1]), end = m[2] === '' ? size - 1 : Number(m[2]);
      if (start < size && end >= start) { from = start; to = Math.min(end, size - 1); partial = true; }
    }
    const length = Math.max(0, to - from + 1);
    const headers = { 'content-type': mimeOf(rel), 'content-length': length, 'accept-ranges': 'bytes', 'cache-control': 'no-store', connection: 'close', 'x-content-type-options': 'nosniff', 'content-security-policy': CSP };
    if (partial) headers['content-range'] = `bytes ${from}-${to}/${size}`;
    res.writeHead(partial ? 206 : 200, headers);
    if (req.method === 'HEAD' || !length) res.end();
    else { const buf = Buffer.alloc(length); const fd = openSync(file, 'r'); readSync(fd, buf, 0, length, from); closeSync(fd); res.end(buf); }
    this.bytes += length;
    if (rel.endsWith('.html')) this.visitors.add(req.socket.remoteAddress || 'visitor');
    if (req.method === 'GET' && !partial && ViewLog.isPage(p)) {
      const head = readFileSync(file).subarray(0, 4000).toString('utf8'), path = '/' + rel.replace(/index\.html$/, '');
      // Over Wi-Fi every view counts as a reader (LocalPublisher.kt).
      ViewLog.record(this.root, path, ViewLog.titleOf(head));
      if (!existsSync(join(this.root, 'quiet-visits')) && ViewLog.notice(this.root, path, ViewLog.worth(this.root, path))) this.onVisit(Weekly.pageTitle(this.root, path));
    }
  }
}

const age = record => Math.floor(Date.now() / 1000) - num(record.issued);

/** DirectoryLink.kt: lists the phone at the relay and answers visitor reads over one outbound socket. */
export class DirectoryLink {
  constructor(phone, root, initialRecord, { beside = false, onGuest, onVisit, onCallback, onKnock, onBrought, resign }) {
    Object.assign(this, { phone, root, onGuest, onVisit, onCallback, onKnock, onBrought, resign });
    this.host = Hosts.linkHost((parse(initialRecord) || {}).direct); this.status = beside ? Hosts.ARRIVING : 'host-status.json';
    this.recordText = initialRecord; this.stop = false; this.ws = null; this.awaySent = null; this.timer = null;
  }
  start() { this.running = this.loop(); }
  settle() { let known = {}; try { known = JSON.parse(readFileSync(join(this.root, this.status), 'utf8')); } catch {} rmSync(join(this.root, this.status), { force: true }); this.status = 'host-status.json'; this.note(known); }
  async close() {
    this.stop = true;
    clearInterval(this.timer);
    // DirectoryLink.close: taken off the internet, the directory hears it as the last word.
    if (existsSync(join(this.root, 'taken-down'))) try { if (this.ws && this.ws.readyState === WebSocket.OPEN) { this.sendAway(this.ws); await new Promise(r => setTimeout(r, 100)); } } catch {}
    try { this.ws?.terminate(); } catch {}
    this.wake?.();
    await this.running?.catch(() => {});
  }
  note(extra) {
    const file = join(this.root, this.status);
    const cur = existsSync(file) ? parse(readFileSync(file, 'utf8')) || {} : {};
    writeFileSync(file, JSON.stringify({ ...cur, ...extra }));
  }
  async pause(ms) { await new Promise(r => { this.wake = r; setTimeout(r, ms); }); }
  signed(record) {
    return { public_key: record.public_key, sequence: record.sequence, issued: record.issued, expires: record.expires, direct: record.direct, onion: str(record.onion), signature: record.signature };
  }
  async post(record) {
    const res = await this.phone.relayFetch('/v1/register', { host: this.host, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.signed(record)) });
    return res.status;
  }
  async loop() {
    while (!this.stop) {
      try {
        if (age(JSON.parse(this.recordText)) > 300) { const r = await this.resign(); if (r) this.recordText = r; }
        const record = JSON.parse(this.recordText);
        this.note({ public_url: str(record.direct), registry: 'listing' });
        const code = await this.post(record);
        if (code === 201 || code === 200) { this.note({ registry: 'listed' }); await this.serve(record); }
        else if (code === 409) { const r = await this.resign(); if (r) this.recordText = r; }
        else if (code === 422) { this.note({ registry: 'rejected' }); const r = await this.resign(); if (r) this.recordText = r; await this.pause(15_000); }
        else await this.pause(2_000);
      } catch {
        this.note({ registry: 'retrying' });
        await this.pause(2_000);
      }
    }
  }
  serve(record) {
    const id = record.direct.split('/s/')[1].replace(/\/+$/, '');
    return new Promise((done, fail) => {
      const ws = new WebSocket(this.phone.relayUrl('ws', this.host) + '/v1/attach?id=' + id, { headers: { 'X-Pocket-Record': JSON.stringify(this.signed(record)), 'x-test-host': this.host }, perMessageDeflate: false });
      this.ws = ws;
      let pushSent = '', alive = true, opened = false;
      const tick = () => {
        const push = this.host !== Hosts.PARTY ? '' : (() => { try { return readFileSync(join(this.root, 'push-token'), 'utf8'); } catch { return ''; } })();
        if (push !== pushSent) { ws.send(JSON.stringify({ type: 'push', token: push })); pushSent = push; }
        this.sendAway(ws);
        if (age(JSON.parse(this.recordText)) > 3 * 3600) this.resign().then(r => { if (r) { this.recordText = r; this.post(JSON.parse(r)).catch(() => {}); } });
      };
      ws.on('unexpected-response', () => { ws.terminate(); fail(new Error('Directory did not accept the phone')); });
      ws.on('error', e => { if (!opened) fail(e); });
      ws.on('open', () => {
        opened = true;
        this.note({ registry: 'connected', connected_at: Date.now() });
        tick();
        this.timer = setInterval(() => { if (!alive) return ws.terminate(); alive = false; try { ws.ping(); } catch {} tick(); }, 50_000);
      });
      ws.on('pong', () => { alive = true; });
      ws.on('close', () => { clearInterval(this.timer); if (this.ws === ws) this.ws = null; if (!this.stop) this.note({ registry: 'retrying' }); done(); });
      ws.on('message', data => { alive = true; try { tick(); this.message(ws, data.toString('utf8')); } catch {} });
    });
  }
  message(ws, text) {
    const msg = parse(text);
    if (!msg) return;
    const root = this.root;
    if (msg.type === 'stats') {
      let before = null;
      try { before = JSON.parse(readFileSync(join(root, 'stats.json'), 'utf8')); } catch {}
      writeFileSync(join(root, 'stats.json'), JSON.stringify(msg.stats || {}));
      const got = newlyBrought(before, msg.stats || {});
      if (got) { Weekly.note(root, 'brought'); this.onBrought(...got); }
      return;
    }
    if (msg.type === 'knocks') {
      for (const k of (msg.list || []).slice(0, 20)) {
        if (Blocked.has(root, k.from)) continue;
        Hosts.learn(root, k.from, this.host, 'host');
        k.host = this.host;
        // An unfollow only takes a name off the followers, quietly; a second heart on the same post is not news again.
        if (k.kind === 'unfollow') { if (/^[0-9a-f]{64}$/.test(str(k.from))) { Followers.remove(root, k.from); KnockInbox.dropFollow(root, k.from); } continue; }
        if (k.kind === 'like' && !Likes.add(root, k)) continue;
        if (!KnockInbox.add(root, k)) continue;
        if (k.kind === 'follow') { Followers.add(root, k); Weekly.note(root, 'follow'); }
        if (k.kind === 'like') Weekly.note(root, 'like');
        this.onKnock(k);
      }
      return;
    }
    if (msg.type === 'callbacks') { for (const c of (msg.list || []).slice(0, 20)) if (CallbackInbox.add(root, c)) { Weekly.note(root, 'callback'); this.onCallback(c); } return; }
    if (msg.type === 'guest') { Hosts.learn(root, msg.from, this.host, 'host'); msg.host = this.host; if (!Blocked.has(root, msg.from) && GuestInbox.add(root, msg)) { Weekly.note(root, 'guest'); this.onGuest(msg); } return; }
    // A page a visitor read, as the directory counted it (DirectoryLink.viewed).
    if (msg.type === 'read') { this.viewed(str(msg.path), !!msg.first); return; }
    if (msg.type !== 'get') return;
    this.readSite(str(msg.path), 'start' in msg ? num(msg.start) : -1, num(msg.length)).then(answer => {
      answer.type = 'file'; answer.id = str(msg.id);
      try { ws.send(JSON.stringify(answer)); } catch { ws.terminate(); }
    });
  }
  viewed(path, first) {
    const page = (path || '/').slice(0, 125);
    if (!ViewLog.isPage(page)) return;
    const title = Weekly.pageTitle(this.root, page);
    try {
      ViewLog.record(this.root, page, title);
      if (first && !existsSync(join(this.root, 'quiet-visits')) && ViewLog.notice(this.root, page, ViewLog.worth(this.root, page))) this.onVisit(title);
    } catch {}
  }
  async readSite(path, start = -1, length = 0) {
    const b64 = buf => Buffer.from(buf).toString('base64');
    const rel = !path || path === '/' ? 'index.html' : path.replace(/^\//, '');
    if (!relOk(rel)) return { status: 404, mime: 'text/plain; charset=utf-8', body: b64('Not found') };
    const file = resolveInside(this.root, rel);
    const isFile = file && existsSync(file) && statSync(file).isFile();
    if (!isFile) { const page = pageAddress(rel) ? resolveInside(this.root, '404.html') : null; if (page && existsSync(page) && statSync(page).isFile()) return { status: 404, mime: 'text/html; charset=utf-8', body: b64(readFileSync(page)) }; }
    if (start >= 0 && rel.endsWith('.mp4') && isFile) {
      const total = statSync(file).size;
      if (start >= total || length <= 0) return { status: 416, total };
      const slice = Buffer.alloc(Math.min(length, total - start, 524_288));
      const fd = openSync(file, 'r'); readSync(fd, slice, 0, slice.length, start); closeSync(fd);
      return { status: 206, mime: 'video/mp4', body: b64(slice), total };
    }
    const photo = rel.endsWith('.jpg') || rel.endsWith('.jpeg');
    const cap = photo ? 12_000_000 : 1_000_000;
    if (!file || !isFile || statSync(file).size > cap) {
      const message = isFile ? 'This file is too large to relay. It is still on this phone.' : 'Not found';
      return { status: isFile ? 413 : 404, mime: 'text/plain; charset=utf-8', body: b64(message) };
    }
    const bytes = photo ? await this.shrunk(rel, file) : readFileSync(file);
    if (bytes.length > 700_000) return { status: 413, mime: 'text/plain; charset=utf-8', body: b64('This file is too large to relay. It is still on this phone.') };
    const mime = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', mp4: 'video/mp4', json: 'application/json', xml: 'application/rss+xml; charset=utf-8', woff2: 'font/woff2' }[rel.split('.').pop()] || 'application/octet-stream';
    return { status: 200, mime, body: b64(bytes) };
  }
  async shrunk(rel, file) {
    const st = statSync(file), name = rel.replace(/\//g, '_');
    const dir = join(this.root, 'relay-cache'); mkdirSync(dir, { recursive: true });
    const kept = join(dir, `${name}-${Math.trunc(st.mtimeMs)}-${st.size}`);
    if (existsSync(kept)) return readFileSync(kept);
    const raw = readFileSync(file);
    let best = raw;
    if (raw.length > 320_000) {
      for (let q = 72; q >= 40; q -= 12) {
        const out = await this.phone.imaging.jpeg(raw, { maxEdge: 1400, quality: q / 100 });
        if (!out) break;
        best = out;
        if (best.length <= 320_000) break;
      }
    }
    for (const n of readdirSync(dir)) if (n.startsWith(name + '-')) rmSync(join(dir, n));
    writeFileSync(kept, best);
    return best;
  }
  sendAway(ws) {
    let away = '', site = 0;
    try { away = readFileSync(join(this.root, 'away.json'), 'utf8'); } catch {}
    for (const f of ['live/manifest.json', 'live/.plan.json', 'sequence']) try { site = Math.max(site, Math.floor(statSync(join(this.root, f)).mtimeMs)); } catch {}
    const down = existsSync(join(this.root, 'taken-down'));
    const now = site + '\n' + away + '\n' + down;
    if (now === this.awaySent) return;
    const shown = parse(away) || {};
    ws.send(JSON.stringify({ type: 'status', line: str(shown.line), open: shown.open === true, hours: str(shown.hours), site, guestbook: hasGuestbook(this.root), card: siteCard(this.root), ...(down ? { down: true } : {}) }));
    this.awaySent = now;
  }
  awayChanged() { try { if (this.ws && this.ws.readyState === WebSocket.OPEN) this.sendAway(this.ws); } catch {} }
}

/** DirectoryLink.hasGuestbook: whether the plan has a guestbook page (true when it cannot be read). */
export function hasGuestbook(root) {
  try { return (JSON.parse(readFileSync(join(root, 'live/.plan.json'), 'utf8')).pages || []).some(p => p && p.slug === 'guestbook'); } catch { return true; }
}

/** DirectoryLink.card: the site's title and the sign before it, colours, font styles, up to three ways to reach the owner its published pages link with their button words, its form page with the kind of request, the owner's name for it and its date question, and whether it asks a day, and top photo. */
export function siteCard(root) {
  // What visitors get: the served copy (live/), not the pages being edited (DirectoryLink.card).
  const out = {}, read = name => { try { return readFileSync(join(root, name), 'utf8'); } catch { return ''; } };
  const plan = parse(read('live/.plan.json')) || {};
  const title = str(plan.title).trim().slice(0, 60); if (title) out.title = title;
  const own = [...read('live/pages/home.css').matchAll(/body\{([^}]*)\}/g)].map(m => m[1]).join(';');
  const look = (/:root\{([^}]*)\}/.exec(read('live/style.css')) || [])[1] || '';
  const colour = (name, base) => { const o = [...own.matchAll(new RegExp('--pw-' + name + ':(#[0-9a-fA-F]{6})\\b', 'g'))].at(-1) || new RegExp('--' + base + ':(#[0-9a-fA-F]{6})\\b').exec(look); return o ? o[1].toLowerCase() : null; };
  for (const [k, name, base] of [['bg', 'page-background', 'bg'], ['ink', 'page-color', 'ink'], ['accent', 'accent-color', 'accent']]) { const c = colour(name, base); if (c) out[k] = c; }
  const home = read('live/index.html');
  const design = plan.design && typeof plan.design === 'object' ? plan.design : {};
  const homeStyles = ((Array.isArray(plan.pages) ? plan.pages : []).find(p => p && p.slug === 'home') || {}).styles || {};
  const font = key => [homeStyles[key], (design.styles || {})[key]].map(str).find(v => v) || null;
  if (home) { out.head = font('heading.font') || str(design.font) || 'serif'; out.text = font('text.font') || (home.includes('data-layout="terminal"') ? 'mono' : 'sans'); }
  const pages = [['/', home], ...[...new Set([...home.matchAll(/href="\/pages\/([a-z0-9-]+)\.html"/g)].map(m => m[1]))].map(p => ['/pages/' + p + '.html', read('live/pages/' + p + '.html')])];
  const unescape = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const ways = new Map();
  for (const [, html] of pages) for (const m of html.matchAll(/<a [^>]*href="(tel:\+?[0-9]+|https:\/\/wa\.me\/[0-9]+|mailto:[^"]+)"[^>]*>(.*?)<\/a>/g)) { const w = m[1].replace(/&amp;/g, '&'); if (!ways.has(w)) ways.set(w, unescape(m[2].replace(/<[^>]*>/g, '')).trim().slice(0, 60)); }
  const contact = [...ways].slice(0, 3).map(([w, label]) => ({ ...(w.startsWith('tel:') ? { kind: 'call', to: w.slice(4) } : w.startsWith('mailto:') ? { kind: 'email', to: w.slice(7) } : { kind: 'whatsapp', to: w.slice('https://wa.me/'.length) }), ...(label ? { label } : {}) }));
  if (contact.length) out.contact = contact;
  const form = pages.find(([, html]) => html.includes('action="/callback"'));
  if (form) {
    out.form = form[0];
    const fields = form[1].split('action="/callback"')[1].split('</form>')[0];
    const kind = /name="kind" value="([^"]+)"/.exec(fields); if (kind) out.ask = unescape(kind[1]);
    if (fields.includes('name="date"')) out.date = true;
    // The owner's name for the request and words for its date question: the plan's row of that page's first request form (DirectoryLink.card).
    const slug = form[0] === '/' ? 'home' : form[0].replace(/^\/pages\//, '').replace(/\.html$/, '');
    const page = (Array.isArray(plan.pages) ? plan.pages : []).find(p => p && p.slug === slug);
    const row = (((page && Array.isArray(page.sections) ? page.sections : []).find(x => x && x.kind === 'callback') || {}).rows || [])[0];
    if (Array.isArray(row) && str(row[0]) === str(out.ask)) {
      const name = str(row[1]).trim().slice(0, 40); if (name) out.ask_name = name;
      const date = row[0] === 'Reserve a table' ? '' : str(row[2]).trim().slice(0, 40); if (date) out.ask_date = date;
    }
  }
  // The sign before the name as the pages show it: the owner's, none when removed, else the engine's default.
  if (out.title) { const mark = plan.mark == null ? '✳' : str(plan.mark).trim(); if (mark && [...mark].length <= 12) out.mark = mark; }
  if (/^media\/[A-Za-z0-9-]+\.jpg$/.test(str(plan.cover)) && str(plan.cover).length <= 80) out.cover = plan.cover;
  // The site's language (plan.lang, "de" of "de-AT"), so the relay's pages that stand in for it speak it. None: English.
  const lang = str(plan.lang).split('-')[0].toLowerCase(); if (/^[a-z]{2,3}$/.test(lang)) out.lang = lang;
  return out;
}

/** DirectoryLink.newlyBrought: a site credited this one since the last count, as [its address, its short name or '', first friend], or null. */
export function newlyBrought(before, after) {
  const was = before && before.budget, now = after && after.budget;
  if (!was || !now || num(now.brought) <= num(was.brought)) return null;
  const known = new Set((was.sites || []).map(s => s && s.id));
  const site = (now.sites || []).find(s => s && !known.has(s.id));
  const m = site && /^https:\/\/([a-z0-9-]{3,32})\.[a-z0-9.-]+\/$/.exec(str(site.link));
  return [site ? str(site.id) : '', m ? m[1] : '', num(was.brought) === 0];
}

/** HostService.kt: one per phone. Started by intents, independent of the app screen. */
export class HostService {
  constructor(phone) { this.phone = phone; this.publisher = null; this.directory = null; this.servedRoot = null; this.servedToken = null; this.running = false; }
  async onStartCommand(intent) {
    const phone = this.phone;
    if (intent.away) {
      if (this.directory) this.directory.awayChanged(); else if (!this.publisher) await this.stopSelf();
      return;
    }
    // Moving to another host: connect there too, or let go of it again.
    if (intent.move) {
      await this.arriving?.close(); this.arriving = null;
      const root = this.servedRoot;
      if (root) rmSync(join(root, Hosts.ARRIVING), { force: true });
      if (root && intent.move === 'arrive' && intent.record) { this.arriving = this.connect(root, intent.record, true); this.arriving.start(); }
      if (!this.publisher) await this.stopSelf();
      return;
    }
    this.running = true;
    phone.postNotification({ id: 7, channel: 'pocketweb-host', title: phone.w('n.hosting.title'), text: phone.w('n.hosting.text'), ongoing: true, kind: 'hosting' });
    phone.log('service', 'HostService started (wake lock held)');
    const saved = phone.readResume();
    const root = intent.root || (saved && saved.root) || '';
    if (!root) return;
    // HostService.kt: a site taken off the internet keeps its served copy, but nothing serves it until it is put back online.
    if (existsSync(join(root, 'taken-down'))) return this.stopSelf();
    const token = intent.token || (saved && saved.token) || '';
    const given = intent.record || (saved && saved.record) || '', record = given && await this.hereNow(root, given);
    try {
      const current = this.publisher;
      const same = current && this.servedRoot === root && this.servedToken === token && current.localUrl;
      let active = current;
      if (!same) {
        await this.directory?.close(); this.directory = null;
        await current?.stop(); this.publisher = null;
        // HostService: edits are never signed or served from here; a site published before live/ existed gets it now.
        await phone.engine.json(root, 'served', {});
        active = new LocalPublisher(root, phone.ports.wifi, title => phone.visitNotice(title));
        await active.start(token || null);
        this.publisher = active; this.servedRoot = root; this.servedToken = token;
      }
      const snap = { ...active.snapshot(), url: active.localUrl };
      if (record) snap.public_url = str(parse(record).direct);
      writeFileSync(join(root, 'host-status.json'), JSON.stringify(snap));
      if (!this.reader) this.readFollowing(root);
      const at = record && Hosts.linkHost(parse(record).direct);
      if (this.directory && at && this.directory.host !== at) { await this.directory.close(); this.directory = null; }
      if (!this.directory && at && this.arriving?.host === at) { this.directory = this.arriving; this.arriving = null; this.directory.settle(); }
      if (record && !this.directory) { this.directory = this.connect(root, record); this.directory.start(); }
      else this.directory?.awayChanged();
    } catch (e) {
      if (!this.publisher || !this.publisher.localUrl) {
        mkdirSync(root, { recursive: true });
        writeFileSync(join(root, 'host-status.json'), JSON.stringify({ hosting: false, error: e.message || 'Could not host' }));
      }
    }
  }
  /** The record as it is, or a new one when the site moved to another host since it was made. */
  async hereNow(root, record) {
    const direct = str((parse(record) || {}).direct), here = Hosts.here(root);
    if (Hosts.linkHost(direct) === here) return record;
    const fresh = await this.phone.engine.json(root, 'advertise', { direct: Hosts.base(here, direct.split('/s/')[1].replace(/\/$/, '')), onion: '' });
    return fresh.error ? record : JSON.stringify(fresh);
  }
  connect(root, record, beside = false) {
    const phone = this.phone, direct = parse(record).direct;
    return new DirectoryLink(phone, root, record, { beside,
        onGuest: m => phone.guestNotice(m), onVisit: t => phone.visitNotice(t), onCallback: m => phone.callbackNotice(m),
        onKnock: m => { phone.knockedNotice(m); if (m.kind === 'like') phone.engine.json(root, 'hearts', {}).then(() => this.directory?.awayChanged()).catch(() => {}); }, onBrought: (id, short, first) => phone.broughtNotice(id, short, first),
        resign: async () => { const fresh = await phone.engine.json(root, 'advertise', { direct, onion: '' }); return fresh.error ? null : JSON.stringify(fresh); },
      });
  }
  /** While this phone serves, it asks every five minutes which followed sites changed and reads those (others every half hour; first after a minute); a new post is a notification. `readNow` runs one check at once. */
  readFollowing(root) {
    const once = async () => {
      const read = await Following.check(root, Math.floor(Date.now() / 1000), (u, c) => this.phone.getUrl(u, c), this.phone.thumbJpeg, undefined, this.phone.signedMove);
      await Hosts.retry(root, Math.floor(Date.now() / 1000), this.phone.postUrl, (a, x) => this.phone.engine.json(root, a, x));
      for (const p of read.fresh.slice(0, 5)) this.phone.postedNotice(p.site_title, p.title || p.text);
      // HostService.readFollowing: once a week, what happened, unless the quiet switch for visits is on.
      let stats = null; try { stats = JSON.parse(readFileSync(join(root, 'stats.json'), 'utf8')); } catch {}
      const titles = {};
      for (const k of ['sent', 'came']) for (const d of Object.values((stats && stats.days) || {})) for (const id of Object.keys((d && d[k]) || {})) titles[id] = titles[id] ?? await Following.title(root, id, Math.floor(Date.now() / 1000), (u, c) => this.phone.getUrl(u, c));
      const w = this.phone.w, week = Weekly.due(root, stats, Math.floor(Date.now() / 1000), p => Weekly.pageTitle(root, p, w), id => titles[id] || '', w);
      if (week && !existsSync(join(root, 'quiet-visits'))) this.phone.weekNotice(week);
      // In the evening of a day with visitors, one line. No clock in the simulator: POCKETWEB_SIM_HOUR sets the local hour.
      const at = new Date(), hour = process.env.POCKETWEB_SIM_HOUR ? Number(process.env.POCKETWEB_SIM_HOUR) : at.getHours();
      const local = at.getFullYear() + '-' + String(at.getMonth() + 1).padStart(2, '0') + '-' + String(at.getDate()).padStart(2, '0');
      for (const id of Object.keys((stats && stats.days && stats.days[local] && stats.days[local].sent) || {})) titles[id] = titles[id] ?? await Following.title(root, id, Math.floor(Date.now() / 1000), (u, c) => this.phone.getUrl(u, c));
      const today = existsSync(join(root, 'quiet-visits')) ? null : Weekly.evening(root, stats, local, hour, p => Weekly.pageTitle(root, p, w), p => ViewLog.worth(root, p) && !p.includes('/post-'), w, id => titles[id] || '');
      if (today) this.phone.todayNotice(today);
      // People sent on to friends' sites today, once a day when there are a few (Weekly.sentToday).
      const sent = existsSync(join(root, 'quiet-visits')) ? null : Weekly.sentToday(root, stats, local, id => titles[id] || '', w);
      if (sent) this.phone.sentNotice(sent);
      return read;
    };
    this.readNow = once;
    this.reader = setTimeout(function tick() { once().catch(() => {}).finally(() => { if (this.reader) this.reader = setTimeout(tick.bind(this), Following.CHECK * 1000); }); }.bind(this), 60_000);
  }
  async stopSelf() { await this.onDestroy(); }
  /** stopService(): onDestroy of HostService. host-status.json is left as it was, as on Android. */
  async onDestroy() {
    clearTimeout(this.reader); this.reader = null;
    if (!this.running && !this.publisher && !this.directory) return;
    // Android removes a foreground service's notification with the service.
    this.phone.notifications = this.phone.notifications.filter(n => n.id !== 7);
    await this.arriving?.close(); this.arriving = null;
    await this.directory?.close(); this.directory = null;
    await this.publisher?.stop(); this.publisher = null;
    this.servedRoot = null; this.servedToken = null; this.running = false;
    this.phone.log('service', 'HostService stopped');
  }
  isHosting() { return !!(this.publisher && this.publisher.localUrl); }
}
export { sleep };
