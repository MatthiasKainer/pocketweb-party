// The deterministic, no-model edit paths of MainActivity.generate(): DirectEdits, AiEditPlanner.preset/simplePageName,
// ToolEditPlanner helpers and AgentContext. Constant tables (colour names, palettes) are read from the Kotlin sources
// at start so they cannot drift; the logic is a hand port.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const repo = join(here, '..', '..', '..');
export const kotlinDir = join(repo, 'android/app/src/main/java/dev/pocketweb/app');
const source = name => readFileSync(join(kotlinDir, name), 'utf8');

function pairs(text, from, to) {
  const body = text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
  return Object.fromEntries([...body.matchAll(/"([^"]+)"\s+to\s+"([^"]+)"/g)].map(m => [m[1], m[2]]));
}
const hues = pairs(source('DirectEdits.kt'), 'private val hues', 'private val colorPattern');
const namedColors = pairs(source('AiEditPlanner.kt'), 'private val namedColors', 'private val colorWord');
export const palettes = Object.fromEntries([...source('SitePalettes.kt').matchAll(/"([a-z]+)"\s+to\s+listOf\(([^)]*)\)/g)].map(m => [m[1], [...m[2].matchAll(/"(#[0-9a-f]{6})"/g)].map(x => x[1])]));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const colorPattern = '(?:#[0-9a-f]{6}|#[0-9a-f]{3}|' + Object.keys(hues).sort((a, b) => b.length - a.length).map(esc).join('|') + ')';

