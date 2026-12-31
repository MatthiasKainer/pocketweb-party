// Weekly, Followers (KnockInbox.kt) and Friends (Kotlin), on the phone's files. Ports of the Kotlin objects of the same names.
import { words } from './words.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { num, str } from './util.mjs';

const readJson = (root, file, fallback) => { try { return JSON.parse(readFileSync(join(root, file), 'utf8')) ?? fallback; } catch { return fallback; } };
const WEEK = 7 * 86400;
const dayOf = sec => new Date(Math.floor(sec / 86400) * 86400000).toISOString().slice(0, 10);

export const Weekly = {
  note(root, kind, now = Math.floor(Date.now() / 1000)) {
    const all = readJson(root, 'week.json', {}), days = all.days || {}, day = dayOf(now);
    days[day] = { ...(days[day] || {}), [kind]: num((days[day] || {})[kind]) + 1 };
    const oldest = dayOf(now - 21 * 86400);
    for (const k of Object.keys(days)) if (k < oldest) delete days[k];
    all.days = days;
    writeFileSync(join(root, 'week.json'), JSON.stringify(all));
  },
  view: root => readJson(root, 'week.json', {}),
  counts(root, stats, now, endDay = 0) {
    const mine = Weekly.view(root).days || {}, theirs = (stats && stats.days) || {}, out = {}, pages = {};
    for (let i = endDay; i < endDay + 7; i++) {
      const day = dayOf(now - i * 86400), d = theirs[day], m = mine[day];
      if (d) {
        for (const k of ['visitors', 'knocks']) out[k] = num(out[k]) + num(d[k]);
        for (const [p, n] of Object.entries(d.pages || {})) pages[p] = num(pages[p]) + num(n);
        for (const k of ['sent', 'came']) for (const [id, n] of Object.entries(d[k] || {})) { out[k] = out[k] || {}; out[k][id] = num(out[k][id]) + num(n); }
      }
      if (m) for (const k of ['callback', 'guest', 'follow', 'brought', 'like']) out[k] = num(out[k]) + num(m[k]);
    }
    const top = Object.keys(pages).sort((a, b) => pages[b] - pages[a])[0];
    if (top) out.top = top;
    return out;
  },
  // Weekly.friendsPart: "4 people went from your site to Tom's Window Cleaning".
  friendsPart(m, siteName, went, w = words('en')) {
    const keys = Object.keys(m || {}), n = keys.reduce((a, k) => a + num(m[k]), 0);
    if (n <= 0) return '';
    const top = keys.sort((a, b) => num(m[b]) - num(m[a]))[0], name = siteName(top) || w('week.aFriendsSite'), dir = went ? 'went' : 'came';
    return keys.length === 1 ? w('week.' + dir + '.one', { n, site: name }) : w('week.' + dir + '.many', { n, sites: keys.length, site: name });
  },
  sentence(c, pageTitle, siteName = () => '', w = words('en')) {
    const n = k => { const v = num(c[k]); return v ? w('week.' + k, { n: v }) : ''; };
    const parts = [n('visitors'), n('knocks'), n('callback'), n('guest'), n('follow'), n('brought'), n('like'),
      Weekly.friendsPart(c.sent, siteName, true, w), Weekly.friendsPart(c.came, siteName, false, w)].filter(Boolean);
    if (!parts.length) return '';
    const top = c.top && num(c.visitors) > 0 ? ' ' + w('week.top', { page: pageTitle(c.top) }) : '';
    return w('week.sentence', { parts: parts.join(', ') }) + top;
  },
  due(root, stats, now, pageTitle, siteName = () => '', w = words('en')) {
    const all = Weekly.view(root), next = num(all.next);
    if (!next) { all.next = now + WEEK; writeFileSync(join(root, 'week.json'), JSON.stringify(all)); return null; }
    if (now < next) return null;
    let then = next;
    while (then <= now) then += WEEK;
    all.next = then;
    const said = Weekly.sentence(Weekly.counts(root, stats, now), pageTitle, siteName, w);
    if (said) all.sent = now;
    writeFileSync(join(root, 'week.json'), JSON.stringify(all));
    return said || null;
  },
  EVENING: 19,
  // Weekly.evening: once a day in the evening (local hour, `day` the local date), the day's visitors in one line.
  evening(root, stats, day, hour, pageTitle, form = () => false, w = words('en'), siteName = () => '') {
    if (hour < Weekly.EVENING || hour >= 23) return null;
    const all = Weekly.view(root);
    if (all.today === day) return null;
    const d = stats && stats.days && stats.days[day];
    const said = d ? Weekly.today(d, pageTitle, form, w, siteName) : '';
    if (!said) return null;
    all.today = day;
    writeFileSync(join(root, 'week.json'), JSON.stringify(all));
    return said;
  },
  // Weekly.today: "11 people visited. 4 read Posts, 2 opened Order." (the notification's title says "today").
  today(d, pageTitle, form = () => false, w = words('en'), siteName = () => '') {
    const n = num(d.visitors);
    if (n <= 0) return '';
    const readers = d.readers && Object.keys(d.readers).length ? d.readers : null, pages = readers || d.pages || {};
    const top = Object.keys(pages).sort((a, b) => pages[b] - pages[a]);
    const head = w('today.visited', { n });
    const part = Weekly.friendsPart(d.sent, siteName, true, w), sent = part ? ' ' + w('today.sent', { part }) : '';
    if (!readers) return head + (top[0] ? ' ' + w('week.top', { page: pageTitle(top[0]) }) : '') + sent;
    return head + ' ' + w('today.pages', { pages: top.slice(0, 2).map(p => w(form(p) ? 'today.opened' : 'today.read', { n: readers[p], page: pageTitle(p) })).join(', ') }) + sent;
  },
  SENT_WORTH: 3,
  // Weekly.sentToday: once a day, when a few people were sent on to friends' sites today.
  sentToday(root, stats, day, siteName, w = words('en')) {
    const all = Weekly.view(root);
    if (all.sentDay === day) return null;
    const m = stats && stats.days && stats.days[day] && stats.days[day].sent;
    if (!m || Object.values(m).reduce((a, n) => a + num(n), 0) < Weekly.SENT_WORTH) return null;
    const part = Weekly.friendsPart(m, siteName, true, w);
    if (!part) return null;
    all.sentDay = day;
    writeFileSync(join(root, 'week.json'), JSON.stringify(all));
    return w('today.sentNotice', { part });
  },
  pageTitle(root, path, w = words('en')) {
    const plan = readJson(root, 'last-plan.json', {});
    if (path === '/') return words(plan.lang)('week.home'); // in the site's language, as its menu says it
    const slug = path.replace(/^.*\//, '').replace(/\.html$/, '');
    const page = (plan.pages || []).find(p => p && p.slug === slug);
    return (page && page.title) || slug;
  },
};

export const Followers = {
  add(root, knock) {
    const from = str(knock.from);
    const out = [{ id: from, name: str(knock.name), link: str(knock.link), at: num(knock.at) || Math.floor(Date.now() / 1000) }, ...Followers.list(root).filter(x => x && x.id !== from).slice(0, 499)];
    writeFileSync(join(root, 'followers.json'), JSON.stringify(out));
  },
  list: root => readJson(root, 'followers.json', []),
  remove: (root, from) => writeFileSync(join(root, 'followers.json'), JSON.stringify(Followers.list(root).filter(x => x && x.id !== from))),
};

export const Friends = {
  TITLE: 'Friends', TEXT: 'Sites by friends of mine.',
  bare: link => String(link || '').split('?')[0],
  has: (plan, link) => (plan.pages || []).some(p => (p.sections || []).some(s => s.kind === 'links' && (s.rows || []).some(r => r && Friends.bare(r[1]) === Friends.bare(link)))),
  // `from`: this site's address, on the link as ?pw-from= (Friends.kt).
  add(plan, title, link, from = '') {
    if (Friends.has(plan, link)) return null;
    const home = (plan.pages || []).find(p => !p.parent);
    if (!home) return null;
    home.sections = home.sections || [];
    let block = home.sections.filter(s => s.kind === 'links' && s.title === Friends.TITLE).pop();
    if (!block) { block = { title: Friends.TITLE, text: Friends.TEXT, kind: 'links', rows: [] }; home.sections.push(block); }
    block.rows = block.rows || [];
    if (block.rows.length >= 12) return null;
    block.rows.push([title, Friends.bare(link) + (/^[0-9a-f]{64}$/.test(from) ? '?pw-from=' + from : '')]);
    return plan;
  },
};
