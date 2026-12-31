// A small HTML tokenizer for the app's own index.html: enough to find the words a person reads and whether each
// is translated (data-t, data-th, data-ta). Used by the completeness test and by annotate.cjs.
'use strict';
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', middot: '·', times: '×', mdash: '—', ndash: '–', larr: '←', rarr: '→', uarr: '↑', darr: '↓', bull: '•', copy: '©', euro: '€', thinsp: ' ' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] ?? all));
const attrsOf = s => { const out = {}; for (const m of s.matchAll(/([^\s=\/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+))?/g)) out[m[1].toLowerCase()] = decode(m[3] ?? m[4] ?? (m[2] || '')); return out; };
// Elements as a tree with source offsets: {tag, attrs, start, openEnd, closeStart, end, children:[elements and {text, start, end}]}
function parse(src) {
  const root = { tag: '#root', attrs: {}, children: [], start: 0, openEnd: 0 };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=\/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let at = 0, m;
  const text = (a, b) => { if (b > a) stack[stack.length - 1].children.push({ text: src.slice(a, b), start: a, end: b }); };
  while ((m = re.exec(src))) {
    text(at, m.index); at = re.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let i = stack.length - 1;
      while (i > 0 && stack[i].tag !== tag) i--;
      if (i > 0) { for (let j = stack.length - 1; j >= i; j--) { stack[j].closeStart = j === i ? m.index : m.index; stack[j].end = j === i ? re.lastIndex : m.index; } stack.length = i; }
      continue;
    }
    const el = { tag, attrs: attrsOf(m[3] || ''), start: m.index, openEnd: re.lastIndex, children: [] };
    stack[stack.length - 1].children.push(el);
    if (VOID.has(tag) || m[4]) { el.closeStart = el.end = re.lastIndex; continue; }
    if (RAW.has(tag)) { const close = src.toLowerCase().indexOf('</' + tag, at); el.closeStart = close; el.end = src.indexOf('>', close) + 1; re.lastIndex = at = el.end; continue; }
    stack.push(el);
  }
  text(at, src.length);
  return root;
}
const words = s => /[A-Za-z]{2,}/.test(decode(s));
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
// Every place an English word is shown without a catalogue key: [{kind:'text'|'attr', text, start}]
function untranslated(src) {
  const out = [];
  (function walk(n, covered) {
    if (n.text !== undefined) { if (!covered && words(n.text)) out.push({ kind: 'text', text: decode(n.text).trim(), start: n.start }); return; }
    if (RAW.has(n.tag) || n.tag === "svg" || n.attrs.translate === "no") return;
    const ta = (n.attrs['data-ta'] || '').split(';').map(p => p.split(':')[0]);
    for (const a of ATTRS) if (n.attrs[a] && words(n.attrs[a]) && !ta.includes(a)) out.push({ kind: 'attr', attr: a, text: n.attrs[a], start: n.start });
    const c = covered || "data-t" in n.attrs || "data-th" in n.attrs || n.attrs.translate === "no" || n.tag === "title";
    n.children.forEach(k => walk(k, c));
  })(parse(src), false);
  return out;
}
module.exports = { parse, decode, untranslated, words, ATTRS };
