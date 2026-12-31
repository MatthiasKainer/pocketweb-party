// Run with: node --test android/tests/editor-shell.test.cjs
// Exercise the real shell with a controlled native bridge and a minimal DOM.
// This does not require the Android SDK, an AI model, or a network connection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const asset = name => fs.readFileSync(path.join(__dirname, '../app/src/main/assets/ui', name), 'utf8');

function element(tag = 'div', id = '') {
  const names = new Set();
  let text = '';
  const n = {
    id, tagName: tag.toUpperCase(), nodeType: 1, children: [], dataset: {},
    style: { setProperty(k, v) { this[k] = v; } }, handlers: {},
    hidden: true, value: '', contentEditable: 'false', scrollTop: 0,
    getBoundingClientRect() { return this.rect || { top: 0, bottom: 300 }; },
    classList: {
      add(k) { names.add(k); }, remove(k) { names.delete(k); },
      contains(k) { return names.has(k); },
      toggle(k, on) { if (on === undefined) on = !names.has(k); if (on) names.add(k); else names.delete(k); }
    },
    appendChild(child) { this.children.push(child); return child; },
    append(...children) { children.forEach(child => this.appendChild(child)); },
    setAttribute(k, v) { this[k] = v; },
    addEventListener(type, cb) { this.handlers[type] = cb; },
    closest(sel) {
      if (sel === '#' + this.id) return this;
      if (sel === '#site-mount [data-field]' && this.dataset.field) return this;
      if (sel === '#site-mount' && this.dataset.field) return this;
      if (sel === '[data-insert]' && this.dataset.insert !== undefined) return this;
      if (sel === '[data-cmd]' && this.dataset.cmd) return this;
      if (sel === '[data-add]' && this.dataset.add) return this;
      if (sel === '[data-template]' && this.dataset.template) return this;
      if (sel === '[data-chip]' && this.dataset.chip) return this;
      if (sel === '[data-site-chip]' && this.dataset.siteChip) return this;
      if (sel === '[data-nav]' && this.dataset.nav) return this;
      if (sel === '[data-content-add]' && this.dataset.contentAdd) return this;
      if (sel === '[data-remove-content]' && this.dataset.removeContent) return this;
      if (sel === '[data-req-delete]' && this.dataset.reqDelete) return this;
      if (sel === '[data-biz]' && this.dataset.biz) return this;
      if (sel === '[data-kit]' && this.dataset.kit !== undefined) return this;
      if (sel === '[data-edit-rows]' && this.dataset.editRows !== undefined) return this;
      if (sel === '[data-rows-remove]' && this.dataset.rowsRemove !== undefined) return this;
      if (sel === '[data-guest-approve]' && this.dataset.guestApprove) return this;
      if (sel === '[data-guest-delete]' && this.dataset.guestDelete) return this;
      if (sel === '[data-knock-dismiss]' && this.dataset.knockDismiss) return this;
      if (sel === '[data-follow-open]' && this.dataset.followOpen) return this;
      if (sel === '[data-follow-knock]' && this.dataset.followKnock) return this;
      if (sel === '[data-follow-sign]' && this.dataset.followSign) return this;
      if (sel === '[data-follow-remove]' && this.dataset.followRemove) return this;
      if (sel === '[data-follow-site]' && this.dataset.followSite) return this;
      if (sel === '[data-away-suggest]' && this.dataset.awaySuggest) return this;
      if (sel === '[data-collection-page]' && this.dataset.collectionPage !== undefined) return this;
      const data = /^\[data-([a-z-]+)\]$/.exec(sel);
      if (data && this.dataset[data[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase())] !== undefined) return this;
      return null;
    },
    querySelector() { return null; },
    focus() {}, select() {},
    get childNodes() { return this.children; },
    get isContentEditable() { return this.contentEditable === 'true'; },
    get textContent() { return text + this.children.map(child => child.textContent || '').join(''); },
    set textContent(value) { text = ''; this.children = String(value) ? [{ nodeType: 3, textContent: String(value) }] : []; }
  };
  return n;
}
function find(root, pred) {
  if (pred(root)) return root;
  for (const child of root.children || []) {
    const hit = find(child, pred);
    if (hit) return hit;
  }
  return null;
}
async function settle() { for (let i = 0; i < 30; i++) await Promise.resolve(); }

function harness() {
  const nodes = Object.fromEntries([...asset('index.html').matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], element('div', m[1])]));
  const steps = Array.from({ length: 5 }, (_, i) => {
    const n = element('li');
    n.append(element('span'), element('span'));
    n.children[1].textContent = 'Phase ' + i;
    return n;
  });
  const doc = {
    handlers: {}, documentElement: element('html'),
    getElementById: id => nodes[id] || null,
    createElement: tag => element(tag),
    createTextNode: value => ({ nodeType: 3, textContent: String(value) }),
    querySelectorAll(sel) {
      if (sel === '.screen') return Object.values(nodes).filter(n => n.id.startsWith('screen-'));
      if (sel === '#steps li') return steps;
      return [];
    },
    querySelector(sel) {
      if (sel === '#site-mount [contenteditable="true"]') return find(nodes['site-mount'], n => n.contentEditable === 'true');
      return null;
    },
    addEventListener(type, cb) { this.handlers[type] = cb; }
  };
  const requests = [];
  const timers = new Map();
  let nextTimer = 0;
  const win = { PocketBridge: { post: raw => requests.push(JSON.parse(raw)) }, confirm: () => true, innerHeight: 800 };
  const storage = { value: null, getItem() { return this.value; }, setItem(k, v) { this.value = v; } };
  const startTimer = (cb, delay) => { const id = ++nextTimer; timers.set(id, { cb, delay }); return id; };
  const stopTimer = id => timers.delete(id);
  for (const name of ['i18n.js', 'i18n/en.js', 'i18n/de.js', 'draft.js', 'progress.js', 'design.js', 'content.js', 'presets.js', 'retro.js', 'kits.js', 'seed.js']) new Function('globalThis', 'module', asset(name))(win, undefined);
  new Function('window', 'document', 'localStorage', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', asset('app.js'))(win, doc, storage, startTimer, stopTimer, startTimer, stopTimer);
  const take = method => {
    const index = requests.findIndex(r => r.method === method);
    assert.ok(index >= 0, 'expected native request: ' + method);
    return requests.splice(index, 1)[0];
  };
  const respond = (req, payload) => win.PocketNative.__resolve(req.id, JSON.stringify(payload));
  const submit = (kind, words) => {
    const prefix = kind === 'build' ? 'home' : 'editor';
    nodes[prefix + '-input'].value = words;
    nodes[prefix + '-form'].handlers.submit({ preventDefault() {} });
    // A new site starts with the interview; these builds give a name and build at once with a model ready.
    if (kind === 'build') {
      nodes['content-answer'].value = 'Test site';
      click('content-ai');
      while (requests.some(r => r.method === 'models')) respond(take('models'), { ready: true });
    }
  };
  const click = id => doc.handlers.click({ target: typeof id === 'string' ? nodes[id] : id, preventDefault() {} });
  const expire = delay => {
    const entry = [...timers.entries()].find(([, v]) => v.delay === delay);
    assert.ok(entry, 'expected timeout: ' + delay);
    timers.delete(entry[0]); entry[1].cb();
  };
  // Tests of publishing start after the rules were agreed to; the one about the rules takes that away again.
  win.__pocket.state.marks = Object.assign({ 'terms:1': 1 }, win.__pocket.state.marks);
  return { win, doc, nodes, requests, take, respond, submit, click, expire, storage, state: win.__pocket.state };
}

function site(title, heading, sectionTitle = 'First section') {
  return {
    schema: 'pocketweb.site.v2', title, tagline: 'My actual tagline', theme: 'warm',
    design: { font: 'mono', layout: 'grid', radius: 'sharp' },
    pages: [
      { slug: 'home', title: 'Welcome', heading, intro: 'Actual intro', sections: [
        { title: sectionTitle, text: 'Actual section text', video: 'media/clip.mp4', kind: 'text' }
      ] },
      { slug: 'about', title: 'About', heading: 'About this site', intro: 'About text', sections: [] }
    ]
  };
}
async function initialized(plan = null, { model = true } = {}) {
  const h = harness();
  h.respond(h.take('status'), { draft: plan, published: false });
  h.respond(h.take('takePost'), { images: [] });
  // Whether this phone has a writing helper is asked once at start.
  h.respond(h.take('models'), { ready: model });
  await settle();
  // The dashboard's own background reads (notifications seen, the followed sites' cache) are not what these tests look at.
  if (plan) { h.take('noticesSeen'); h.respond(h.take('following'), { ok: true, sites: [], posts: [] }); await settle(); }
  if (plan) h.win.__pocket.show('editor');
  return h;
}

test('build and update render the saved plan immediately, including section titles and design', async () => {
  const h = await initialized();
  h.submit('build', 'Build a garden site');
  await settle();
  assert.equal(h.state.screen, 'loading');
  const build = h.take('build');
  h.win.__pocket.onProgress({ id: build.id, phase: 1, message: 'Writing pages' });
  assert.equal(h.nodes.sub.textContent, 'Writing pages');
  const initial = site('Garden', 'Fresh headline');
  h.respond(build, { ok: true, changed: true, plan: initial, engine: 'nano' });
  await settle();
  assert.equal(h.state.screen, 'editor');
  assert.match(h.nodes['site-mount'].textContent, /Fresh headline/);
  assert.match(h.nodes['site-mount'].textContent, /First section/);
  assert.match(h.nodes['site-mount'].textContent, /My actual tagline/);
  assert.equal(h.nodes['site-mount'].children[0].dataset.font, 'mono');
  h.submit('update', 'Change the heading and section title');
  await settle();
  assert.equal(h.requests.some(r => r.method === 'save'), false, 'unchanged editable should not be saved');
  const update = h.take('update');
  const changed = site('Garden', 'Updated headline', 'Updated section');
  h.respond(update, { ok: true, changed: true, plan: changed });
  await settle();
  assert.equal(h.state.screen, 'editor');
  assert.match(h.nodes['site-mount'].textContent, /Updated headline/);
  assert.match(h.nodes['site-mount'].textContent, /Updated section/);
  assert.notEqual(update.id, build.id);
});

test('cancel targets the active request and shows persisted partial edits', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.submit('update', 'Change heading');
  await settle();
  const first = h.take('update');
  h.submit('update', 'Duplicate tap');
  await settle();
  assert.equal(h.requests.length, 0);
  h.click('cancel-build');
  const cancel = h.take('cancel');
  assert.equal(cancel.params.requestId, first.id);
  h.respond(cancel, { ok: true, active: true });
  h.respond(first, { cancelled: true, changed: true, plan: site('Garden', 'Partial result') });
  await settle();
  assert.equal(h.state.screen, 'editor');
  assert.match(h.nodes['site-mount'].textContent, /Partial result/);
  h.submit('update', 'Retry');
  await settle();
  const next = h.take('update');
  h.respond(first, { ok: true, plan: site('Stale', 'Stale result') });
  h.respond(next, { ok: true, plan: site('Garden', 'Retry result') });
  await settle();
  assert.match(h.nodes['site-mount'].textContent, /Retry result/);
  assert.notEqual(first.id, next.id);
});

test('a missing native response times out visibly and can be retried', async () => {
  const h = await initialized();
  h.submit('build', 'Build a site');
  await settle();
  const first = h.take('build');
  h.expire(270000);
  const cancel = h.take('cancel');
  assert.equal(cancel.params.requestId, first.id);
  h.respond(cancel, { ok: true });
  await settle();
  assert.equal(h.nodes['load-fail'].hidden, false);
  assert.match(h.nodes['fail-text'].textContent, /did not respond/);
  h.respond(first, { ok: true, plan: site('Late', 'Late') });
  await settle();
  assert.equal(h.state.draft, null);
  h.click('fail-retry');
  await settle();
  const retry = h.take('build');
  h.respond(retry, { error: 'Model returned malformed JSON' });
  await settle();
  assert.match(h.nodes['fail-text'].textContent, /malformed JSON/);
  h.click('fail-retry');
  await settle();
  h.respond(h.take('build'), { ok: true, plan: site('Recovered', 'Recovered') });
  await settle();
  assert.equal(h.state.screen, 'editor');
});

test('manual text save completes before an AI update starts', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'title' };
  h.win.__pocket.show('editor');
  const editable = h.doc.querySelector('#site-mount [contenteditable="true"]');
  assert.ok(editable);
  editable.textContent = 'Manual headline';
  h.submit('update', 'Change colors');
  await settle();
  const save = h.take('save');
  assert.equal(save.params.plan.pages[0].heading, 'Manual headline');
  assert.equal(h.requests.some(r => r.method === 'update'), false);
  h.respond(save, { ok: true, plan: save.params.plan });
  await settle();
  const update = h.take('update');
  h.respond(update, { ok: true, plan: site('Garden', 'Manual headline') });
  await settle();
  assert.equal(h.state.screen, 'editor');
});

test('saved section metadata and design survive draft conversion and manual insertion', async () => {
  const h = await initialized();
  const original = site('Garden', 'Headline');
  const d = h.win.PocketDraft.draftFromPlan(original);
  assert.equal(d.pages[0].sections[0].title, 'First section');
  assert.equal(d.pages[0].videos[0], 'media/clip.mp4');
  d.pages[0].paragraphs.splice(1, 0, 'Inserted');
  d.pages[0].sections.splice(0, 0, {});
  const saved = h.win.PocketDraft.mergeDraft(original, d);
  assert.deepEqual(saved.design, original.design);
  assert.equal(saved.pages[0].sections[0].text, 'Inserted');
  assert.equal(saved.pages[0].sections[1].video, 'media/clip.mp4');
  assert.equal(saved.pages[0].sections[1].title, 'First section');
});

test('native errors remain visible until dismissed and survive a later success', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.submit('update', 'Change title');
  await settle();
  h.respond(h.take('update'), { error: 'AI returned malformed JSON. Try a shorter change.' });
  await settle();
  // The failure card says it; no notice lies over the card (seen on Android 15 and 12).
  assert.equal(h.nodes['load-fail'].hidden, false);
  assert.match(h.nodes['fail-text'].textContent, /malformed JSON/);
  assert.equal(h.nodes['error-toast'].hidden, true);
  h.win.__pocket.note('Could not import the photo.', true);
  h.click('fail-retry');
  await settle();
  h.respond(h.take('update'), { ok: true, plan: site('Garden', 'After'), can_undo: true });
  await settle();
  assert.equal(h.nodes['error-toast'].hidden, false);
  assert.match(h.nodes['error-message'].textContent, /import the photo/);
  // Successful edits are silent; a normal status message still auto-hides.
  assert.equal(h.nodes.toast.hidden, true);
  h.win.__pocket.note('Preparing photo…', false);
  h.expire(8000);
  assert.equal(h.nodes['error-toast'].hidden, false);
  h.click('error-dismiss');
  assert.equal(h.nodes['error-toast'].hidden, true);
});

test('successful edit exposes Undo and Redo and restores previous content', async () => {
  const before = site('Garden', 'Before');
  const after = site('Garden', 'After');
  const h = await initialized(before);
  h.submit('update', 'Change heading');
  await settle();
  h.respond(h.take('update'), { ok: true, plan: after, can_undo: true, can_redo: false });
  await settle();
  assert.equal(h.nodes['editor-undo'].disabled, false);
  h.click('editor-undo');
  await settle();
  h.respond(h.take('undo'), { ok: true, plan: before, can_undo: false, can_redo: true });
  await settle();
  assert.match(h.nodes['site-mount'].textContent, /Before/);
  assert.equal(h.nodes['editor-undo'].disabled, true);
  assert.equal(h.nodes['editor-redo'].disabled, false);
  h.click('editor-redo');
  await settle();
  h.respond(h.take('redo'), { ok: true, plan: after, can_undo: true, can_redo: false });
  await settle();
  assert.match(h.nodes['site-mount'].textContent, /After/);
});

test('Rewrite asks for instructions and keeps the selected section on retry', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const cmd = element('button');
  cmd.dataset.cmd = 'rewrite';
  h.click(cmd);
  assert.equal(h.requests.length, 0);
  assert.equal(h.nodes['rewrite-context'].hidden, false);
  assert.match(h.nodes['rewrite-text'].textContent, /Actual section text/);
  h.submit('update', 'Make it concise and friendly');
  await settle();
  const request = h.take('update');
  assert.equal(request.params.rewriteField, 'home:section:0:text');
  assert.equal(request.params.prompt, 'Make it concise and friendly');
  h.respond(request, { error: 'AI returned incomplete text' });
  await settle();
  h.click('fail-retry');
  await settle();
  const retry = h.take('update');
  assert.equal(retry.params.rewriteField, request.params.rewriteField);
  assert.equal(retry.params.prompt, request.params.prompt);
  const updated = site('Garden', 'Before');
  updated.pages[0].sections[0].text = 'Friendly new text';
  h.respond(retry, { ok: true, plan: updated, can_undo: true });
  await settle();
  assert.match(h.nodes['site-mount'].textContent, /Friendly new text/);
  assert.equal(h.nodes['rewrite-context'].hidden, true);
});

test('page-local Add section does not offer a page picker or change another page', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.pageSlug = 'about';
  h.state.selected = { slug: 'about', field: 'title' };
  h.win.__pocket.show('editor');
  const plus = element('button');
  plus.dataset.insert = '1';
  h.click(plus);
  assert.equal(h.nodes['sheet-title'].textContent, 'Add section');
  assert.equal(h.nodes['add-page-tile'].hidden, true);
  assert.equal(h.nodes['blog-template'].hidden, true);
  h.nodes['sheet-input'].value = 'New About section';
  h.nodes['sheet-form'].handlers.submit({ preventDefault() {} });
  await settle();
  const save = h.take('save');
  assert.equal(save.params.plan.pages.length, 2);
  assert.equal(save.params.plan.pages[0].sections[0].text, 'Actual section text');
  // Short words without a full stop are the section's heading, not its text under a heading "New section".
  assert.deepEqual([save.params.plan.pages[1].sections[0].title, save.params.plan.pages[1].sections[0].text], ['New About section', '']);
  h.respond(save, { ok: true, plan: save.params.plan, can_undo: true });
  await settle();
  assert.match(h.nodes['site-mount'].textContent, /New About section/);
});

test('keyboard resize scrolls a focused block inside the canvas without double subtracting IME', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const node = h.doc.querySelector('#site-mount [contenteditable="true"]');
  h.doc.activeElement = node;
  node.rect = { top: 420, bottom: 480 };
  h.nodes['site-mount'].rect = { top: 100, bottom: 300 };
  h.win.innerHeight = 500; // WebView has already shrunk by 300 px.
  h.win.__pocket.setKeyboard(300);
  assert.equal(h.doc.documentElement.style['--kb'], '0px');
  assert.equal(h.doc.documentElement.classList.contains('editing-text'), true);
  h.expire(60);
  assert.ok(h.nodes['site-mount'].scrollTop > 0);
});

test('the app toolbar drops below the block while text is selected, so the system Cut/Copy/Paste bar cannot cover it', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const node = h.doc.querySelector('#site-mount [contenteditable="true"]');
  const tb = element('div'); node.contains = n => n === text;
  const text = { nodeType: 3 };
  const pick = collapsed => { h.win.getSelection = () => ({ rangeCount: 1, isCollapsed: collapsed, anchorNode: text }); h.doc.handlers.selectionchange(); };
  const query = h.doc.querySelector;
  h.doc.querySelector = sel => sel === '#site-mount .tb' ? tb : query.call(h.doc, sel);
  assert.match(asset('app.css'), /\.tb\.below\{top:auto;bottom:-\d+px\}/);
  pick(false);
  assert.equal(tb.classList.contains('below'), true);
  pick(true);
  assert.equal(tb.classList.contains('below'), false);
  // Near the bottom of the canvas the block scrolls up so the toolbar stays in view.
  node.rect = { top: 200, bottom: 280 }; h.nodes['site-mount'].rect = { top: 100, bottom: 300 };
  pick(false);
  assert.equal(h.nodes['site-mount'].scrollTop, 64);
});

test('late focusout from a previous editor render never reverts a newly saved edit', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'title' };
  h.win.__pocket.show('editor');
  const stale = h.doc.querySelector('#site-mount [contenteditable="true"]');
  h.submit('update', 'Change heading');
  await settle();
  h.respond(h.take('update'), { ok: true, plan: site('Garden', 'After'), can_undo: true });
  await settle();
  h.doc.handlers.focusout({ target: stale, relatedTarget: null });
  await settle();
  assert.equal(h.requests.some(r => r.method === 'save'), false);
  assert.match(h.nodes['site-mount'].textContent, /After/);
});

test('typing is saved after a short pause, so Undo takes back small steps; marks inside a link never become asterisks', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const node = h.doc.querySelector('#site-mount [contenteditable="true"]');
  h.doc.activeElement = node;
  const text = v => ({ nodeType: 3, textContent: v });
  const mark = (tag, kids, href) => ({ nodeType: 1, tagName: tag, childNodes: kids, getAttribute: () => href || '', get textContent() { return kids.map(k => k.textContent).join(''); } });
  node.children = [text('I photograph '), mark('A', [text('weddings in '), mark('STRONG', [text('natural light')])], 'https://jun.example'), text('.')];
  h.doc.handlers.input({ target: node });
  assert.equal(h.requests.some(r => r.method === 'save'), false, 'not saved on every key');
  h.expire(1500);
  await settle();
  const saved = h.take('save').params.plan.pages[0].sections[0].text;
  assert.equal(saved, 'I photograph [weddings in natural light](https://jun.example).');
});

test('rewrite reveals its composer BEFORE focus even with an active text keyboard', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const node = h.doc.querySelector('#site-mount [contenteditable="true"]');
  h.doc.activeElement = node;
  h.win.innerHeight = 500;
  h.win.__pocket.setKeyboard(300);
  assert.equal(h.doc.documentElement.classList.contains('editing-text'), true);
  let focused = false;
  h.nodes['editor-input'].focus = () => {
    assert.equal(h.doc.documentElement.classList.contains('rewriting'), true);
    assert.equal(h.doc.documentElement.classList.contains('editing-text'), false);
    assert.equal(h.nodes['rewrite-context'].hidden, false);
    h.doc.activeElement = h.nodes['editor-input'];
    focused = true;
  };
  const cmd = element('button');
  cmd.dataset.cmd = 'rewrite';
  h.click(cmd);
  assert.equal(focused, true);
  assert.equal(h.doc.documentElement.classList.contains('editing-text'), false);
  assert.match(asset('app.css'), /\.editing-text:not\(\.rewriting\) \.app\.editor #editor-dock\{display:none\}/);
});

test('photo, video and gallery from an inline plus use its exact insertion position', async () => {
  for (const kind of ['photo', 'video', 'gallery']) {
    const plan = site('Garden', 'Before');
    plan.pages[1].sections = [{ title: 'First', text: 'One' }, { title: 'Second', text: 'Two' }];
    const h = await initialized(plan);
    h.state.pageSlug = 'about';
    h.state.selected = null;
    h.win.__pocket.show('editor');
    const plus = find(h.nodes['site-mount'], n => n.dataset && n.dataset.insert === '2');
    assert.ok(plus, 'a real insertion handle exists after the first section');
    h.click(plus);
    const media = element('button');
    if (kind === 'gallery') media.dataset.template = kind;
    else media.dataset.add = kind;
    h.click(media);
    await settle();
    const req = h.take('addMedia');
    assert.equal(req.params.slug, 'about');
    assert.equal(req.params.insertAt, 1);
    assert.equal(req.params.kind, kind);
    assert.equal(req.params.multiple, kind === 'gallery');
    assert.equal(h.nodes.sheet.hidden, true);
    h.respond(req, { ok: true, message: 'Choose a file' });
    await settle();
    const inserted = { title: 'New media', text: 'Imported' };
    if (kind === 'video') inserted.video = 'media/new.mp4';
    else inserted.image = 'media/new.jpg';
    plan.pages[1].sections.splice(1, 0, inserted);
    h.win.__pocket.onPlan({ draft: plan, can_undo: true });
    const section = find(h.nodes['site-mount'], n => n.dataset && n.dataset.sectionIndex === '1');
    assert.match(section.textContent, /New media/);
    const mediaNode = find(section, n => n.src === (kind === 'video' ? '/media/new.mp4' : '/media/new.jpg'));
    assert.ok(mediaNode, 'media must render inside the inserted section');
    assert.equal(h.state.pageSlug, 'about');
  }
});

test('normal media feedback is transient but errors remain copyable', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.win.__pocket.note('Preparing photo…', false);
  assert.equal(h.nodes.toast.hidden, false);
  assert.equal(h.nodes['error-toast'].hidden, true);
  h.win.__pocket.note('Could not read the file', true);
  assert.match(h.nodes['error-message'].textContent, /Could not read/);
  h.win.__pocket.note('Added photo', false);
  assert.equal(h.nodes['error-toast'].hidden, false);
  assert.match(h.nodes['error-message'].textContent, /Could not read/);
  h.expire(8000);
  assert.equal(h.nodes.toast.hidden, true);
  assert.equal(h.nodes['error-toast'].hidden, false);
});

test('updated card and background colors render independently, with readable text and no success toast', async () => {
  const before = site('Garden','Before');
  before.theme = 'night';
  const h = await initialized(before);
  h.submit('update', 'The cards are still blue, should be gray');
  await settle();
  const after = JSON.parse(JSON.stringify(before));
  after.design = {background:'#000000',foreground:'#ffffff',card:'#d9d9d9',soft:'#cccccc',accent:'#ffffff'};
  h.respond(h.take('update'), {ok:true, changed:true, plan:after, can_undo:true, engine:'local'});
  await settle();
  const root = h.nodes['site-mount'].children[0];
  assert.equal(root.style['--s-bg'], '#000000');
  assert.equal(root.style['--s-card'], '#d9d9d9');
  assert.equal(root.style['--s-card-ink'], '#000000');
  assert.equal(root.style['--s-mist'], '#cccccc');
  assert.equal(root.style['--s-soft-ink'], '#000000');
  assert.equal(h.nodes.toast.hidden, true);
  assert.equal(h.nodes['editor-undo'].disabled, false);
});