export function normalizedColor(raw) {
  const name = raw.trim().toLowerCase();
  if (hues[name]) return hues[name];
  if (/^#[0-9a-f]{6}$/.test(name)) return name;
  if (/^#[0-9a-f]{3}$/.test(name)) return '#' + [...name.slice(1)].map(c => c + c).join('');
  return null;
}

export const ToolEditPlanner = {
  addPage: name => ({ tool: 'add_page', name }),
  setText: (target, value) => ({ tool: 'set_text', target, value }),
  addSection: (page, title, text) => ({ tool: 'add_section', page, title, text }),
  setDesign: (scope, token, value) => ({ tool: 'set_design', scope, token, value }),
  collectionSection: slug => ({ ...ToolEditPlanner.addSection(slug, 'Posts', 'Browse the latest posts.'), kind: 'collection' }),
  pageList: plan => (plan.pages || []).filter(p => p && typeof p === 'object'),
  newPages(before, after) {
    const old = new Set(ToolEditPlanner.pageList(before).map(p => p.slug || ''));
    return ToolEditPlanner.pageList(after).filter(p => !old.has(p.slug || ''));
  },
  defaultPageContent(page) {
    const blog = page.slug === 'blog';
    const calls = [ToolEditPlanner.setText(page.slug + ':intro', blog ? 'Posts and updates.' : 'Explore ' + page.title + '.')];
    calls.push(blog ? ToolEditPlanner.collectionSection(page.slug) : ToolEditPlanner.addSection(page.slug, 'Overview', 'Add details here.'));
    return calls;
  },
  append(previous, next) {
    const all = [...previous, ...next];
    if (all.length > 24) throw new Error('Too many edits in one request. Split it into smaller changes.');
    return all;
  },
  paletteTools(patch) {
    const calls = [];
    if (patch.theme) calls.push({ tool: 'set_theme', theme: patch.theme });
    const colors = patch.design || {};
    const aliases = { background: 'page.background', foreground: 'page.color', accent: 'accent.color', card: 'card.background', soft: 'secondary.background' };
    for (const [key, token] of Object.entries(aliases)) if (key in colors) calls.push(ToolEditPlanner.setDesign('site', token, colors[key]));
    return calls;
  },
};

export function previewPage(call, before, after, fallback) {
  const pages = ToolEditPlanner.pageList(after), existing = pages.map(p => p.slug || '');
  let affected = null;
  if (call) {
    const t = call.tool || '';
    if (t === 'add_page' || t === 'duplicate_page') affected = (ToolEditPlanner.newPages(before, after)[0] || {}).slug;
    else if (t === 'edit_menu_item') affected = call.item;
    else if (t === 'edit_entry') affected = (pages.find(p => p.slug === call.entry) || {}).parent;
    else if (t === 'set_text' || t === 'replace_text') affected = String(call.target || '').split(':')[0];
    else if (t === 'relocate_section') affected = call.to_page;
    else if (['add_section', 'remove_page', 'remove_section', 'move_section', 'set_section_kind', 'set_media'].includes(t)) affected = call.page;
    else if (['set_design', 'set_styles', 'set_palette', 'reset_design'].includes(t)) affected = String(call.scope || '').split(':')[1];
  }
  if (affected && existing.includes(affected)) return affected;
  if (fallback && existing.includes(fallback)) return fallback;
  return existing[0] || 'home';
}

export const AgentContext = {
  photos(plan) {
    const out = new Set();
    const add = v => { if (typeof v === 'string' && v.startsWith('media/') && v.endsWith('.jpg') && v.length <= 80 && /^[A-Za-z0-9-]*$/.test(v.slice(6, -4))) out.add(v); };
    for (const p of ToolEditPlanner.pageList(plan)) for (const b of p.sections || []) { if (!b || typeof b !== 'object') continue; add(b.image); for (const i of b.images || []) add(i); }
    return out;
  },
  selectedPhotos(plan, requested) {
    if (!requested) return [];
    if (requested.length > 3) throw new Error('Choose up to three photos.');
    const known = AgentContext.photos(plan);
    const selected = [...new Set(requested.map(String))];
    if (!selected.every(s => known.has(s))) throw new Error('A selected photo is no longer on the site. Select it again or remove the attachment.');
    return selected;
  },
};

const wordsOf = request => request.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
const unquote = s => s.trim().replace(/^["'“”]+|["'“”]+$/g, '');

export const DirectEdits = {
  palette(request, plan, activePage) {
    const words = wordsOf(request);
    let scope = 'site';
    let normalized = words.replace(/,? (?:not|rather than|instead of) (?:light|bright|white|a light theme|a light page)$/, '')
      .replace(/\bweb\s?page\b/g, 'page')
      .replace(/\bblack\s*(?:\/|and|&|,|-)\s*gr[ae]y\b/g, 'black')
      .replace(/\bgr[ae]y\s*(?:\/|and|&|,|-)\s*black\b/g, 'black');
    const pages = ToolEditPlanner.pageList(plan);
    for (const page of pages) {
      const title = String(page.title || '').toLowerCase();
      if (!title.trim()) continue;
      const phrase = 'the ' + title + ' page';
      if (normalized.includes(phrase)) { scope = 'page:' + page.slug; normalized = normalized.replace(phrase, 'this page'); break; }
    }
    if (/\bpage\b/.test(normalized) && scope === 'site' && pages.some(p => p.slug === activePage)) scope = 'page:' + activePage;
    const subject = '(?:(?:the |my )?(?:this |current |entire |whole )?(?:page|site|website|palette|colou?rs?|theme)|it|everything)';
    const C = colorPattern;
    const patterns = [
      `^(?:please )?i (?:want|would like) ${subject} (?:to be|to become|in) (${C})(?: (?:palette|theme|colou?r scheme))?$`,
      `^(?:please )?(?:make|turn|change|set|paint) ${subject} (?:to |be |a |an )?(${C})(?: (?:page|site|website|palette|theme|colou?r scheme))?$`,
      `^(?:please )?(?:give (?:me|it|the site|the website|this page)|i (?:want|would like)|use|make(?: me)?) (?:a |an )?(${C})(?: (?:page|website|site|palette|theme|colou?r scheme))?$`,
      `^(?:a |an )?(${C})(?: (?:page|website|site|palette|theme|colou?r scheme))?$`,
      '^(?:make it |make the page |make the site )?(black|jet black|pure black|pitch black)[, ]+not blue$',
    ];
    if (new RegExp('^(?:use|switch to|apply|set) (?:the )?(?:' + Object.keys(palettes).join('|') + ') theme$').test(normalized)) return null;
    for (const pattern of patterns) {
      const m = new RegExp(pattern).exec(normalized);
      if (!m) continue;
      if (normalized === 'black, not blue') {
        const bg = effectiveColors(plan).background;
        const r = parseInt(bg.slice(1, 3), 16), b = parseInt(bg.slice(5, 7), 16);
        if (b - r < 6) return null;
      }
      const hex = normalizedColor(m[1]);
      if (!hex) continue;
      return [{ tool: 'set_palette', scope, background: hex }];
    }
    return null;
  },
  corners(request, activePage, selectedSection) {
    const words = wordsOf(request);
    const direct = /^(?:please )?(?:no rounded (?:borders|corners)|(?:remove|disable) (?:all )?(?:rounded (?:borders|corners)|border radius|corner rounding)|(?:use|make) (?:all )?(?:square|sharp) corners|(?:make|set) (?:all )?(?:corners|borders) (?:square|sharp|unrounded))$/.test(words);
    const scoped = /^(?:please )?(?:make|set) (?:the |this |current )?(page|card|section)(?:'s)? (?:corners|borders) (?:square|sharp|unrounded)$/.exec(words);
    if (!direct && !scoped) return null;
    const target = scoped && scoped[1];
    if ((target === 'card' || target === 'section') && selectedSection < 0) return null;
    const scope = target === 'page' ? 'page:' + activePage : target === 'card' || target === 'section' ? `section:${activePage}:${selectedSection}` : 'site';
    const calls = [ToolEditPlanner.setDesign(scope, 'card.radius', 0), ToolEditPlanner.setDesign(scope, 'media.radius', 0)];
    if (!scope.startsWith('section:')) calls.push(ToolEditPlanner.setDesign(scope, 'button.radius', 0));
    return calls;
  },
  header(request, plan) {
    const words = request.trim().replace(/[.!?]+$/, '');
    const header = '(?:header|brand|site title|website name|site name|website title)';
    const patterns = [
      `^(?:the )?(.+?) (?:on|in) (?:the )?(?:site |website )?${header},?\\s*(?:replace|change) (?:it )?(?:with|to) (.+)$`,
      `^(?:please )?(?:replace|change) (.+?) (?:on|in) (?:the )?${header} (?:with|to) (.+)$`,
      `^(?:please )?(?:replace|change) (.+?) (?:with|to) (.+?) (?:on|in) (?:the )?${header}$`,
    ];
    for (const pattern of patterns) {
      const m = new RegExp(pattern, 'i').exec(words);
      if (!m) continue;
      const from = unquote(m[1]), to = unquote(m[2]);
      if (!from || !to) return null;
      if (!String(plan.title || '').toLowerCase().includes(from.toLowerCase())) return null;
      return [{ tool: 'replace_text', target: 'site:title', from, to }];
    }
    const rename = new RegExp(`^(?:please )?(?:rename|change|set) (?:the )?(?:site|website|${header}) (?:to|as) (.+)$`, 'i').exec(words);
    if (rename) return [ToolEditPlanner.setText('site:title', rename[1].trim().replace(/^["']+|["']+$/g, ''))];
    return null;
  },
};

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const colorOf = v => namedColors[v] || (/^#[0-9a-f]{6}$/.test(v) ? v : null);
export function effectiveColors(current) {
  const roles = ['background', 'foreground', 'accent', 'soft', 'card'];
  const base = palettes[current.theme] || palettes.editorial;
  const design = current.design || {}, styles = design.styles || {};
  const aliases = { background: 'page.background', foreground: 'page.color', accent: 'accent.color', soft: 'secondary.background', card: 'card.background' };
  return Object.fromEntries(roles.map((k, i) => [k, (typeof styles[aliases[k]] === 'string' && colorOf(styles[aliases[k]].toLowerCase())) || (typeof design[k] === 'string' && colorOf(design[k].toLowerCase())) || base[i]]));
}

export const AiEditPlanner = {
  preset(user) {
    const words = wordsOf(user);
    const named = new RegExp('^(?:use|switch to|apply|set) (?:the )?(' + Object.keys(palettes).join('|') + ') theme$').exec(words);
    if (named) return { theme: named[1] };
    const set = (...xs) => xs;
    let theme;
    if (set('warm colors', 'warmer colors', 'warm colours', 'warmer colours', 'make the colors warmer', 'make the colours warmer', 'give it warmer colors', 'give it warmer colours', 'make it warmer', 'make the site warmer', 'make the website warmer', 'use warm colors', 'use warm colours', 'use warmer colors', 'use warmer colours', 'wärmere farben', 'mach die farben wärmer', 'wärmere farben bitte', 'use warm theme', 'use the warm theme').includes(words)) theme = 'warm';
    else if (set('dark mode', 'make it dark', 'make the site dark', 'make the website dark', 'use dark mode', 'use night theme', 'use the night theme', 'switch to dark mode', 'dunkler modus').includes(words)) theme = 'night';
    else if (set('light mode', 'make it light', 'use light mode', 'use minimal theme', 'use the minimal theme', 'switch to light mode').includes(words)) theme = 'minimal';
    else if (set('use editorial theme', 'use the editorial theme').includes(words)) theme = 'editorial';
    else return null;
    const colors = { warm: ['#faf2e8', '#29241f', '#a34832'], night: ['#171717', '#f5f5f5', '#d4d4d4'], minimal: ['#ffffff', '#1c2326', '#2a5b60'] }[theme] || ['#faf8f1', '#1b2c2b', '#32695d'];
    const full = theme === 'night' ? ['#171717', '#f5f5f5', '#d4d4d4', '#333333', '#262626'] : palettes[theme];
    return { theme, design: { background: colors[0], foreground: colors[1], accent: colors[2], soft: full[3], card: full[4] } };
  },
  simplePageName(user) {
    const words = user.trim().replace(/[.!?]+$/, '');
    if (/\b(?:and|then|also)\s+(?:add|change|remove|delete|rewrite|make|set)\b/i.test(words)) return null;
    if (/^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?blog page$/i.test(words)) return 'Blog';
    if (/^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?(?:about|contact|portfolio|projects|gallery|services|news|faq) page$/i.test(words)) {
      const w = words.slice(0, words.lastIndexOf(' ')); const t = w.slice(w.lastIndexOf(' ') + 1);
      return t[0].toUpperCase() + t.slice(1);
    }
    const m = /^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?page (?:called|named|titled) (.{1,70})$/i.exec(words);
    return m ? m[1].trim().replace(/^["']+|["']+$/g, '') : null;
  },
};
