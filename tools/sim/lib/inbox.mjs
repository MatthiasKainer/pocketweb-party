// GuestInbox, KnockInbox, CallbackInbox and ViewLog (Kotlin) on the phone's files. Checks mirror the Kotlin ones.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PARTY, linkAt } from './hosts.mjs';
import { codePoints, ctrl, isHex, num, parse, randomHex, str, take } from './util.mjs';

const read = (root, file, fallback) => { try { const v = JSON.parse(readFileSync(join(root, file), 'utf8')); return v ?? fallback; } catch { return fallback; } };
const write = (root, file, value) => writeFileSync(join(root, file), JSON.stringify(value));
const oneLine = s => !/[\n\r]/.test(s);
const sane = at => { const now = Math.floor(Date.now() / 1000); return at > 0 && at <= now + 300 ? at : now; };

export const GuestInbox = {
  add(root, msg) {
    const name = str(msg.name), text = str(msg.text);
    if (!name || codePoints(name) > 40 || !oneLine(name)) return false;
    if (!text || codePoints(text) > 500 || !oneLine(text)) return false;
    if (!isHex(msg.from, 64) || !isHex(msg.public_key, 64) || !isHex(msg.signature, 128) || !linkAt(msg.host || PARTY, str(msg.link))) return false;
    const notes = read(root, 'guestbook-pending.json', []);
    if (notes.length >= 50) return false;
    if (notes.some(n => n.signature === msg.signature)) return false;
    notes.push({ id: randomHex(8), name, text, at: sane(num(msg.at)), from: msg.from, link: msg.link, public_key: msg.public_key, issued: num(msg.issued), signature: msg.signature, host: msg.host || PARTY, ...('gb' in msg ? { gb: msg.gb !== false } : {}) });
    write(root, 'guestbook-pending.json', notes);
    return true;
  },
  list: root => read(root, 'guestbook-pending.json', []),
  find: (root, id) => read(root, 'guestbook-pending.json', []).find(n => n.id === id) || null,
  remove: (root, id) => write(root, 'guestbook-pending.json', read(root, 'guestbook-pending.json', []).filter(n => n.id !== id)),
  removeFrom: (root, from) => write(root, 'guestbook-pending.json', read(root, 'guestbook-pending.json', []).filter(n => n.from !== from)),
};

// KnockInbox.post: a post's address on this site, for a heart.
export const POST = /^\/pages\/post-\d{1,12}x{0,5}\.html$/;
export const KnockInbox = {
  removeFrom: (root, from) => write(root, 'knocks.json', read(root, 'knocks.json', []).filter(k => k.from !== from)),
  add(root, msg) {
    const name = str(msg.name);
    if (!name || codePoints(name) > 40 || !oneLine(name)) return false;
    if (!isHex(msg.from, 64) || !linkAt(msg.host || PARTY, str(msg.link))) return false;
    const kind = ['follow', 'friend', 'like'].includes(msg.kind) ? msg.kind : null;
    if (kind === 'like' && !POST.test(str(msg.post))) return false;
    const knocks = read(root, 'knocks.json', []);
    knocks.push({ id: randomHex(8), name, link: msg.link, from: msg.from, at: sane(num(msg.at)), ...(kind ? { kind } : {}), ...(kind === 'like' ? { post: msg.post } : {}) });
    write(root, 'knocks.json', knocks.slice(-50));
    return true;
  },
  list: root => read(root, 'knocks.json', []).slice().reverse(),
  // A heart's card goes with every heart on the same post.
  remove(root, id) {
    const all = read(root, 'knocks.json', []), gone = all.find(n => n.id === id), post = gone && gone.kind === 'like' ? gone.post : null;
    write(root, 'knocks.json', all.filter(n => n.id !== id && !(post && n.kind === 'like' && n.post === post)));
  },
  dropFollow: (root, from) => write(root, 'knocks.json', read(root, 'knocks.json', []).filter(n => !(n.kind === 'follow' && n.from === from))),
};

// Blocked.kt: sites the owner blocked, newest first.
export const Blocked = {
  list: root => read(root, 'blocked.json', []),
  has: (root, id) => !!id && Blocked.list(root).some(x => x.id === id),
  named: (root, name) => !!name && Blocked.list(root).some(x => x.name === name),
  add(root, id, name) { if (isHex(id, 64)) write(root, 'blocked.json', [{ id, name: take(name, 40), at: Math.floor(Date.now() / 1000) }, ...Blocked.list(root).filter(x => x.id !== id)]); },
  remove: (root, id) => write(root, 'blocked.json', Blocked.list(root).filter(x => x.id !== id)),
};