test('native measured keyboard overlap takes priority and the composer has additional clearance', async () => {
  const h = await initialized(site('Garden','Before'));
  h.doc.activeElement = h.nodes['editor-input'];
  h.win.innerHeight = 500;
  h.win.__pocket.setKeyboard(300, 11);
  assert.equal(h.doc.documentElement.style['--kb'], '11px');
  assert.match(asset('app.css'), /\.keyboard-open \.app\.editor\{bottom:calc\(var\(--kb\) \+ 12px\)\}/);
  assert.match(asset('app.css'), /#editor-dock\{padding-bottom:24px\}/);
  h.win.innerHeight = 800;
  h.win.__pocket.setKeyboard(0,0);
  assert.equal(h.doc.documentElement.style['--kb'], '0px');
});

test('scoped design overrides survive the draft model and manual saves', async () => {
  const plan=site('Garden','Before');
  plan.design.styles={'heading.size':28,'card.radius':14};
  plan.pages[0].styles={'page.background':'#111111','heading.color':'#ffffff'};
  plan.pages[0].sections[0].styles={'card.radius':0,'text.size':18};
  const h=await initialized(plan);
  const root=h.nodes['site-mount'].children[0];
  assert.equal(root.style['--pw-heading-size'],'28.000px');
  assert.equal(root.style['--pw-page-background'],'#111111');
  const section=find(root,n=>n.dataset&&n.dataset.sectionIndex==='0');
  assert.equal(section.style['--pw-card-radius'],'0.000px');
  assert.equal(section.style['--pw-text-size'],'18.000px');
  assert.equal(h.win.PocketDraft.mergeDraft(plan,h.state.draft).pages[0].styles['page.background'],'#111111');
  assert.equal(h.win.PocketDraft.mergeDraft(plan,h.state.draft).pages[0].sections[0].styles['card.radius'],0);
  assert.equal(h.win.PocketDraft.mergeDraft(plan,h.state.draft).design.styles['heading.size'],28);
});

test('a newly added page becomes the visible page and appears in navigation', async () => {
  const plan=site('Garden','Before');
  const h=await initialized(plan);
  h.submit('update','Add a blog page');
  await settle();
  const after=JSON.parse(JSON.stringify(plan));
  after.pages.push({slug:'blog',title:'Blog',heading:'Ideas',intro:'Posts',sections:[{title:'First post',text:'Write here.'}]});
  h.respond(h.take('update'),{ok:true,changed:true,plan:after,pageSlug:'blog',can_undo:true});
  await settle();
  assert.equal(h.state.pageSlug,'blog');
  assert.match(h.nodes['site-mount'].textContent,/First post/);
  const nav=find(h.nodes['site-mount'],n=>n.dataset&&n.dataset.nav==='blog');
  assert.ok(nav);
  assert.equal(nav.textContent,'Blog');
  assert.equal(h.nodes['editor-undo'].disabled,false);
});

test('design adapter rejects invalid style values rather than injecting CSS', async () => {
  const h=await initialized(site('Garden','Before'));
  const n=element('div');
  h.win.PocketDesign.apply(n,{'card.background':'url(https://evil.example)','heading.size':9999,'nav.position':'sticky','card.radius':0});
  assert.equal(n.style['--pw-card-background'],undefined);
  assert.equal(n.style['--pw-heading-size'],undefined);
  assert.equal(n.style['--pw-nav-position'],'sticky');
  assert.equal(n.style['--pw-card-radius'],'0.000px');
});

test('thirty interview types, creation phrases and existing blog navigation distinguish entries', async () => {
  const h=await initialized(site('Garden','Before'));
  const types=h.win.PocketContent.types;
  assert.equal(types.length,30);
  assert.equal(new Set(types.map(t=>t.id)).size,30);
  assert.equal(h.win.PocketContent.match('Add another blog post').type.id,'blog-post');
  assert.equal(h.win.PocketContent.match('a new blog post').type.id,'blog-post');
  assert.equal(h.win.PocketContent.match('Add a project page').type.id,'project');
  assert.equal(h.win.PocketContent.match('Add a blog page'),null);
  assert.equal(h.win.PocketContent.match('Rewrite the blog post'),null);
  assert.equal(h.win.PocketContent.match('Make the page black'),null);
});

test('conversational blog interview uses the entire brief for writing a new article', async () => {
  const p=site('Garden','Before');
  p.pages.push({slug:'blog',title:'Blog',heading:'Blog',intro:'News',sections:[{title:'Old article',text:'Keep me'}]});
  const h=await initialized(p);
  h.submit('update','Add a new blog post about open web');
  assert.equal(h.nodes['content-interview'].hidden,false);
  assert.match(h.nodes['content-chat'].textContent,/title in mind/);
  assert.match(h.nodes['content-chat'].textContent,/open web/);
  assert.equal(h.nodes['content-parent'].value,'blog');
  assert.equal(h.requests.some(r=>r.method==='update'),false);
  async function answer(value,question){
    h.nodes['content-answer'].value=value;
    h.nodes['content-form'].handlers.submit({preventDefault(){}});
    await settle();
    const req=h.requests.find(r=>r.method==='interviewQuestion');
    if(req){
      assert.ok(req.params.brief.length);
      h.respond(h.take('interviewQuestion'),{question:question||req.params.next});
      await settle();
    }
  }
  await answer('Open web matters','How has AI affected the open web?');
  assert.match(h.nodes['content-chat'].textContent,/How has AI affected the open web/);
  await answer('Data moved to corporate platforms.','How should we open this story?');
  await answer('A story','What change do you want to encourage?');
  await answer('People can reclaim control of their data.','How should the article end?');
  await answer('Upbeat');
  assert.match(h.nodes['content-chat'].textContent,/enough to write a draft/);
  assert.match(h.nodes['content-chat'].textContent,/A story/);
  h.click('content-ai');await settle();
  const req=h.take('createContent');
  assert.equal(req.params.draft.parent,'blog');
  assert.equal(req.params.draft.title,'Open web matters');
  assert.equal(req.params.draft.sections.length,0);
  assert.equal(req.params.polish,true);
  assert.equal(req.params.brief.length,6);
  assert.equal(req.params.brief[3].answer,'A story');
  assert.equal(req.params.brief[5].answer,'Upbeat');
  const after=JSON.parse(JSON.stringify(p));
  after.pages[2].sections.push({title:'Blog',text:'Browse entries',kind:'collection'});
  after.pages.push({slug:'blog-open-web',parent:'blog',content_type:'blog-post',title:'Open web matters',heading:'Open web matters',intro:'A web of independent voices is worth protecting.',sections:[{title:'',text:'Imagine a web where we own the places we publish.',kind:'prose'}]});
  h.win.__pocket.onProgress({id:req.id,phase:2,message:'Article ready.',preview:after,pageSlug:'blog-open-web'});
  assert.match(h.nodes['loading-preview'].textContent,/Imagine a web/);
  assert.equal(h.state.plan.pages.length,p.pages.length);
  h.respond(req,{ok:true,plan:after,pageSlug:'blog-open-web',changed:true,can_undo:true});
  await settle();
  assert.equal(h.state.pageSlug,'blog-open-web');
  assert.equal(h.state.interview,null);
  assert.equal(h.state.plan.pages[2].sections[0].text,'Keep me');
  assert.equal(h.nodes['content-interview'].hidden,true);
  assert.match(h.nodes['site-mount'].textContent,/Imagine a web/);
  assert.ok(!h.nodes['site-mount'].textContent.includes('Section 1'));
});

test('article writing failure retains conversation and retries without saving notes', async () => {
  const h=await initialized(site('Garden','Before'));
  h.submit('update','Add a new blog post about gardening');
  h.nodes['content-answer'].value='Garden notes';
  h.nodes['content-form'].handlers.submit({preventDefault(){}});
  await settle();
  const q=h.take('interviewQuestion');h.respond(q,{question:q.params.next});await settle();
  h.nodes['content-answer'].value='Write about learning to grow tomatoes.';
  h.click('content-ai');await settle();
  const req=h.take('createContent');
  assert.equal(req.params.brief.length,3);
  assert.equal(req.params.polish,true);
  h.respond(req,{error:'Could not write article'});await settle();
  assert.ok(h.state.interview);
  assert.equal(h.state.plan.pages.length,2);
  h.click('fail-retry');await settle();
  const retry=h.take('createContent');
  assert.deepEqual(retry.params.brief,req.params.brief);
  assert.equal(retry.params.polish,true);
});

test('loading preview shows the actual saved page and only validated staged plans', async () => {
  const p=site('Garden','Before');
  const h=await initialized(p);
  h.submit('update','Make this webpage black');await settle();
  const req=h.take('update');
  assert.match(h.nodes['loading-preview'].textContent,/Before/);
  assert.equal(h.nodes['loading-preview-label'].textContent,'Current site');
  const after=JSON.parse(JSON.stringify(p));
  after.pages[0].heading='New staged heading';
  after.pages[0].styles={'page.background':'#000000','page.color':'#ffffff'};
  h.win.__pocket.onProgress({id:'stale',phase:2,preview:after,pageSlug:'home'});
  assert.match(h.nodes['loading-preview'].textContent,/Before/);
  h.win.__pocket.onProgress({id:req.id,phase:2,preview:after,pageSlug:'home'});
  assert.match(h.nodes['loading-preview'].textContent,/New staged heading/);
  assert.equal(h.nodes['loading-preview-label'].textContent,'Preview of changes');
  assert.equal(h.nodes['loading-preview'].children[0].style['--s-bg'],'#000000');
  assert.equal(h.state.plan.pages[0].heading,'Before');
  // A repair notification has no preview and must leave the accepted draft visible.
  h.win.__pocket.onProgress({id:req.id,phase:2,message:'Correcting the rejected response'});
  assert.match(h.nodes['loading-preview'].textContent,/New staged heading/);
  const next=JSON.parse(JSON.stringify(after));
  next.pages[1].title='About Me';
  next.pages[1].heading='New staged about heading';
  h.win.__pocket.onProgress({id:req.id,phase:2,preview:next,pageSlug:'about'});
  assert.match(h.nodes['loading-preview'].textContent,/New staged about heading/);
  assert.match(h.nodes['loading-preview'].textContent,/About Me/);
  assert.equal(h.state.plan.pages[0].heading,'Before');
  assert.notEqual(h.state.plan.pages[1].title,'About Me');
  h.respond(req,{ok:true,plan:next,changed:true,pageSlug:'about'});await settle();
  assert.equal(h.state.plan.pages[0].heading,'New staged heading');
  assert.equal(h.state.plan.pages[1].title,'About Me');
});

test('collection pagination and metadata survive manual saves with more than six pages', async () => {
  const p=site('Garden','Before');
  p.pages.push({slug:'blog',title:'Blog',heading:'Blog',intro:'News',sections:[{title:'Posts',text:'Browse',kind:'collection'}]});
  for(let n=1;n<=7;n++)p.pages.push({slug:'post-'+n,parent:'blog',content_type:'blog-post',title:'Post '+n,heading:'Post '+n,intro:'Summary '+n,sections:[]});
  const h=await initialized(p);
  h.state.pageSlug='blog';h.state.selected=null;h.win.__pocket.show('editor');
  assert.match(h.nodes['site-mount'].textContent,/Post 7/);
  assert.equal(find(h.nodes['site-mount'],n=>n.dataset&&n.dataset.nav==='post-1'),null);
  const next=find(h.nodes['site-mount'],n=>n.dataset&&n.dataset.collectionPage==='1');
  assert.ok(next);h.click(next);
  assert.match(h.nodes['site-mount'].textContent,/Post 1/);
  assert.equal(find(h.nodes['site-mount'],n=>n.dataset&&n.dataset.nav==='post-7'),null);
  const merged=h.win.PocketDraft.mergeDraft(p,h.state.draft);
  assert.equal(merged.pages.length,10);
  assert.equal(merged.pages[9].parent,'blog');
  assert.equal(merged.pages[2].sections[0].kind,'collection');
});

test('preview loads the selected real page without a nonexistent native read action', async () => {
  const h=await initialized(site('Garden','Before'));
  h.state.pageSlug='about';h.state.selected=null;h.win.__pocket.show('editor');
  h.click('preview-btn');await settle();
  assert.equal(h.requests.some(r=>r.method==='read'),false);
  assert.equal(h.state.preview,true);
  // The real page, under a line that says what it is.
  assert.match(h.nodes['site-mount'].children[1].src,/^\/pages\/about\.html\?v=/);
  assert.match(h.nodes['site-mount'].children[0].textContent,/as visitors will see it/);
  h.click('preview-btn');await settle();
  assert.equal(h.state.preview,false);
});

test('header name is directly editable, preserving other fields', async () => {
  const p=site('Portfolio - [Your Name]','Before');
  const h=await initialized(p);
  h.state.selected={slug:'home',field:'site-title'};
  h.win.__pocket.show('editor');
  const node=find(h.nodes['site-mount'],n=>n.dataset&&n.dataset.field==='site-title');
  assert.equal(node.contentEditable,'true');
  node.textContent='Portfolio - vanilla';
  h.doc.handlers.focusout({target:node,relatedTarget:null});
  await settle();
  const req=h.take('save');
  assert.equal(req.params.plan.title,'Portfolio - vanilla');
  assert.equal(req.params.plan.pages[0].heading,'Before');
  h.respond(req,{ok:true,plan:req.params.plan});
  await settle();
});

test('all 300 site templates, the 24 everyday palettes and every style are available and transmitted to creation',async()=>{
  const h=await initialized();
  const c=h.win.PocketPresets;
  assert.equal(c.archetypes.length*c.layouts.length,300);
  assert.equal(c.themes.filter(t=>!t.retro).length,24);
  assert.equal(h.nodes['site-type'].children.length,31);
  assert.equal(h.nodes['site-layout'].children.length,11);
  assert.equal(h.nodes['site-theme'].children.length,25);
  h.nodes['site-type'].value='photography';
  h.nodes['site-layout'].value='showcase';
  h.nodes['site-theme'].value='mint';
  h.submit('build','A new website');
  await settle();
  const req=h.take('build');
  // Style: left to the words, then plain and modern, then the retro worlds.
  assert.deepEqual(h.nodes['site-world'].children.slice(0,2).map(o=>o.value),['','none']);
  assert.equal(h.nodes['site-world'].children.length,2+h.win.PocketRetro.worlds.length);
  assert.deepEqual(req.params.preset,{archetype:'photography',layout:'showcase',theme:'mint',world:''});
});

test('publish screen displays the real public path and does not ask for a subdomain',async()=>{
  const h=await initialized(site('Garden','Before'));
  const actual='https://pocketweb.party/s/'+'a'.repeat(64)+'/';
  h.state.publicAddress=actual;
  h.win.__pocket.show('publish');
  assert.equal(h.nodes.address.textContent,actual);
  assert.equal(h.nodes['address-label'].textContent,'Public address');
  assert.ok(!asset('index.html').includes('.pocket.web'));
  h.state.visibility='link';h.win.__pocket.show('publish');
  assert.equal(h.nodes['address-label'].textContent,'Local Wi-Fi link');
  h.click('do-publish');await settle();
  const req=h.take('publish');
  assert.equal(req.params.visibility,'link');
});

test('first creation previews the staged template without adopting it until a validated save', async () => {
  const h=await initialized();
  h.submit('build','Create a blog');
  await settle();
  const req=h.take('build');
  const template=site('Blog','Starter headline');
  h.win.__pocket.onProgress({id:req.id,phase:1,message:'Your website structure is ready.',preview:template,pageSlug:'home'});
  assert.match(h.nodes['loading-preview'].textContent,/Starter headline/);
  assert.equal(h.state.plan,null);
  assert.equal(h.state.draft,null);
  const completed=site('Blog','Independent writing');
  h.win.__pocket.onProgress({id:req.id,phase:2,message:'Page ready.',preview:completed,pageSlug:'home'});
  assert.match(h.nodes['loading-preview'].textContent,/Independent writing/);
  assert.equal(h.state.plan,null);
  h.respond(req,{ok:true,plan:completed,changed:true,can_undo:true,warning:'Created the site. Some starter text remains on About.'});
  await settle();
  assert.equal(h.state.screen,'editor');
  assert.match(h.nodes['site-mount'].textContent,/Independent writing/);
  assert.match(h.nodes['error-message'].textContent,/starter text remains on About/);
  assert.equal(h.state.canUndo,true);
});

test('every layout survives generation and is rendered with its own structural appearance', async()=>{
  const h=await initialized();
  const catalog=h.win.PocketPresets;
  const visual=new Set(['showcase','magazine','scrapbook']);
  for(const layout of catalog.layouts){
    const p=site('Garden','A garden site');
    p.design={font:layout.font,layout:layout.id,radius:layout.radius,spacing:layout.spacing};
    p.pages[0].sections.push({title:'Seasonal journal',text:'Notes from the garden',kind:'text'});
    // Each layout is a first site of its own (over an existing one, Start new would keep it first).
    h.state.draft=null;h.state.plan=null;
    h.submit('build','Create a garden website');await settle();
    const req=h.take('build');
    h.win.__pocket.onProgress({id:req.id,phase:2,preview:p,pageSlug:'home'});
    const preview=h.nodes['loading-preview'].children[0];
    assert.equal(preview.dataset.layout,layout.id);
    assert.equal(preview.dataset.font,layout.font);
    assert.equal(preview.dataset.radius,layout.radius);
    h.respond(req,{ok:true,plan:p,changed:true});await settle();
    const root=h.nodes['site-mount'].children[0];
    const hero=find(root,n=>n.className==='s-hero');
    const art=find(root,n=>n.className==='s-art');
    assert.equal(root.dataset.layout,layout.id);
    // The layout's look comes from the published page's own rules (layout-editor.css is generated from them), and the
    // drawing sits after the words in the header as on the page: the layout's rules move it (showcase puts it first).
    assert.ok(asset('layout-editor.css').includes('[data-layout='+layout.id+']'));
    assert.equal(!!art,visual.has(layout.id));
    if(art)assert.equal(hero.children[hero.children.length-1],art);
    assert.equal(!!find(root,n=>n.className==='s-entry-number'),['terminal','index'].includes(layout.id));
    const saved=h.win.PocketDraft.mergeDraft(p,h.state.draft);
    assert.equal(saved.design.layout,layout.id);
    assert.equal(saved.pages[0].sections.length,2);
  }
});


test('native edit tool registry and agent capability catalog stay in sync', () => {
  const root=path.join(__dirname,'../..');
  const native=fs.readFileSync(path.join(root,'mobile-core/src/edit_tools.rs'),'utf8');
  const agent=fs.readFileSync(path.join(root,'android/app/src/main/java/dev/pocketweb/app/EditAgent.kt'),'utf8');
  const declared=[...native.matchAll(/^\s*\w+\s*=>\s*"([a-z_]+)"\s*\{/gm)].map(x=>x[1]).sort();
  const described=[...agent.matchAll(/^\s*Tool\("([a-z_]+)",/gm)].map(x=>x[1]).filter(x=>!['inspect_page','inspect_image','start_content','respond'].includes(x));
  described.push('move_section'); // native backward compatibility; agent uses relocate_section
  assert.ok(declared.length>=18);
  assert.deepEqual(described.sort(),declared);
});

test('staged menu rename and move update navigation without saving the draft early', async () => {
  const p=site('My Portfolio','Projects');
  p.pages[0].title='Projects';
  p.pages[1].title='Portfolio';
  p.pages.push({slug:'portfolio-2',title:'Portfolio',heading:'About Me',intro:'Welcome',sections:[]});
  p.pages.push({slug:'blog',title:'Blog',heading:'Blog',intro:'Updates',sections:[]});
  const h=await initialized(p);
  h.state.pageSlug='portfolio-2';
  h.submit('update','Rename the second portfolio menu item to about and move it to the end');await settle();
  const req=h.take('update');
  const after=JSON.parse(JSON.stringify(p));
  const moved=after.pages.splice(2,1)[0];moved.title='About';after.pages.push(moved);
  h.win.__pocket.onProgress({id:req.id,phase:2,preview:after,pageSlug:'portfolio-2'});
  const preview=h.nodes['loading-preview'];
  const links=find(preview,n=>n.className==='s-links');
  assert.ok(links);
  assert.deepEqual(links.children.map(n=>n.textContent),['Projects','Portfolio','Blog','About']);
  assert.deepEqual(h.state.plan.pages.map(p=>p.title),['Projects','Portfolio','Portfolio','Blog']);
  h.respond(req,{ok:true,plan:after,changed:true,pageSlug:'portfolio-2'});await settle();
  assert.equal(h.state.pageSlug,'portfolio-2');
  assert.deepEqual(h.state.plan.pages.map(p=>p.title),['Projects','Portfolio','Blog','About']);
});


test('a visual style bundle applies layout, decorations and section composition per page in staged previews',async()=>{
  const p=site('Personal','Welcome');
  const h=await initialized(p);
  h.submit('update','Seite ist zu langweilig, mach sie wie eine alte GeoCities Seite');await settle();
  const req=h.take('update');
  const after=JSON.parse(JSON.stringify(p));
  after.pages[0].styles={'page.layout':'stack','page.pattern':'stars','page.pattern_color':'#ffffff','hero.art':'hide','heading.font':'handwritten','nav.link_border_style':'outset','card.radius':0};
  after.pages[0].sections[0].styles={'card.layout':'media-top','section.span':'full'};
  h.win.__pocket.onProgress({id:req.id,phase:2,preview:after,pageSlug:'home'});
  const view=h.nodes['loading-preview'].children[0];
  assert.equal(view.dataset.layout,'stack');
  assert.match(view.style['--pw-page-pattern'],/radial-gradient/);
  assert.match(view.style['--pw-heading-font'],/Comic Sans/);
  assert.equal(find(view,n=>n.className==='s-art'),null);
  const feature=find(view,n=>n.className==='s-feature');
  const slot=find(view,n=>n.className==='s-section-slot');
  assert.equal(feature.dataset.cardLayout,'media-top');
  assert.equal(slot.style['--pw-section-span'],'1 / -1');
  assert.equal(h.state.plan.pages[0].styles,undefined);
  h.respond(req,{ok:true,plan:after,changed:true});await settle();
  assert.equal(h.state.plan.pages[0].styles['page.pattern'],'stars');
});

test('recently imported photo and prior requests are retained; article handoff keeps the original page intact',async()=>{
  const p=site('Portfolio','Work');
  const h=await initialized(p);
  h.submit('update','Make the title clearer');await settle();
  const first=h.take('update');
  const renamed=JSON.parse(JSON.stringify(p));renamed.pages[0].heading='My creative work';
  h.respond(first,{ok:true,plan:renamed,changed:true});await settle();
  const photographed=JSON.parse(JSON.stringify(renamed));
  photographed.pages[0].sections.push({title:'Photo',text:'My painting',image:'media/painting.jpg'});
  h.win.__pocket.onPlan({draft:photographed});
  h.submit('update','Ich will einen Artikel dazu schreiben');await settle();
  const request=h.take('update');
  assert.deepEqual(request.params.editorContext.recent_media,{page:'home',photos:['media/painting.jpg']});
  assert.equal(request.params.editorContext.history[0].request,'Make the title clearer');
  h.respond(request,{ok:true,plan:photographed,changed:false,contentHandoff:{type:'blog-post',request:'Ich will einen Artikel dazu schreiben',source_page:'home',photos:['media/painting.jpg']}});await settle();
  assert.equal(h.nodes['content-interview'].hidden,false);
  assert.match(h.nodes['content-chat'].textContent,/Artikel dazu/);
  assert.match(h.nodes['content-source-label'].textContent,/1 photo/);
  assert.equal(h.nodes['content-source-photos'].children[0].src,'/media/painting.jpg');
  h.nodes['content-answer'].value='Mein Bild';
  h.click('content-ai');await settle();
  const writing=h.take('createContent');
  assert.equal(writing.params.sourcePage,'home');
  assert.deepEqual(writing.params.sourcePhotos,['media/painting.jpg']);
  assert.equal(h.state.plan.pages.length,p.pages.length);
  assert.equal(h.state.plan.pages[0].sections.length,photographed.pages[0].sections.length);
});

test('unsupported image generation and conversational answers do not change the saved site',async()=>{
  const p=site('Portfolio','Work');
  const h=await initialized(p);
  h.submit('update','Generiere ein Bild');await settle();
  const req=h.take('update');
  h.respond(req,{ok:true,plan:p,changed:false,assistantReply:'Ich kann hier keine Bilder generieren. Du kannst ein Foto auswählen.'});await settle();
  assert.equal(h.state.screen,'editor');
  assert.equal(h.nodes['assistant-history'].hidden,false);
  assert.equal(h.nodes['assistant-history'].open,true);
  assert.match(h.nodes['assistant-log'].textContent,/keine Bilder generieren/);
  assert.deepEqual(h.state.plan,p);
  h.submit('update','Warum nicht?');await settle();
  const followup=h.take('update');
  assert.match(followup.params.editorContext.history[0].reply,/keine Bilder generieren/);
});

test('Android writing types stay aligned with the model handoff catalog',()=>{
  const root=path.join(__dirname,'../..');
  const native=fs.readFileSync(path.join(root,'android/app/src/main/java/dev/pocketweb/app/AgentContext.kt'),'utf8');
  const names=native.match(/val contentTypes=setOf\(([^)]+)\)/)[1];
  const types=[...names.matchAll(/"([^"]+)"/g)].map(m=>m[1]).sort();
  const g={};new Function('globalThis',asset('content.js'))(g);
  assert.deepEqual(types,g.PocketContent.types.map(t=>t.id).sort());
});

test('home shows the site and its visitor counts above the ideas once a site exists', async () => {
  const empty = await initialized();
  assert.equal(empty.nodes.dash.hidden, true);
  assert.equal(empty.nodes['home-hero'].hidden, false);

  const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
  const stats = { total: { visitors: 40, visits: 90, away: 6, knocks: 2 }, days: {
    [day(0)]: { visitors: 3, visits: 5, pages: { '/': 2, '/pages/about.html': 3 }, away: 2, knocks: 1 },
    [day(2)]: { visitors: 6, visits: 9, pages: { '/': 9 }, feed: 4 },
    [day(9)]: { visitors: 31, visits: 76, away: 4, knocks: 1 },
  } };
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', stats });
  await settle();
  assert.equal(h.nodes.dash.hidden, false);
  assert.equal(h.nodes['home-hero'].hidden, true);
  assert.equal(h.nodes['dash-name'].textContent, 'Garden');
  assert.equal(h.nodes['dash-state'].textContent, 'Online');
  assert.deepEqual(h.nodes['dash-tiles'].children.map(tile => tile.textContent), ['3Visitors today', '9Last 7 days', '40All time']);
  const bars = h.nodes['dash-week'].children;
  assert.equal(bars.length, 7);
  assert.deepEqual([4, 5, 6].map(i => bars[i].children[0].style['--share']), ['1', '0', '0.5']);
  // People who found the site closed are told apart from the visitor tiles, so the numbers do not contradict each other.
  assert.deepEqual(h.nodes['dash-facts'].children.map(row => row.textContent), [
    '2 more people came by this week while your phone was away and found your site closed (they are not in the counts above). A phone left on, online and charging keeps your site open; your note for visitors below is what they see meanwhile.',
    'Most read this week: Home (opened 11 times).',
  ]);
  // How often feed readers checked is not said (machines, not people); one plain visit sentence is on the first screen.
  assert.equal(h.nodes['today-box'].hidden, false);
  assert.equal(h.nodes['today-text'].textContent, '3 people visited today. Most read: About this site. This week: 9 people.');
});

test('the dashboard shares the public link, also while away, and never a Wi-Fi or draft address', async () => {
  const shown = async status => {
    const h = harness();
    h.respond(h.take('status'), Object.assign({ draft: site('Garden', 'Fresh headline') }, status));
    await settle();
    return h;
  };
  const open = await shown({ published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/' });
  assert.equal(open.nodes['dash-share'].hidden, false);
  open.click('dash-share');
  assert.equal(open.take('share').params.text, 'https://pocketweb.party/s/abc/');

  const away = await shown({ published: true, hosting: false, sequence: 3, public_address: 'https://pocketweb.party/s/abc/' });
  assert.equal(away.nodes['dash-share'].hidden, false);
  away.click('dash-share');
  assert.equal(away.take('share').params.text, 'https://pocketweb.party/s/abc/');

  const wifi = await shown({ published: true, hosting: true, sequence: 3, visibility: 'link', url: 'http://192.168.1.5:8080/', public_url: '' });
  assert.equal(wifi.nodes['dash-share'].hidden, true);
  const draft = await shown({ published: false });
  assert.equal(draft.nodes['dash-share'].hidden, true);
});

test('the dashboard says so when today is nearly at the relay limit, and only then', async () => {
  const facts = async budget => {
    const h = harness();
    const day = new Date().toISOString().slice(0, 10);
    h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', stats: { total: {}, days: {}, budget: Object.assign({ day, used: 10, video: 0, limit: 5000, videoLimit: 1500 }, budget) } });
    await settle();
    return h.nodes['dash-facts'].children.map(row => row.textContent);
  };
  assert.deepEqual(await facts({}), []);
  assert.deepEqual(await facts({ used: 4100 }), ['Today your site has used 4100 of 5000 visits and 0 of 1500 video parts. At the limit it rests until tomorrow (UTC).']);
  assert.deepEqual(await facts({ used: 4100, day: '2020-01-01' }), []);
});

test('the friends box counts and names everyone who made a site after seeing yours, each once with a small state', async () => {
  const day = new Date().toISOString().slice(0, 10), id = 'ab'.repeat(32);
  const shown = async (budget, extra = {}) => {
    const h = harness();
    h.respond(h.take('status'), Object.assign({ draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', stats: { total: {}, days: {}, budget: Object.assign({ day, used: 10, video: 0, limit: 5000, videoLimit: 1500 }, budget) } }, extra));
    await settle();
    return h;
  };
  const none = await shown({ brought: 0, sites: [], step: 1000, top: 15000 });
  // A site that never used friends sees the box as one closed line.
  assert.equal(none.nodes['brought-box'].hidden, false);
  assert.equal(none.nodes['brought-box'].open, false);
  assert.equal(none.nodes['brought-sum'].textContent, 'Put friends’ sites on yours and see who you send them');
  assert.match(none.nodes['brought-line'].textContent, /^When a friend makes their own site after seeing yours, or you put a friend’s site on yours/);
  assert.equal(none.nodes['brought-goal'].hidden, true);
  assert.equal(none.nodes['brought-share'].hidden, false);
  none.click('brought-share');
  assert.equal(none.take('share').params.text, 'https://pocketweb.party/s/abc/');
  const three = [{ id: maya, link: 'https://anna.pocketweb.party/' }, { id: 'y', link: 'https://pocketweb.party/s/' + id + '/' }, { id: 'cd'.repeat(32), link: 'https://tom-plumbing.pocketweb.party/' }];
  // Six visitors went from this site to friends' sites by the Friends block, four of them to Anna's.
  const some = await shown({ brought: 3, limit: 8000, step: 1000, top: 15000, sites: three }, { stats: { total: { sent: 6 }, days: { [day]: { sent: { [maya]: 4, ['cd'.repeat(32)]: 2 } } }, budget: { day, used: 10, video: 0, limit: 8000, videoLimit: 1500, brought: 3, step: 1000, top: 15000, sites: three } } });
  // One plain number that is the owner's own, and the box open.
  assert.equal(some.nodes['brought-sum'].textContent, '3 friends made a site after seeing yours · 6 visits you sent them');
  assert.equal(some.nodes['brought-box'].open, true);
  assert.equal(some.nodes['brought-next'].textContent, '');
  assert.equal(some.nodes['brought-goal'].textContent, 'Also: the PocketWeb note under your site is one small line now.');
  const asked = some.take('siteTitles');
  some.respond(asked, { titles: { [maya]: 'Anna’s Garden' } });
  await settle();
  assert.deepEqual(some.nodes['brought-list'].children.map(row => row.children[1].textContent), ['Anna’s Garden', 'A friend’s site', 'tom-plumbing']);
  // Each friend once: how they are a friend, and the people sent there.
  assert.equal(some.nodes['brought-list'].children[0].children[0].textContent, 'Friend');
  assert.equal(some.nodes['brought-list'].children[0].children[2].textContent, 'Made a site after seeing yours. 4 people went from your site to theirs in the last 30 days.');
  assert.deepEqual(labels(some.nodes['brought-list'].children[0]), ['Put on my site', 'Visit']);
  // Tapping it asks the phone to add the Friends block and keeps the plan it returns; the row then says it is there.
  some.click(actions(some.nodes['brought-list'].children[0])[0]);
  const put = some.take('friendsAdd');
  assert.deepEqual(put.params, { title: 'Anna’s Garden', link: 'https://anna.pocketweb.party/', id: maya });
  const plan = site('Garden', 'Fresh headline');
  // The phone writes the link with this site's marker; it is still the same friend.
  plan.pages[0].sections.push({ kind: 'links', title: 'Friends', text: '', rows: [['Anna’s Garden', 'https://anna.pocketweb.party/?pw-from=' + 'ab'.repeat(32)]] });
  some.respond(put, { ok: true, plan, told: true });
  await settle();
  assert.match(some.nodes.toast.textContent, /^Anna’s Garden is on your home page now, in a small Friends block.* They were told\./);
  assert.deepEqual(labels(some.nodes['brought-list'].children[0]), ['✓ On your site', 'Visit']);
  assert.ok(!JSON.stringify(some.nodes['brought-box']).includes('visits a day'));
});

test('the site that showed this one gets the mirror offer as one card, then stays in the friends box', async () => {
  const h = harness(), by = 'ef'.repeat(32);
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', brought_to: 'https://elif.pocketweb.party/', brought_to_id: by,
    stats: { total: {}, days: {}, budget: { day: new Date().toISOString().slice(0, 10), used: 0, limit: 5000, brought: 0, sites: [] } } });
  await settle();
  // The offer in words is one card under What happened, until it is on the site or put aside; not in the box at the same time.
  const card = h.nodes['news-list'].children.filter(r => r.dataset.kind === 'brought');
  assert.equal(card.length, 1);
  assert.equal(card[0].children[1].textContent, 'elif showed you PocketWeb');
  assert.deepEqual(labels(card[0]), ['Put elif on my site', 'Follow', 'Visit', 'Done']);
  assert.equal(h.nodes['brought-list'].children.length, 0);
  h.click(actions(card[0])[3]);
  await settle();
  const row = h.nodes['brought-list'].children[0];
  assert.equal(row.children[0].textContent, 'Friend');
  assert.equal(row.children[2].textContent, 'Showed you PocketWeb.');
  assert.deepEqual(labels(row), ['Put on my site', 'Visit']);
});

test('who showed you PocketWeb: a pasted address is signed once, a link that waited is sent after publishing', async () => {
  const id = 'cd'.repeat(32), shown = async status => {
    const h = harness();
    h.respond(h.take('status'), Object.assign({ draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', stats: { total: {}, days: {}, budget: { day: new Date().toISOString().slice(0, 10), used: 0, video: 0, limit: 5000, videoLimit: 1500, brought: 0, ask: true, sites: [] } } }, status));
    await settle();
    return h;
  };
  const h = await shown({});
  assert.equal(h.nodes['brought-ask'].hidden, false);
  h.nodes['brought-by'].value = 'not an address';
  h.click('brought-send');
  assert.equal(h.nodes['error-toast'].hidden, false);
  h.nodes['brought-by'].value = 'https://pocketweb.party/s/' + id.toUpperCase() + '/';
  h.click('brought-send');
  const call = h.take('broughtSign');
  assert.equal(call.params.by, id);
  h.respond(call, { ok: true, link: 'https://anna.pocketweb.party/' });
  await settle();
  assert.match(h.nodes.toast.textContent, /^Thank you sent to anna\. They will see that their site brought you/);
  assert.equal(h.nodes['brought-ask'].hidden, true);
  h.nodes['brought-ask'].hidden = false;
  h.nodes['brought-by'].value = ' Anna.pocketweb.party/ ';
  h.click('brought-send');
  assert.equal(h.take('broughtSign').params.by, 'anna');
  // Already thanked: the field is gone. Not published yet: it is not offered.
  assert.equal((await shown({ brought_to: 'https://anna.pocketweb.party/' })).nodes['brought-ask'].hidden, true);
  assert.equal((await shown({ sequence: 0, published: false })).nodes['brought-ask'].hidden, true);
  // A link opened before publishing waits in the app and is sent on the first status that has a published site.
  const waiting = await shown({ brought_by: id });
  assert.equal(waiting.take('broughtSign').params.by, id);
});

test('the QR poster opens from the dashboard with the public address, large, and shares a PNG', async () => {
  globalThis.qrcode = require('../app/src/main/assets/ui/vendor/qrcode.js');
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://garden.pocketweb.party/' });
  await settle();
  const drawn = [], dark = [];
  h.nodes['poster-canvas'].width = 1080; h.nodes['poster-canvas'].height = 1500;
  h.nodes['poster-canvas'].getContext = () => ({ fillRect() { dark.push([this.fillStyle]); }, fillText(t) { drawn.push(t); } });
  h.nodes['poster-canvas'].toDataURL = type => { assert.equal(type, 'image/png'); return 'data:image/png;base64,UE5H'; };
  assert.equal(h.nodes['dash-qr'].hidden, false);
  assert.equal(h.nodes.poster.hidden, true);
  h.click('dash-qr');
  assert.equal(h.nodes.poster.hidden, false);
  // The code itself is black on white; the site's name sits on a band in its own colour above it.
  assert.ok(dark.length > 100 && dark.filter(([c]) => c !== '#000' && c !== '#fff').length === 2);
  assert.deepEqual(drawn, ['Garden', 'garden.pocketweb.party', 'This site lives on my phone.']);
  h.click('poster-share');
  const shared = h.take('shareImage');
  assert.equal(shared.params.png, 'UE5H');
  assert.equal(shared.params.text, 'https://garden.pocketweb.party/');
  h.click('poster-close');
  assert.equal(h.nodes.poster.hidden, true);
});

test('the Wi-Fi switch on the poster is there only while the phone serves a local address', async () => {
  globalThis.qrcode = require('../app/src/main/assets/ui/vendor/qrcode.js');
  const shown = async status => {
    const h = harness();
    h.respond(h.take('status'), Object.assign({ draft: site('Garden', 'Fresh headline'), published: true, sequence: 3 }, status));
    await settle();
    h.drawn = [];
    h.nodes['poster-canvas'].width = 1080; h.nodes['poster-canvas'].height = 1500;
    h.nodes['poster-canvas'].getContext = () => ({ fillRect() {}, fillText(t) { h.drawn.push(t); } });
    h.nodes['poster-canvas'].toDataURL = () => 'data:image/png;base64,UE5H';
    return h;
  };
  const both = await shown({ hosting: true, url: 'http://192.168.1.5:8080/', public_url: 'https://pocketweb.party/s/abc/' });
  both.click('dash-qr');
  assert.equal(both.nodes['poster-tabs'].hidden, false);
  both.click('poster-wifi');
  assert.deepEqual(both.drawn.slice(-3), ['192.168.1.5:8080', 'This site lives on my phone.', 'Works for people on the same Wi-Fi, even without internet.']);
  both.click('poster-share');
  assert.equal(both.take('shareImage').params.text, 'http://192.168.1.5:8080/');
  both.click('poster-web');
  assert.equal(both.drawn.at(-2), 'pocketweb.party/s/abc');
  // Away, there is no local address: only the public QR.
  const away = await shown({ hosting: false, public_address: 'https://pocketweb.party/s/abc/' });
  away.click('dash-qr');
  assert.equal(away.nodes['poster-tabs'].hidden, true);
  // On the Wi-Fi only, the poster is the local address and there is no switch.
  const local = await shown({ hosting: true, visibility: 'link', url: 'http://192.168.1.5:8080/', public_url: '' });
  assert.equal(local.nodes['dash-qr'].hidden, false);
  local.click('dash-qr');
  assert.equal(local.nodes['poster-tabs'].hidden, true);
  assert.equal(local.drawn[1], '192.168.1.5:8080');
  // A draft has no poster.
  const draft = await shown({ published: false, sequence: 0 });
  assert.equal(draft.nodes['dash-qr'].hidden, true);
});

test('photos handed over by the phone get a caption and become a post without leaving the home screen', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/' });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  assert.equal(h.nodes['post-sheet'].hidden, true);

  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: ['media/a.jpg', 'media/b.jpg'] });
  await settle();
  assert.equal(h.nodes['post-sheet'].hidden, false);
  assert.match(h.nodes['post-count'].textContent, /^2 photos ready/);

  assert.equal(h.nodes['post-send'].disabled, false);
  // One picked photo can be taken out again before posting; native drops just that one.
  const out = find(h.nodes['post-thumbs'], n => n.dataset && n.dataset.postRemove === 'media/b.jpg');
  h.click(out);
  assert.deepEqual(h.take('dropPost').params, { images: ['media/b.jpg'] });
  assert.match(h.nodes['post-count'].textContent, /^1 photo ready/);
  h.nodes['post-caption'].value = 'First tomatoes';
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  const post = h.take('post');
  assert.deepEqual(post.params, { caption: 'First tomatoes', images: ['media/a.jpg'] });
  const posted = site('Garden', 'Fresh headline');
  posted.pages.push({ slug: 'posts', title: 'Posts', heading: 'Posts', intro: 'Photos', sections: [{ title: 'Latest', text: 'Newest first.', kind: 'collection' }] });
  h.respond(post, { ok: true, plan: posted, slug: 'post-1' });
  await settle();
  assert.equal(h.nodes['post-sheet'].hidden, true);
  assert.equal(h.state.screen, 'home');
  assert.equal(h.state.hosting, true);
  assert.equal(h.state.plan.pages.length, 3);

  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: ['media/c.jpg'] });
  await settle();
  h.click('post-cancel');
  assert.deepEqual(h.take('dropPost').params, { images: ['media/c.jpg'] });
  assert.equal(h.nodes['post-sheet'].hidden, true);
});

test('a video from the phone can be posted alone, with photos, and is dropped on cancel', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/' });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], video: 'media/v.mp4' });
  await settle();
  assert.equal(h.nodes['post-sheet'].hidden, false);
  assert.match(h.nodes['post-count'].textContent, /^1 video ready/);
  assert.equal(h.nodes['post-send'].disabled, false);
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  const post = h.take('post');
  assert.deepEqual(post.params, { caption: '', images: [], video: 'media/v.mp4' });
  h.respond(post, { error: 'no' });
  await settle();

  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: ['media/a.jpg'], video: 'media/v.mp4' });
  await settle();
  assert.match(h.nodes['post-count'].textContent, /^1 photo and 1 video ready/);
  h.nodes['post-caption'].value = 'Rain on the roof';
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  assert.deepEqual(h.take('post').params, { caption: 'Rain on the roof', images: ['media/a.jpg'], video: 'media/v.mp4' });
});

