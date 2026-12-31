// Drives a page the way a finger and an on-screen keyboard would: lists what is on screen, taps by index, selector or
// visible text with real mouse events at the element's position, types, selects text, scrolls with the wheel.
import { sleep } from './util.mjs';

// Runs inside the page. Returns the visible text and the tappable elements.
function scan() {
  const BASE = 'a[href],button,input,textarea,select,summary,[role=button],[role=tab],[role=link],[role=checkbox],[role=switch],[role=menuitem],[contenteditable=""],[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
  const visible = el => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const pointer = el => getComputedStyle(el).cursor === 'pointer' && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer');
  const seen = new Set(), out = [];
  const add = el => { if (!seen.has(el)) { seen.add(el); out.push(el); } };
  document.querySelectorAll('body *').forEach(el => { if (el.matches(BASE) || pointer(el)) add(el); });
  const esc = s => (window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/[^\w-]/g, '\\$&'));
  const unique = sel => { try { return document.querySelectorAll(sel).length === 1; } catch { return false; } };
  const selector = el => {
    if (el.id && unique('#' + esc(el.id))) return '#' + esc(el.id);
    const tag = el.tagName.toLowerCase();
    for (const a of el.attributes) {
      if (/^data-/.test(a.name)) {
        const s = a.value ? `${tag}[${a.name}="${a.value.replace(/"/g, '\\"')}"]` : `${tag}[${a.name}]`;
        if (unique(s)) return s;
      }
    }
    for (const n of ['name', 'aria-label', 'placeholder', 'type']) {
      const v = el.getAttribute(n);
      if (v) { const s = `${tag}[${n}="${v.replace(/"/g, '\\"')}"]`; if (unique(s)) return s; }
    }
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.body) {
      if (node.id && unique('#' + esc(node.id))) { parts.unshift('#' + esc(node.id)); break; }
      const siblings = [...node.parentElement.children];
      parts.unshift(node.tagName.toLowerCase() + ':nth-child(' + (siblings.indexOf(node) + 1) + ')');
      node = node.parentElement;
    }
    return parts.join(' > ');
  };
  const items = [];
  for (const el of out) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const label = (el.getAttribute('aria-label') || (el.labels && el.labels[0] ? el.labels[0].innerText : '') || (el.innerText || '').trim() || el.getAttribute('placeholder') || el.getAttribute('title') || (el.value && el.tagName === 'INPUT' && el.type !== 'password' ? el.value : '') || el.getAttribute('alt') || '').replace(/\s+/g, ' ').slice(0, 70);
    const onScreen = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    let covered = false;
    if (onScreen) {
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const top = document.elementFromPoint(x, y);
      covered = !(top && (top === el || el.contains(top) || top.contains(el)));
    }
    const kind = el.tagName.toLowerCase() + (el.type && /INPUT/.test(el.tagName) ? ':' + el.type : '') + (el.isContentEditable ? ':editable' : '');
    items.push({ kind, label, selector: selector(el), onScreen, covered, disabled: !!el.disabled, value: el.value !== undefined && /INPUT|TEXTAREA|SELECT/.test(el.tagName) && el.type !== 'password' ? String(el.value).slice(0, 60) : undefined, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] });
  }
  const screens = [...document.querySelectorAll('.screen')].filter(s => !s.hidden && getComputedStyle(s).display !== 'none').map(s => s.id);
  // Text moved off the page for screen readers or bots only (a skip link, a table caption, a form's trap field) is not on screen:
  // testers read it as visible words. It is hidden for the moment of reading, then put back.
  const off = [...document.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right + scrollX <= 0; });
  const was = off.map(e => e.style.visibility); off.forEach(e => { e.style.visibility = 'hidden'; });
  const text = document.body.innerText;
  off.forEach((e, i) => { e.style.visibility = was[i]; });
  return { title: document.title, url: location.href, screens, text: text.replace(/\n{3,}/g, '\n\n').trim(), items, viewport: [innerWidth, innerHeight], scroll: [Math.round(scrollY), document.scrollingElement ? document.scrollingElement.scrollHeight : 0] };
}

