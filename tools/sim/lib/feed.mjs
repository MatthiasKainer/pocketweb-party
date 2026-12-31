// FeedParser.kt: reads another PocketWeb site's RSS feed. Everything in it is untrusted.
import { ctrl, cut } from './util.mjs';

const MAX_BYTES = 300_000, MAX_POSTS = 12;
export const FEED_MAX_BYTES = MAX_BYTES;
const inside = /^[A-Za-z0-9_./-]{1,125}$/;
const flat = (text, max) => cut(text.replace(ctrl, ' ').replace(/ +/g, ' ').trim(), max);

export function sameSite(raw, base) {
  const text = raw.trim();
  const abs = text.startsWith('/') && !text.startsWith('//') ? base + text.slice(1) : text;
  if (!abs.startsWith(base)) return null;
  const rest = abs.slice(base.length).split('#')[0].split('?')[0];
  if (rest && (!inside.test(rest) || rest.split('/').some(p => p === '..' || p.startsWith('.')))) return null;
  return abs.split('#')[0].slice(0, 300);
}

// A very small XML reader: elements, attributes, text, CDATA, entities. No DOCTYPE (refused before this).
function xml(text) {
  let i = 0;
  const unescape = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') { const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) ? String.fromCodePoint(c) : m; }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
  });
  function element() {
    const m = /^<([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/.exec(text.slice(i, i + 4000));
    if (!m) throw new Error('bad xml');
    i += m[0].length;
    const node = { tag: m[1], attrs: {}, kids: [], text: '' };
    for (const a of m[2].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1]] = unescape(a[2] ?? a[3]);
    if (m[3]) return node;
    for (;;) {
      if (i >= text.length) throw new Error('bad xml');
      if (text.startsWith('</', i)) { i = text.indexOf('>', i) + 1; return node; }
      if (text.startsWith('<!--', i)) { i = text.indexOf('-->', i) + 3; continue; }
      if (text.startsWith('<![CDATA[', i)) { const e = text.indexOf(']]>', i); node.text += text.slice(i + 9, e); i = e + 3; continue; }
      if (text[i] === '<') { node.kids.push(element()); continue; }
      const e = text.indexOf('<', i);
      node.text += unescape(text.slice(i, e < 0 ? text.length : e));
      i = e < 0 ? text.length : e;
    }
  }
  while (i < text.length && !/^<[A-Za-z_]/.test(text.slice(i, i + 2))) { if (text.startsWith('<?', i)) i = text.indexOf('?>', i) + 2; else if (text.startsWith('<!--', i)) i = text.indexOf('-->', i) + 3; else i++; }
  return element();
}
const walk = (n, name, out = []) => { for (const k of n.kids) { if (k.tag === name) out.push(k); walk(k, name, out); } return out; };
const kids = (n, name) => n.kids.filter(k => k.tag === name);
const textOf = (n, name) => (kids(n, name)[0] || { text: '' }).text;

export function parseFeed(text, base) {
  if (text.length > MAX_BYTES || /<!(DOCTYPE|ENTITY)/i.test(text)) return null;
  let doc;
  try { doc = xml(text); } catch { return null; }
  const channel = doc.tag === 'channel' ? doc : walk(doc, 'channel')[0];
  if (!channel) return null;
  const items = [];
  for (const item of kids(channel, 'item').slice(0, 60)) {
    const link = sameSite(textOf(item, 'link'), base);
    if (!link || link === base) continue;
    const title = flat(textOf(item, 'title'), 120), body = flat(textOf(item, 'description'), 1200);
    if (!title && !body) continue;
    const enc = kids(item, 'enclosure')[0];
    let image = '';
    if (enc && (enc.attrs.type || '').startsWith('image/')) {
      const u = sameSite(enc.attrs.url || '', base);
      if (u && (u.endsWith('.jpg') || u.endsWith('.jpeg'))) image = u;
    }
    const at = Math.floor((Date.parse(textOf(item, 'pubDate').trim()) || 0) / 1000);
    // "photos 3": how many photos the post has (FeedParser.kt).
    const photos = Number((kids(item, 'category').map(c => /^photos (\d{1,3})$/.exec(c.text.trim())).find(Boolean) || [])[1]) || 0;
    // Each photo of a post with several (Media RSS), of this site, at most twelve.
    const more = [...new Set(kids(item, 'media:content').map(e => sameSite(e.attrs.url || '', base)).filter(u => u && (u.endsWith('.jpg') || u.endsWith('.jpeg'))))].slice(0, 12);
    items.push([{ title, text: body, link, image, at, ...(photos > 1 ? { photos } : {}), ...(more.length > 1 ? { images: more } : {}) }, kids(item, 'category').some(c => c.text.trim() === 'post')]);
  }
  // Only posts: a site's pages are in its feed too, but they are not news.
  const chosen = items.filter(x => x[1]);
  const posts = chosen.map(x => x[0]).reverse().sort((a, b) => b.at - a.at).slice(0, MAX_POSTS);
  return { title: flat(textOf(channel, 'title'), 60), posts };
}