test('the dashboard opens an empty post sheet, and text alone is enough to post', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/' });
  h.respond(h.take('takePost'), { images: [] });
  await settle();

  h.click('dash-post');
  assert.equal(h.nodes['post-sheet'].hidden, false);
  assert.equal(h.nodes['post-count'].textContent, 'A photo or a few lines about what is new. Your first post makes a Posts page in your menu.');
  assert.equal(h.nodes['post-send'].disabled, true);
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  assert.equal(h.requests.filter(r => r.method === 'post').length, 0);

  h.nodes['post-caption'].value = 'Rain again today';
  h.nodes['post-caption'].handlers.input();
  assert.equal(h.nodes['post-send'].disabled, false);
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  assert.equal(h.nodes['post-send'].textContent, 'Posting…');
  const post = h.take('post');
  assert.deepEqual(post.params, { caption: 'Rain again today', images: [] });
  const posted = site('Garden', 'Fresh headline');
  h.respond(post, { ok: true, plan: posted, slug: 'post-1', online: true, new_page: 'Posts' });
  await settle();
  assert.equal(h.nodes['post-sheet'].hidden, true);
  // The site is online: the button says the post is online the moment it is sent.
  assert.equal(h.nodes['post-send'].textContent, 'Post (online right away)');
  // Only the post went online, and the first one says where it went.
  assert.equal(h.nodes['toast'].textContent, 'Posted. It is on your site now, and the people who follow you see it. A Posts page was added to your menu.');
  // A title is the owner's own, sent only when typed.
  h.click('dash-post');
  h.nodes['post-title'].value = ' Open day ';
  h.nodes['post-caption'].value = 'Saturday at ten.';
  h.nodes['post-caption'].handlers.input();
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  assert.deepEqual(h.take('post').params, { title: 'Open day', caption: 'Saturday at ten.', images: [] });
});

test('the editor says the site’s status in one vocabulary, and asks the phone whether an edit differs from what visitors get', async () => {
  const h = await onlineSite();
  h.win.__pocket.show('editor');
  assert.equal(h.nodes['edit-url'].textContent, 'Online · garden.pocketweb.party');
  assert.equal(h.nodes['open-publish-word'].textContent, 'Publish');
  assert.equal(h.nodes['edit-status'].textContent, 'Saved on this phone');
  // An edit is on this phone only: the phone is asked whether it differs from what visitors get, never guessed.
  h.click('edit-name');
  h.nodes['rename-input'].value = 'Garden club';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  h.respond(h.take('save'), { ok: true, plan: site('Garden club', 'Fresh headline') });
  await settle();
  h.expire(300);
  h.respond(h.take('served'), { ok: true, online: true, changed: true });
  await settle();
  assert.equal(h.nodes['edit-url'].textContent, 'Online · you have changes that are not online yet');
  assert.equal(h.nodes['open-publish-word'].textContent, 'Publish changes');
  // Undone by hand: nothing differs, so nothing is said about changes.
  h.click('edit-name');
  h.nodes['rename-input'].value = 'Garden';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  h.respond(h.take('save'), { ok: true, plan: site('Garden', 'Fresh headline') });
  await settle();
  h.expire(300);
  h.respond(h.take('served'), { ok: true, online: true, changed: false });
  await settle();
  assert.equal(h.nodes['edit-url'].textContent, 'Online · garden.pocketweb.party');
  assert.equal(h.nodes['open-publish-word'].textContent, 'Publish');
  // Taken down, and a site never published, in the same words as the dashboard.
  h.state.down = true; h.win.__pocket.show('editor');
  assert.equal(h.nodes['edit-url'].textContent, 'Offline (taken down)');
  h.state.down = false; h.state.sequence = 0; h.win.__pocket.show('editor');
  assert.equal(h.nodes['edit-url'].textContent, 'Not online yet');
});

test('photos added from inside the post sheet keep the text already typed', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/' });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.click('dash-post');
  h.nodes['post-caption'].value = 'Look';
  h.click('post-add');
  h.respond(h.take('pickPost'), { ok: true });
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: ['media/a.jpg'] });
  await settle();
  assert.equal(h.nodes['post-caption'].value, 'Look');
  assert.match(h.nodes['post-count'].textContent, /^1 photo ready/);
  h.nodes['post-form'].handlers.submit({ preventDefault() {} });
  assert.deepEqual(h.take('post').params, { caption: 'Look', images: ['media/a.jpg'] });
});

// The first-site interview: answer ('' skips), then let the fixed question come back as the phone would without a model.
async function say(h, text) {
  if (text === '') h.click('content-skip');
  else { h.nodes['content-answer'].value = text; h.nodes['content-form'].handlers.submit({ preventDefault() {} }); }
  await settle();
  const i = h.requests.findIndex(r => r.method === 'interviewQuestion');
  if (i >= 0) { const q = h.requests.splice(i, 1)[0]; h.respond(q, { question: q.params.next }); await settle(); }
}
const lastBubble = h => { const c = h.nodes['content-chat'].children; return c[c.length - 1].textContent; };
async function startFirstSite(words = '', kit = false, { model = false } = {}) {
  const h = harness();
  h.respond(h.take('status'), { published: false });
  h.respond(h.take('takePost'), { images: [] });
  h.respond(h.take('models'), { ready: model });
  await settle();
  h.nodes['home-input'].value = words;
  if (words) h.nodes['home-form'].handlers.submit({ preventDefault() {} });
  else h.click('new-site');
  // "What is this site for?" comes first; these tests are about the usual questions.
  if (!kit) h.click(kitTile(h, ''));
  return h;
}
function kitTile(h, id) {
  const grid = h.nodes['content-chat'].children.find(c => c.className === 'kit-grid');
  const tile = grid.children.find(t => t.dataset.kit === id);
  assert.ok(tile, 'kit tile ' + id);
  return tile;
}
// Runs the whole interview with the given answers and returns the harness and the build request.
async function interviewBuild(answers, models) {
  const h = await startFirstSite();
  for (const a of answers) await say(h, a);
  h.respond(h.take('models'), models);
  await settle();
  return { h, build: h.take('build') };
}

test('a new site first asks what it is for, with every kit as a large choice and Something else last', async () => {
  const h = await startFirstSite('', true);
  assert.equal(h.nodes['content-interview'].hidden, false);
  assert.equal(h.nodes['content-dock'].hidden, true);
  assert.equal(h.nodes['content-chat'].children[0].textContent, 'What is this site for?');
  const grid = h.nodes['content-chat'].children.find(c => c.className === 'kit-grid');
  const ids = grid.children.map(t => t.dataset.kit);
  assert.equal(ids.length, 18);
  assert.deepEqual(ids.slice(0, 3).concat(ids.slice(-1)), ['influencer', 'musician', 'restaurant', '']);
  assert.ok(ids.includes('trade'), 'trades and local services have a kind of their own');
  assert.equal(grid.children[17].children[1].textContent, 'Something else');
  assert.equal(h.requests.some(r => r.method === 'build' || r.method === 'models'), false);
  // Something else keeps today's four questions.
  h.click(kitTile(h, ''));
  assert.equal(h.nodes['content-dock'].hidden, false);
  assert.equal(lastBubble(h), 'What is it called?');
});

test('a kit asks only for the name and builds its own plan without a model', async () => {
  const h = await startFirstSite('', true);
  h.click(kitTile(h, 'restaurant'));
  assert.equal(lastBubble(h), 'What is it called?');
  assert.equal(h.nodes['content-chips'].hidden, true);
  assert.equal(h.nodes['content-dock'].hidden, false);
  // Back returns to the choice.
  h.click('content-back');
  assert.equal(h.nodes['content-dock'].hidden, true);
  h.click(kitTile(h, 'restaurant'));
  await say(h, 'Café Lena');
  assert.equal(h.requests.some(r => r.method === 'models'), false);
  const build = h.take('build');
  const plan = build.params.template;
  assert.deepEqual([plan.title, plan.pages[0].heading, plan.theme, plan.design.layout], ['Café Lena', 'Café Lena', 'warm', 'brochure']);
  assert.deepEqual(plan.pages.map(p => p.slug), ['home', 'menu', 'reserve']);
  assert.deepEqual(plan.pages[0].sections.map(s => s.kind), ['text', 'hours', 'buttons']);
  assert.deepEqual(plan.pages[2].sections[0].rows, [['Reserve a table']]);
  // Every kit is in the chooser and builds from a name alone.
  for (const kit of h.win.PocketKits) assert.ok(kit.label && kit.hint && kit.pages[0].slug === 'home' && kit.pages.length >= 2 && kit.pages.length <= 6, kit.id);
});

test('every kit builds a plan with the kit pages, the name as title and its own look', async () => {
  const probe = await startFirstSite('', true);
  for (const kit of probe.win.PocketKits) {
    const h = await startFirstSite('', true);
    h.click(kitTile(h, kit.id));
    await say(h, 'Sam Example');
    const plan = h.take('build').params.template;
    assert.deepEqual(plan.pages.map(p => p.slug), kit.pages.map(p => p.slug), kit.id);
    assert.deepEqual([plan.title, plan.theme, plan.design.layout, plan.schema], ['Sam Example', kit.theme, kit.layout, 'pocketweb.site.v2'], kit.id);
    assert.deepEqual(plan.pages.map(p => p.sections.map(s => s.kind)), kit.pages.map(p => p.sections.map(s => s.kind)), kit.id);
  }
});

test('a first site starts an interview that asks four questions in order, only the first cannot be skipped', async () => {
  const h = await startFirstSite();
  assert.equal(h.nodes['content-interview'].hidden, false);
  assert.equal(h.nodes['name-sheet'], undefined);
  assert.equal(h.requests.some(r => r.method === 'build'), false);
  assert.equal(lastBubble(h), 'What is it called?');
  assert.equal(h.nodes['content-skip'].hidden, true);
  assert.equal(h.nodes['content-chips'].hidden, true);
  await say(h, 'Matthias');
  assert.equal(lastBubble(h), 'What is it for?');
  assert.equal(h.nodes['content-skip'].hidden, false);
  assert.equal(h.nodes['content-chips'].hidden, false);
  await say(h, '');
  assert.equal(lastBubble(h), 'Tell me about it in a sentence or two.');
  assert.equal(h.nodes['content-chips'].hidden, true);
  await say(h, 'I bake sourdough on weekends.');
  assert.match(lastBubble(h), /^Anything people should be able to do there\?/);
  await say(h, '');
  assert.equal(h.requests.some(r => r.method === 'interviewQuestion'), false, 'nothing is asked after the fourth question');
  assert.equal(h.requests.some(r => r.method === 'models'), true);
});

test('the name cannot be skipped and an empty name does not start a build', async () => {
  const h = await startFirstSite();
  await say(h, '');
  assert.equal(lastBubble(h), 'What is it called?');
  h.click('content-ai');
  assert.equal(h.requests.some(r => r.method === 'models' || r.method === 'build'), false);
});

test('the purpose chips answer the second question', async () => {
  const h = await startFirstSite();
  await say(h, 'Matthias');
  assert.deepEqual(h.nodes['content-chips'].children.map(c => c.textContent), ['About me', 'My work', 'A club or group', 'A small shop', 'Something else']);
  h.click(h.nodes['content-chips'].children[1]);
  await settle();
  const q = h.take('interviewQuestion');
  assert.equal(q.params.next, 'Tell me about it in a sentence or two.');
  assert.ok(q.params.brief.some(m => m.answer === 'My work'));
  h.respond(q, { question: q.params.next });
  await settle();
  assert.equal(lastBubble(h), 'Tell me about it in a sentence or two.');
  assert.equal(h.nodes['content-chips'].hidden, true);
});

test('with a model the build request carries the name and the answers, and the model may phrase the questions', async () => {
  const h = await startFirstSite();
  h.nodes['content-answer'].value = 'Matthias';
  h.nodes['content-form'].handlers.submit({ preventDefault() {} });
  await settle();
  const q = h.take('interviewQuestion');
  assert.equal(q.params.next, 'What is it for?');
  h.respond(q, { question: 'What do you want this site for?' });
  await settle();
  assert.equal(lastBubble(h), 'What do you want this site for?');
  await say(h, 'My work');
  await say(h, 'I restore old clocks.');
  await say(h, 'Contact me');
  h.respond(h.take('models'), { ready: true });
  await settle();
  const build = h.take('build');
  assert.equal(h.nodes['content-interview'].hidden, true);
  assert.equal(build.params.template, undefined);
  assert.equal(build.params.prompt, 'It is called: Matthias\nIt is for: My work\nAbout it: I restore old clocks.\nPeople should be able to: Contact me');
  assert.equal(build.params.siteName, 'Matthias');
});

test('without a model the template plan carries the name, the about text and the purpose page set, and no model sheet appears', async () => {
  const sets = { 'About me': ['Home', 'About', 'Contact'], 'My work': ['Home', 'Work', 'About', 'Contact'], 'A club or group': ['Home', 'About', 'Events', 'Contact'],
    'A small shop': ['Home', 'Products', 'About', 'Contact'], 'Something else': ['Home'] };
  for (const [purpose, titles] of Object.entries(sets)) {
    const { h, build } = await interviewBuild(['Matthias', purpose, 'I restore old clocks. Come and see.', 'See photos'], { ready: false, nano: 'none' });
    assert.equal(h.nodes['model-sheet'], undefined);
    const plan = build.params.template;
    assert.equal(plan.title, 'Matthias');
    // A sentence is said once: the line under the name is not the first sentence of the words below it.
    assert.equal(plan.tagline, 'Tap to write about this.');
    assert.equal(plan.pages[0].heading, 'Matthias');
    assert.equal(plan.pages[0].intro, 'I restore old clocks. Come and see.');
    assert.deepEqual(plan.pages.map(p => p.title), titles);
    assert.equal(new Set(plan.pages.map(p => p.title)).size, plan.pages.length);
    assert.equal(new Set(plan.pages.map(p => p.slug)).size, plan.pages.length);
    assert.equal(plan.pages[0].sections[0].text, 'See photos');
    assert.doesNotMatch(JSON.stringify(plan), /lorem/i);
  }
});

test('a template with skipped answers uses a short prompt to edit instead of filler', async () => {
  const { build } = await interviewBuild(['Matthias', '', '', ''], { ready: false });
  const plan = build.params.template;
  assert.deepEqual(plan.pages.map(p => p.title), ['Home'], 'a one-page site, no empty About page');
  assert.equal(plan.tagline, 'Tap to write about this.');
  assert.equal(plan.pages[0].intro, 'Tap to write about this.');
  assert.equal(plan.pages[0].sections.length, 0);
});

test('after a template build a dismissible line says how to edit by hand, without offering a helper', async () => {
  const { h, build } = await interviewBuild(['Matthias', 'About me', 'I write.', ''], { ready: false });
  h.respond(build, { ok: true, changed: true, plan: build.params.template });
  await settle();
  assert.equal(h.state.screen, 'editor');
  assert.equal(h.nodes['model-hint'].hidden, false);
  assert.doesNotMatch(asset('index.html').match(/<div class="model-hint"[^]*?<\/div>/)[0], /helper|AI/);
  h.click('model-hint-close');
  assert.equal(h.nodes['model-hint'].hidden, true);
  h.win.__pocket.show('home');
  h.win.__pocket.show('editor');
  assert.equal(h.nodes['model-hint'].hidden, true, 'it does not come back once used');
});

test('the model hint can be dismissed and is not shown after a build with a model', async () => {
  const a = await interviewBuild(['Matthias', '', '', ''], { ready: false });
  a.h.respond(a.build, { ok: true, changed: true, plan: a.build.params.template });
  await settle();
  assert.equal(a.h.nodes['model-hint'].hidden, false);
  a.h.click('model-hint-close');
  assert.equal(a.h.nodes['model-hint'].hidden, true);
  const b = await interviewBuild(['Matthias', '', '', ''], { ready: true });
  b.h.respond(b.build, { ok: true, changed: true, plan: site('Matthias', 'Matthias') });
  await settle();
  assert.equal(b.h.state.screen, 'editor');
  assert.equal(b.h.nodes['model-hint'].hidden, true);
});

test('publishing asks for the short name typed on the Publish screen', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.nodes['site-name'].value = 'My Garden!';
  h.nodes['site-name'].handlers.input();
  assert.equal(h.nodes['site-name'].value, 'mygarden');
  h.nodes['site-name'].value = 'my-garden';
  h.nodes['site-name'].handlers.input();
  h.nodes['site-name'].handlers.change();
  h.respond(h.take('nameFree'), { free: false });
  await settle();
  assert.match(h.nodes['name-text'].textContent, /my-garden\.pocketweb\.party is taken/);
  h.click('do-publish');
  await settle();
  h.respond(h.take('publish'), { ok: true, sequence: 1, hosting: true, public_url: 'https://pocketweb.party/s/abc/' });
  await settle();
  assert.deepEqual(h.take('claimName').params, { name: 'my-garden' });
});

test('a taken short name shows when the Publish screen opens, before publishing', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.click('open-publish');
  await settle();
  const asked = h.take('nameFree');
  assert.deepEqual(asked.params, { name: 'garden' });
  h.respond(asked, { free: false });
  await settle();
  assert.match(h.nodes['name-text'].textContent, /garden\.pocketweb\.party is taken/);
  assert.equal(h.requests.some(r => r.method === 'publish'), false);
});

test('a short name of the wrong shape stops publishing and says why, before anything goes live', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Cy', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.nodes['site-name'].value = 'cy';
  h.nodes['site-name'].handlers.input();
  h.click('do-publish');
  await settle();
  assert.equal(h.requests.some(r => r.method === 'publish' || r.method === 'claimName'), false);
  assert.match(h.nodes['name-text'].textContent, /3 to 32 small letters/);
  assert.match(h.nodes.toast.textContent, /Not published yet/);
  // An empty field does not hold publishing up.
  h.nodes['site-name'].value = '';
  h.nodes['site-name'].handlers.input();
  h.click('do-publish');
  await settle();
  assert.ok(h.take('publish'));
});

test('a kept-back short name says why it cannot be had', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.nodes['site-name'].value = 'paypal';
  h.nodes['site-name'].handlers.input();
  h.nodes['site-name'].handlers.change();
  h.respond(h.take('nameFree'), { free: false, kept: true });
  await settle();
  assert.match(h.nodes['name-text'].textContent, /paypal\.pocketweb\.party is kept back/);
});

test('what the app can do is known before there is a site, and a later answer without it changes nothing', async () => {
  const h = harness();
  h.respond(h.take('status'), { published: false, names: true, ask_notify: true });
  await settle();
  assert.equal(h.state.names, true);
  assert.equal(h.state.askNotify, true);
  h.submit('build', 'Build a garden site');
  await settle();
  h.respond(h.take('build'), { ok: true, plan: site('Garden', 'Fresh headline') });
  await settle();
  assert.equal(h.state.names, true);
  assert.equal(h.state.askNotify, true);
});

test('notes waiting in the guestbook are at the top of the dashboard with Approve and write back, Approve, Delete and Visit', async () => {
  const guests = [{ id: 'aa11', name: 'Ann', text: 'Lovely <b>garden</b>', at: Math.floor(Date.now() / 1000) - 600, link: 'https://ann.pocketweb.party/', from: maya }, { id: 'bb22', name: 'Bob', text: 'Hi', at: 1, link: 'https://pocketweb.party/s/' + 'b'.repeat(64) + '/' }];
  const h = await dash({ guests });
  assert.equal(h.nodes['news-box'].hidden, false);
  assert.equal(h.nodes['next-box'].hidden, true);
  const rows = news(h, 'guest');
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /^Guestbook noteAnn signed your guestbookLovely <b>garden<\/b>10 minutes ago/);
  assert.deepEqual(labels(rows[0]), ['Approve and write back', 'Approve', 'Delete', 'Visit']);
  assert.deepEqual(labels(rows[1]), ['Approve', 'Delete', 'Visit']);
  assert.equal(h.nodes['guest-toggle'].textContent, 'Turn on');
  h.click(actions(rows[0])[3]);
  assert.deepEqual(h.take('open').params, { url: 'https://ann.pocketweb.party/' });

  // Approve and write back in one step: approved, then their guestbook opens for the answer, signed as this site.
  h.click(actions(rows[0])[0]);
  const approve = h.take('guestbookApprove');
  assert.deepEqual(approve.params, { id: 'aa11' });
  const on = site('Garden', 'Fresh headline');
  on.pages.push({ slug: 'guestbook', title: 'Guestbook', heading: 'Guestbook', intro: 'Leave a note.', sections: [] });
  h.respond(approve, { ok: true, plan: on, guests: [guests[1]] });
  await settle();
  assert.equal(h.nodes['sign-sheet'].hidden, false);
  assert.match(h.nodes['sign-reply'].textContent, /^Ann wrote: /);
  h.click('sign-cancel');
  assert.equal(news(h, 'guest').length, 1);
  assert.equal(h.nodes['guest-toggle'].textContent, 'Turn off');

  h.click(actions(news(h, 'guest')[0])[1]);
  const drop = h.take('guestbookDelete');
  assert.deepEqual(drop.params, { id: 'bb22' });
  h.respond(drop, { ok: true, guests: [] });
  await settle();
  assert.equal(news(h, 'guest').length, 0);
  assert.equal(h.nodes['news-box'].hidden, true);

  h.click('guest-toggle');
  const off = h.take('guestbookSet');
  assert.deepEqual(off.params, { on: false });
  h.respond(off, { ok: true, plan: site('Garden', 'Fresh headline'), guests: [] });
  await settle();
  assert.equal(h.nodes['guest-toggle'].textContent, 'Turn on');
  h.click('guest-toggle');
  assert.deepEqual(h.take('guestbookSet').params, { on: true });
});

test('the away status is read from the phone, edited with one-tap suggestions, and saved or cleared with its own native call', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', away: { line: 'Asleep', open: true, hours: '8:00 to 14:00' } });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  assert.deepEqual([h.nodes['away-line'].value, h.nodes['away-open'].checked, h.nodes['away-hours'].value, h.nodes['away-hours'].hidden], ['Asleep', true, '8:00 to 14:00', false]);
  const chip = element('button'); chip.dataset.awaySuggest = 'At work';
  h.click(chip);
  assert.equal(h.nodes['away-line'].value, 'At work');
  h.nodes['away-hours'].value = ' 9:00 to 17:00 ';
  h.click('away-save');
  const save = h.take('awaySet');
  assert.deepEqual(save.params, { line: 'At work', open: true, hours: '9:00 to 17:00' });
  h.respond(save, { ok: true, away: save.params });
  await settle();
  // The switch off sends no hours, and a long line is cut at 160.
  h.nodes['away-open'].checked = false;
  h.click('away-open');
  assert.equal(h.nodes['away-hours'].hidden, true);
  h.nodes['away-line'].value = 'x'.repeat(200);
  h.click('away-save');
  assert.deepEqual(h.take('awaySet').params, { line: 'x'.repeat(160), open: false, hours: '' });
  h.click('away-clear');
  const clear = h.take('awaySet');
  assert.deepEqual(clear.params, { line: '', open: false, hours: '' });
  h.respond(clear, { ok: true, away: {} });
  await settle();
  assert.deepEqual([h.nodes['away-line'].value, h.nodes['away-open'].checked, h.nodes['away-hours'].hidden], ['', false, true]);
});

test('a knock link asks first in a small sheet, then knocks as the site; cancel sends nothing', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3 });
  h.respond(h.take('takePost'), { images: [], knock: 'ab'.repeat(32) });
  await settle();
  assert.equal(h.nodes['knock-sheet'].hidden, false);
  // What a knock is, said where it is first asked; a site not known by name yet is not called by its address.
  assert.equal(h.nodes['knock-as'].textContent, 'Knock on this site\u2019s door as Garden? A knock is a hello: they get a notification with your site\u2019s name and a link to it, nothing else.');
  assert.equal(h.requests.some(r => r.method === 'knockSign'), false);
  h.click('knock-cancel');
  assert.equal(h.nodes['knock-sheet'].hidden, true);
  assert.equal(h.requests.some(r => r.method === 'knockSign'), false);
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], knock: 'cd'.repeat(32) });
  await settle();
  h.click('knock-send');
  const knock = h.take('knockSign');
  assert.deepEqual(knock.params, { site: 'cd'.repeat(32) });
  h.respond(knock, { ok: true });
  await settle();
  assert.equal(h.nodes['knock-sheet'].hidden, true);
});

test('a knock says who, and offers knock back, follow, visit and dismiss; the name is the followed site’s current one', async () => {
  const knocks = [{ id: 'k1', name: 'Maya <b>B</b>', link: 'https://maya.pocketweb.party/', from: bob, at: Math.floor(Date.now() / 1000) - 600 }, { id: 'k2', name: 'Old name', link: 'https://pocketweb.party/s/' + maya + '/', from: maya, at: 1 }];
  const h = await dash({ knocks }, { ok: true, sites: [{ id: maya, title: 'Maya renamed', away: false, seen: 1 }], posts: [] });
  const rows = news(h, 'knock');
  assert.equal(rows.length, 2);
  // Until the owner has knocked once, a knock says what knocking back does.
  assert.match(rows[0].textContent, /^KnockMaya <b>B<\/b> knocked on your doorA knock: a hello without words, from their site\. Knock back to say hello too\. maya\.pocketweb\.party10 minutes ago/);
  // A site without a short name: no raw address under it.
  assert.doesNotMatch(rows[1].textContent, /[0-9a-f]{64}/);
  assert.deepEqual(labels(rows[0]), ['Knock back', 'Follow', 'Visit', 'Dismiss']);
  // Already followed: no Follow, and the name it has now.
  assert.match(rows[1].textContent, /^KnockMaya renamed knocked on your door/);
  assert.deepEqual(labels(rows[1]), ['Knock back', 'Visit', 'Dismiss']);
  h.click(actions(rows[0])[0]);
  assert.equal(h.nodes['knock-sheet'].hidden, false);
  // The confirm names who is knocked on.
  assert.match(h.nodes['knock-as'].textContent, /^Knock on Maya <b>B<\/b>’s door as Garden\?/);
  h.click('knock-send');
  const back = h.take('knockSign');
  assert.deepEqual(back.params, { site: bob });
  h.respond(back, { ok: true });
  await settle();
  assert.equal(h.nodes.toast.textContent, 'Knocked on Maya <b>B</b>’s door. They will see it was you.');
  // The card says it was done, in place of the button, and keeps the rest.
  // Once a day: the mark says when it can be done again.
  assert.deepEqual(labels(news(h, 'knock')[0]), ['\u2713 Knocked today · again tomorrow', 'Follow', 'Visit', 'Dismiss']);
  assert.equal(JSON.parse(h.storage.getItem('pocketweb.shell')).marks['knock:' + bob] > 0, true);
  // Once knocked, the words are not explained again.
  assert.doesNotMatch(news(h, 'knock')[0].textContent, /Knock back to say hello/);
  // Follow asks first, in the follow sheet.
  h.click(actions(rows[0])[1]);
  assert.equal(h.nodes['follow-sheet'].hidden, false);
  h.click('follow-send');
  assert.deepEqual(h.take('followingAdd').params, { address: bob });
  h.click(actions(rows[0])[3]);
  const drop = h.take('knockDismiss');
  assert.deepEqual(drop.params, { id: 'k1' });
  h.respond(drop, { ok: true, knocks: [knocks[1]] });
  await settle();
  assert.equal(news(h, 'knock').length, 1);
});

test('the add sheet in the editor offers the guestbook until the site has one', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.click('dash-edit');
  await settle();
  h.click('open-add');
  assert.equal(h.nodes['guestbook-add-tile'].hidden, false);
  h.nodes['guestbook-add-tile'].dataset.add = 'guestbook';
  h.click('guestbook-add-tile');
  const set = h.take('guestbookSet');
  assert.deepEqual(set.params, { on: true });
  const on = site('Garden', 'Fresh headline');
  on.pages.push({ slug: 'guestbook', title: 'Guestbook', heading: 'Guestbook', intro: 'Leave a note.', sections: [] });
  h.respond(set, { ok: true, plan: on, guests: [] });
  await settle();
  h.click('open-add');
  assert.equal(h.nodes['guestbook-add-tile'].hidden, true);
});