// Likes (KnockInbox.kt): hearts per post's address, each site once.
export const Likes = {
  add(root, k) {
    if (!POST.test(str(k.post))) return false;
    const all = read(root, 'likes.json', {}), sites = all[k.post] || [];
    if (sites.some(x => x.from === k.from) || sites.length >= 500) return false;
    sites.push({ from: str(k.from), name: str(k.name), at: num(k.at) || Math.floor(Date.now() / 1000) });
    all[k.post] = sites;
    const keys = Object.keys(all);
    for (const key of keys.slice(0, Math.max(0, keys.length - 200))) delete all[key];
    write(root, 'likes.json', all);
    return true;
  },
  list: root => read(root, 'likes.json', {}),
  // Likes.names: who gave each post a heart, newest first, at most thirty per post.
  names: root => Object.fromEntries(Object.entries(read(root, 'likes.json', {})).map(([k, v]) => [k, (v || []).slice(-30).reverse().map(x => ({ name: String(x.name || ''), from: String(x.from || '') }))])),
  counts: root => Object.fromEntries(Object.entries(read(root, 'likes.json', {})).map(([k, v]) => [k, (v || []).length])),
};

// The kinds of request a site's form can send; anything else is dropped (CallbackInbox.kinds).
const KINDS = ['Ask for a call back', 'Ask for an appointment', 'Work with me', 'Book us', 'Reserve a table', 'Ask about a commission', 'Send an enquiry', 'RSVP', 'Join us', 'Order', 'Ask for a visit'];
const clean = (t, keepBreaks) => [...str(t)].map(c => (/\p{Cc}/u.test(c) && !(keepBreaks && c === '\n') ? ' ' : c)).join('').trim();
export const CallbackInbox = {
  add(root, msg) {
    const name = clean(msg.name, false), contact = clean(msg.contact, false), message = clean(msg.message, true);
    if (!name || codePoints(name) > 40) return false;
    if (!contact || codePoints(contact) > 80) return false;
    if (!message || codePoints(message) > 500) return false;
    const all = read(root, 'callbacks.json', []);
    const at = num(msg.at), now = Math.floor(Date.now() / 1000);
    const kind = KINDS.includes(msg.kind) ? msg.kind : null;
    all.push({ id: randomHex(8), name, contact, message, at: at >= 1 && at <= now + 300 ? at : now, ...(kind ? { kind } : {}) });
    write(root, 'callbacks.json', all.slice(-100));
    return true;
  },
  list: root => read(root, 'callbacks.json', []),
  remove: (root, id) => write(root, 'callbacks.json', read(root, 'callbacks.json', []).filter(n => n.id !== id)),
};

const WINDOW = 15 * 60_000, PER_DAY = 3;
export const ViewLog = {
  isPage: path => path === '' || path === '/' || path.endsWith('.html'),
  titleOf(html) {
    const raw = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html.slice(0, 4000)) || [, ''])[1];
    const plain = raw.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(ctrl, ' ').replace(/ +/g, ' ').trim();
    return take(plain, 80).trim();
  },
  record(root, path, title, now = Date.now()) {
    const state = read(root, 'views.json', {});
    const views = (state.views || []).slice(-199).filter(v => num(v.at) > now - WINDOW);
    views.push({ at: now, path: path.slice(0, 125), title: title.slice(0, 160) });
    state.views = views; state.last = now;
    write(root, 'views.json', state);
  },
  // ViewLog.worth: a post, or a page with the request form (or the contact page), in the published site.
  worth(root, path) {
    const slug = path.replace(/^.*\//, '').replace(/\.html$/, '');
    if (path === '/' || !slug) return false;
    const page = (read(root, 'last-plan.json', {}).pages || []).find(p => p && p.slug === slug);
    if (!page) return false;
    if (/^post-/.test(slug) && page.parent) return true;
    return slug === 'contact' || (page.sections || []).some(s => s && s.kind === 'callback');
  },
  // ViewLog.notice: each page once a day, at most three a day (the owner's local day).
  notice(root, path, worth, day = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)) {
    if (!worth) return false;
    const state = read(root, 'views.json', {});
    const said = state.said && state.said.day === day ? state.said : { day, pages: [] };
    if (said.pages.length >= PER_DAY || said.pages.includes(path)) return false;
    said.pages.push(path);
    state.said = said;
    write(root, 'views.json', state);
    return true;
  },
  recent(root, now = Date.now()) {
    const views = (read(root, 'views.json', {}).views || []);
    const out = [];
    for (let i = views.length - 1; i >= 0; i--) {
      const v = views[i];
      if (v.at > now - WINDOW) out.push({ path: str(v.path), title: str(v.title), age: Math.max(0, now - v.at) / 1000 | 0 });
    }
    return out;
  },
};
export const removeFile = (root, name) => rmSync(join(root, name), { force: true });
export { read as readJson, write as writeJson, parse };