export class Driver {
  constructor(page) { this.page = page; this.last = []; }
  async scan() { const s = await this.page.evaluate(scan); this.last = s.items; return s; }
  format(s, showCovered = false) {
    const lines = [];
    lines.push(`url: ${s.url}`);
    if (s.screens.length) lines.push(`screen: ${s.screens.join(', ')}`);
    lines.push(`viewport: ${s.viewport.join('x')}  page scroll: ${s.scroll[0]}/${s.scroll[1]}`);
    lines.push('', '--- visible text ---', s.text, '', '--- tappable ---');
    const hidden = s.items.filter(it => it.covered).length;
    s.items.forEach((it, i) => { if (it.covered && !showCovered) return; lines.push(`[${i}] ${it.kind}${it.label ? ' "' + it.label + '"' : ''}  ${it.selector}${it.value ? '  value=' + JSON.stringify(it.value) : ''}${it.disabled ? '  (disabled)' : ''}${!it.onScreen ? '  (off screen: scroll)' : ''}${it.covered ? '  (covered)' : ''}`); });
    if (hidden && !showCovered) lines.push(`(${hidden} more are covered by a sheet or the composer; they are listed with --covered and can still be tapped by index)`);
    return lines.join('\n');
  }
  /** Finds the element for a spec: index, CSS selector, or visible text. Returns {box, selector, label, covered}. */
  async locate(spec) {
    spec = String(spec);
    let handle = null, how = '';
    if (/^\d+$/.test(spec)) {
      if (!this.last.length) await this.scan();
      const it = this.last[Number(spec)];
      if (!it) throw new Error(`No tappable element [${spec}] (the list has ${this.last.length}). Run \`text\` first.`);
      handle = await this.page.$(it.selector); how = `[${spec}] ${it.selector}`;
    } else if (/^(#|\.|\[|css=|[a-z]+[\[.#:>])/i.test(spec) && !/\s{2}/.test(spec)) {
      const sel = spec.replace(/^css=/, '');
      const all = await this.page.$$(sel);
      for (const h of all) { if (await h.isVisible()) { handle = h; break; } }
      if (!handle) handle = all[0] || null;
      how = sel;
    }
    if (!handle) {
      const found = await this.page.evaluateHandle(text => {
        const want = text.toLowerCase().trim();
        const lab = el => (el.getAttribute('aria-label') || (el.labels && el.labels[0] ? el.labels[0].innerText : '') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.value || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const vis = el => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getBoundingClientRect().width > 0;
        const BASE = 'a[href],button,input,textarea,select,summary,[role=button],[role=tab],[role=link],[contenteditable=""],[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
        const els = [...document.querySelectorAll('body *')].filter(vis);
        const clickable = els.filter(el => el.matches(BASE) || getComputedStyle(el).cursor === 'pointer');
        const pick = list => list.find(el => lab(el) === want) || list.find(el => lab(el).includes(want));
        return pick(clickable) || els.filter(el => !el.children.length || el.matches('p,h1,h2,h3,h4,li,span,label')).find(el => lab(el) === want) || els.find(el => (el.innerText || '').toLowerCase().includes(want) && ![...el.children].some(c => (c.innerText || '').toLowerCase().includes(want))) || null;
      }, spec);
      handle = found.asElement();
      how = `text "${spec}"`;
    }
    if (!handle) throw new Error(`Nothing on screen matches ${how || spec}. Run \`text\` to see what is there.`);
    await handle.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
    await sleep(60);
    const info = await handle.evaluate(el => {
      // A link that wraps onto two lines has a box whose middle is between its words: tap the middle of its largest line, as a finger would.
      const rs = [...el.getClientRects()], r = rs.length > 1 ? rs.reduce((a, b) => b.width * b.height > a.width * a.height ? b : a) : el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      const name = e => e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '') : 'nothing';
      return { x, y, w: r.width, h: r.height, covered: !(top && (top === el || el.contains(top) || top.contains(el))), hit: name(top), me: name(el), label: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40) };
    });
    return { ...info, how };
  }
  async tap(spec, { settle = 250 } = {}) {
    const t = await this.locate(spec);
    await this.page.mouse.click(t.x, t.y);
    await sleep(settle);
    return t.covered ? `tapped ${t.how} at (${Math.round(t.x)},${Math.round(t.y)}) but ${t.hit} was on top` : `tapped ${t.how} (${t.me}${t.label ? ' "' + t.label + '"' : ''})`;
  }
  /** Picks an option of a <select> by its visible label or value (Android shows a list dialog for this). */
  async choose(spec, option) {
    const sel = /^\d+$/.test(String(spec)) ? (this.last[Number(spec)] || {}).selector : String(spec);
    if (!sel) throw new Error('No such element: ' + spec);
    await this.page.evaluate(s => document.querySelector(s) && document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), sel);
    const done = await this.page.selectOption(sel, { label: option }).catch(() => this.page.selectOption(sel, { value: option })).catch(() => null);
    if (!done || !done.length) throw new Error(`No option ${JSON.stringify(option)} in ${sel}`);
    await sleep(200);
    return `chose ${JSON.stringify(option)} in ${sel}`;
  }
  async longpress(spec) {
    const t = await this.locate(spec);
    await this.page.mouse.move(t.x, t.y);
    await this.page.mouse.down();
    await sleep(600);
    await this.page.mouse.up();
    await sleep(100);
    const sel = await this.page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      el && el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
      const s = getSelection();
      if (range) { s.removeAllRanges(); s.addRange(range); s.modify('move', 'backward', 'word'); s.modify('extend', 'forward', 'word'); }
      return String(s);
    }, [t.x, t.y]);
    await sleep(150);
    return `long-pressed ${t.how}; selection: ${JSON.stringify(sel)}`;
  }
  async type(text, { into, clear = false, settle = 150 } = {}) {
    if (into) await this.tap(into, { settle: 100 });
    if (clear) { await this.page.keyboard.press('Control+A'); await this.page.keyboard.press('Backspace'); }
    await this.page.keyboard.type(text, { delay: 5 });
    await sleep(settle);
    return `typed ${text.length} characters` + (await this.focusInfo());
  }
  async fill(spec, text) {
    await this.tap(spec, { settle: 100 });
    // A day, time or colour is picked on a phone, not typed: keystrokes into a date field leave a broken value (such a form then
    // sent no day at all). The value is set as a picker sets it, with the events a page listens to.
    const picked = await this.page.evaluate(text => {
      const a = document.activeElement;
      if (!a || a.tagName !== 'INPUT' || !/^(date|time|datetime-local|month|week|color)$/.test(a.type)) return null;
      a.value = text;
      a.dispatchEvent(new Event('input', { bubbles: true }));
      a.dispatchEvent(new Event('change', { bubbles: true }));
      return a.value === text ? 'ok' : 'refused';
    }, text);
    if (picked === 'refused') throw new Error(`that ${spec} does not take "${text}" (a date is YYYY-MM-DD, a time HH:MM)`);
    if (picked) { await sleep(150); return `picked ${text} in ${spec}` + (await this.focusInfo()); }
    await this.page.keyboard.press('Control+A');
    await this.page.keyboard.press('Backspace');
    await this.page.keyboard.type(text, { delay: 5 });
    await sleep(150);
    return `filled ${spec} with ${text.length} characters` + (await this.focusInfo());
  }
  async focusInfo() {
    return this.page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? ` (focus: ${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''})` : ' (nothing focused)'; });
  }
  async key(name) { await this.page.keyboard.press(name); await sleep(200); }
  /** A real DOM selection of `text` inside an editable block, with the events the editor listens to. */
  async select(text, { within } = {}) {
    const r = await this.page.evaluate(({ text, within }) => {
      const roots = within ? [...document.querySelectorAll(within)] : [document.activeElement, ...document.querySelectorAll('[contenteditable="true"], textarea, input')].filter(Boolean);
      for (const root of roots) {
        if (/^(TEXTAREA|INPUT)$/.test(root.tagName)) {
          const i = root.value.indexOf(text);
          if (i < 0) continue;
          root.focus(); root.setSelectionRange(i, i + text.length);
          root.dispatchEvent(new Event('select', { bubbles: true }));
          document.dispatchEvent(new Event('selectionchange'));
          return { ok: true, in: root.tagName.toLowerCase() + (root.id ? '#' + root.id : '') };
        }
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = []; let all = '';
        for (let n = walker.nextNode(); n; n = walker.nextNode()) { nodes.push([n, all.length]); all += n.nodeValue; }
        const i = all.indexOf(text);
        if (i < 0) continue;
        const at = off => { for (let k = nodes.length - 1; k >= 0; k--) if (off >= nodes[k][1]) return [nodes[k][0], off - nodes[k][1]]; return [nodes[0][0], 0]; };
        const [a, ao] = at(i), [b, bo] = at(i + text.length - 1);
        const editable = root.isContentEditable ? root : root.closest('[contenteditable="true"]');
        if (editable) editable.focus();
        const range = document.createRange();
        range.setStart(a, ao); range.setEnd(b, bo + 1);
        const s = getSelection(); s.removeAllRanges(); s.addRange(range);
        const rect = range.getBoundingClientRect();
        for (const type of ['pointerup', 'mouseup', 'touchend']) { try { (editable || root).dispatchEvent(new Event(type, { bubbles: true })); } catch {} }
        document.dispatchEvent(new Event('selectionchange'));
        return { ok: true, in: root.tagName.toLowerCase() + (root.id ? '#' + root.id : '') + (root.dataset && root.dataset.field ? '[data-field=' + root.dataset.field + ']' : ''), rect: [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)] };
      }
      return { ok: false };
    }, { text, within });
    if (!r.ok) throw new Error(`Could not find ${JSON.stringify(text)} in an editable block${within ? ' matching ' + within : ''}. Tap a text block first, or pass --in <selector>.`);
    await sleep(200);
    return `selected ${JSON.stringify(text)} in ${r.in}`;
  }
  async scroll(how = 'down', at) {
    let x = 195, y = 420;
    const size = this.page.viewportSize() || { width: 390, height: 844 };
    x = size.width / 2; y = size.height / 2;
    if (at) { const t = await this.locate(at); x = t.x; y = t.y; }
    await this.page.mouse.move(x, y);
    const step = Math.round(size.height * 0.6);
    const amounts = how === 'top' ? Array(30).fill(-3000) : how === 'bottom' ? Array(30).fill(3000) : how === 'up' ? [-step] : how === 'down' ? [step] : [Number(how)];
    if (amounts.some(n => !Number.isFinite(n))) throw new Error('scroll takes up, down, top, bottom or a number of pixels');
    for (const dy of amounts) { await this.page.mouse.wheel(0, dy); await sleep(how === 'top' || how === 'bottom' ? 20 : 150); }
    await sleep(200);
    return `scrolled ${how}`;
  }
  async waitFor(text, timeout = 10_000) {
    const ok = await this.page.waitForFunction(t => document.body.innerText.toLowerCase().includes(t.toLowerCase()), text, { timeout }).then(() => true, () => false);
    if (!ok) throw new Error(`Timed out waiting for ${JSON.stringify(text)}`);
    return `found ${JSON.stringify(text)}`;
  }
}