test('a quiet dashboard offers the first next step that applies, in a fixed order, fitting the kind of site', async () => {
  const now = Math.floor(Date.now() / 1000), withPost = (ago, extra = {}) => {
    const plan = site('Garden', 'Fresh headline');
    plan.pages[0].sections.push({ title: 'Posts', text: '', kind: 'collection' });
    plan.pages.push({ slug: 'post-' + (now - ago), parent: 'home', title: 'Pumpkin soup', heading: 'Pumpkin soup', intro: '', sections: [] });
    plan.pages.push({ slug: 'guestbook', title: 'Guestbook', heading: 'Guestbook', intro: 'Leave a note.', sections: [] });
    return Object.assign({ draft: plan }, extra);
  };
  // A passed date with nothing posted since: post about it.
  const withDates = site('Garden', 'Fresh headline');
  withDates.pages[0].sections.push({ title: 'Gigs', text: '', kind: 'dates', rows: [['2020-05-01', '20:00', 'Spring show', 'Hall', ''], ['2099-01-01', '20:00', 'Later', 'Hall', '']] }, { title: 'Posts', text: '', kind: 'collection' });
  const h = await dash({ draft: withDates });
  assert.equal(h.nodes['news-box'].hidden, true);
  assert.match(h.nodes['next-text'].textContent, /^“Spring show” was on .*Post a photo or a few words about how it went/);
  h.click('next-do');
  assert.equal(h.nodes['post-sheet'].hidden, false);
  // The same site on every day of the week gets the same step: it is an order, not a rotation.
  const realNow = Date.now, offered = [];
  for (let d = 0; d < 4; d++) {
    Date.now = () => realNow() + d * 86400000;
    try { offered.push((await dash({}, followed())).nodes['next-do'].textContent); } finally { Date.now = realNow; }
  }
  assert.deepEqual([...new Set(offered)], ['Post news']);
  // No post in two weeks: the prompt fits the kind of site, for three made-up kinds.
  const kinds = [['Ask for a call back', /^Your site has no posts yet\. A job you finished/], ['Order', /What is new this week\?/], ['Ask about a commission', /Something you made/]];
  for (const [form, words] of kinds) {
    const plan = site('Garden', 'Fresh headline');
    plan.pages[0].sections.push({ title: 'Ask', text: '', kind: 'callback', rows: [[form]] });
    assert.match((await dash({ draft: plan }, followed())).nodes['next-text'].textContent, words, form);
  }
  // The newest post, three days old and read by nobody: share that post.
  const unread = await dash(withPost(4 * 86400, { backup: { words: 1, file: 0 } }), followed());
  assert.equal(unread.nodes['next-do'].textContent, 'Share it');
  assert.match(unread.nodes['next-text'].textContent, /^Nobody has read “Pumpkin soup” yet\./);
  unread.click('next-do');
  assert.match(unread.take('share').params.text, /^https:\/\/pocketweb\.party\/s\/abc\/pages\/post-\d+\.html$/);
  // Read once: not offered; a recent post and a backup leave the guestbook (here: on already), then following and sharing.
  const day = new Date().toISOString().slice(0, 10), read = withPost(4 * 86400, { backup: { words: 1, file: 0 } });
  read.stats = { total: { visitors: 1 }, days: { [day]: { visitors: 1, pages: { ['/pages/' + read.draft.pages[2].slug + '.html']: 1 } } } };
  assert.equal((await dash(read, followed())).nodes['next-do'].textContent, 'Share link');
  assert.equal((await dash(withPost(86400))).nodes['next-do'].textContent, 'If you lose your phone');
  // Not backed up, then the guestbook; Turn on guestbook does what it says.
  const noBook = withPost(86400, { backup: { words: 1, file: 0 } });
  noBook.draft.pages = noBook.draft.pages.filter(p => p.slug !== 'guestbook');
  const plain = await dash(noBook, followed());
  assert.equal(plain.nodes['next-do'].textContent, 'Turn on guestbook');
  plain.click('next-do');
  assert.deepEqual(plain.take('guestbookSet').params, { on: true });
  // Backed up: the dashboard says when.
  const safe = await dash({ backup: { words: 0, file: 1765000000 } }, followed());
  assert.match(safe.nodes['backup-state'].textContent, /Pages and photos: saved in a backup file on /);
  assert.match(safe.nodes['backup-state'].textContent, /^Recovery words not written down yet/, 'only what is true: a file is not the words');
  const older = await dash({ backup: { words: 1765000000, file: 1765000000 }, changed_at: 1765000500 }, followed());
  assert.match(older.nodes['backup-state'].textContent, /^Recovery words written down: your address is safe\. Pages and photos: saved in a backup file on .*, older than your latest changes\.$/);
  // A friend's new post comes first.
  const posted = await dash({}, followed({ posts: [Object.assign({}, followed().posts[0], { found: Math.floor(Date.now() / 1000) - 3 * 86400 })] }));
  assert.equal(posted.nodes['next-do'].textContent, 'Look');
  // A business not listed is offered the directory (the box stays at the end, closed, and the step opens it); a club is not, and has no directory box.
  const shop = withPost(86400, { backup: { words: 1, file: 0 } });
  shop.draft.pages[0].sections.push({ title: 'Opening hours', text: '', kind: 'hours', rows: [] });
  const listed = await dash(shop, followed());
  assert.equal(listed.nodes['next-do'].textContent, 'Get listed');
  assert.equal(listed.nodes['list-more'].hidden, false);
  listed.click('next-do');
  assert.equal(listed.nodes['list-more'].open, true);
  const club = withPost(86400, { backup: { words: 1, file: 0 } });
  club.draft.pages[0].sections.push({ title: 'Join', text: '', kind: 'callback', rows: [['Join us']] });
  const clubbed = await dash(club, followed());
  assert.equal(clubbed.nodes['next-do'].textContent, 'Share link');
  assert.equal(clubbed.nodes['list-more'].hidden, true);
  // A quiet day with nothing else says what the week looked like.
  const quiet = await dash(Object.assign(withPost(86400, { backup: { words: 1, file: 0 } }), { stats: { total: { visitors: 9 }, days: { [day]: { visitors: 2 } } } }), followed());
  assert.equal(quiet.nodes['next-text'].textContent, '2 people visited your site this week. Sending your link to someone new is the best way to get visitors.');
  // A site taken off the internet is not offered its link.
  const down = await dash(withPost(86400, { backup: { words: 1, file: 0 }, hosting: false, published: false, down: true }), followed());
  assert.equal(down.nodes['dash-share'].hidden, true);
  assert.notEqual(down.nodes['next-do'].textContent, 'Share link');
});
test('a site credited since the app was last open, and new posts of followed sites, are news with somewhere to go', async () => {
  const day = new Date().toISOString().slice(0, 10), now = Math.floor(Date.now() / 1000) + 5;
  const budget = sites => ({ total: {}, days: {}, budget: { day, used: 0, video: 0, limit: 5000 + sites.length * 1000, videoLimit: 1500, brought: sites.length, step: 1000, top: 15000, sites } });
  const ben = { id: bob, link: 'https://bensbikes.pocketweb.party/' };
  // The first count is the baseline, not news.
  const h = await dash({ stats: budget([]) }, followed({ posts: [Object.assign({}, followed().posts[0], { found: now })] }));
  assert.equal(news(h, 'brought').length, 0);
  const post = news(h, 'post');
  assert.equal(post.length, 1);
  assert.match(post[0].textContent, /^New postMaya <b>B<\/b> posted/);
  assert.equal(post[0].children.some(c => c.tagName === 'IMG'), true);
  // Open shows it here in the app; the heart is one tap from the dashboard.
  assert.deepEqual(labels(post[0]), ['Open', '\u2661 Like', 'Done']);
  // Opened: it is no longer new, here or under Sites I follow; the site itself is the second choice in the sheet.
  h.click(actions(post[0])[0]);
  assert.equal(h.nodes['fpost-sheet'].hidden, false);
  assert.equal(h.nodes['fpost-text'].textContent, 'Tomatoes </p><script>x</script>');
  assert.equal(h.requests.filter(r => r.method === 'open').length, 0);
  assert.equal(news(h, 'post').length, 0);
  h.click('fpost-site');
  assert.deepEqual(h.take('open').params, { url: 'https://pocketweb.party/s/' + maya + '/pages/post-1.html' });
  assert.equal(h.nodes['fpost-sheet'].hidden, true);
  // A post seen before the last time the app was open is not news.
  assert.equal(news(await dash({}, followed({ posts: [Object.assign({}, followed().posts[0], { found: 1 })] })), 'post').length, 0);
  // Done puts a post aside without opening it.
  const other = await dash({}, followed({ posts: [Object.assign({}, followed().posts[0], { found: now, link: 'https://pocketweb.party/s/' + maya + '/pages/post-9.html' })] }));
  other.click(actions(news(other, 'post')[0])[2]);
  assert.equal(news(other, 'post').length, 0);
  // The next count from the phone has one more site.
  h.win.__pocket.show('home');
  h.expire(15000);
  h.respond(h.take('status'), { stats: budget([ben]), hosting: true });
  await settle();
  const credited = news(h, 'brought');
  assert.equal(credited.length, 1);
  assert.match(credited[0].textContent, /^FriendBob made a site after seeing yoursA small Friends block on your home page links to their site/);
  // Put on my site first; Bob is already followed here, so no Follow; Done puts it aside. This card is the only place with the offer in words.
  assert.deepEqual(labels(credited[0]), ['Put Bob on my site', 'Visit', 'Done']);
  assert.equal(h.nodes['brought-next'].textContent, '');
  // It stays news on the next status (not only once), until put aside.
  h.win.__pocket.show('home');
  h.expire(15000);
  h.respond(h.take('status'), { stats: budget([ben]), hosting: true });
  await settle();
  assert.equal(news(h, 'brought').length, 1);
  h.click(actions(news(h, 'brought')[0])[2]);
  assert.equal(news(h, 'brought').length, 0);
});
test('a tapped notification opens the dashboard at its item, and the dashboard clears what it shows', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, callbacks: [{ id: 'c1', name: 'Ann', contact: 'ann@example.com', message: 'Hi', at: 1, kind: 'Book us' }] });
  h.respond(h.take('takePost'), { images: [], open: 'callback' });
  await settle();
  assert.equal(h.state.screen, 'home');
  assert.equal(news(h, 'callback')[0].classList.contains('hl'), true);
  // The tapped kind goes. Of the rest, requests and notes are never cleared by another kind's tap (one may not be here yet); knocks
  // from visitors have no item, so theirs go once nothing of theirs waits.
  const seen = h.requests.filter(r => r.method === 'noticesSeen').map(r => r.params.kinds);
  assert.deepEqual(seen.find(k => k.length === 1), ['callback']);
  assert.ok(seen.some(k => k.includes('knock') && !k.includes('guest') && !k.includes('callback') && !k.includes('post')));
  assert.ok(!seen.some(k => k.includes('guest')));
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], open: 'post' });
  await settle();
  assert.equal(h.state.screen, 'following');
});

test('a note to a phone that is away is kept for it, and the signer is told so', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true });
  h.respond(h.take('takePost'), { images: [], sign: maya });
  await settle();
  h.nodes['sign-text'].value = 'Hello';
  h.nodes['sign-form'].handlers.submit({ preventDefault() {} });
  h.respond(h.take('guestSign'), { ok: true, waiting: true });
  await settle();
  assert.equal(h.nodes.toast.textContent, 'Sent. That site\u2019s phone is away; the note reaches them when it is back.');
});

test('Write back shows the note it answers and marks it; an approved note and a done request stay under Done', async () => {
  const now = Math.floor(Date.now() / 1000);
  const note = { id: 'g1', name: 'Ann', text: 'Lovely garden!', at: now - 60, from: bob, link: 'https://ann.pocketweb.party/' };
  const ask = { id: 'c1', name: 'Rita', contact: '+43 316 555', message: 'A table for four.\nDay: 2026-12-18', at: now - 120, kind: 'Reserve a table' };
  // Their guestbook is off: nothing is marked, and Write back is not offered to that site again; the card says why.
  const off = await dash({ guests: [note, Object.assign({}, note, { id: 'g2', at: now - 30 })] });
  off.click(actions(news(off, 'guest')[0]).filter(b => b.textContent === 'Approve and write back')[0]);
  off.respond(off.take('guestbookApprove'), { ok: true, guests: [Object.assign({}, note, { id: 'g2', at: now - 30 })] });
  await settle();
  off.nodes['sign-text'].value = 'Thank you!';
  off.nodes['sign-form'].handlers.submit({ preventDefault() {} });
  off.respond(off.take('guestSign'), { error: 'Their guestbook is turned off, so your note was not sent.', guestbook_off: true });
  await settle();
  assert.deepEqual(labels(news(off, 'guest')[0]), ['Approve', 'Delete', 'Visit']);
  assert.match(news(off, 'guest')[0].textContent, /Their site has no guestbook, so a written answer cannot go to Ann\. A knock still can\./);
  // The directory says with each note whether its writer's site takes notes.
  assert.deepEqual(labels(news(await dash({ guests: [Object.assign({}, note, { gb: false })] }), 'guest')[0]), ['Approve', 'Delete', 'Visit']);

  const h = await dash({ guests: [Object.assign({}, note, { gb: true })], callbacks: [ask] });
  // A request is called by its kind on the card, as in the notification, with the day it asks for and when it was sent.
  assert.match(news(h, 'callback')[0].textContent, /^Table reservationRitaA table for four\.\nDay: .*2026.*Sent 2 minutes ago/);
  assert.doesNotMatch(news(h, 'callback')[0].textContent, /2026-12-18/);
  // Approve and write back: the note goes from the news to Done, and the answer sheet opens on it.
  h.click(actions(news(h, 'guest')[0])[0]);
  h.respond(h.take('guestbookApprove'), { ok: true, guests: [] });
  await settle();
  assert.equal(news(h, 'guest').length, 0);
  assert.equal(h.nodes['sign-head'].textContent, 'Write back to Ann');
  assert.equal(h.nodes['sign-reply'].hidden, false);
  assert.equal(h.nodes['sign-reply'].textContent, 'Ann wrote: \u201cLovely garden!\u201d');
  h.nodes['sign-text'].value = 'Thank you!';
  h.nodes['sign-form'].handlers.submit({ preventDefault() {} });
  const reply = h.take('guestSign');
  assert.deepEqual(reply.params, { site: bob, text: 'Thank you!' });
  h.respond(reply, { ok: true });
  await settle();
  assert.equal(h.nodes['handled-box'].hidden, false);
  const kept = h.nodes['handled-list'].children;
  assert.equal(kept.length, 1);
  assert.match(kept[0].textContent, /^Guestbook note · approved just nowAnn signed your guestbookLovely garden!/);
  assert.deepEqual(labels(kept[0]), ['\u2713 Written back']);
  // Calling marks the request as replied.
  h.click(actions(news(h, 'callback')[0])[0]);
  h.expire(600);
  assert.deepEqual(labels(news(h, 'callback')[0]), ['Call +43 316 555', 'WhatsApp', 'Text message', '\u2713 Replied', 'Done']);
  // Done on a request keeps it there too, with its kind and ways to answer.
  h.click(actions(news(h, 'callback')[0]).filter(b => b.textContent === 'Done')[0]);
  h.respond(h.take('callbackDelete'), { ok: true, callbacks: [] });
  await settle();
  assert.equal(news(h, 'callback').length, 0);
  assert.equal(h.nodes['handled-list'].children.length, 2);
  assert.match(h.nodes['handled-list'].children[0].textContent, /^Table reservation · done just nowRitaA table for four\./);
  assert.deepEqual(labels(h.nodes['handled-list'].children[0]), ['Call +43 316 555', 'WhatsApp', 'Text message', '\u2713 Replied', 'Not done yet']);
  // The box says what it holds, so it can be matched with All requests.
  assert.equal(h.nodes['handled-count'].textContent, '1 request and 1 guestbook note you dealt with, each kept here for 30 days');
  // Not done after all: back with the waiting ones, under a new id that keeps the reply mark.
  h.click(actions(h.nodes['handled-list'].children[0]).filter(b => b.textContent === 'Not done yet')[0]);
  const restore = h.take('callbackRestore');
  assert.equal(restore.params.name, 'Rita');
  h.respond(restore, { ok: true, id: 'r2', callbacks: [{ id: 'r2', name: 'Rita', kind: 'Reserve a table', contact: '+43 316 555', message: restore.params.message, at: restore.params.at }] });
  await settle();
  assert.equal(news(h, 'callback').length, 1);
  assert.equal(h.nodes['handled-list'].children.length, 1);
  assert.deepEqual(labels(news(h, 'callback')[0]).filter(l => /Replied/.test(l)), ['\u2713 Replied']);
});

test('after a day or more away the dashboard says what happened since; a follow link names the site once its title is read', async () => {
  const now = Math.floor(Date.now() / 1000), day = new Date().toISOString().slice(0, 10);
  const h = harness();
  h.storage.value = JSON.stringify({ lookedAt: now - 3 * 86400 });
  h.win.__pocket.state.since = now - 3 * 86400;
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, stats: { total: { visitors: 5 }, days: { [day]: { visitors: 4 } } }, knocks: [{ id: 'k1', name: 'Kai', link: 'https://kai.pocketweb.party/', from: bob, at: now - 3600 }] });
  h.respond(h.take('takePost'), { images: [], follow: maya });
  await settle();
  assert.equal(h.nodes['since-box'].hidden, false);
  assert.equal(h.nodes['since-text'].textContent, 'In the 3 days since you last looked: 4 visitors and 1 knock.');
  assert.equal(h.nodes['follow-as'].textContent, 'Follow the site you were just on? Its new posts will show under Sites I follow and on your dashboard.');
  const titles = h.requests.filter(r => r.method === 'siteTitles').find(r => r.params.ids.includes(maya));
  h.respond(titles, { titles: { [maya]: 'Maya’s Garden' } });
  await settle();
  assert.equal(h.nodes['follow-as'].textContent, 'Follow Maya’s Garden? Its new posts will show under Sites I follow and on your dashboard.');
});

test('a refused guestbook change shows the reason and keeps the list', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), guests: [{ id: 'aa11', name: 'Ann', text: 'Hi', at: 1 }] });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.click('guest-toggle');
  h.respond(h.take('guestbookSet'), { error: 'Remove a page to make room for the guestbook.' });
  await settle();
  assert.equal(news(h, 'guest').length, 1);
  assert.equal(h.nodes['guest-toggle'].textContent, 'Turn on');
});

test('a guestbook link opens the sign sheet, and Sign sends the target site and the text to the phone', async () => {
  const site64 = 'c'.repeat(64);
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  assert.equal(h.nodes['sign-sheet'].hidden, true);
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], video: '', sign: site64 });
  await settle();
  assert.equal(h.nodes['sign-sheet'].hidden, false);
  assert.equal(h.nodes['sign-head'].textContent, 'Sign a guestbook');
  assert.equal(h.nodes['sign-reply'].hidden, true);
  assert.equal(h.nodes['sign-as'].textContent, 'Signs as Garden, with a link to your site. They read it before it shows.');
  assert.equal(h.nodes['sign-text'].maxlength, undefined);
  h.nodes['sign-text'].value = '   ';
  h.nodes['sign-form'].handlers.submit({ preventDefault() {} });
  assert.ok(!h.requests.some(r => r.method === 'guestSign'));
  h.nodes['sign-text'].value = '  Lovely garden  ';
  h.nodes['sign-form'].handlers.submit({ preventDefault() {} });
  const sign = h.take('guestSign');
  assert.deepEqual(sign.params, { site: site64, text: 'Lovely garden' });
  h.respond(sign, { error: 'that phone is away right now, so the note was not sent; try again later' });
  await settle();
  assert.equal(h.nodes['sign-sheet'].hidden, true);
  assert.match(h.nodes['error-message'].textContent, /phone is away/);
  // Cancel closes it without signing.
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], sign: site64 });
  await settle();
  h.click('sign-cancel');
  assert.equal(h.nodes['sign-sheet'].hidden, true);
  assert.ok(!h.requests.some(r => r.method === 'guestSign'));
});

test('without a site of your own the sign link says so and does not open the sheet', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: null });
  h.respond(h.take('takePost'), { images: [], sign: 'c'.repeat(64) });
  await settle();
  assert.equal(h.nodes['sign-sheet'].hidden, true);
  assert.match(h.nodes['toast'].textContent, /Build and publish your site first/);
});

test('menu entry: tap on the current page makes it editable, Enter saves it, another page still navigates', async () => {
  const h = await initialized(site('Garden', 'Before'));
  const entry = slug => find(h.nodes['site-mount'], n => n.dataset && n.dataset.nav === slug);
  h.click(entry('about'));
  assert.equal(h.state.pageSlug, 'about');
  assert.equal(h.state.selected, null);
  h.click(entry('about'));
  assert.deepEqual({ ...h.state.selected }, { slug: 'about', field: 'nav' });
  const node = find(h.nodes['site-mount'], n => n.dataset && n.dataset.field === 'nav');
  assert.equal(node.contentEditable, 'true');
  assert.equal(node.textContent, 'About');
  node.textContent = '  Who I am ';
  let blurred = 0;
  node.blur = () => { blurred++; h.doc.handlers.focusout({ target: node, relatedTarget: null }); };
  h.doc.handlers.keydown({ key: 'Enter', target: node, preventDefault() {} });
  await settle();
  assert.equal(blurred, 1);
  const req = h.take('save');
  assert.equal(req.params.plan.pages[1].title, 'Who I am');
  assert.equal(req.params.plan.pages[1].slug, 'about');
  assert.equal(req.params.plan.pages[1].heading, 'About this site');
  h.respond(req, { ok: true, plan: req.params.plan });
  await settle();
  assert.match(h.nodes['site-mount'].textContent, /Who I am/);
});

test('menu entry: Home is editable too, since the published menu shows its title', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.click(find(h.nodes['site-mount'], n => n.dataset && n.dataset.nav === 'home'));
  assert.equal(h.state.selected.field, 'nav');
});

test('menu entry: a duplicate or empty name shows a plain message and keeps the old name', async () => {
  const h = await initialized(site('Garden', 'Before'));
  const entry = slug => find(h.nodes['site-mount'], n => n.dataset && n.dataset.nav === slug);
  h.click(entry('about'));
  h.click(entry('about'));
  const node = find(h.nodes['site-mount'], n => n.dataset && n.dataset.field === 'nav');
  node.textContent = 'welcome';
  h.doc.handlers.focusout({ target: node, relatedTarget: null });
  await settle();
  assert.equal(h.requests.some(r => r.method === 'save'), false);
  assert.match(h.nodes['error-message'].textContent, /Another page already has that name\./);
  assert.equal(node.textContent, 'About');
  assert.equal(h.state.draft.pages[1].nav, 'About');
  node.textContent = '   ';
  h.doc.handlers.focusout({ target: node, relatedTarget: null });
  await settle();
  assert.equal(h.requests.some(r => r.method === 'save'), false);
  assert.equal(h.state.draft.pages[1].nav, 'About');
});

const maya = 'ab'.repeat(32), bob = 'cd'.repeat(32);
const followed = (extra = {}) => ({
  ok: true,
  sites: [{ id: maya, title: 'Maya <b>B</b>', away: false, seen: 1 }, { id: bob, title: 'Bob', away: true, seen: Math.floor(Date.now() / 1000) }],
  posts: [
    { site: maya, site_title: 'Maya <b>B</b>', away: false, seen: 1, title: '<img src=x onerror=alert(1)>', text: 'Tomatoes </p><script>x</script>', link: 'https://pocketweb.party/s/' + maya + '/pages/post-1.html', at: Math.floor(Date.now() / 1000) - 7200, photo: 'data:image/jpeg;base64,AAAA', photos: 3 },
    { site: bob, site_title: 'Bob', away: true, seen: Math.floor(Date.now() / 1000), title: 'Bread', text: 'Bread', link: 'https://pocketweb.party/s/' + bob + '/pages/post-2.html', at: 0, photo: 'javascript:alert(1)' },
  ],
  ...extra,
});
async function dash(extra = {}, following = { ok: true, sites: [], posts: [] }) {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', ...extra });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  // The dashboard reads the followed sites' cache once, then whatever is due.
  h.take('noticesSeen');
  h.respond(h.take('following'), following);
  await settle();
  return h;
}
const news = (h, kind) => h.nodes['news-list'].children.filter(row => !kind || row.dataset.kind === kind);
const actions = row => row.children[row.children.length - 1].children;
const labels = row => actions(row).map(b => b.textContent);

test('Following opens from the dashboard, shows the cache at once, then reads what is due', async () => {
  const h = await dash();
  h.click('dash-follow');
  assert.equal(h.state.screen, 'following');
  const cached = h.take('following');
  h.respond(cached, followed());
  await settle();
  assert.equal(h.nodes['follow-empty'].hidden, true);
  const feed = h.nodes['follow-feed'].children;
  assert.equal(feed.length, 2);
  // Who and when, the first photo large and how many more there are, a title only when it is not the start of the text, then the text.
  assert.equal(feed[0].children[0].textContent, 'Maya <b>B</b> · 2 hours ago2 more photos on the site<img src=x onerror=alert(1)>Tomatoes </p><script>x</script>');
  assert.equal(feed[0].children[0].children[1].children[0].src, 'data:image/jpeg;base64,AAAA');
  assert.equal(feed[0].children[0].dataset.postOpen, followed().posts[0].link);
  // The heart and the knock are their own buttons beside the post.
  assert.deepEqual(labels(feed[0]), ['\u2661 Like', 'Knock']);
  assert.equal(feed[1].children[0].children.some(c => c.tagName === 'IMG'), false);
  // A title that is the text itself is not said twice.
  assert.equal(feed[1].children[0].textContent, 'BobBread');
  // Away: when its posts were last read, never a date from 1970.
  assert.equal(h.nodes['follow-sites'].children[1].children[1].textContent, 'away now \u00b7 posts as read just now');
  // Only after the cache is shown does the phone read the feeds.
  const read = h.take('followingRefresh');
  assert.equal(h.nodes['follow-note'].hidden, false);
  assert.deepEqual(read.params, {});
  h.respond(read, followed({ posts: [], checked: 2, fresh: [], next: 1800 }));
  await settle();
  // A read nobody asked for that found nothing says nothing.
  assert.equal(h.nodes['follow-note'].hidden, true);
  assert.equal(h.nodes['follow-feed'].children[0].textContent, 'No posts yet from the 2 sites you follow. New ones show up here, and on your dashboard.');
  // Refresh asks for a read now (five minutes per site), and always says what it did.
  h.click('following-refresh');
  const asked = h.take('followingRefresh');
  assert.deepEqual(asked.params, { asked: true });
  h.respond(asked, followed({ checked: 0, fresh: [], next: 200 }));
  await settle();
  assert.equal(h.nodes['follow-note'].textContent, 'Everything was read in the last few minutes. Try again in 4 minutes.');
  h.click('following-refresh');
  h.respond(h.take('followingRefresh'), followed({ checked: 2, away: 1, fresh: [followed().posts[0]], next: 300 }));
  await settle();
  assert.equal(h.nodes['follow-note'].textContent, '1 new post just now.');
  h.click('following-refresh');
  h.respond(h.take('followingRefresh'), followed({ checked: 1, away: 0, fresh: [], next: 300 }));
  await settle();
  // Said about this read, never contradicting the posts listed below from earlier reads.
  assert.equal(h.nodes['follow-note'].textContent, 'No newer posts since the last check.');
  h.click('following-refresh');
  h.respond(h.take('followingRefresh'), followed({ checked: 1, away: 1, fresh: [], next: 300 }));
  await settle();
  assert.equal(h.nodes['follow-note'].textContent, 'No newer posts since the last check. One site could not be reached: its phone is away right now.');
  h.click('following-back');
  assert.equal(h.state.screen, 'home');
});

test('a post opens inside the app, and on its site only when its link is on a PocketWeb site', async () => {
  const h = await dash();
  h.click('dash-follow');
  h.respond(h.take('following'), followed());
  await settle();
  h.click(h.nodes['follow-feed'].children[0].children[0]);
  assert.equal(h.nodes['fpost-sheet'].hidden, false);
  assert.equal(h.nodes['fpost-who'].textContent, 'Maya <b>B</b> · 2 hours ago');
  assert.equal(h.requests.some(r => r.method === 'open'), false);
  h.click('fpost-site');
  assert.deepEqual(h.take('open').params, { url: 'https://pocketweb.party/s/' + maya + '/pages/post-1.html' });
  const evil = followed();
  evil.posts[0].link = 'https://evil.example/s/' + maya + '/';
  h.respond(h.take('followingRefresh'), evil);
  await settle();
  h.click(h.nodes['follow-feed'].children[0].children[0]);
  // A link off PocketWeb gets no heart (it cannot be a post there) and never opens.
  assert.equal(h.nodes['fpost-acts'].children.some(b => /Like/.test(b.textContent)), false);
  h.click('fpost-site');
  assert.equal(h.requests.some(r => r.method === 'open'), false);
});

test('a heart is one tap on a followed post, signed as the site, and shown as given', async () => {
  const h = await dash();
  h.click('dash-follow');
  h.respond(h.take('following'), followed());
  await settle();
  h.click(actions(h.nodes['follow-feed'].children[0])[0]);
  const like = h.take('knockSign');
  assert.deepEqual(like.params, { site: maya, kind: 'like', post: '/pages/post-1.html' });
  h.respond(like, { ok: true });
  await settle();
  assert.deepEqual(labels(h.nodes['follow-feed'].children[0]), ['\u2665 You liked this', 'Knock']);
  assert.match(h.nodes.toast.textContent, /^Heart sent\./);
  // Before the site is published there is no heart: a heart is signed by a site.
  const fresh = await dash({ published: false, hosting: false, sequence: 0, public_url: '' });
  fresh.click('dash-follow');
  fresh.respond(fresh.take('following'), followed());
  await settle();
  assert.deepEqual(labels(fresh.nodes['follow-feed'].children[0]), ['Knock']);
});

test('each followed site can be knocked on, signed into, and unfollowed after asking', async () => {
  const h = await dash();
  h.click('dash-follow');
  h.respond(h.take('following'), followed());
  await settle();
  const row = h.nodes['follow-sites'].children[0], btn = i => row.children[2].children[i - 2];
  h.click(btn(2));
  assert.equal(h.nodes['knock-sheet'].hidden, false);
  h.click('knock-send');
  const knock = h.take('knockSign');
  assert.deepEqual(knock.params, { site: maya });
  // A knock on its way is not silently replaced by another sheet.
  h.click(btn(4));
  assert.equal(h.nodes['sign-sheet'].hidden, true);
  assert.equal(h.nodes.toast.textContent, 'A knock is on its way. A moment, please.');
  h.respond(knock, { ok: true });
  await settle();
  h.click(btn(4));
  assert.equal(h.nodes['sign-sheet'].hidden, false);
  // Words typed in the note keep the sheet: a knock cannot push it away.
  h.nodes['sign-text'].value = 'Hello';
  h.click(btn(2));
  assert.equal(h.nodes['knock-sheet'].hidden, true);
  assert.equal(h.nodes['sign-sheet'].hidden, false);
  h.nodes['sign-text'].value = 'Hello';
  h.nodes['sign-form'].handlers.submit({ preventDefault() {} });
  assert.deepEqual(h.take('guestSign').params, { site: maya, text: 'Hello' });
  h.win.confirm = () => false;
  h.click(btn(5));
  assert.equal(h.requests.some(r => r.method === 'followingRemove'), false);
  h.win.confirm = () => true;
  h.click(btn(5));
  const drop = h.take('followingRemove');
  assert.deepEqual(drop.params, { id: maya });
  h.respond(drop, followed({ sites: [followed().sites[1]], posts: [followed().posts[1]] }));
  await settle();
  assert.equal(h.nodes['follow-sites'].children.length, 1);
  assert.equal(h.nodes['follow-feed'].children.length, 1);
  // Sites that posted nothing for a week are said to be quiet, plainly, above their last posts.
  const old = followed({ posts: [Object.assign({}, followed().posts[0], { at: Math.floor(Date.now() / 1000) - 9 * 86400 })] });
  h.click('following-refresh');
  h.respond(h.take('followingRefresh'), Object.assign(old, { checked: 2, fresh: [], next: 300 }));
  await settle();
  assert.equal(h.nodes['follow-feed'].children[0].textContent, 'The 2 sites you follow have been quiet: nothing new for 9 days. Their last posts are below; a new one shows up here and on your dashboard.');
});

test('with nobody followed Following says what it is in one sentence and offers to add a site', async () => {
  const h = await dash();
  h.click('dash-follow');
  h.respond(h.take('following'), { ok: true, sites: [], posts: [] });
  await settle();
  assert.equal(h.nodes['follow-empty'].hidden, false);
  assert.match(asset('index.html'), /<div class="follow-empty" id="follow-empty" hidden><p[^>]*>Follow other PocketWeb sites and their newest posts show up here\.<\/p><button[^>]*>Add a site</);
  assert.equal(h.requests.some(r => r.method === 'followingRefresh'), false);
  h.click('follow-empty-add');
  // A short name or a link is resolved by the phone; a site that is added fills the list.
  h.nodes['follow-address'].value = ' maya ';
  h.nodes['follow-form'].handlers.submit({ preventDefault() {} });
  // The choice comes first, before anything is sent.
  assert.equal(h.nodes['follow-sheet'].hidden, false);
  assert.equal(h.requests.some(r => r.method === 'followingAdd'), false);
  h.click('follow-quiet');
  const add = h.take('followingAdd');
  assert.deepEqual(add.params, { address: 'maya' });
  h.respond(add, followed({ followed: maya }));
  await settle();
  assert.equal(h.nodes['follow-empty'].hidden, true);
  assert.equal(h.nodes['follow-address'].value, '');
  assert.equal(h.nodes['follow-feed'].children.length, 2);
  // An address the phone refuses leaves the list as it was.
  h.nodes['follow-address'].value = 'nobody';
  h.nodes['follow-form'].handlers.submit({ preventDefault() {} });
  h.click('follow-quiet');
  h.respond(h.take('followingAdd'), { error: 'No site has the name \u201cnobody\u201d.' });
  await settle();
  assert.equal(h.nodes['follow-sites'].children.length, 2);
  assert.equal(h.nodes['follow-address'].value, 'nobody');
});

test('a follow link asks first in a small sheet, and follows only after the owner agrees', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3 });
  h.respond(h.take('takePost'), { images: [], follow: maya });
  await settle();
  assert.equal(h.nodes['follow-sheet'].hidden, false);
  // No raw address: the link carries none of the site's name.
  assert.equal(h.nodes['follow-as'].textContent, 'Follow the site you were just on? Its new posts will show under Sites I follow and on your dashboard.');
  assert.equal(h.requests.some(r => r.method === 'followingAdd'), false);
  h.click('follow-cancel');
  assert.equal(h.nodes['follow-sheet'].hidden, true);
  assert.equal(h.requests.some(r => r.method === 'followingAdd'), false);
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], follow: bob });
  await settle();
  h.click('follow-send');
  const add = h.take('followingAdd');
  assert.deepEqual(add.params, { address: bob });
  h.respond(add, followed({ followed: bob }));
  await settle();
  // The sheet closes, and the owner stays on the screen the link was opened over.
  assert.equal(h.nodes['follow-sheet'].hidden, true);
  assert.equal(h.state.screen, 'home');
  assert.equal(h.nodes['follow-sites'].children.length, 2);
});

test('Right now lists the pages read in the last five minutes, and is one quiet line otherwise', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const stats = { total: { visitors: 40 }, days: { [today]: { visitors: 3, visits: 5 } } };
  const quiet = await dash({ stats, views: [{ path: '/', title: 'Old', age: 400 }] });
  assert.equal(quiet.nodes['now-head'].textContent, 'Nobody here right now \u00b7 3 visitors today');
  assert.equal(quiet.nodes['now-box'].classList.contains('live'), false);
  assert.equal(quiet.nodes['now-list'].children.length, 0);
  const views = [{ path: '/pages/about.html', title: 'About <i>us</i>', age: 20 }, { path: '/', title: 'Home', age: 130 }, { path: '/', title: 'Home', age: 200 }];
  const live = await dash({ stats, views });
  assert.equal(live.nodes['now-head'].textContent, 'Right now \u00b7 3 page views in the last 5 minutes');
  assert.equal(live.nodes['now-box'].classList.contains('live'), true);
  assert.deepEqual(live.nodes['now-list'].children.map(r => r.textContent), ['About <i>us</i> \u00b7 just now', 'Home (2 views) \u00b7 2 min ago']);
  const one = await dash({ views: [{ path: '/', title: 'Home', age: 5 }] });
  assert.equal(one.nodes['now-head'].textContent, 'Right now \u00b7 someone is on your site');
  // The dashboard asks again while it is shown, on the same timer as the other counts.
  one.win.__pocket.show('home');
  one.expire(15000);
  one.respond(one.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, views: [] });
  await settle();
  assert.equal(one.nodes['now-head'].textContent, 'Nobody here right now');
});

function withKit(plan, section) { const p = JSON.parse(JSON.stringify(plan)); p.pages[0].sections = [section]; return p; }
function tile(kind) { const t = element('button'); t.dataset.biz = kind; return t; }
function editRows(i) { const b = element('button'); b.dataset.editRows = String(i); return b; }
function rowInputs(h) { return find(h.nodes['rows-fields'], () => false) || h.nodes['rows-fields'].children.map(r => r.children.filter(c => c.tagName === 'LABEL').map(l => l.children[1])); }

test('the add sheet offers a group for a business, and each kit section is added without a model', async () => {
  assert.match(asset('index.html'), /For a business[\s\S]*data-biz="buttons"[\s\S]*data-biz="hours"[\s\S]*data-biz="prices"[\s\S]*data-biz="callback"/);
  const base = site('Garden', 'Before');
  base.pages[0].sections = [];
  const h = await initialized(base);
  for (const kind of ['buttons', 'hours', 'prices', 'callback']) {
    h.click(tile(kind));
    await settle();
    const add = h.take('structure');
    assert.equal(add.params.action, 'add-section');
    assert.equal(add.params.kind, kind);
    assert.equal(h.requests.some(r => r.method === 'update'), false);
    const at = add.params.insert_at;
    const made = withKit(base, { title: kind, text: 'Intro', kind, rows: kind === 'hours' ? Array.from({ length: 7 }, () => ['', '', '', '']) : [] });
    made.pages[0].sections = Array.from({ length: at }, () => ({ title: 'Filler', text: 'x' })).concat(made.pages[0].sections);
    h.respond(add, { ok: true, plan: made });
    await settle();
    // A call back form has nothing to fill in; the others open their rows at once.
    assert.equal(h.nodes['rows-sheet'].hidden, kind === 'callback');
    h.click('rows-cancel');
    await settle();
    // Cancelled before anything was filled in: the empty new section goes again.
    if (kind === 'buttons' || kind === 'prices') {
      const gone = h.take('structure');
      assert.deepEqual([gone.params.action, gone.params.index], ['delete-section', at]);
      h.respond(gone, { ok: true, plan: base });
      await settle();
    }
  }
});

test('contact buttons are edited as rows in a sheet and saved with set-rows', async () => {
  const base = site('Garden', 'Before');
  const plan = withKit(base, { title: 'Get in touch', text: 'Tap.', kind: 'buttons', rows: [['call', '+49 170 1', '']] });
  const h = await initialized(plan);
  const edit = find(h.nodes['site-mount'], n => n.dataset && n.dataset.editRows === '0');
  assert.ok(edit);
  assert.match(h.nodes['site-mount'].textContent, /\+49 170 1/);
  h.click(edit);
  assert.equal(h.nodes['rows-sheet'].hidden, false);
  let rows = rowInputs(h);
  assert.equal(rows.length, 1);
  // Each button row is its kind, the number or address, and an optional name.
  assert.equal(rows[0].length, 3);
  rows[0][1].value = '+49 170 12345';
  rows[0][2].value = 'Call Maria';
  h.click('rows-add');
  rows = rowInputs(h);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1].value, '+49 170 12345');
  rows[1][0].value = 'email';
  rows[1][1].value = 'maria@example.com';
  h.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  const save = h.take('structure');
  assert.deepEqual(save.params, { action: 'set-rows', slug: 'home', index: 0, rows: [['call', '+49 170 12345', 'Call Maria'], ['email', 'maria@example.com', '']] });
  // A refusal stays in the sheet so it can be fixed.
  h.respond(save, { error: 'That email address is not valid.' });
  await settle();
  assert.equal(h.nodes['rows-sheet'].hidden, false);
  assert.equal(h.nodes['rows-error'].textContent, 'That email address is not valid.');
  h.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  h.respond(h.take('structure'), { ok: true, plan: withKit(base, { title: 'Get in touch', text: 'Tap.', kind: 'buttons', rows: [['call', '+49170 12345', 'Call Maria']] }) });
  await settle();
  assert.equal(h.nodes['rows-sheet'].hidden, true);
  assert.match(h.nodes['site-mount'].textContent, /Call Maria/);
});

test('opening hours show seven days with time fields, and a price list rows can be added and removed', async () => {
  const base = site('Garden', 'Before');
  const week = Array.from({ length: 7 }, (_, i) => i < 5 ? ['09:00', '17:00', '', ''] : ['', '', '', '']);
  const h = await initialized(withKit(base, { title: 'Opening hours', text: 'Closed on public holidays.', kind: 'hours', rows: week }));
  assert.match(h.nodes['site-mount'].textContent, /Monday 09:00–17:00/);
  assert.match(h.nodes['site-mount'].textContent, /Sunday closed/);
  h.click(find(h.nodes['site-mount'], n => n.dataset && n.dataset.editRows === '0'));
  let rows = rowInputs(h);
  assert.equal(rows.length, 7);
  assert.equal(rows[0].length, 4);
  assert.equal(rows[0][0].type, 'time');
  assert.equal(rows[0][0].value, '09:00');
  assert.equal(h.nodes['rows-add'].hidden, true);
  rows[5][0].value = '10:00'; rows[5][1].value = '14:00';
  h.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  const save = h.take('structure');
  assert.equal(save.params.rows.length, 7);
  assert.deepEqual(save.params.rows[5], ['10:00', '14:00', '', '']);
  h.click('rows-cancel');

  const p = await initialized(withKit(base, { title: 'Prices', text: 'Ask.', kind: 'prices', rows: [['Haircut', 'short', 'EUR 25'], ['Beard', '', '10']] }));
  p.click(find(p.nodes['site-mount'], n => n.dataset && n.dataset.editRows === '0'));
  assert.equal(rowInputs(p).length, 2);
  const drop = element('button'); drop.dataset.rowsRemove = '0';
  p.click(drop);
  rows = rowInputs(p);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0].value, 'Beard');
  assert.equal(rows[0][1].value, '10');
  p.click('rows-add');
  assert.equal(rowInputs(p).length, 2);
  // Empty rows are not sent.
  p.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(p.take('structure').params.rows, [['Beard', '', '10']]);
});

test('the add sheet groups links, dates and words from others, and every new kind is added without a model and opens its rows', async () => {
  const html = asset('index.html');
  assert.match(html, /Links and numbers[\s\S]*data-biz="links"[\s\S]*data-biz="numbers"[\s\S]*Dates and schedules[\s\S]*data-biz="dates"[\s\S]*data-biz="timetable"[\s\S]*data-biz="timeline"[\s\S]*Words from others[\s\S]*data-biz="quotes"[\s\S]*data-biz="questions"/);
  const base = site('Garden', 'Before');
  base.pages[0].sections = [];
  const first = { links: 'Name (optional)', numbers: 'Number', dates: 'Date', timetable: 'Day', timeline: 'When (optional)', quotes: 'What they said', questions: 'Question' };
  let h;
  for (const kind of Object.keys(first)) {
    // A page holds five sections: a fresh editor after every three.
    if (!h || Object.keys(first).indexOf(kind) % 3 === 0) h = await initialized(base);
    h.click(tile(kind));
    await settle();
    const add = h.take('structure');
    assert.deepEqual([add.params.action, add.params.kind], ['add-section', kind]);
    assert.equal(h.requests.some(r => r.method === 'update'), false);
    const made = withKit(base, { title: kind, text: 'Intro', kind });
    made.pages[0].sections = Array.from({ length: add.params.insert_at }, () => ({ title: 'Filler', text: 'x' })).concat(made.pages[0].sections);
    h.respond(add, { ok: true, plan: made });
    await settle();
    assert.equal(h.nodes['rows-sheet'].hidden, false, kind);
    assert.equal(rowInputs(h).length, 1, kind);
    assert.equal(h.nodes['rows-fields'].children[0].children[0].children[0].textContent, first[kind] + '', kind);
    h.click('rows-cancel');
    await settle();
    const gone = h.take('structure');
    assert.equal(gone.params.action, 'delete-section', kind);
    h.respond(gone, { ok: true, plan: made });
    await settle();
  }
});

test('links, dates and a timetable are edited as rows of their own shapes and saved with set-rows', async () => {
  const base = site('Garden', 'Before');
  // Links: a name and an address, empty rows stay unsent.
  const l = await initialized(withKit(base, { title: 'Find me online', text: 'Tap.', kind: 'links', rows: [['', 'https://instagram.com/a']] }));
  l.click(editRows(0)); await settle();
  let rows = rowInputs(l);
  // A text box the app checks itself (never the browser's "Please enter a URL."), with the web address keyboard.
  assert.deepEqual([rows[0].length, rows[0][1].type, rows[0][1].inputMode, rows[0][1].value], [2, 'text', 'url', 'https://instagram.com/a']);
  l.click('rows-add'); rows = rowInputs(l); assert.equal(rows.length, 2);
  l.click('rows-add'); l.click('rows-add'); rows = rowInputs(l);
  rows[1][1].value = 'tiktok.com/@sk8crew'; rows[2][0].value = 'TikTok'; rows[2][1].value = '@sk8crew'; rows[3][1].value = 'sk8crew';
  l.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  // An address without https:// gets it; a handle goes to the network the row names, or the one its old address was on;
  // words that are no address are kept as a line of text.
  assert.deepEqual(l.take('structure').params.rows, [['', 'https://instagram.com/a'], ['', 'https://tiktok.com/@sk8crew'], ['TikTok', 'https://www.tiktok.com/@sk8crew'], ['sk8crew', '']]);
  // A web address that cannot work is marked on its own row and nothing is sent; "discord: ayo#1234" is words.
  l.click(editRows(0)); await settle();
  rows = rowInputs(l);
  rows[0][1].value = 'http://old.example'; l.click('rows-add'); rows = rowInputs(l); rows[rows.length - 1][1].value = 'discord: ayo#1234';
  l.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.equal(l.requests.some(r => r.method === 'structure'), false);
  assert.match(l.nodes['rows-error'].textContent, /^Link 1: /);
  assert.equal(rows[0][1].classList.contains('bad'), true);
  rows[0][1].value = 'https://instagram.com/ayo.draws';
  l.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(l.take('structure').params.rows.slice(-1), [['discord: ayo#1234', '']]);
  // A name and the same handle typed in both boxes is one line, not “Discord: mika#0420: mika#0420”.
  l.click(editRows(0)); await settle();
  rows = rowInputs(l);
  l.click('rows-add'); rows = rowInputs(l); rows[rows.length - 1][0].value = 'Discord: mika#0420'; rows[rows.length - 1][1].value = 'mika#0420';
  l.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(l.take('structure').params.rows.slice(-1), [['Discord: mika#0420', '']]);
  // Dates: date, time, title, place and link inputs of their own types.
  const d = await initialized(withKit(base, { title: 'Coming up', text: 'Soon.', kind: 'dates', rows: [['2027-05-01', '20:00', 'Show', '', '']] }));
  d.click(editRows(0)); await settle();
  rows = rowInputs(d);
  assert.deepEqual(rows[0].map(n => n.inputMode === 'url' ? 'url' : n.type), ['date', 'time', undefined, undefined, 'url']);
  assert.equal(rows[0][2].value, 'Show');
  rows[0][3].value = 'Club'; rows[0][0].value = '2027-06-02';
  d.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(d.take('structure').params.rows, [['2027-06-02', '20:00', 'Show', 'Club', '']]);
  // Timetable: a day select with the seven days, times, and a row that has only the day is not sent.
  const t = await initialized(withKit(base, { title: 'Weekly timetable', text: 'Weekly.', kind: 'timetable', rows: [['Tuesday', '18:00', '19:00', 'Yoga']] }));
  t.click(editRows(0)); await settle();
  t.click('rows-add'); rows = rowInputs(t);
  assert.deepEqual([rows[0][0].value, rows[1][0].value, rows[0][0].children.length], ['Tuesday', 'Monday', 7]);
  t.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(t.take('structure').params.rows, [['Tuesday', '18:00', '19:00', 'Yoga']]);
  // Quotes use a long text field.
  const q = await initialized(withKit(base, { title: 'What people say', text: 'Kind.', kind: 'quotes', rows: [['Lovely', 'Ada']] }));
  q.click(editRows(0)); await settle();
  assert.equal(q.nodes['rows-fields'].children[0].children[0].children[1].tagName, 'TEXTAREA');
});

test('the kind of request of a call back form is chosen from the fixed list', async () => {
  const h = await initialized(withKit(site('Garden', 'Before'), { title: 'Ask for a call back', text: 'Leave.', kind: 'callback' }));
  h.click(editRows(0)); await settle();
  const rows = rowInputs(h);
  assert.deepEqual([rows.length, rows[0][0].children.length, h.nodes['rows-add'].hidden], [1, 11, true]);
  rows[0][0].value = 'Reserve a table';
  // The owner's own name for it and their date question, both optional, in the same place.
  assert.equal(rows[0].length, 3);
  rows[0][1].value = 'Book your table';
  h.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(h.take('structure').params, { action: 'set-rows', slug: 'home', index: 0, rows: [['Reserve a table', 'Book your table', '']] });
});

test('a request is called by the owner’s own name for its form on the request card', async () => {
  const plan = withKit(site('Piotr', 'Valeting'), { title: 'Book a valet', text: '', kind: 'callback', rows: [['Ask for a visit', 'Book a valet', 'Which day suits you']] });
  const d = await dash({ draft: plan, callbacks: [{ id: 'c1', name: 'Ann', kind: 'Ask for a visit', contact: 'ann@example.com', message: 'Saturday?', at: 1 }] });
  assert.match(news(d)[0].textContent, /^Book a valetAnnSaturday\?/);
  // The form drawn in the editor uses the same words.
  const h = await initialized(plan);
  h.win.__pocket.show('editor');
  const mock = find(h.nodes['site-mount'].children[0], n => n.className === 's-form-mock');
  assert.deepEqual(mock.children.map(c => c.textContent), ['Your name', 'Phone or email', 'Which day suits you', '☐ It is urgent', 'Message', 'Book a valet']);
});

test('rows survive the draft model and a manual save', async () => {
  const plan = withKit(site('Garden', 'Before'), { title: 'Prices', text: 'Ask.', kind: 'prices', rows: [['Cut', '', '5']] });
  const draft = PocketDraftFor(plan);
  assert.deepEqual(draft.pages[0].sections[0].rows, [['Cut', '', '5']]);
});
function PocketDraftFor(plan) {
  const win = {};
  new Function('globalThis', 'module', asset('draft.js'))(win, undefined);
  return win.PocketDraft.mergeDraft(plan, win.PocketDraft.draftFromPlan(plan));
}

test('requests come first, named by the kind of form, with a call or reply button and Done', async () => {
  const callbacks = [
    { id: 'c1', name: 'Ann <b>', contact: '0170 123-4567', message: 'Please call about the stall\nafter 5', at: Math.floor(Date.now() / 1000) - 600 },
    { id: 'c2', name: 'Bob', kind: 'Book us', contact: 'bob@example.com', message: 'Hi', at: 1 },
    { id: 'c3', name: 'Cy', contact: 'ask at the door', message: 'Hello', at: 1 },
  ];
  const h = await dash({ callbacks, knocks: [{ id: 'k1', name: 'Maya', link: 'https://maya.pocketweb.party/', from: maya, at: 1 }] });
  const all = news(h);
  assert.deepEqual(all.map(r => r.dataset.kind), ['callback', 'callback', 'callback', 'knock']);
  // Newest first.
  assert.match(all[0].textContent, /^Call back requestCy · ask at the doorHello/);
  assert.match(all[1].textContent, /^Booking requestBobHi/);
  assert.match(all[2].textContent, /^Call back requestAnn <b>Please call about the stall\nafter 5/);
  assert.equal(actions(all[2])[0].href, 'tel:01701234567');
  assert.equal(actions(all[2])[0].textContent, 'Call 0170 123-4567');
  // A local number (no country code): a text message, but no WhatsApp, which needs the country code.
  assert.deepEqual(labels(all[2]), ['Call 0170 123-4567', 'Text message', 'Done']);
  assert.equal(actions(all[2])[1].href, 'sms:01701234567');
  // A mail reply has a subject that says what it answers.
  assert.equal(actions(all[1])[0].href, 'mailto:bob@example.com?subject=' + encodeURIComponent('Re: Booking request \u00b7 Garden'));
  assert.deepEqual(labels(all[1]), ['Reply by mail', 'Done']);
  assert.deepEqual(labels(all[0]), ['Done']);
  h.click(actions(all[2])[2]);
  const drop = h.take('callbackDelete');
  assert.deepEqual(drop.params, { id: 'c1' });
  h.respond(drop, { ok: true, callbacks: callbacks.slice(1) });
  await settle();
  assert.equal(news(h, 'callback').length, 2);
});

test('the directory form shows the current listing, lists, changes and removes it with its own native call', async () => {
  assert.match(asset('index.html'), /The directory keeps the category, country, town and line you give here/);
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', listing: {} });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  assert.equal(h.nodes['list-cat'].children.length, 29);
  assert.equal(h.nodes['list-now'].textContent, 'Not listed.');
  assert.equal(h.nodes['list-remove'].hidden, true);
  // Bad entries never reach the phone.
  h.nodes['list-country'].value = 'deu'; h.nodes['list-town'].value = 'K\u00f6ln'; h.nodes['list-line'].value = 'Bread';
  h.click('list-save');
  h.nodes['list-country'].value = 'de'; h.nodes['list-town'].value = 'K'; h.click('list-save');
  h.nodes['list-town'].value = 'K\u00f6ln'; h.nodes['list-line'].value = 'x'.repeat(81); h.click('list-save');
  assert.equal(h.requests.some(r => r.method === 'listingSet'), false);
  h.nodes['list-cat'].value = 'Bakery'; h.nodes['list-line'].value = '  Bread from the oven ';
  h.click('list-save');
  const save = h.take('listingSet');
  assert.deepEqual(save.params, { category: 'Bakery', country: 'DE', town: 'K\u00f6ln', line: 'Bread from the oven' });
  h.respond(save, { ok: true, listing: save.params });
  await settle();
  assert.equal(h.nodes['list-now'].textContent, 'Listed as Bakery in K\u00f6ln, DE.');
  assert.equal(h.nodes['list-save'].textContent, 'Change listing');
  assert.equal(h.nodes['list-link'].hidden, false);
  assert.equal(h.nodes['list-link'].href, 'https://pocketweb.party/near?country=DE&town=K%C3%B6ln');
  h.click('list-remove');
  const remove = h.take('listingSet');
  assert.deepEqual(remove.params, { category: '', country: '', town: '', line: '' });
  h.respond(remove, { ok: true, listing: {} });
  await settle();
  assert.equal(h.nodes['list-now'].textContent, 'Not listed.');
  assert.equal(h.nodes['list-link'].hidden, true);
  // A refusal from the directory stays an error and changes nothing.
  h.click('list-save');
  h.nodes['list-country'].value = 'DE'; h.nodes['list-town'].value = 'Bonn'; h.nodes['list-line'].value = 'Hi'; h.click('list-save');
  h.respond(h.take('listingSet'), { error: 'publish the site first' });
  await settle();
  assert.equal(h.nodes['list-now'].textContent, 'Not listed.');
});

// ---- Round 1: making and managing a site by hand, without a model ----
const online = plan => ({ draft: plan, published: true, hosting: true, sequence: 3, public_url: 'https://pocketweb.party/s/abc/', public_address: 'https://garden.pocketweb.party/', names: true });
async function onlineSite(plan = site('Garden', 'Fresh headline'), { model = false } = {}) {
  const h = harness();
  h.respond(h.take('status'), online(plan));
  h.respond(h.take('takePost'), { images: [] });
  h.respond(h.take('models'), { ready: model });
  await settle();
  return h;
}
function button(data) { const b = element('button'); Object.assign(b.dataset, data); return b; }

test('Start new keeps an online site online and on the phone, with no undo into it, and brings it back from the menu', async () => {
  const h = await onlineSite();
  const asked = [];
  h.win.confirm = text => { asked.push(text); return true; };
  h.click('start-new');
  assert.match(asked[0], /kept on this phone, and stays online as it is until you publish the new one/);
  assert.equal(h.requests.some(r => r.method === 'unpublish'), false, 'the site is never taken down to start a new one');
  const earlier = [{ id: '1797000000000', title: 'Garden', saved: 1797000000000, online: true }];
  h.respond(h.take('clear'), { ok: true, earlier, kept_online: true });
  await settle();
  assert.equal(h.state.draft, null);
  assert.equal(h.state.newSite, true);
  assert.equal(h.state.canUndo, false, 'undo stays with the old site');
  assert.equal(h.state.screen, 'home');
  assert.equal(h.nodes['earlier-box'].hidden, false);
  assert.match(h.nodes['earlier-name'].textContent, /Earlier site: “Garden”/);
  assert.match(h.nodes['earlier-note'].textContent, /Still online/);
  // Bring it back, from the first screen (the menu offers the same).
  h.click(h.nodes['earlier-back']);
  await settle();
  const back = h.take('bringBack');
  assert.deepEqual(back.params, { id: '1797000000000' });
  h.respond(back, { ok: true, plan: site('Garden', 'Back'), earlier: [], kept_online: false, can_undo: true, can_redo: false });
  await settle();
  assert.equal(h.state.draft.site_title, 'Garden');
  assert.equal(h.state.published, true);
  assert.equal(h.state.canUndo, true);
  assert.equal(h.state.screen, 'editor');
});

test('typing a description while a site exists says first that it starts a new one and keeps the current one', async () => {
  const h = await onlineSite();
  h.win.__pocket.show('home');
  assert.match(h.nodes['home-hint'].textContent, /Typing here starts a new site\. “Garden” is kept on this phone and stays online/);
  const asked = []; h.win.confirm = text => { asked.push(text); return false; };
  h.nodes['home-input'].value = 'A bakery in Graz';
  h.nodes['home-form'].handlers.submit({ preventDefault() {} });
  assert.equal(asked.length, 1);
  assert.equal(h.requests.some(r => r.method === 'clear'), false, 'nothing is replaced when the person says no');
  assert.equal(h.state.draft.site_title, 'Garden');
});

test('the publish screen of a site that is online says so, offers Publish changes and a way to take it down', async () => {
  const h = await onlineSite();
  h.win.__pocket.show('publish');
  assert.match(h.nodes['pub-head'].innerHTML, /Update your/);
  assert.equal(h.nodes['do-publish'].textContent, 'Publish changes');
  assert.equal(h.nodes['take-down'].hidden, false);
  // The site's own name is never called free or taken, even before the directory answers.
  assert.equal(h.requests.some(r => r.method === 'nameFree'), false);
  assert.equal(h.nodes['name-text'].textContent, 'This is your short name: garden.pocketweb.party.');
  h.click('take-down');
  h.respond(h.take('unpublish'), { ok: true });
  await settle();
  assert.equal(h.state.screen, 'home');
  assert.equal(h.nodes['dash-state'].textContent, 'Offline (taken down)');
  assert.match(h.nodes['dash-url'].textContent, /^Offline \(taken down\)/);
});

test('a site shared only on the Wi-Fi never says it is on the internet', async () => {
  const h = await onlineSite();
  h.state.visibility = 'link';
  h.win.__pocket.show('published');
  assert.match(h.nodes['live-head'].innerHTML, /your Wi-Fi/);
  assert.doesNotMatch(h.nodes['live-lead'].textContent, /open web|online after/);
  assert.match(h.nodes['live-lead'].textContent, /not on the internet/);
});

test('Back closes the menu, then a sheet, then goes one screen back, and only home lets the app leave', async () => {
  const h = await initialized(site('Garden', 'Before'));
  const back = h.win.__pocket.back;
  h.click('open-add');
  assert.equal(h.nodes.sheet.hidden, false);
  assert.equal(back(), true);
  assert.equal(h.nodes.sheet.hidden, true);
  assert.equal(h.state.screen, 'editor');
  h.click('open-publish');
  assert.equal(back(), true);
  assert.equal(h.state.screen, 'editor');
  assert.equal(back(), true);
  assert.equal(h.state.screen, 'home');
  h.click('menu-btn');
  assert.equal(h.nodes['menu-pop'].hidden, false);
  assert.equal(back(), true);
  assert.equal(h.nodes['menu-pop'].hidden, true);
  assert.equal(back(), false);
});

test('Back in the editor goes to Home first, and only Home leaves the editor', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.pageSlug = 'about'; h.win.__pocket.show('editor');
  assert.equal(h.win.__pocket.back(), true);
  assert.equal(h.state.screen, 'editor');
  assert.equal(h.state.pageSlug, 'home');
  h.state.pageSlug = 'about'; h.win.__pocket.show('editor');
  h.click('back-home');
  assert.equal(h.state.pageSlug, 'home');
  h.click('back-home');
  assert.equal(h.state.screen, 'home');
});

test('the publish summary counts the sections of every page', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.win.__pocket.show('publish');
  assert.match(h.nodes['pub-meta'].textContent, /^2 pages · 1 section ·/);
});

test('after Start new, publishing the new site keeps the short name already held instead of claiming one from the title', async () => {
  const h = await onlineSite(site('Ruths Dahlias', 'Fresh headline'));
  h.click('start-new');
  h.respond(h.take('clear'), { ok: true, earlier: [], kept_online: true }); await settle();
  assert.equal(h.state.address, 'garden');
  h.state.plan = site('A brand new title', 'Back'); h.state.draft = h.win.PocketDraft.draftFromPlan(h.state.plan);
  h.win.__pocket.show('publish');
  assert.equal(h.nodes['site-name'].value, 'garden');
});

test('taking a site down takes it out of the directory and publishing again lists it again', async () => {
  const h = await onlineSite();
  h.state.listing = { category: 'Café', country: 'AT', town: 'Graz', line: 'Cakes' };
  h.win.__pocket.show('publish');
  let asked = ''; h.win.confirm = t => { asked = t; return true; };
  h.click('take-down');
  assert.match(asked, /leaves the local directory while it is off/);
  h.respond(h.take('unpublish'), { ok: true }); await settle();
  assert.equal(h.state.heldListing.town, 'Graz');
  h.win.__pocket.show('publish');
  h.click('do-publish'); await settle();
  h.respond(h.take('publish'), { ok: true, sequence: 4 }); await settle();
  const again = h.take('listingSet');
  assert.deepEqual(again.params, { category: 'Café', country: 'AT', town: 'Graz', line: 'Cakes' });
  h.respond(again, { ok: true, listing: again.params }); await settle();
  assert.equal(h.state.heldListing, null);
});

test('Add photos adds to the page gallery instead of making another, and single photos can be moved or taken out', async () => {
  const plan = site('Jun', 'Portfolio');
  plan.pages[0].sections.push({ title: 'Gallery', text: 'Work', kind: 'gallery', image: 'media/a.jpg', images: ['media/a.jpg', 'media/b.jpg'] });
  const h = await initialized(plan);
  h.click(button({ chip: 'photos' })); await settle();
  assert.equal(h.take('addMedia').params.field, 'home:section:1:images');
  h.click(button({ photo: 'right', index: '1', n: '0' })); await settle();
  const saved = h.take('save').params.plan.pages[0].sections[1];
  assert.deepEqual([saved.image, saved.images], ['media/b.jpg', ['media/b.jpg', 'media/a.jpg']]);
});

test('Posts and Guestbook do not count toward the six pages of your own', async () => {
  const plan = site('Six', 'Home');
  for (const slug of ['b', 'c', 'd']) plan.pages.push({ slug, title: slug, heading: slug, intro: 'x', sections: [] });
  plan.pages.push({ slug: 'posts', title: 'Posts', heading: 'Posts', intro: 'x', sections: [{ title: 'Latest', text: 'x', kind: 'collection' }] });
  const h = await initialized(plan);
  h.state.addKind = 'page'; h.nodes['add-page-tile'].hidden = false;
  h.nodes['sheet-input'].value = 'Prices';
  h.nodes['sheet-form'].handlers.submit({ preventDefault() {} }); await settle();
  assert.ok(h.state.draft.pages.some(p => p.title === 'Prices'), 'the sixth own page is added next to Posts');
  // Made by its name alone: no words on it that repeat the name (Lucas B3).
  assert.deepEqual(h.state.draft.pages.find(p => p.title === 'Prices').paragraphs, ['']);
});

test('a typed description is used: the kind it names is not asked again, the name is taken from it and its parts go where they belong', async () => {
  const words = "Dana's Chair, a hair salon in Linz. Cut 38 euro, colour 60. Call 0660 1234567";
  const h = await startFirstSite(words, true);
  const chat = h.nodes['content-chat'].children;
  assert.equal(chat[0].textContent, words, 'what was typed is shown, not dropped');
  assert.equal(h.state.interview.kit, 'salon');
  assert.ok(!chat.find(c => c.className === 'kit-grid'), 'not asked what the site is for');
  assert.match(chat[1].textContent, /Salon, hair or beauty.*Back to choose another kind/);
  assert.equal(h.nodes['content-answer'].value, "Dana's Chair");
  // Back offers the other kinds with the salon first and keeps the name typed so far.
  h.nodes['content-answer'].value = "Dana's Chair Linz";
  h.click('content-back');
  assert.equal(h.nodes['content-chat'].children.find(c => c.className === 'kit-grid').children[0].dataset.kit, 'salon');
  h.click(kitTile(h, 'salon'));
  assert.equal(h.nodes['content-answer'].value, "Dana's Chair Linz");
  await say(h, "Dana's Chair");
  const plan = h.take('build').params.template;
  assert.equal(plan.title, "Dana's Chair");
  // The phone number went into the call button; the rest of the words, not the whole sentence, onto the page.
  assert.deepEqual(plan.pages[0].sections.find(x => x.kind === 'buttons').rows.find(r => r[0] === 'call').slice(0, 2), ['call', '0660 1234567']);
  // What it is and where is the line under the name; the rest goes under the name once; nothing is said twice.
  assert.equal(plan.tagline, 'Hair salon in Linz');
  // Prices said in the sentence are the price list, not words under the name.
  assert.deepEqual(plan.pages.find(p => p.slug === 'prices').sections[0].rows, [['Cut', '', '€38'], ['Colour', '', '€60']]);
  assert.ok(!/38/.test(plan.pages[0].intro));
});

test('a café described with hours and a phone gets them in its hours and call button, and café menu headings', async () => {
  const words = 'Café Marta in Graz, breakfast and cakes, open Tue to Sun 8 to 6, phone 0316 555 01';
  const h = await startFirstSite(words, true);
  assert.equal(h.state.interview.kit, 'restaurant', 'an accent on café does not hide the word');
  await say(h, 'Café Marta');
  const plan = h.take('build').params.template, home = plan.pages[0];
  const hours = home.sections.find(x => x.kind === 'hours').rows;
  assert.deepEqual(hours[0], ['', '', '', '']);
  assert.deepEqual(hours.slice(1).map(r => r.slice(0, 2).join('-')), Array(6).fill('08:00-18:00'));
  assert.equal(home.sections.find(x => x.kind === 'buttons').rows[0][1], '0316 555 01');
  assert.equal(home.intro, 'Breakfast and cakes.', 'the name as chosen is taken out, the rest stays');
  assert.equal(plan.tagline, 'In Graz');
  const menu = plan.pages.find(p => p.slug === 'menu').sections[0].rows.filter(r => !r[1] && !r[2]).map(r => r[0]);
  assert.deepEqual(menu, ['Breakfast', 'Cakes', 'Drinks']);
});

test('the description reader takes only what it reads with confidence', () => {
  const g = {}; new Function('globalThis', asset('seed.js'))(g);
  const S = g.PocketSeed;
  assert.equal(S.read('Hair salon in Linz, open Tuesday to Saturday', '').hours, null, 'days without times are not hours');
  assert.equal(S.read('Pub open Fri to Sun 18-2', '').hours, null, 'past midnight is not guessed');
  assert.deepEqual(S.read('Open daily 10am to 10pm', '').hours[6], ['10:00', '22:00', '', '']);
  assert.deepEqual(S.read('Mon-Fri 7:30-18:00', '').hours.map(r => r[0]), ['07:30', '07:30', '07:30', '07:30', '07:30', '', '']);
  assert.equal(S.read('We have 3 rooms and 120 guests a year', '').phone, null, 'numbers without the word phone are not a phone');
  assert.equal(S.read('my garden blog', '').rest, null, 'nothing used: the words stay as they are');
});

test('Something else after a description asks for the name and what people can do, never again what it is for', async () => {
  const h = await startFirstSite('A small website about my garden called Green Corner', true);
  h.click('content-back');
  h.click(kitTile(h, ''));
  assert.equal(h.nodes['content-answer'].value, 'Green Corner');
  await say(h, 'Green Corner');
  assert.match(lastBubble(h), /^Anything people should be able to do there\?/);
  await say(h, '');
  h.respond(h.take('models'), { ready: false });
  await settle();
  const plan = h.take('build').params.template;
  assert.equal(plan.title, 'Green Corner');
  assert.equal(plan.pages[0].intro, 'A small website about my garden.', 'the name is not said again under the name');
});

test('the home tiles start a kit directly, and the + button starts a new site', async () => {
  const h = await startFirstSite('', true);
  h.click(button({ startKit: 'musician' }));
  assert.match(lastBubble(h), /What is it called/);
  assert.equal(h.state.interview.kit, 'musician');
  assert.doesNotMatch(asset('index.html'), /data-prompt=|id="surprise"/);
});

test('without a writing helper the chat bar returns to the editor with what can be done by hand', async () => {
  const h = await initialized(site('Garden', 'Before'), { model: false });
  h.submit('update', 'Make it look like a 90s website');
  await settle();
  h.respond(h.take('update'), { error: 'There is no writing helper on this phone, so this request could not be done for you. You can do it by hand.', no_model: true, plan: site('Garden', 'Before') });
  await settle();
  assert.equal(h.state.screen, 'editor');
  assert.equal(h.nodes['load-fail'].hidden, true);
  assert.match(h.nodes['error-message'].textContent, /by hand/);
  assert.doesNotMatch(h.nodes['error-message'].textContent, /Settings|Gemini|model/);
});

test('without a writing helper there is no Rewrite button, and an article is saved from the answers as written', async () => {
  const p = site('Garden', 'Before');
  p.pages.push({ slug: 'blog', title: 'Blog', heading: 'Blog', intro: 'News', sections: [{ title: 'Old article', text: 'Keep me' }] });
  const h = await initialized(p, { model: false });
  const para = find(h.nodes['site-mount'], n => n.dataset && n.dataset.field === 'p');
  h.click(para);
  assert.equal(find(h.nodes['site-mount'], n => n.dataset && n.dataset.cmd === 'rewrite'), null);
  h.submit('update', 'Add a blog post');
  assert.equal(h.nodes['content-interview'].hidden, false);
  assert.equal(h.nodes['content-ai'].textContent, 'Save article');
  await say(h, 'Our first harvest');
  await say(h, 'We picked the first tomatoes today.');
  h.click('content-ai');
  await settle();
  const made = h.take('createContent');
  assert.equal(made.params.polish, false);
  assert.equal(made.params.draft.title, 'Our first harvest');
  assert.equal(made.params.draft.intro, 'We picked the first tomatoes today.');
});

test('sections move, take a photo and are removed by hand; menu pages move; the name is kept exactly as typed', async () => {
  const plan = site('Garden', 'Before');
  plan.pages[0].sections.push({ title: 'Second', text: 'Two', kind: 'text' });
  const h = await initialized(plan, { model: false });
  const tool = (sec, i) => find(h.nodes['site-mount'], n => n.dataset && n.dataset.sec === sec && n.dataset.index === String(i));
  assert.equal(tool('up', 0).disabled, true);
  h.click(tool('down', 0));
  await settle();
  assert.deepEqual(h.take('structure').params, { action: 'down', slug: 'home', index: 0 });
  h.click(tool('photo', 1));
  await settle();
  assert.deepEqual(h.take('addMedia').params, { kind: 'photo', field: 'home:section:1:image' });
  // Removing asks nothing; the toast that follows offers Undo.
  h.win.confirm = () => { throw new Error('no question before removing a section'); };
  h.click(tool('remove', 1));
  await settle();
  const removed = h.take('structure');
  assert.deepEqual(removed.params, { action: 'delete-section', slug: 'home', index: 1 });
  h.respond(removed, { ok: true, plan: site('Garden', 'Before') });
  await settle();
  assert.match(h.nodes.toast.textContent, /Section “Second” removed/);
  h.state.canUndo = true;
  h.nodes.toast.children.find(c => c.tagName === 'BUTTON').handlers.click();
  await settle();
  assert.ok(h.take('undo'));
  h.win.confirm = () => true;
  h.win.__pocket.show('editor');
  h.click(button({ nav: 'about' }));
  assert.equal(h.nodes['page-tools'].hidden, false);
  h.click('page-left');
  await settle();
  assert.deepEqual(h.take('structure').params, { action: 'page-up', slug: 'about' });
  h.click('edit-name');
  assert.equal(h.nodes['rename-sheet'].hidden, false);
  h.nodes['rename-input'].value = ' leo.exe ';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.equal(h.take('save').params.plan.title, 'leo.exe');
});

test('the sign before the name can be removed or replaced, and the name sheet counts to 60', async () => {
  const h = await initialized(site('Ayo draws', 'Drawings'));
  h.win.__pocket.show('editor');
  const logo = () => find(h.nodes['site-mount'].children[0], n => n.className === 's-logo');
  assert.equal(logo().children[0].textContent, '✳');
  h.click('edit-name');
  assert.equal(h.nodes['rename-mark'].value, '✳');
  assert.match(h.nodes['rename-count'].textContent, /^9 of 60 characters$/);
  h.nodes['rename-mark'].value = ' ✦ ';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  let req = h.take('save');
  assert.equal(req.params.plan.mark, '✦');
  h.respond(req, { ok: true, plan: req.params.plan }); await settle();
  assert.equal(logo().children[0].textContent, '✦');
  h.click('edit-name');
  h.nodes['rename-mark'].value = '';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  req = h.take('save');
  assert.equal(req.params.plan.mark, '');
  h.respond(req, { ok: true, plan: req.params.plan }); await settle();
  assert.equal(logo().children.some(n => n.textContent === '✳' || n.textContent === '✦'), false);
});

test('the look is changed by hand from the palettes, and a palette replaces colours set earlier', async () => {
  const plan = site('Garden', 'Before');
  plan.design.background = '#ffffff';
  const h = await initialized(plan, { model: false });
  h.click(button({ chip: 'look' }));
  assert.equal(h.nodes['look-sheet'].hidden, false);
  assert.equal(h.nodes['look-colors'].children.length, 24);
  assert.ok(h.nodes['look-colors'].children.some(b => b.dataset.lookTheme === 'neon'), 'a bold dark palette is offered');
  h.click(button({ lookTheme: 'neon' }));
  await settle();
  const saved = h.take('save').params.plan;
  assert.equal(saved.theme, 'neon');
  assert.equal(saved.design.background, undefined);
  h.click(button({ lookLayout: 'poster' }));
  await settle();
  assert.equal(h.take('save').params.plan.design.layout, 'poster');
});

test('kit starter words look like placeholders in the editor and Publish names the pages that still have them', async () => {
  const kit = JSON.parse(JSON.stringify(harness().win.PocketKits.find(k => k.id === 'salon')));
  const plan = { schema: 'pocketweb.site.v2', title: 'Dana', tagline: kit.tagline, theme: kit.theme, design: { layout: kit.layout }, pages: kit.pages };
  const h = await initialized(plan, { model: false });
  // Every word the kit wrote is a note for the owner ("Only you see this"), the kit's tagline too.
  const notes = [];
  (function walk(n) { if (n.classList && n.classList.contains('s-note')) notes.push(n.textContent); (n.children || []).forEach(walk); })(h.nodes['site-mount']);
  assert.ok(notes.includes('Hair and beauty in your town.') && notes.some(t => /^Write a few words/.test(t)), notes.join(' | '));
  // The small preview on the publish screen is what visitors get: no kit words, no example rows in it.
  h.win.__pocket.show('publish');
  assert.doesNotMatch(h.nodes['pub-thumb'].textContent, /Write a few words|Write the days you are closed|Hair and beauty in your town|\+00 000|Your street/);
  // Publish lists each thing still the kit's, by page, and a tap opens it in the editor.
  assert.equal(h.nodes['publish-example'].hidden, false);
  // One line per page, named as the owner sees it; each thing on it is a tap of its own.
  const lines = h.nodes['publish-example-list'].children;
  assert.deepEqual(lines.map(li => li.children[0].textContent), ['Home page', 'Prices page', 'Book page']);
  const items = lines.flatMap(li => li.children.filter(c => c.dataset && c.dataset.leftover));
  assert.ok(items.length > 5);
  assert.match(items[0].textContent, /line under the site name/);
  const rows = items.find(b => /example buttons in “Get in touch”/.test(b.textContent));
  assert.ok(rows, items.map(b => b.textContent).join(' | '));
  h.click(rows);
  assert.equal(h.state.screen, 'editor');
  assert.equal(h.nodes['rows-sheet'].hidden, false, 'the example buttons open to be changed');
});

test('a line break typed in a paragraph is kept, a heading stays one line', async () => {
  const h = await initialized(site('Garden', 'Before'));
  const para = find(h.nodes['site-mount'], n => n.dataset && n.dataset.field === 'p' && n.dataset.index === '0');
  h.click(para);
  const editing = find(h.nodes['site-mount'], n => n.contentEditable === 'true');
  const line = element('div'); line.textContent = 'Second line';
  editing.children = [{ nodeType: 3, textContent: 'First line' }, line];
  h.doc.handlers.focusout({ target: editing });
  await settle();
  assert.equal(h.take('save').params.plan.pages[0].intro, 'First line\nSecond line');
});

test('without a writing helper "remove the about page" opens that page and asks to remove it', async () => {
  const h = await initialized(site('Garden', 'Before'), { model: false });
  let asked = ''; h.win.confirm = t => { asked = t; return true; };
  h.submit('update', 'Remove the About page');
  await settle();
  assert.equal(h.state.pageSlug, 'about');
  assert.match(asked, /Remove the page “About”/);
  assert.equal(h.requests.some(r => r.method === 'update'), false);
  assert.equal(h.take('structure').params.action, 'delete-page');
});

test('opening hours copy the day above or Monday to every day; a half filled date says which one', async () => {
  const hours = withKit(site('Garden', 'Before'), { title: 'Hours', text: '', kind: 'hours', rows: [['08:00', '18:00', '', '']].concat(Array.from({ length: 6 }, () => ['', '', '', ''])) });
  const h = await initialized(hours, { model: false });
  h.click(find(h.nodes['site-mount'], n => n.dataset && n.dataset.editRows !== undefined));
  const copy = find(h.nodes['rows-fields'], n => n.dataset && n.dataset.rowsCopy === '1');
  assert.equal(copy.textContent, 'Same as Monday');
  h.click(copy);
  assert.deepEqual(rowInputs(h)[1].slice(0, 2).map(n => n.value), ['08:00', '18:00']);
  h.click(find(h.nodes['rows-fields'], n => n.dataset && n.dataset.rowsCopyAll));
  assert.equal(rowInputs(h)[6][0].value, '08:00');

  const dates = withKit(site('Garden', 'Before'), { title: 'Dates', text: '', kind: 'dates', rows: [] });
  const d = await initialized(dates, { model: false });
  d.click(find(d.nodes['site-mount'], n => n.dataset && n.dataset.editRows !== undefined));
  rowInputs(d)[0][2].value = 'Summer party';
  d.nodes['rows-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.equal(d.nodes['rows-error'].hidden, false);
  assert.match(d.nodes['rows-error'].textContent, /Date 1 .*day, month and year/);
  assert.equal(d.requests.some(r => r.method === 'structure'), false);
});

test('first screen lists every kind of site; Publish says the keep-online switch in words; the away note counts letters', async () => {
  const h = harness();
  const kinds = h.nodes.ideas.children;
  assert.equal(kinds.length, h.win.PocketKits.length + 1);
  assert.ok(kinds.some(k => k.dataset.startKit === 'photographer'));
  assert.equal(kinds.at(-1).id, 'all-kits');
  const p = await initialized(site('Garden', 'Before'));
  p.win.__pocket.show('publish');
  assert.equal(p.nodes['keep-word'].textContent, 'On');
  p.click('keep-awake');
  await settle();
  p.win.__pocket.show('publish');
  assert.equal(p.nodes['keep-word'].textContent, 'Off');
  assert.equal(p.nodes['keep-awake']['aria-checked'], 'false');
  p.nodes['away-line'].value = 'Back soon';
  p.nodes['away-line'].handlers.input();
  assert.equal(p.nodes['away-count'].textContent, '9 of 160 letters');
});

test('following asks first: tell them it is me, or follow without saying; a told site hears an unfollow too', async () => {
  const h = await dash();
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], follow: maya });
  await settle();
  // Two plain choices, the same words everywhere; nothing is sent before one is tapped.
  assert.equal(h.nodes['follow-sheet'].hidden, false);
  assert.equal(h.nodes['follow-send'].textContent, 'Tell them it is me');
  assert.equal(h.nodes['follow-quiet'].hidden, false);
  assert.match(h.nodes['follow-why'].textContent, /^Tell them it is me: they see that Garden follows them/);
  assert.equal(h.requests.some(r => r.method === 'followingAdd'), false);
  h.click('follow-send');
  h.respond(h.take('followingAdd'), Object.assign(followed(), { followed: maya }));
  await settle();
  const told = h.take('knockSign');
  assert.deepEqual(told.params, { site: maya, kind: 'follow' });
  h.respond(told, { ok: true });
  await settle();
  assert.equal(h.nodes.toast.textContent, 'Following Maya <b>B</b>. They were told it is you.');
  assert.equal(h.nodes['follow-sites'].children[0].children[1].textContent, 'They know it is you.');
  // Without saying: the follow is silent.
  h.win.__pocket.compose();
  h.respond(h.take('takePost'), { images: [], follow: bob });
  await settle();
  h.click('follow-quiet');
  h.respond(h.take('followingAdd'), Object.assign(followed(), { followed: bob }));
  await settle();
  assert.equal(h.requests.some(r => r.method === 'knockSign'), false);
  assert.equal(h.nodes.toast.textContent, 'Following Bob. They were not told who you are.');
  // Unfollowing the told site tells it, so the name goes from its list; the untold one hears nothing.
  h.win.confirm = () => true;
  h.click(h.nodes['follow-sites'].children[1].children[2].children[3]);
  h.respond(h.take('followingRemove'), followed({ sites: [followed().sites[0]] }));
  await settle();
  assert.equal(h.requests.some(r => r.method === 'knockSign'), false);
  h.click(h.nodes['follow-sites'].children[0].children[2].children[3]);
  h.take('followingRemove');
  assert.deepEqual(h.take('knockSign').params, { site: maya, kind: 'unfollow' });
  // Without a published site there is nothing to tell with: one Follow button.
  const draft = await dash({ published: false, sequence: 0, hosting: false });
  draft.win.__pocket.compose();
  draft.respond(draft.take('takePost'), { images: [], follow: maya });
  await settle();
  assert.equal(draft.nodes['follow-send'].textContent, 'Follow');
  assert.equal(draft.nodes['follow-quiet'].hidden, true);
});

test('followers who chose to be named are listed and counted; a follow is news with Follow back', async () => {
  const at = Math.floor(Date.now() / 1000) - 60;
  const h = await dash({ followers: [{ id: maya, name: 'Lia Bakes', link: 'https://liabakes.pocketweb.party/', at }, { id: bob, name: 'Tom Plumbing', link: 'https://tom.pocketweb.party/', at }],
    knocks: [{ id: 'f1', kind: 'follow', name: 'Lia Bakes', link: 'https://liabakes.pocketweb.party/', from: maya, at }] });
  assert.equal(h.nodes['followers-row'].hidden, false);
  // No total is claimed: followers who did not say cannot be counted honestly.
  assert.equal(h.nodes['followers-head'].textContent, '2 sites follow you and said so');
  assert.equal(h.nodes['followers-who'].textContent, 'Others can follow without saying so; they are not counted anywhere.');
  // A list that stays after the follow card is put aside, with Visit and Follow back.
  const listed = h.nodes['followers-list'].children;
  assert.deepEqual(listed.map(r => r.children[1].textContent), ['Lia Bakes', 'Tom Plumbing']);
  assert.deepEqual(labels(listed[0]), ['Follow back', 'Visit']);
  const row = news(h, 'follow');
  assert.equal(row.length, 1);
  assert.match(row[0].textContent, /^New followerLia Bakes follows you/);
  assert.deepEqual(labels(row[0]), ['Follow back', 'Visit', 'Done']);
  assert.equal(news(h, 'knock').length, 0);
  h.click(actions(row[0])[2]);
  assert.deepEqual(h.take('knockDismiss').params, { id: 'f1' });
  assert.equal((await dash()).nodes['followers-row'].hidden, true);
});

test('the week card shows this week against the last, after the weekly notification or its tap, until Done', async () => {
  const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10), now = Math.floor(Date.now() / 1000);
  const plan = site('Garden', 'Fresh headline');
  plan.pages[1].sections.push({ kind: 'text', title: 'Classes', text: '' });
  const stats = { total: {}, days: { [day(1)]: { visitors: 5, knocks: 2, pages: { '/pages/about.html': 6, '/': 2 } }, [day(3)]: { visitors: 3 }, [day(9)]: { visitors: 4, knocks: 1 } } };
  const week = { sent: now - 3600, days: { [day(2)]: { callback: 1 }, [day(10)]: { guest: 2 } } };
  // A request waits, so the card is there because of the notification (with nothing waiting it is always there).
  const callbacks = [{ id: 'q1', name: 'Ann', kind: 'Ask for a call back', contact: 'ann@example.com', message: 'Hi', at: now - 60 }];
  const h = await dash({ draft: plan, stats, week, callbacks });
  assert.equal(h.nodes['week-box'].hidden, false);
  assert.equal(h.nodes['week-text'].textContent, 'The last seven days: 8 visitors (the week before: 4), 2 knocks (the week before: 1), 1 request (the week before: 0), 0 guestbook notes (the week before: 2). Most read: About this site.');
  h.click('week-done');
  assert.equal(h.nodes['week-box'].hidden, true);
  // An old summary is not shown unless its notification was tapped.
  const old = await dash({ draft: plan, stats, callbacks, week: Object.assign({}, week, { sent: now - 5 * 86400 }) });
  assert.equal(old.nodes['week-box'].hidden, true);
  old.win.__pocket.compose();
  old.respond(old.take('takePost'), { images: [], open: 'week' });
  await settle();
  assert.equal(old.nodes['week-box'].hidden, false);
  assert.ok(old.requests.some(r => r.method === 'noticesSeen' && r.params.kinds.join() === 'week'));
});

test('news while the app is open shows a banner that opens its item, and reads the lists again', async () => {
  const h = await dash();
  h.win.__pocket.show('following');
  h.win.__pocket.news(JSON.stringify({ kind: 'callback', title: 'Booking request from Rita', text: 'Rita: a table for four' }));
  assert.equal(h.nodes.banner.hidden, false);
  assert.equal(h.nodes.banner.textContent, 'Booking request from RitaRita: a table for four');
  h.click('banner');
  assert.equal(h.nodes.banner.hidden, true);
  assert.equal(h.state.screen, 'home');
  assert.ok(h.requests.some(r => r.method === 'noticesSeen' && r.params.kinds.join() === 'callback'));
  // Visits only refresh the counts; no banner.
  h.win.__pocket.news({ kind: 'visit', title: 'Someone is on your site', text: '' });
  assert.equal(h.nodes.banner.hidden, true);
  assert.ok(h.requests.some(r => r.method === 'status'));
});

test('right after opening, the dashboard says news is on its way instead of that nothing waits', async () => {
  const h = await dash({ registry: 'connecting', connected_at: 0 });
  assert.equal(h.nodes['news-box'].hidden, false);
  assert.equal(h.nodes['news-list'].children[0].textContent, 'Checking for anything new…');
  assert.equal(h.nodes['next-box'].hidden, true);
  // A push announced three things that are not here yet: they are named as on their way, and their notifications stay.
  const a = await dash({ registry: 'connected', connected_at: Date.now() - 60000, announced: { guest: 2, knock: 1 } });
  assert.equal(a.nodes['news-list'].children[0].textContent, 'Fetching 3 things that came while your phone was away…');
  assert.equal(a.requests.some(r => r.method === 'noticesSeen' && r.params.kinds.includes('guest')), false);
  // Connected a while ago and nothing announced: the ordinary next step.
  const b = await dash({ registry: 'connected', connected_at: Date.now() - 60000 });
  assert.equal(b.nodes['next-box'].hidden, false);
});

test('a new site is not told what happened "since you last looked"', async () => {
  const day = new Date().toISOString().slice(0, 10);
  const h = await dash({ stats: { total: { visitors: 1 }, days: { [day]: { visitors: 1 } } } });
  assert.equal(h.nodes['since-box'].hidden, true);
});

test('requests offer the ways a number or address can be answered, for many formats', () => {
  const cases = [
    ['+44 (20) 7946-0958', ['Call +44 (20) 7946-0958', 'WhatsApp', 'Text message'], 'https://wa.me/442079460958'],
    ['0044 20 7946 0958', ['Call 0044 20 7946 0958', 'WhatsApp', 'Text message'], 'https://wa.me/442079460958'],
    ['(555) 010.2368', ['Call (555) 010.2368', 'Text message'], ''],
    // "(0)" is the local trunk zero, left out when the country code is dialled.
    ['+233 (0)24 123 4567', ['Call +233 (0)24 123 4567', 'WhatsApp', 'Text message'], 'https://wa.me/233241234567'],
    ['+1/555/0102368', ['Call +1/555/0102368', 'WhatsApp', 'Text message'], 'https://wa.me/15550102368'],
    ['ola.nordmann@posten.no', ['Reply by mail'], ''],
    ['come by the shop', [], ''],
  ];
  return (async () => {
    for (const [contact, want, wa] of cases) {
      const h = await dash({ callbacks: [{ id: 'c', name: 'X', contact, message: 'Hi', at: 1 }] });
      const row = news(h, 'callback')[0];
      assert.deepEqual(labels(row).slice(0, -1), want, contact);
      if (wa) assert.equal(actions(row)[1].href, wa);
    }
  })();
});

test('relay refusals are said in plain words', async () => {
  const h = await dash();
  h.win.__pocket.show('home');
  h.click(h.nodes['dash-follow']);
  h.respond(h.take('following'), followed());
  await settle();
  h.click(h.nodes['follow-sites'].children[0].children[2].children[0]);
  h.click('knock-send');
  h.respond(h.take('knockSign'), { error: 'too many knocks today' });
  await settle();
  assert.match(h.nodes['error-message'].textContent, /You knocked on thirty sites today/);
});

test('the description reader finds name, line, phone and hours in sentences of many kinds, and only what is there', () => {
  const g = {}; new Function('globalThis', asset('seed.js'))(g);
  const read = w => g.PocketSeed.read(w, '');
  const cases = [
    ['Goran Ilić plumber in Leeds, emergencies 24h, boiler repair and bathrooms, call 0113 496 0112, Mon to Sat 7 to 7',
      { name: 'Goran Ilić', tagline: 'Plumber in Leeds', phone: '0113 496 0112', business: true, rest: 'Emergencies 24h, boiler repair and bathrooms.' }],
    ['Sparky Dave electrician in Bristol, rewiring and fuse boxes, 07700 900123', { name: 'Sparky Dave', tagline: 'Electrician in Bristol', phone: '07700 900123', business: true, rest: 'Rewiring and fuse boxes.' }],
    ['Anna Berg piano teacher in Graz, lessons for children and adults, Tel. +43 316 123456', { name: 'Anna Berg', tagline: 'Piano teacher in Graz', phone: '+43 316 123456', rest: 'Lessons for children and adults.' }],
    ['The Rusty Nails, a punk band from Cork. Gigs every month.', { name: 'The Rusty Nails', tagline: 'Punk band from Cork', phone: null, business: false, rest: 'Gigs every month.' }],
    ["I'm Ana, an illustrator in Porto. I draw books and posters.", { name: 'Ana', tagline: 'Illustrator in Porto', phone: null, business: false }],
    ['My garden blog about tomatoes and roses', { name: '', phone: null, business: false, rest: null }],
    ['Clean & Shine, window cleaner covering Hull and Beverley, free quotes', { name: 'Clean & Shine', tagline: 'Window cleaner covering Hull and Beverley', phone: null, business: true, rest: 'Free quotes.' }],
    ['Max Huber Elektriker in München, Notdienst rund um die Uhr, Mo bis Fr 7 bis 17 Uhr, Telefon 089 1234567', { name: 'Max Huber', tagline: 'Elektriker in München', phone: '089 1234567', business: true, rest: 'Notdienst rund um die Uhr.' }]
  ];
  for (const [words, want] of cases) { const got = read(words); for (const k of Object.keys(want)) assert.deepEqual(got[k], want[k], words + ' → ' + k); }
  assert.deepEqual(read('Goran Ilić plumber in Leeds, call 0113 496 0112, Mon to Sat 7 to 7').hours.map(r => r.slice(0, 2).join('-')), Array(6).fill('07:00-19:00').concat(['-']));
  assert.deepEqual(read('Max Huber Elektriker, Mo bis Fr 7 bis 17 Uhr').hours.map(r => r[0]), ['07:00', '07:00', '07:00', '07:00', '07:00', '', '']);
  assert.equal(read('Max Huber Elektriker, Notdienst').emergency, true);
  assert.equal(read('Market on 2027-05-12 from 10:30-14:00').phone, null, 'a date and times are not a phone number');
  assert.equal(read('Goran plumber').trade, 'plumber');
});

test('a description gives its prices, a whole contact clause, closed days, a business name, WhatsApp, coming to the customer and wanted parts', () => {
  const g = {}; new Function('globalThis', asset('seed.js'))(g);
  const read = w => g.PocketSeed.read(w, '');
  const yasmin = read('Hi im Yasmin, mobile hairdresser, Yasmin Cuts, I come to you in Graz and around, cut 35 euro, colour from 60, blow dry 25, kids 18. call or whatsapp 0664 555 1234. Mon to Sat 9-18 sunday off');
  assert.deepEqual([yasmin.name, yasmin.tagline, yasmin.phone, yasmin.whatsapp, yasmin.mobile, yasmin.rest], ['Yasmin Cuts', 'Mobile hairdresser', '0664 555 1234', true, true, 'I come to you in Graz and around.']);
  assert.deepEqual(yasmin.prices, [['Cut', '', '€35'], ['Colour', 'from', '€60'], ['Blow dry', '', '€25'], ['Kids', '', '€18']]);
  const bloom = read('We are Bloom & Stem, florist in Bath. Bouquets from £25, wedding flowers from £400, delivery £5. Ring 01225 123456. Tue to Sat 9 to 5, closed sunday and monday');
  assert.deepEqual([bloom.name, bloom.tagline, bloom.rest, bloom.prices.length, bloom.prices[1][2]], ['Bloom & Stem', 'Florist in Bath', '', 3, '£400']);
  const ines = read('Mobile bike repair by Ines Duarte, Lisbon, I come to you, puncture 10€, service 45€, call or text 912 345 678');
  assert.deepEqual([ines.name, ines.mobile, ines.whatsapp, ines.rest], ['Ines Duarte', true, false, 'Lisbon, I come to you.']);
  const dog = read('Dog walker in Leipzig, I come to your home, walk 15 euro, day care 35 euro, WhatsApp 0151 2345 6789');
  assert.deepEqual([dog.whatsapp, dog.mobile, dog.prices.length], [true, true, 2]);
  assert.ok(!/call|whats/i.test(dog.rest));
  const noa = read('Ceramic studio portfolio with a gallery of my work, upcoming market dates, a commission request form and my links');
  assert.deepEqual([noa.tagline, noa.parts, noa.rest], ['Ceramic studio portfolio', ['gallery', 'dates', 'callback', 'links'], '']);
  // A place after a name is not a business name; a price needs a currency in the sentence; a wedding is not a Wednesday.
  assert.equal(read('Goran Ilić plumber, Leeds UK, call 0113 496 0112').name, 'Goran Ilić');
  assert.equal(read('Piano lessons, beginners 2, advanced 3').prices, null);
  assert.equal(g.PocketSeed.calling.AT, '43');
});

test('a plumber’s description gets the trades site: his name, his line, his number at the top, his hours, a visit form, and each sentence once', async () => {
  const words = 'Goran Ilić plumber in Leeds, emergencies 24h, boiler repair and bathrooms, call 0113 496 0112, Mon to Sat 7 to 7';
  const h = await startFirstSite(words, true);
  assert.equal(h.state.interview.kit, 'trade', 'no kind is asked');
  assert.equal(h.nodes['content-answer'].value, 'Goran Ilić', 'the name, not the whole first clause');
  await say(h, 'Goran Ilić');
  const plan = h.take('build').params.template, home = plan.pages[0];
  assert.equal(plan.title, 'Goran Ilić');
  assert.equal(plan.tagline, 'Plumber in Leeds');
  assert.equal(home.heading, 'Goran Ilić');
  assert.equal(home.intro, 'Emergencies 24h, boiler repair and bathrooms.');
  assert.deepEqual(home.sections[0].rows[0], ['call', '0113 496 0112', '']);
  assert.equal(home.sections.find(s => s.kind === 'hours').rows[5][1], '19:00');
  assert.ok(plan.pages.some(p => p.sections.some(s => s.kind === 'callback' && s.rows[0][0] === 'Ask for a visit')));
  // Nothing he wrote is shown twice, and his whole sentence is nowhere.
  const said = [plan.title, plan.tagline, home.intro].concat(home.sections.map(s => s.text)).filter(Boolean);
  assert.equal(new Set(said).size, said.length);
  assert.ok(!JSON.stringify(plan).includes(words));
});

test('a description with a number to call and opening hours starts the trades site without asking what the site is for', async () => {
  const h = await startFirstSite('Bella Paws dog grooming in Hove, 07700 900456, Tue to Sat 9 to 5', true);
  assert.ok(h.nodes['content-chat'].children.some(b => /From what you wrote, I start from the/.test(b.textContent)));
  assert.equal(h.nodes['content-answer'].value, 'Bella Paws');
  await say(h, 'Bella Paws');
  const plan = h.take('build').params.template;
  assert.deepEqual(plan.pages.map(p => p.slug), ['home', 'prices', 'visit']);
  assert.equal(plan.pages[0].sections[0].rows[0][1], '07700 900456');
  assert.equal(plan.tagline, 'Dog grooming in Hove');
  assert.equal(plan.pages[0].sections.find(s => s.kind === 'hours').rows[1][0], '09:00');
});

test('what the kit wrote and the owner never changed is judged the same way for the editor, the preview and Publish', () => {
  const g = {}; new Function('globalThis', asset('kits.js'))(g);
  const S = g.PocketStock, kit = g.PocketKits.find(k => k.id === 'influencer');
  const plan = JSON.parse(JSON.stringify({ tagline: kit.tagline, pages: kit.pages }));
  const home = plan.pages[0];
  // The creator kit no longer starts with example numbers or a Work with me page; sites made with it before still know them as examples.
  home.sections.splice(1, 0, { title: 'In numbers', text: 'Example numbers: replace them with your own.', kind: 'numbers', rows: [['10k', 'Followers'], ['120', 'Posts'], ['3', 'Years creating']] });
  plan.pages.splice(1, 0, { slug: 'work', title: 'Work with me', heading: 'Work with me', intro: 'Brands and teams, say hello.', sections: [{ title: 'What I do', text: 'Tell brands what you make and who watches. Two short sentences are enough.', kind: 'text' }] });
  assert.equal(S.text('Tap a link to follow me.'), true);
  assert.equal(S.text('Photos from this phone.'), true);
  assert.equal(S.row('links', ['', 'https://www.instagram.com/yourname']), true);
  // Untouched: the links, the numbers and the empty post list are not shown; the menu leaves out a page with nothing of the owner's.
  assert.deepEqual(home.sections.map((s, i) => S.sectionShown(plan, home, s, i)), [false, false, false]);
  assert.equal(S.pageShown(plan, plan.pages[1]), false);
  assert.equal(S.pageShown(plan, plan.pages[2]), false);
  home.sections[1].rows = [['12k', 'Followers'], ['340', 'Streams']];
  home.sections[0].rows.push(['', 'https://www.twitch.tv/devirl']);
  assert.deepEqual(S.live(home.sections[0]), [['', 'https://www.twitch.tv/devirl']]);
  assert.equal(S.sectionShown(plan, home, home.sections[1], 1), true);
  const items = S.leftovers(plan).map(x => x.slug + ':' + x.field + ':' + (x.index == null ? '' : x.index));
  assert.ok(items.includes('home:tagline:') && items.includes('home:rows:0') && items.includes('about:page:'), items.join(' '));
  assert.ok(!items.includes('home:rows:1'), 'numbers of his own are not examples');
  // A price heading stays only above a price of the owner's; kit hours with no time are nothing.
  const prices = { kind: 'prices', rows: [['Starters', '', ''], ['Soup of the day', 'with bread', '€6'], ['Mains', '', ''], ['Goulash', '', '€12']] };
  assert.deepEqual(S.live(prices).map(r => r[0]), ['Mains', 'Goulash']);
  assert.deepEqual(S.live({ kind: 'hours', rows: Array(7).fill(['', '', '', '']) }), []);
});

test('words typed into Add a text section go where expected: a short first line is the heading, never "New section"', async () => {
  const add = async words => {
    const h = await initialized(site('Garden', 'Before'));
    const plus = element('button'); plus.dataset.insert = '1'; h.click(plus);
    h.nodes['sheet-input'].value = words;
    h.nodes['sheet-form'].handlers.submit({ preventDefault() {} }); await settle();
    const s = h.take('save').params.plan.pages[0].sections.find(x => x.title !== 'First section');
    return [s.title, s.text];
  };
  assert.deepEqual(await add('Club evenings\nEvery Tuesday from seven in the back room.'), ['Club evenings', 'Every Tuesday from seven in the back room.']);
  assert.deepEqual(await add('Club evenings. Every Tuesday from seven in the back room.'), ['Club evenings', 'Every Tuesday from seven in the back room.']);
  assert.deepEqual(await add('We meet every Tuesday from seven in the back room of the Red Lion, beginners welcome.'), ['', 'We meet every Tuesday from seven in the back room of the Red Lion, beginners welcome.']);
});

test('renaming a menu item renames the page heading while it was the same, and renaming the site renames Home the same way', async () => {
  const p = site('Garden', 'Garden');
  p.pages[1].heading = 'About';
  const h = await initialized(p);
  const entry = slug => find(h.nodes['site-mount'], n => n.dataset && n.dataset.nav === slug);
  h.click(entry('about')); h.click(entry('about'));
  const node = find(h.nodes['site-mount'], n => n.dataset && n.dataset.field === 'nav');
  node.textContent = 'Where I work';
  h.doc.handlers.focusout({ target: node, relatedTarget: null });
  await settle();
  let req = h.take('save');
  assert.deepEqual([req.params.plan.pages[1].title, req.params.plan.pages[1].heading], ['Where I work', 'Where I work']);
  h.respond(req, { ok: true, plan: req.params.plan }); await settle();
  // The site name: Home's heading "Garden" follows it.
  h.nodes['rename-input'].value = 'Green Corner';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  req = h.take('save');
  assert.deepEqual([req.params.plan.title, req.params.plan.pages[0].heading], ['Green Corner', 'Green Corner']);
});

test('a heading the owner wrote stays when the menu item or the site is renamed', async () => {
  const h = await initialized(site('Garden', 'My own words'));
  h.nodes['rename-input'].value = 'Green Corner';
  h.nodes['rename-form'].handlers.submit({ preventDefault() {} });
  await settle();
  const req = h.take('save');
  assert.deepEqual([req.params.plan.title, req.params.plan.pages[0].heading, req.params.plan.pages[1].heading], ['Green Corner', 'My own words', 'About this site']);
});

test('without a writing helper "rename About to Squad" is done by hand instead of refused', async () => {
  const p = site('Garden', 'Before'); p.pages[1].heading = 'About';
  const h = await initialized(p, { model: false });
  h.submit('update', 'rename About to Squad');
  await settle();
  const req = h.take('save');
  assert.deepEqual([req.params.plan.pages[1].title, req.params.plan.pages[1].heading], ['Squad', 'Squad']);
  h.respond(req, { ok: true, plan: req.params.plan }); await settle();
  assert.match(h.nodes.toast.textContent, /Renamed “About” to “Squad”/);
});

test('Undo says what it took back', async () => {
  const before = site('Garden', 'Before');
  const after = JSON.parse(JSON.stringify(before)); after.pages[1].intro = 'Changed words';
  const h = await initialized(after);
  h.state.canUndo = true;
  h.click('editor-undo'); await settle();
  h.respond(h.take('undo'), { ok: true, plan: before, can_undo: false, can_redo: true }); await settle();
  assert.equal(h.nodes.toast.textContent, 'Undone: the first words on “About”.');
  h.click('editor-redo'); await settle();
  const again = JSON.parse(JSON.stringify(before)); again.pages[0].sections = [];
  h.respond(h.take('redo'), { ok: true, plan: again, can_undo: true, can_redo: false }); await settle();
  assert.equal(h.nodes.toast.textContent, 'Done again: taking out a section on “Welcome”.');
});

test('a short name with characters a web address cannot hold says so at once', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.nodes['site-name'].value = 'dev_irl';
  h.nodes['site-name'].handlers.input();
  assert.equal(h.nodes['site-name'].value, 'devirl');
  assert.match(h.nodes['name-text'].textContent, /“_” was left out.*dev-irl/);
});

test('a free short name that cannot be claimed today says so before publishing', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.nodes['site-name'].value = 'eclair';
  h.nodes['site-name'].handlers.input();
  h.nodes['site-name'].handlers.change();
  h.respond(h.take('nameFree'), { free: true, limited: true });
  await settle();
  assert.match(h.nodes['name-text'].textContent, /eclair\.pocketweb\.party is free, but .*three new names today/);
  assert.doesNotMatch(h.nodes['name-text'].textContent, /is free\.$/);
});

test('after the first publish "If you lose your phone" is offered once, and not when the words were already shown', async () => {
  const publishOnce = async (backedUp) => {
    const h = harness();
    h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false });
    h.respond(h.take('takePost'), { images: [] });
    await settle();
    h.click('do-publish'); await settle();
    h.respond(h.take('publish'), { ok: true, sequence: 1, hosting: true, public_url: 'https://pocketweb.party/s/abc/' }); await settle();
    while (h.requests.some(r => r.method === 'status')) h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, backedUp });
    await settle();
    return h;
  };
  const h = await publishOnce(false);
  assert.equal(h.nodes['backup-offer'].hidden, false);
  h.click('backup-later');
  assert.equal(h.nodes['backup-offer'].hidden, true);
  const shown = await publishOnce(true);
  assert.equal(shown.nodes['backup-offer'].hidden, true);
  // Offered once: a later publish on the same phone does not ask again.
  h.click('do-publish'); await settle();
  h.respond(h.take('publish'), { ok: true, sequence: 2, hosting: true }); await settle();
  while (h.requests.some(r => r.method === 'status')) h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: true, backedUp: false });
  await settle();
  assert.equal(h.nodes['backup-offer'].hidden, true);
  assert.equal(h.state.backupOffered, true);
});

test('hours and timetable times are typed as 24-hour times where the clock runs to 24', () => {
  const { clock24 } = harness().win.__pocket;
  assert.deepEqual(['9', '930', '17.30', '7:05', 'late'].map(clock24), ['09:00', '09:30', '17:30', '07:05', 'late']);
});

test('without a writing helper the editor hides what only a helper does, and "Writing helper" says what it is before the settings', async () => {
  const h = await initialized(site('Garden', 'Before'), { model: false });
  assert.ok(h.doc.documentElement.classList.contains('no-helper'));
  h.click('settings-btn');
  assert.equal(h.nodes['helper-sheet'].hidden, false);
  assert.ok(!h.requests.some(r => r.method === 'settings'));
  h.click('helper-open');
  assert.ok(h.take('settings'));
  assert.equal(h.nodes['helper-sheet'].hidden, true);
  const ready = await initialized(site('Garden', 'Before'));
  assert.ok(!ready.doc.documentElement.classList.contains('no-helper'));
});

test('Undo and Redo are in the menu only while editing', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.click('menu-btn');
  assert.equal(h.nodes['undo-btn'].hidden, false);
  h.click('menu-btn');
  h.win.__pocket.show('home');
  h.click('menu-btn');
  assert.equal(h.nodes['undo-btn'].hidden, true);
  assert.equal(h.nodes['redo-btn'].hidden, true);
});

test('a section heading that repeats the page heading is left out in the editor too, as on the site', async () => {
  const shown = async (heading) => {
    const h = await initialized(site('Garden', heading, 'Opening hours'));
    const found = [];
    (function walk(n) { if (/^h2$/i.test(n.tagName || '')) found.push(n.textContent); (n.children || []).forEach(walk); })(h.nodes['site-mount']);
    return found.includes('Opening hours');
  };
  assert.equal(await shown('Opening hours'), false);
  assert.equal(await shown('Before'), true);
});

test('a sentence that starts with what, not who, gives no name; a name answer that says more is read like a description', async () => {
  const h = harness();
  const Seed = h.win.PocketSeed;
  assert.equal(Seed.name('Hair salon in Linz, open Tuesday to Saturday').name, '');
  assert.equal(Seed.name('Mobile hairdresser in Hove').name, '');
  assert.equal(Seed.name('Maria teaches piano in Graz').name, 'Maria');
  const c = await startFirstSite('', true);
  c.click(kitTile(c, 'club'));
  await say(c, 'Leeds Chess Club, we meet Tuesdays at the Red Lion, beginners welcome');
  const build = c.take('build');
  const home = build.params.template.pages[0];
  assert.equal(build.params.template.title, 'Leeds Chess Club');
  assert.match(home.intro, /^We meet Tuesdays at the Red Lion, beginners welcome\.?$/);
});

test('a name after "by" is the name; a sentence that only starts with a capital has none', () => {
  const g = {}; new Function('globalThis', asset('seed.js'))(g);
  const by = g.PocketSeed.read('Mobile bike repair by Ines Duarte, I come to you anywhere in Porto, ring 912 345 678', '');
  assert.deepEqual([by.name, by.tagline, by.phone], ['Ines Duarte', 'Mobile bike repair', '912 345 678']);
  assert.equal(g.PocketSeed.read('Nachhilfe von Jana Weber in Graz', '').name, 'Jana Weber');
  assert.equal(g.PocketSeed.name('Mobile bike repair in Porto').name, '');
  assert.equal(g.PocketSeed.name('Garden services Hull').name, '');
  assert.equal(g.PocketSeed.read('Dog walking in Bristol, weekdays 8 to 6, text 07700 900456', '').rest, 'Dog walking in Bristol.');
});

test('a local customer number gets WhatsApp once the country is known: from the listing, else asked once on the card', async () => {
  const card = async (contact, extra = {}) => news(await dash({ callbacks: [{ id: 'c', name: 'X', contact, message: 'Hi', at: 1 }], ...extra }), 'callback')[0];
  const wa = row => (actions(row).filter(a => a.textContent === 'WhatsApp')[0] || {}).href || '';
  const listed = country => ({ listing: { category: 'Hairdresser', country, town: 'Graz', line: 'Cuts' } });
  // Austria, Italy (the 0 stays), the US and Denmark (no trunk 0), an international number whatever the country.
  assert.equal(wa(await card('0676 111 2233', listed('AT'))), 'https://wa.me/436761112233');
  assert.equal(wa(await card('06 1234 5678', listed('IT'))), 'https://wa.me/390612345678');
  assert.equal(wa(await card('(555) 010-2368', listed('US'))), 'https://wa.me/15550102368');
  assert.equal(wa(await card('12 34 56 78', listed('DK'))), 'https://wa.me/4512345678');
  assert.equal(wa(await card('+44 20 7946 0958', listed('AT'))), 'https://wa.me/442079460958');
  // No listing: asked once on the card, then remembered for every local number.
  const h = await dash({ callbacks: [{ id: 'c', name: 'Yasmin', contact: '0676 111 2233', message: 'Cut on Friday?', at: 1 }] });
  const row = news(h, 'callback')[0];
  assert.equal(wa(row), '');
  const ask = row.children.filter(c => /dcountry/.test(c.className || ''))[0];
  assert.match(ask.textContent, /^Which country are your customers’ numbers in\?/);
  const pick = ask.children.find(c => c.tagName === 'SELECT');
  pick.value = 'AT';
  h.doc.handlers.change({ target: pick });
  assert.equal(wa(news(h, 'callback')[0]), 'https://wa.me/436761112233');
  assert.equal(news(h, 'callback')[0].children.some(c => /dcountry/.test(c.className || '')), false);
  assert.equal(JSON.parse(h.storage.getItem('pocketweb.shell')).phoneCountry, 'AT');
});

test('quick answers fill an editable box and go with WhatsApp, the text message and the mail; the owner’s own words come back', async () => {
  const h = await dash({ callbacks: [{ id: 'c', name: 'Rita', contact: '+43 676 111 2233', message: 'Table for 4, Friday 19:00', at: 1, kind: 'Reserve a table' }] });
  const chips = () => news(h, 'callback')[0].children.filter(c => /danswers/.test(c.className || ''))[0].children;
  // The answers fit the kind of request: a table reservation is answered about the table.
  assert.deepEqual(chips().map(c => c.textContent), ['Yes, your table is booked. See you then.', 'Sorry, we are full at that time. Would another time suit you?']);
  h.click(chips()[0]);
  const box = news(h, 'callback')[0].children.filter(c => c.dataset.answerBox)[0];
  assert.equal(box.hidden, false);
  assert.equal(box.value, 'Yes, your table is booked. See you then.');
  // Changed by the owner, then sent with WhatsApp.
  box.value = 'Yes, see you Friday at 7!';
  h.doc.handlers.input({ target: box });
  const whatsapp = actions(news(h, 'callback')[0]).filter(a => a.textContent === 'WhatsApp')[0];
  h.click(whatsapp);
  assert.equal(whatsapp.href, 'https://wa.me/436761112233?text=' + encodeURIComponent('Yes, see you Friday at 7!'));
  h.expire(600);
  assert.deepEqual(chips().map(c => c.textContent).slice(-1), ['Yes, see you Friday at 7!']);
  const sms = actions(news(h, 'callback')[0]).filter(a => a.textContent === 'Text message')[0];
  h.click(chips()[1]);
  h.click(sms);
  assert.match(sms.href, /^sms:\+436761112233\?body=Sorry/);
});

test('the first screen says today’s visits in one sentence, and what the phone will tell by itself', async () => {
  const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const shown = async (days, week = {}) => (await dash({ stats: { total: {}, days }, week })).nodes;
  let n = await shown({ [day(0)]: { visitors: 6, pages: { '/pages/about.html': 4, '/': 2 } } });
  assert.equal(n['today-text'].textContent, '6 people visited today. Most read: About this site.');
  assert.equal(n['today-note'].hidden, false);
  n = await shown({ [day(2)]: { visitors: 1 } });
  assert.equal(n['today-text'].textContent, 'Nobody visited yet today. This week: 1 person.');
  n = await shown({}, { sent: 5 });
  assert.match(n['today-text'].textContent, /^Nobody visited this week yet\./);
  assert.equal(n['today-note'].hidden, true);
  // Never published: no visit sentence.
  assert.equal((await dash({ sequence: 0, published: false, hosting: false })).nodes['today-box'].hidden, true);
});

test('the dashboard says the site’s state and offers what it needs: taken down, edited while away, a new site', async () => {
  const down = await dash({ down: true, hosting: false, published: false, views: [{ path: '/', title: 'Old', age: 5 }] });
  assert.equal(down.nodes['state-box'].hidden, false);
  assert.equal(down.nodes['state-do'].textContent, 'Put my site back online');
  assert.equal(down.nodes['now-box'].hidden, true);
  assert.equal(down.nodes['next-box'].hidden, true);
  down.click('state-do');
  assert.equal(down.state.screen, 'publish');
  assert.ok(down.requests.some(r => r.method === 'publish'));
  // Edited since the last Publish: visitors still get the published copy, whether the phone serves it now or not.
  for (const hosting of [false, true]) {
    const edited = await dash({ changed: true, hosting });
    assert.equal(edited.nodes['state-text'].textContent, 'Online · you have changes that are not online yet.');
    assert.equal(edited.nodes['state-do'].textContent, 'Publish changes');
  }
  // Nothing differs (after Publish, after Bring it back): nothing is said about changes.
  assert.equal((await dash({ changed: false })).nodes['state-box'].hidden, true);
  assert.equal((await dash({})).nodes['state-box'].hidden, true);
  // A new site after the old one was taken down has none of the old site's words.
  const h = await dash({ down: true, hosting: false, published: false });
  h.state.newSite = true;
  h.win.__pocket.show('home');
  assert.equal(h.nodes['dash-url'].textContent, 'Not online yet. Publish it to see who visits.');
  assert.equal(h.nodes['dash-state'].textContent, 'Not online yet');
  assert.equal(h.nodes['state-text'].textContent, 'This site is not online yet.');
  assert.equal(h.nodes['next-box'].hidden, true);
  assert.equal(h.nodes['today-box'].hidden, true);
});

test('going away: the note is saved first, then the site is taken down', async () => {
  const h = await dash();
  assert.equal(h.nodes['holiday-more'].hidden, false);
  h.nodes['holiday-line'].value = 'On holiday until 3 March';
  h.click('holiday-go');
  const away = h.take('awaySet');
  assert.deepEqual(away.params, { line: 'On holiday until 3 March', open: false, hours: '' });
  h.respond(away, { ok: true, away: away.params });
  await settle();
  assert.ok(h.requests.some(r => r.method === 'unpublish'));
});

test('next step points at the newest post not opened, never at an older one', async () => {
  const now = Math.floor(Date.now() / 1000), base = 'https://pocketweb.party/s/' + maya + '/pages/';
  const post = (n, at) => ({ site: maya, site_title: 'Maya', title: 'Post ' + n, text: 'Post ' + n, link: base + 'post-' + n + '.html', at, found: 1 });
  const h = await dash({}, { ok: true, sites: [{ id: maya, title: 'Maya' }], posts: [post(2, now - 600), post(1, now - 7200)].map(p => Object.assign(p, { found: now - 60 })) });
  h.state.since = now;
  assert.match(h.nodes['next-text'].textContent, /^Maya posted “Post 2”/);
  // The newer one opened: the older is not offered after it.
  h.state.marks['post:' + base + 'post-2.html'] = now;
  h.win.__pocket.show('home');
  assert.doesNotMatch(h.nodes['next-text'].textContent, /Post 1/);
});

test('notifications of notes and requests go when the last of them is dealt with, a post’s when it is opened', async () => {
  const guests = [{ id: 'g1', name: 'Ann', text: 'Hi', at: 1 }];
  const h = await dash({ guests }, followed({ posts: [Object.assign({}, followed().posts[0], { found: Math.floor(Date.now() / 1000) + 5 })] }));
  h.requests.splice(0);
  h.click(actions(news(h, 'guest')[0]).filter(b => b.textContent === 'Delete')[0]);
  h.respond(h.take('guestbookDelete'), { ok: true, guests: [] });
  await settle();
  assert.ok(h.requests.some(r => r.method === 'noticesSeen' && r.params.kinds.join() === 'guest'));
  h.click(actions(news(h, 'post')[0])[0]);
  assert.ok(h.requests.some(r => r.method === 'noticesSeen' && r.params.kinds.join() === 'post'));
});

test('a short name typed one character at a time names every character left out', async () => {
  const h = harness();
  h.respond(h.take('status'), { draft: site('Garden', 'Fresh headline'), published: false, names: true });
  h.respond(h.take('takePost'), { images: [] });
  await settle();
  h.nodes['site-name'].handlers.focus();
  for (const typed of ['sk8_', 'sk8crew!']) { h.nodes['site-name'].value = typed; h.nodes['site-name'].handlers.input(); }
  assert.equal(h.nodes['site-name'].value, 'sk8crew');
  assert.match(h.nodes['name-text'].textContent, /so “_”, “!” were left out/);
});

test('"guestbook" typed into the add box switches the guestbook on instead of adding a text section', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.click('open-add');
  h.nodes['sheet-input'].value = 'guestbook';
  h.nodes['sheet-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.deepEqual(h.take('guestbookSet').params, { on: true });
  assert.equal(h.requests.some(r => r.method === 'save'), false);
});

test('the publish card counts what visitors get: example-only pages are not pages', async () => {
  const plan = site('Garden', 'Before');
  plan.pages.push({ slug: 'dates', title: 'Dates', heading: 'Upcoming dates', intro: 'What is coming up.', sections: [{ title: 'Upcoming dates', text: 'Example dates: replace them with yours.', kind: 'dates', rows: [['2027-05-08', '', 'Your first event', 'Meeting place', '']] }] });
  const h = await initialized(plan);
  h.win.__pocket.show('publish');
  assert.match(h.nodes['pub-meta'].textContent, /^2 pages · 1 section ·/);
});

test('hearts on one post are one card that names who gave them, and the counts show on the post sheet', async () => {
  const now = Math.floor(Date.now() / 1000), plan = site('Garden', 'Fresh headline'), slug = 'post-' + (now - 3600);
  plan.pages[0].sections.push({ title: 'Posts', text: '', kind: 'collection' });
  plan.pages.push({ slug, parent: 'home', title: 'Pumpkin soup for twelve people', heading: '', intro: '', sections: [] });
  const post = '/pages/' + slug + '.html', tom = 'ef'.repeat(32);
  const like = (id, from, name) => ({ id, kind: 'like', post, from, name, link: 'https://' + name.toLowerCase().replace(/ /g, '') + '.pocketweb.party/', at: now - 60 });
  const one = await dash({ draft: plan, knocks: [like('l1', tom, 'Tom Reads')], likes: { [post]: 1 } });
  const card = news(one, 'like');
  assert.equal(card.length, 1);
  assert.equal(card[0].children[1].textContent, 'Tom Reads liked your post “Pumpkin soup for twelve people”');
  assert.deepEqual(labels(card[0]), ['\u2665 1', 'Visit', 'Done']);
  // Three hearts on the same post: one card, every name, and Done puts all of them aside.
  const three = await dash({ draft: plan, knocks: [like('l1', tom, 'Tom Reads'), like('l2', maya, 'Lia Bakes'), like('l3', bob, 'Ben Bikes')], likes: { [post]: 5 }, likers: { [post]: [{ name: 'Ben Bikes', from: bob }, { name: 'Lia Bakes', from: maya }] } });
  const merged = news(three, 'like');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].children[1].textContent, '3 sites liked your post “Pumpkin soup for twelve people”');
  assert.match(merged[0].textContent, /Tom Reads, Lia Bakes and Ben Bikes\. It has 5 hearts now\./);
  // The count is a button: a tap lists who gave the hearts.
  assert.deepEqual(labels(merged[0]), ['\u2665 5', 'Done']);
  // Reads and hearts per post, where she writes the next one.
  three.click('dash-post');
  assert.equal(three.nodes['post-mine'].children[0].textContent, 'Pumpkin soup for twelve people60 minutes ago · read 0 times this week♥ 5');
  // A tap on the count names who gave them, newest first; a second tap hides the names again.
  three.click(three.nodes['post-mine'].children[0].children[2]);
  assert.equal(three.nodes['post-mine'].children[0].children[3].textContent, 'Hearts from Ben Bikes and Lia Bakes.');
  three.click(three.nodes['post-mine'].children[0].children[2]);
  assert.equal(three.nodes['post-mine'].children[0].children.length, 3);
});

test('with nothing waiting the first screen says how the site did, each line leading somewhere; the evening line and the week are not cleared by drawing it', async () => {
  const now = Math.floor(Date.now() / 1000), day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10), plan = site('Garden', 'Fresh headline');
  plan.pages[0].sections.push({ title: 'Posts', text: '', kind: 'collection' });
  const slug = 'post-' + (now - 3 * 86400), post = '/pages/' + slug + '.html';
  plan.pages.push({ slug, parent: 'home', title: 'Pumpkin soup', heading: '', intro: '', sections: [] });
  const stats = { total: { visitors: 30 }, days: { [day(0)]: { visitors: 4, pages: { [post]: 5 } }, [day(8)]: { visitors: 2 } } };
  const h = await dash({ draft: plan, stats, likes: { [post]: 3 }, likers: { [post]: [{ name: 'Lia Bakes', from: maya }] }, followers: [{ id: bob, name: 'Ben Bikes', link: 'https://benbikes.pocketweb.party/', at: now - 3600 }], public_url: 'https://garden.pocketweb.party/', live_url: 'https://garden.pocketweb.party/' });
  assert.equal(h.nodes['news-box'].hidden, true);
  assert.equal(h.nodes['week-box'].hidden, false);
  // Never Done on a card that is the quiet state itself.
  assert.equal(h.nodes['week-done'].hidden, true);
  assert.match(h.nodes['week-text'].textContent, /^The last seven days: 4 visitors \(the week before: 2\)\. Most read: Pumpkin soup\.$/);
  const rows = h.nodes['week-list'].children;
  assert.match(rows[0].textContent, /^“Pumpkin soup” · read 5 times this week♥ 3$/);
  assert.match(rows[1].textContent, /^1 new follower: Ben Bikes\.$/);
  assert.equal(rows[1].children[0].dataset.weekScroll, 'followers-row');
  // Next step: the post did well, so post again (not backup advice).
  assert.match(h.nodes['next-text'].textContent, /^Your post “Pumpkin soup” got 3 hearts and 5 reads\. People are looking: post again\?$/);
  assert.equal(h.nodes['next-do'].dataset.next, 'post');
  // Drawing the dashboard does not clear the evening line or the week: tapped or Done does.
  assert.ok(!h.requests.some(r => r.method === 'noticesSeen' && (r.params.kinds.includes('today') || r.params.kinds.includes('week'))));
});

test('a question sent through a dated form gets answers to a question; no quick answer ends in a colon, and a gap is where the owner types', async () => {
  const now = Math.floor(Date.now() / 1000);
  const callbacks = [{ id: 'q', name: 'Ines', kind: 'Ask for a visit', contact: 'ines@example.com', message: 'Do you teach in February?', at: now - 60 },
    { id: 'd', name: 'Olaf', kind: 'Ask for a visit', contact: 'olaf@example.com', message: 'Day: 2026-12-20\nA leaking tap', at: now - 30 }];
  const h = await dash({ callbacks });
  const chips = row => row.children.filter(c => /danswers/.test(c.className || ''))[0].children.map(c => c.textContent);
  const [dated, question] = news(h, 'callback');
  assert.deepEqual(chips(question), ['Thank you for your question. …', 'Good question. I will find out and get back to you today.']);
  assert.equal(chips(dated)[0], 'Yes, I can come. Does … suit you?');
  const seen = {}; new Function('globalThis', require('fs').readFileSync(require('path').join(__dirname, '../app/src/main/assets/ui/i18n/en.js'), 'utf8'))({ PocketI18n: { add: (l, m) => Object.assign(seen, m) } });
  for (const lang of ['en', 'de']) { const m = {}; new Function('globalThis', require('fs').readFileSync(require('path').join(__dirname, '../app/src/main/assets/ui/i18n/' + lang + '.js'), 'utf8'))({ PocketI18n: { add: (l, x) => Object.assign(m, x) } });
    for (const k of Object.keys(m).filter(k => /^ans\./.test(k))) assert.doesNotMatch(m[k], /:\s*$/, lang + ' ' + k); }
  // After a reply by mail, the card keeps what was sent.
  h.click(chips(dated).length && news(h, 'callback')[0].children.filter(c => /danswers/.test(c.className || ''))[0].children[1]);
  const mail = actions(news(h, 'callback')[0]).filter(a => a.dataset && a.dataset.reply)[0];
  mail.href = 'mailto:olaf@example.com';
  h.click(mail);
  await settle();
  h.expire(600);
  assert.ok(labels(news(h, 'callback')[0]).includes('\u2713 You answered: “Sorry, I cannot come then. Which other day suits you?”'));
});

test('a site that put this one on its home page is a card with the same offer back, once', async () => {
  const now = Math.floor(Date.now() / 1000);
  const h = await dash({ knocks: [{ id: 'f1', kind: 'friend', from: maya, name: 'Piotr Pottery', link: 'https://piotr.pocketweb.party/', at: now - 60 }] });
  const card = news(h, 'friend');
  assert.equal(card.length, 1);
  assert.equal(card[0].children[1].textContent, 'Piotr Pottery put your site on theirs');
  assert.deepEqual(labels(card[0]), ['Put Piotr Pottery on mine', 'Follow', 'Visit', 'Done']);
  // While the card is up, Piotr is not also a row in the Friends box.
  assert.equal(h.nodes['brought-list'].children.some(r => /Piotr/.test(r.textContent)), false);
  h.click(actions(card[0])[0]);
  assert.deepEqual(h.take('friendsAdd').params, { title: 'Piotr Pottery', link: 'https://piotr.pocketweb.party/', id: maya });
  // A site this one brought that also put it on theirs is one card that says both, not two cards.
  const day = new Date().toISOString().slice(0, 10);
  const both = await dash({ knocks: [{ id: 'f1', kind: 'friend', from: maya, name: 'Piotr Pottery', link: 'https://piotr.pocketweb.party/', at: now - 60 }],
    stats: { total: {}, days: {}, budget: { day, used: 0, limit: 6000, brought: 1, sites: [{ id: maya, link: 'https://piotr.pocketweb.party/' }] } } });
  assert.equal(news(both, 'brought').length, 0);
  assert.equal(news(both, 'friend').length, 1);
  assert.match(news(both, 'friend')[0].textContent, /They made their site after seeing yours\./);
});

test('a request waiting more than a day comes first and says so; answers fit the kind; All requests copies every one', async () => {
  const now = Math.floor(Date.now() / 1000);
  const callbacks = [
    { id: 'old', name: 'Greta', kind: 'Join us', contact: 'greta@example.com', message: 'Can I join?', at: now - 2 * 86400 },
    { id: 'new', name: 'Ola', kind: 'Order', contact: '+47 912 34 567', message: 'Two loaves', at: now - 600 },
    { id: 'any', name: 'Sam', kind: 'Something else', contact: 'sam@example.com', message: 'Hi', at: now - 300 },
  ];
  const h = await dash({ callbacks });
  const rows = news(h, 'callback');
  assert.deepEqual(rows.map(r => r.children[1].textContent), ['Greta', 'Sam', 'Ola']);
  assert.match(rows[0].textContent, /not answered yet/);
  assert.doesNotMatch(rows[1].textContent, /not answered yet/);
  // Three kinds, three sets of answers: a club's join, a shop's order, and a form of no known kind.
  const chips = row => row.children.filter(c => /danswers/.test(c.className || ''))[0].children.map(c => c.textContent);
  assert.match(chips(rows[0])[0], /^Welcome! You are on our list/);
  assert.match(chips(rows[2])[0], /^Thank you, your order is noted/);
  assert.equal(chips(rows[1])[0], 'Thank you for your message. I will get back to you soon.');
  // Done says what it does.
  assert.match(rows[0].textContent, /Done moves it down to “Dealt with”, where it stays for 30 days\./);
  // One plain list of every request, to copy out.
  assert.equal(h.nodes['requests-box'].hidden, false);
  assert.equal(h.nodes['requests-list'].children.length, 3);
  // Each row opens to the whole message, how to answer and Done.
  assert.match(h.nodes['requests-list'].children[0].children[0].children[0].textContent, /^Sam · .* · Call back request · sam@example\.com · not replied · waiting$/);
  assert.match(h.nodes['requests-list'].children[0].textContent, /waitingHiReply by mailDone$/);
  assert.match(h.nodes['requests-count'].textContent, /3 requests not answered yet/);
  h.click('requests-copy');
  assert.equal(h.take('copy').params.text.split('\n').length, 3);
});

test('the first screen names the pages people read today, and the week box names friends and hearts', async () => {
  const day = new Date().toISOString().slice(0, 10), plan = site('Garden', 'Fresh headline');
  plan.pages.push({ slug: 'order', title: 'Order', heading: 'Order', intro: '', sections: [{ title: 'Order', text: '', kind: 'callback', rows: [['Order']] }] });
  const stats = { total: {}, days: { [day]: { visitors: 11, pages: { '/pages/about.html': 9, '/pages/order.html': 3 }, readers: { '/pages/about.html': 4, '/pages/order.html': 2 }, sent: { [maya]: 3 }, came: { [bob]: 2 } } } };
  const h = await dash({ draft: plan, stats, week: { sent: Math.floor(Date.now() / 1000) - 60, days: { [day]: { like: 2 } } } }, { ok: true, sites: [], posts: [] });
  assert.equal(h.nodes['today-text'].textContent, '11 people visited today. 4 read About this site, 2 opened Order.');
  assert.match(h.nodes['week-text'].textContent, /2 hearts on your posts \(the week before: 0\)/);
  assert.match(h.nodes['week-list'].textContent, /3 people went from your site to .*; 2 people came from /);
  // The same on the Visitors card, on the front.
  assert.match(h.nodes['today-friends'].textContent, /^This week: 3 people went from your site to .*; 2 people came from /);
  // The request page: opened by two, sent by none this week.
  assert.match(h.nodes['week-list'].textContent, /Request page: 2 opened the form, 0 sent it\./);
});

test('the guestbook switch is near the top for a site where guests matter, and the directory box only for a business', async () => {
  const club = site('Chess club', 'Fresh headline');
  club.pages[0].sections.push({ title: 'Join', text: '', kind: 'callback', rows: [['Join us']] });
  const h = await dash({ draft: club });
  assert.equal(h.nodes['guest-top'].hidden, false);
  assert.equal(h.nodes['list-more'].hidden, true);
  const shop = site('Bakery', 'Fresh headline');
  shop.pages[0].sections.push({ title: 'Opening hours', text: '', kind: 'hours', rows: [] });
  const b = await dash({ draft: shop });
  assert.equal(b.nodes['guest-top'].hidden, true);
  assert.equal(b.nodes['list-more'].hidden, false);
});

test('a gallery’s photos can be shown the same size, two or three across, from its own section tools', async () => {
  const plan = site('Ayo draws', 'Drawings');
  plan.pages[0].sections.push({ title: 'Work', text: '', kind: 'gallery', images: ['media/a.jpg', 'media/b.jpg', 'media/c.jpg'] });
  const h = await initialized(plan);
  h.win.__pocket.show('editor');
  const tool = () => find(h.nodes['site-mount'].children[0], n => n.dataset && n.dataset.sec === 'grid');
  const card = () => find(h.nodes['site-mount'].children[0], n => n.classList && n.classList.contains('s-photos') && n.tagName === 'ARTICLE');
  assert.equal(tool().textContent, 'Photos: first one big');
  assert.equal(card().dataset.gallery, undefined);
  h.click(tool()); await settle();
  assert.equal(tool().textContent, 'Photos: 2 across');
  assert.equal(card().dataset.gallery, 'two');
  const saved = h.take('save').params.plan;
  assert.equal(saved.pages[0].sections.find(s => s.kind === 'gallery').styles['gallery.grid'], 'two');
  h.click(tool()); await settle();
  assert.equal(card().dataset.gallery, 'three');
  h.click(tool()); await settle();
  assert.equal(card().dataset.gallery, undefined);
  // Square or the photos' own shape, per gallery.
  const shape = () => find(h.nodes['site-mount'].children[0], n => n.dataset && n.dataset.sec === 'shape');
  assert.equal(shape().textContent, 'Photos: square');
  h.click(shape()); await settle();
  assert.equal(shape().textContent, 'Photos: original shape');
  assert.equal(card().dataset.shape, 'original');
  assert.equal(h.state.draft.pages[0].sections.find(s => s.kind === 'gallery').styles['gallery.shape'], 'original');
  h.click(shape()); await settle();
  assert.equal(card().dataset.shape, undefined);
});

test('typed descriptions: a name with a sign is kept whole, a service with prices is a trade with its own line, a wish is no line', () => {
  const g = {}; new Function('globalThis', asset('seed.js'))(g);
  const read = w => g.PocketSeed.read(w, '');
  assert.deepEqual([read('Ayo ✦ draws').name, read('Ayo ✦ draws').tagline], ['Ayo ✦ draws', '']);
  assert.equal(read('Bloom 🌸 Studio').name, 'Bloom 🌸 Studio');
  // Self-made cases unlike the testers': a valeter, a dog walker, a pet sitter.
  const valet = read("Piotr's Mobile Valeting, mobile car valeting in Manchester and Stockport. I come to you. Mini valet £35, full valet £80. Mon to Sat 8 to 6. Call 07700 900123");
  assert.deepEqual([valet.name, valet.tagline, !!valet.trade, valet.mobile], ["Piotr's Mobile Valeting", 'Mobile car valeting in Manchester and Stockport', true, true]);
  assert.ok(read('Paws Out, dog walking around Bristol, call 07700 900777').trade);
  assert.equal(read('Lena pet sitting in Wien, 0664 1234567, 20 euro a day, 30 euro overnight').trade.toLowerCase(), 'pet sitting');
  const wish = read('Ines Moreau Photography, I want a site with my best weddings, my packages, an enquiry form and my Instagram');
  assert.equal(wish.tagline, '');
  assert.deepEqual(wish.networks, ['instagram']);
  assert.ok(wish.parts.includes('prices') && wish.parts.includes('links'));
  // A line longer than a line is not cut: it stays the person's words.
  const long = read('Mara Lind, an illustrator who draws maps of imaginary cities and the people who live in them, mostly in ink and watercolour');
  assert.equal(long.tagline, '');
  assert.match(long.rest, /maps of imaginary cities and the people who live in them, mostly in ink and watercolour\.$/);
});

test('a description that names Instagram keeps that link and drops the starter list’s other networks', async () => {
  const h = await startFirstSite('Ayo Okafor, I post my manga drawings, find me on Instagram', true);
  if (h.nodes['content-chat'].children.some(c => c.className === 'kit-grid')) h.click(kitTile(h, 'influencer'));
  else { h.click('content-back'); await settle(); h.click(kitTile(h, 'influencer')); }
  await say(h, 'Ayo Okafor');
  const plan = h.take('build').params.template;
  const links = plan.pages.flatMap(p => p.sections).filter(s => s.kind === 'links');
  assert.ok(links.length);
  for (const s of links) assert.deepEqual(s.rows.map(r => r[1]), ['https://www.instagram.com/yourname']);
});

test('the country of a national number comes from the phone’s region only when the number fits it, and one answer serves the site and requests', async () => {
  const words = "Piotr's Mobile Valeting, mobile car valeting in Manchester. Mini valet £35, full valet £80. Call 07700 900123";
  const build = async (language, text = words) => {
    const h = await startFirstSite(text, true);
    h.win.navigator = { language };
    await say(h, "Piotr's Mobile Valeting");
    return h.take('build').params.template;
  };
  const uk = await build('en-GB');
  assert.equal(uk.phone_country, '44');
  assert.equal(uk.tagline, 'Mobile car valeting in Manchester');
  // A US phone with a UK number: it does not fit the region, but the pounds typed with it say the UK.
  assert.equal((await build('en-US')).phone_country, '44');
  // Without a sign of the country it is asked on the WhatsApp button as before.
  assert.equal((await build('en-US', 'Piotr valeting in Manchester. Call 07700 900123')).phone_country, undefined);
  // A number with its code needs no country at all.
  assert.equal((await build('en-GB', words.replace('07700 900123', '+44 7700 900123'))).phone_country, undefined);
});

test('a link list from “Add to your site” on another page goes on Home; the editor names links as the page does', async () => {
  const base = site('Ayo draws', 'Drawings');
  base.pages.push({ slug: 'gallery', title: 'Gallery', heading: 'Gallery', intro: 'Drawings', sections: [] });
  const h = await initialized(base);
  h.win.__pocket.show('editor');
  h.click(button({ nav: 'gallery' })); await settle();
  h.click('open-add');
  h.click(tile('links'));
  await settle();
  assert.equal(h.take('structure').params.slug, 'home');
  const made = withKit(site('Ayo draws', 'Drawings'), { title: 'Links', text: '', kind: 'links', rows: [['', 'https://www.instagram.com/ayo.draws'], ['', 'https://youtube.com/watch?v=1'], ['Discord: ayo#1234', '']] });
  const e = await initialized(made);
  e.win.__pocket.show('editor');
  const kit = find(e.nodes['site-mount'].children[0], n => n.className === 's-kit');
  assert.deepEqual(find(kit, n => n.tagName === 'UL').children.map(li => li.textContent), ['Instagram · @ayo.draws', '\u25b6 YouTube', 'Discord: ayo#1234']);
});

test('the note about empty menu pages is said once, on Home, until the owner closes it; the entry carries an “empty” tag', async () => {
  const base = site('Garden', 'Before');
  base.pages.push({ slug: 'links', title: 'Links', heading: 'Links', intro: '', sections: [{ title: 'Find me online', text: 'Tap a link to follow me.', kind: 'links', rows: [['', 'https://www.instagram.com/yourname']] }] });
  const h = await initialized(base);
  h.win.__pocket.show('editor');
  const note = () => find(h.nodes['site-mount'].children[0], n => n.className === 's-off-note' && /empty/.test(n.textContent));
  assert.ok(note(), 'shown on Home');
  const entry = find(h.nodes['site-mount'].children[0], n => n.dataset && n.dataset.nav === 'links');
  assert.equal(find(entry, n => n.className === 's-tag').textContent, 'empty');
  assert.equal(entry['aria-label'], 'Links, empty, hidden from visitors');
  h.click(button({ nav: 'links' })); await settle();
  assert.equal(note(), null);
  h.click(button({ nav: 'home' })); await settle();
  h.click(find(note(), n => n.dataset && n.dataset.dismissTip === 'empty')); await settle();
  assert.equal(note(), null);
});

test('the menu opens how PocketWeb works, its rules, and who runs it', async () => {
  const h = await initialized(site('Garden', 'Before'));
  assert.match(asset('index.html'), /id="rules-btn" data-terms=""[^>]*>How PocketWeb works and the rules<\/button>\s*<button type="button" id="who-btn" data-terms="#who"[^>]*>Who runs PocketWeb<\/button>/);
  // The test page is not built from index.html: its buttons get the attributes checked above.
  h.nodes['rules-btn'].dataset.terms = ''; h.nodes['who-btn'].dataset.terms = '#who';
  h.click('rules-btn'); await settle();
  assert.equal(h.take('open').params.url, 'https://pocketweb.party/terms');
  h.click('who-btn'); await settle();
  assert.equal(h.take('open').params.url, 'https://pocketweb.party/terms#who');
});

test('a second new site before publishing: the site visitors see stays the one online, in the toast and on the first screen', async () => {
  const h = await onlineSite();
  h.win.confirm = () => true;
  h.click('start-new');
  h.respond(h.take('clear'), { ok: true, earlier: [{ id: '1', title: 'Garden', saved: 1797000000000, online: true }], kept_online: true });
  await settle();
  // A new site, made but not published, then started over again.
  h.state.draft = { site_title: 'Books' }; h.state.plan = site('Books', 'Draft only');
  h.click('start-new');
  h.respond(h.take('clear'), { ok: true, earlier: [{ id: '2', title: 'Books', saved: 1797000100000, online: false }, { id: '1', title: 'Garden', saved: 1797000000000, online: true }], kept_online: true });
  await settle();
  assert.doesNotMatch(h.nodes.toast.textContent, /Books” stays online/);
  assert.match(h.nodes.toast.textContent, /“Books” is kept/);
  assert.match(h.nodes['earlier-name'].textContent, /“Garden”/);
  assert.match(h.nodes['earlier-note'].textContent, /Still online/);
  assert.equal(h.nodes['earlier-back'].dataset.bringBack, '1');
});

test('an online site brought back after the app was reopened between two sites says it is online, with its changes not online yet', async () => {
  const h = harness();
  const between = { draft: null, published: true, hosting: true, sequence: 3, new_site: true, earlier_online: true,
    earlier: [{ id: '2', title: 'Books', saved: 1797000100000, online: false }, { id: '1', title: 'Garden', saved: 1797000000000, online: true }] };
  h.respond(h.take('status'), between);
  h.respond(h.take('takePost'), { images: [] });
  h.respond(h.take('models'), { ready: false });
  await settle();
  // The host poll (every 15 s) brings the earlier sites.
  h.expire(15000);
  h.respond(h.take('status'), between);
  await settle();
  assert.match(h.nodes['earlier-name'].textContent, /“Garden”/);
  h.click(h.nodes['earlier-back']);
  await settle();
  h.respond(h.take('bringBack'), { ok: true, plan: site('Garden', 'Edited, not published'), earlier: [{ id: '2', title: 'Books', saved: 1797000100000, online: false }], kept_online: false, can_undo: true, can_redo: false });
  await settle();
  h.expire(300);
  h.respond(h.take('served'), { ok: true, online: true, changed: true });
  await settle();
  assert.equal(h.nodes['edit-url'].textContent, 'Online · you have changes that are not online yet');
  assert.equal(h.nodes['open-publish-word'].textContent, 'Publish changes');
  assert.doesNotMatch(h.nodes.toast.textContent, /as visitors see it/);
});

test('a price typed next to a phone number stays a price; the number never starts inside an amount or crosses a sentence', () => {
  const g = {}; new Function('globalThis', asset('seed.js'))(g);
  const S = g.PocketSeed;
  const dario = 'Dario Rossi, electrician in Leeds and Bradford. Rewires, fuse boards, EV chargers, emergency call-outs. Mon-Sat 7-6. Call-out from £60. 07700 900123, WhatsApp fine.';
  const r = S.read(dario, '', 'en');
  assert.equal(r.phone, '07700 900123');
  assert.equal(r.whatsapp, true, 'WhatsApp said after the number in the same sentence');
  assert.deepEqual(r.prices, [['Call-out', 'from', '£60']]);
  assert.equal(r.place, 'Leeds and Bradford');
  assert.equal(r.rest, 'Rewires, fuse boards, EV chargers, emergency call-outs.');
  for (const [t, phone] of [['Hundesitterin Anna in Graz, ab 40 €. 0171 2345678', '0171 2345678'], ['Bike fixer Joe in Austin, tune-up $45. 512 555 0199', '512 555 0199'],
    ['Nina, Putzhilfe in Zürich, CHF 80 0791234567', '0791234567'], ['Tom, Gärtner, Hecke 60 € 0664 1234567', '0664 1234567'], ['Ana window cleaner, from £15 07700 900456', '07700 900456'],
    ['Lena Fotografin in Wien, Shooting ab 120 € Tel. 0664 1234567', '0664 1234567']]) assert.equal(S.phone(t).number, phone, t);
  assert.equal(S.read('Ana window cleaner, from £15 07700 900456', '', 'en').from, '£15');
});

test('a trade site from Dario’s sentence: price row, pounds in the examples, where he works, the WhatsApp country and the directory', async () => {
  const words = 'Dario Rossi, electrician in Leeds and Bradford. Rewires, fuse boards, EV chargers, emergency call-outs. Mon-Sat 7-6. Call-out from £60. 07700 900123, WhatsApp fine.';
  const h = await startFirstSite(words, true);
  h.win.navigator = { language: 'en-US' };
  await say(h, 'Dario Rossi');
  const plan = h.take('build').params.template, home = plan.pages[0];
  assert.deepEqual(home.sections.find(x => x.kind === 'buttons').rows.map(r => r.slice(0, 2)), [['call', '07700 900123'], ['whatsapp', '07700 900123']]);
  const rows = plan.pages.find(p => p.slug === 'prices').sections[0].rows;
  assert.deepEqual(rows[0], ['Call-out', 'from', '£60']);
  assert.equal(rows.filter(r => r[0] === 'Call-out').length, 1, 'the example of the same name goes');
  assert.ok(rows.slice(1).every(r => r[2] === '£00'), 'examples in the typed currency');
  assert.ok(rows.slice(1).every(r => h.win.PocketStock.row('prices', r)), 'and still examples');
  assert.equal(home.sections.find(x => x.title === 'Where I work').text, 'Leeds and Bradford.');
  assert.equal(plan.phone_country, '44');
  assert.ok(!/£|Call-out|WhatsApp/.test(home.intro), home.intro);
});

test('example prices follow the phone’s region when no currency was typed', async () => {
  const h = await startFirstSite('Ana Clean, cleaner in Bristol, call 0117 496 0000', true);
  h.win.navigator = { language: 'en-GB' };
  await say(h, 'Ana Clean');
  const plan = h.take('build').params.template;
  assert.ok(plan.pages.find(p => p.slug === 'prices').sections[0].rows.every(r => /^£/.test(r[2])));
});

test('words typed and not saved yet are saved before a sheet opens, even when focus went to the text tools (Lucas B1)', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const node = h.doc.querySelector('#site-mount [contenteditable="true"]');
  h.doc.activeElement = node;
  node.children = [{ nodeType: 3, textContent: 'My own words.' }];
  h.doc.handlers.input({ target: node });
  // Focus moves to the B button: no focusout save.
  const bold = element('button'); bold.closest = sel => sel === '.tb' ? bold : null;
  h.doc.handlers.focusout({ target: node, relatedTarget: bold });
  h.doc.activeElement = bold;
  assert.equal(h.requests.some(r => r.method === 'save'), false);
  const chip = element('button'); chip.dataset.chip = 'post';
  h.click(chip);
  await settle();
  assert.equal(h.take('save').params.plan.pages[0].sections[0].text, 'My own words.');
});

test('Put my site back online brings back the copy visitors last saw: edits made since stay to publish, said once with Publish changes', async () => {
  const h = await onlineSite();
  h.win.__pocket.show('publish');
  let asked = ''; h.win.confirm = t => { asked = t; return true; };
  h.click('take-down');
  assert.match(asked, /reach you when the site is back online; the guestbook pauses/);
  h.respond(h.take('unpublish'), { ok: true }); await settle();
  h.win.__pocket.show('home');
  h.click('state-do'); await settle();
  const req = h.take('publish');
  assert.equal(req.params.restore, true);
  h.respond(req, { ok: true, sequence: 4 }); await settle();
  h.respond(h.take('served'), { ok: true, online: true, changed: true }); await settle();
  assert.equal(h.state.changed, true);
  assert.equal(h.nodes['live-pending'].hidden, false);
  // Publish changes beside it publishes the working copy.
  h.click('live-publish-changes'); await settle();
  assert.notEqual(h.take('publish').params.restore, true);
});

test('a list in long words (shown as one, made with the List button, or pasted) is saved as "- " lines with a blank line around it', async () => {
  const h = await initialized(site('Choir', 'Hello'));
  h.state.selected = { slug: 'home', field: 'p', index: 1 };
  h.win.__pocket.show('editor');
  const node = h.doc.querySelector('#site-mount [contenteditable="true"]');
  h.doc.activeElement = node;
  const text = v => ({ nodeType: 3, textContent: v });
  const tag = (name, kids) => ({ nodeType: 1, tagName: name, childNodes: kids, getAttribute: () => '', get textContent() { return kids.map(k => k.textContent).join(''); } });
  node.children = [text('What we sing:'), tag('UL', [tag('LI', [text('Bach')]), tag('LI', [text('Rutter '), tag('B', [text('carols')])])]), text('Come along.')];
  h.doc.handlers.focusout({ target: node, relatedTarget: null });
  await settle();
  assert.equal(h.take('save').params.plan.pages[0].sections[0].text, 'What we sing:\n\n- Bach\n- Rutter **carols**\n\nCome along.');
});

test('Publish removes the examples the owner did not change in one tap, and keeps what they changed', async () => {
  const kit = JSON.parse(JSON.stringify(harness().win.PocketKits.find(k => k.id === 'trade')));
  const plan = { schema: 'pocketweb.site.v2', title: 'Dario', tagline: kit.tagline, theme: kit.theme, design: { layout: kit.layout }, pages: kit.pages };
  plan.pages[0].sections[1].text = 'Leeds and Bradford.';
  plan.pages[1].sections[0].rows.unshift(['Call-out', 'from', '£60']);
  const h = await initialized(plan, { model: false });
  h.win.__pocket.show('publish');
  h.click('drop-examples'); await settle();
  const saved = h.take('save').params.plan;
  assert.equal(saved.tagline, '');
  assert.deepEqual(saved.pages.map(p => p.slug), ['home', 'prices', 'visit']);
  assert.deepEqual(saved.pages[0].sections.map(x => x.title), ['Where I work'], 'the example call button and the empty hours go');
  assert.equal(saved.pages[0].intro, '');
  assert.deepEqual(saved.pages[1].sections[0].rows, [['Call-out', 'from', '£60']]);
  assert.equal(saved.pages[2].sections[0].kind, 'callback', 'a request form is the owner’s choice');
});

test('the sign before the name is tappable in the editor and opens the sheet for the sign and the name', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.win.__pocket.show('editor');
  const mark = find(h.nodes['site-mount'].children[0], n => n.dataset && n.dataset.openRename === '1');
  assert.ok(mark, 'the sign is a button');
  h.click(mark); await settle();
  assert.equal(h.nodes['rename-sheet'].hidden, false);
});

test('a second request form on one page is refused with a hint', async () => {
  const h = await initialized(withKit(site('Garden', 'Before'), { title: 'Ask for a call back', text: 'Leave.', kind: 'callback' }));
  h.click(tile('callback')); await settle();
  assert.equal(h.requests.some(r => r.method === 'structure'), false);
});

test('the name of something the app has, typed into the add box, adds that thing (also in German); any other words are added as text', async () => {
  const kindOf = { prices: 'Preise', hours: 'Öffnungszeiten', quotes: 'the reviews', questions: 'FAQ' };
  for (const [kind, words] of Object.entries(kindOf)) {
    const h = await initialized(site('Garden', 'Before'));
    h.win.__pocket.show('editor');
    h.click('open-add');
    h.nodes['sheet-input'].value = words;
    h.nodes['sheet-form'].handlers.submit({ preventDefault() {} });
    await settle();
    const add = h.take('structure');
    assert.deepEqual([add.params.action, add.params.kind], ['add-section', kind], words);
    assert.equal(h.requests.some(r => r.method === 'save'), false);
  }
  const h = await initialized(site('Garden', 'Before'));
  h.win.__pocket.show('editor');
  h.click('open-add');
  h.nodes['sheet-input'].value = 'Our story';
  h.nodes['sheet-form'].handlers.submit({ preventDefault() {} });
  await settle();
  assert.equal(h.take('save').params.plan.pages[0].sections.at(-1).title, 'Our story');
  assert.equal(h.nodes['toast'] ? h.nodes['toast'].textContent : 'Added as text.', 'Added as text.');
});

test('a Friends tile in Add to site opens Sites I follow', async () => {
  const h = await initialized(site('Garden', 'Before'));
  h.win.__pocket.show('editor');
  h.click('open-add');
  h.nodes['friends-add-tile'].dataset.add = 'friends';
  h.click('friends-add-tile'); await settle();
  assert.equal(h.state.screen, 'following');
});

// Freedom of choice: plain and modern is the first style, every retro world is one tap, and one tap leads back.
test('the look sheet offers Modern first, then the worlds; a layout or Modern ends a world', async () => {
  const base = site('Garden', 'Before');
  base.design = { layout: 'editorial', styles: { 'page.world': 'homepage', 'heading.effect': 'blink' } };
  const h = await initialized(base);
  const button = data => { const b = element('button'); Object.assign(b.dataset, data); return b; };
  h.click(button({ chip: 'look' })); await settle();
  const worlds = h.nodes['look-worlds'].children;
  assert.deepEqual(worlds.map(b => b.dataset.lookWorld), ['none'].concat(h.win.PocketRetro.worlds.map(w => w.id)));
  assert.equal(worlds[1]['aria-pressed'], 'true');
  assert.ok(h.nodes['look-layouts'].children.every(b => b['aria-pressed'] === 'false'), 'no layout is in use under a world');
  h.click(button({ lookWorld: 'none' })); await settle();
  assert.deepEqual(h.take('structure').params, { action: 'look', look: { world: 'none', seed: 0 } });
  h.click(button({ lookLayout: 'grid' })); await settle();
  const saved = h.take('save').params.plan;
  assert.equal(saved.design.layout, 'grid');
  assert.equal(saved.design.styles['page.world'], undefined);
});

test('a pet and a tune are saved with only a choice, and are no content section', async () => {
  const base = site('Garden', 'Before');
  base.pages[0].sections = [0, 1, 2, 3, 4].map(n => ({ title: 'Part ' + n, text: 'Words ' + n }));
  for (const [kind, rows] of [['pet', [['', 'cat']]], ['tune', [['happy']]]]) {
    const h = await initialized(base);
    h.click(tile(kind)); await settle();
    const add = h.take('structure');
    assert.deepEqual([add.params.action, add.params.kind], ['add-section', kind], 'a full page still takes a toy');
    const after = JSON.parse(JSON.stringify(base)), at = add.params.insert_at;
    after.pages[0].sections.splice(at, 0, { title: 'Toy', text: '', kind, rows: [] });
    h.respond(add, { ok: true, plan: after }); await settle();
    h.nodes['rows-form'].handlers.submit({ preventDefault() {} }); await settle();
    assert.deepEqual(h.take('structure').params, { action: 'set-rows', slug: 'home', index: at, rows });
  }
});

test('the rules are agreed to once, before the first publish', async () => {
  const h = await initialized(site('Cy', 'Hi'));
  h.state.marks = {};
  h.click('do-publish'); await settle();
  assert.equal(h.requests.some(r => r.method === 'publish'), false);
  assert.equal(h.nodes['terms-sheet'].hidden, false);
  h.click('terms-cancel'); await settle();
  assert.equal(h.nodes['terms-sheet'].hidden, true);
  assert.equal(h.requests.some(r => r.method === 'publish'), false, 'declining publishes nothing');
  h.click('do-publish'); await settle();
  h.click('terms-ok'); await settle();
  assert.ok(h.take('publish'));
  assert.ok(JSON.parse(h.storage.getItem('pocketweb.shell')).marks['terms:1']);
});

test('a request that needs the owner’s facts opens the chat, and the answers are sent as one fill', async () => {
  const h = await initialized(site('Rad', 'Hi'));
  h.submit('editor', 'Fill it with content'); await settle();
  h.respond(h.take('update'), { ok: true, plan: site('Rad', 'Hi'), changed: false, contentHandoff: { type: 'fill', request: 'Fill it with content' } }); await settle();
  assert.equal(h.state.interview.type, 'edit');
  for (const answer of ['A bicycle workshop', 'Two days, we collect', 'friendly']) { h.nodes['content-answer'].value = answer; h.nodes['content-form'].handlers.submit({ preventDefault() {} }); await settle(); }
  assert.equal(h.requests.some(r => r.method === 'interviewQuestion'), false, 'its questions are fixed');
  h.click('content-ai'); await settle();
  const sent = h.take('update');
  assert.equal(sent.params.fill, true);
  for (const word of ['Fill it with content', 'A bicycle workshop', 'Two days, we collect', 'friendly']) assert.ok(sent.params.prompt.includes(word));
  h.respond(sent, { ok: true, plan: site('Rad', 'New'), changed: true }); await settle();
  assert.equal(h.state.interview, null);
});

test('a change that failed can be talked through, with the first words kept', async () => {
  const h = await initialized(site('Rad', 'Hi'));
  h.submit('editor', 'Make it whoosh'); await settle();
  h.respond(h.take('update'), { error: 'Not understood' }); await settle();
  assert.equal(h.nodes['fail-chat'].hidden, false);
  h.click('fail-chat'); await settle();
  assert.equal(h.state.interview.mode, 'clear');
  assert.equal(h.state.interview.seed, 'Make it whoosh');
});

test('another site can be reported and blocked in one step; a phone that cannot do it is not offered it', async () => {
  const id = 'b'.repeat(64), h = await dash({ blocked: [], knocks: [{ id: 'k1', name: 'Bad Site', from: id, link: 'https://pocketweb.party/s/' + id + '/', at: Math.floor(Date.now() / 1000) }] });
  const report = actions(news(h, 'knock')[0]).find(b => b && b.dataset && b.dataset.report === id);
  assert.ok(report);
  h.click(report); await settle();
  h.nodes['report-reason'].value = 'scam';
  h.click('report-send'); await settle();
  const sent = h.take('report');
  assert.deepEqual([sent.params.site, sent.params.reason], [id, 'scam']);
  h.respond(sent, { ok: true }); await settle();
  h.respond(h.take('block'), { ok: true, blocked: [{ id, name: 'Bad Site' }], guests: [], knocks: [], followers: [] }); await settle();
  assert.equal(news(h, 'knock').length, 0);
  assert.equal(h.nodes['report-sheet'].hidden, true);
  const old = await dash({ knocks: [{ id: 'k1', name: 'Bad Site', from: id, link: 'https://pocketweb.party/s/' + id + '/', at: Math.floor(Date.now() / 1000) }] });
  assert.ok(!actions(news(old, 'knock')[0]).some(b => b && b.dataset && b.dataset.report));
});

const other = 'cd'.repeat(32);
function hostAnswer(more) { return Object.assign({ host: 'pocketweb.party', names: true, name: 'maya', id: 'ee'.repeat(32), domain: '', domain_taken: false, domain_live: false, waiting: [] }, more); }

test('moving to another host says what happens first, and moves only on the second tap', async () => {
  const h = await dash();
  h.click('host-btn');
  assert.equal(h.nodes['host-sheet'].hidden, false);
  h.respond(h.take('hostAsk'), { ok: true, host: 'pocketweb.party', view: hostAnswer() });
  await settle();
  assert.equal(h.nodes['domain-form'].hidden, true);
  h.nodes['host-input'].value = 'https://Other.example/';
  h.nodes['host-form'].handlers.submit({ preventDefault() {} });
  assert.equal(h.requests.some(r => r.method === 'hostMove'), false);
  const ask = h.take('hostAsk');
  assert.deepEqual(ask.params, { host: 'https://Other.example/' });
  h.respond(ask, { ok: true, host: 'other.example', names: true, domains: true, operator: 'Ann', contact: 'ann@other.example', view: hostAnswer() });
  await settle();
  assert.equal(h.nodes['host-offer'].hidden, false);
  assert.match(h.nodes['host-said'].textContent, /Ann.*ann@other\.example.*maya\.other\.example/);
  h.click('host-go');
  const move = h.take('hostMove');
  assert.deepEqual(move.params, { host: 'other.example' });
  h.respond(move, { ok: true, view: hostAnswer({ host: 'other.example' }), public_address: 'https://maya.other.example/', told: true, name_lost: '', listed: false });
  await settle();
  assert.equal(h.state.publicAddress, 'https://maya.other.example/');
  assert.match(h.nodes['host-note'].textContent, /maya\.other\.example/);
  assert.match(h.nodes['host-now'].textContent, /other\.example/);
  // Now that host takes domains: the form shows, with the records to set once one is typed.
  h.respond(h.take('hostAsk'), { ok: true, host: 'other.example', names: true, domains: true, points: ['203.0.113.7'], view: hostAnswer({ host: 'other.example' }) });
  await settle();
  assert.equal(h.nodes['domain-form'].hidden, false);
  h.nodes['domain-input'].value = 'maya.example';
  h.nodes['domain-form'].handlers.submit({ preventDefault() {} });
  h.respond(h.take('domainSet'), { ok: true, view: hostAnswer({ host: 'other.example', domain: 'maya.example' }), public_address: 'https://maya.other.example/', why: 'Not yet.' });
  await settle();
  const records = h.nodes['domain-records'].children.map(n => n.textContent).join('\n');
  assert.match(records, /_pocketweb\.maya\.example.*pocketweb-site=eeee/);
  assert.match(records, /maya\.example.*other\.example/);
  assert.match(records, /maya\.example.*203\.0\.113\.7/);
  assert.equal(h.nodes['domain-note'].textContent, 'Not yet.');
});

test('a move that fails says why and leaves the site where it was', async () => {
  const h = await dash();
  h.click('host-btn');
  h.respond(h.take('hostAsk'), { ok: true, host: 'pocketweb.party', view: hostAnswer() });
  await settle();
  h.nodes['host-input'].value = 'other.example';
  h.nodes['host-form'].handlers.submit({ preventDefault() {} });
  h.respond(h.take('hostAsk'), { ok: true, host: 'other.example', names: true });
  await settle();
  const before = h.state.publicAddress;
  h.click('host-go');
  h.respond(h.take('hostMove'), { error: 'Could not connect.' });
  await settle();
  assert.equal(h.nodes['host-note'].textContent, 'Could not connect.');
  assert.equal(h.state.publicAddress, before);
});

test('a followed site at another host opens there, and a link of a host nobody follows does not', async () => {
  const h = await dash();
  h.click('dash-follow');
  const seen = followed();
  seen.sites.push({ id: other, title: 'Cy', short: '', host: 'other.example' });
  seen.posts[0].site = other; seen.posts[0].link = 'https://other.example/s/' + other + '/pages/post-1.html';
  h.respond(h.take('following'), seen);
  await settle();
  h.click(h.nodes['follow-feed'].children[0].children[0]);
  h.click('fpost-site');
  assert.equal(h.take('open').params.url, 'https://other.example/s/' + other + '/pages/post-1.html');
});
