// One simulated phone: the app's own UI in a browser page, MainActivity's native bridge, the Activity's local HTTP
// server, SharedPreferences, intents, notifications and the HostService. See README.md for the method-by-method table.
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync, openSync, readSync, closeSync } from 'node:fs';
import { join, resolve, sep, basename, extname } from 'node:path';
import { Engine } from './engine.mjs';
import { Blocked, CallbackInbox, GuestInbox, KnockInbox, Likes, POST, ViewLog } from './inbox.mjs';
import { Followers, Friends, Weekly } from './loop.mjs';
import * as Following from './following.mjs';
import * as Hosts from './hosts.mjs';
import { HostService } from './host.mjs';
import { generate } from './generate.mjs';
import { relayRequest } from './net.mjs';
import { kotlinDir, repo, ToolEditPlanner } from './edits.mjs';
import { clip, cut, isHex, num, parse, randomHex, sleep, str, take } from './util.mjs';
import { words, pick } from './words.mjs';

export const uiDir = join(repo, 'android/app/src/main/assets/ui');
const SHELL_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:";
const SITE_CSP = "default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; script-src 'self'; media-src 'self'; img-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://open.spotify.com";
const BUSY = new Set(['save', 'theme', 'undo', 'redo', 'clear', 'bringBack', 'structure', 'publish', 'addMedia', 'createContent', 'post', 'guestbookSet', 'guestbookApprove']);

export class Phone {
  /** I18n.words(context): the app's language (`lang` in the preferences, sent by the screen), else the phone's (--locale), else English. */
  get w() { return words(pick(this.prefs && this.prefs.lang) || pick(this.sim.options.locale) || 'en'); }
  constructor(sim, index, dir, ports) {
    this.sim = sim; this.index = index; this.name = 'phone' + (index + 1);
    this.dir = dir; this.ports = ports;
    this.root = join(dir, 'files', 'pocketweb');
    this.cacheDir = join(dir, 'cache');
    this.engine = sim.engine; this.imaging = sim.imaging;
    this.origin = 'http://127.0.0.1:' + ports.app;
    this.page = null; this.pending = new Map(); this.requestMethods = new Map();
    this.editBusy = false; this.plan = null; this.postPhotos = []; this.signSite = ''; this.knockSite = ''; this.followSite = ''; this.openItem = '';
    this.historyCanUndo = false; this.historyCanRedo = false;
    this.lastEngine = 'phone'; this.activeGenerationId = null; this.cancelRequested = false;
    this.notifications = []; this.clipboard = ''; this.dictation = []; this.picker = null; this.pickerMode = sim.options.picker || 'auto';
    this.importing = false; this.resumeStarted = false; this.foreground = false; this.alive = false;
    this.perm = { notifications: false, battery: false }; this.autoAllow = true;
    this.fixtureCursor = { image: 0, video: 0 };
    this.host = new HostService(this);
    mkdirSync(this.root, { recursive: true }); mkdirSync(this.cacheDir, { recursive: true });
    this.prefsFile = join(dir, 'prefs.json');
    this.prefs = parse(existsSync(this.prefsFile) ? readFileSync(this.prefsFile, 'utf8') : '{}') || {};
    if (this.prefs.sim_perm) Object.assign(this.perm, this.prefs.sim_perm);
    this.server = null;
    this.sdk = 34;
  }

  // ---- SharedPreferences ------------------------------------------------------------------------
  pref(key, fallback = '') { return key in this.prefs ? this.prefs[key] : fallback; }
  setPrefs(obj) { Object.assign(this.prefs, obj); for (const k of Object.keys(obj)) if (obj[k] === undefined) delete this.prefs[k]; writeFileSync(this.prefsFile, JSON.stringify(this.prefs)); }
  get keepAwake() { return this.pref('keep_awake', true); }
  log(kind, text, extra) { this.sim.log(this.name, kind, text, extra); }

  // ---- lifecycle --------------------------------------------------------------------------------
  async startServer() {
    if (this.server) return;
    this.server = createServer((req, res) => this.serve(req, res));
    await new Promise((ok, fail) => { this.server.once('error', fail); this.server.listen(this.ports.app, '127.0.0.1', ok); });
  }
  async stopServer() { const s = this.server; this.server = null; if (s) { s.closeAllConnections?.(); await new Promise(r => s.close(r)); } }

  /** onCreate + onResume (and onNewIntent when an intent is given). */
  async openApp(intent = null) {
    if (this.alive) { if (intent) await this.onNewIntent(intent); this.foreground = true; await this.resumeHostingIfNeeded(); return; }
    this.alive = true; this.foreground = true; this.resumeStarted = false;
    await this.startServer();
    // No Firebase in this build means no knocks: with --no-fcm the push token file never exists.
    if (this.sim.options.fcm !== false) writeFileSync(join(this.root, 'push-token'), 'sim-fcm-token-' + this.name);
    if (intent) this.applyIntent(intent);
    this.page = await this.sim.newPhonePage(this);
    await this.page.goto(this.origin + '/app/index.html');
    this.reloadPlan();
    this.resumeHostingIfNeeded();
    this.openForKnock(intent);
    this.openRequested(intent);
    this.log('lifecycle', 'app opened');
  }
  /** Back key / swiping the app away: onStop then onDestroy. */
  async closeApp() {
    if (!this.alive) return;
    this.alive = false; this.foreground = false;
    this.later();
    this.log('lifecycle', 'app closed' + (this.keepAwake ? ' (hosting service keeps running)' : ' (Keep online is off: hosting stops)'));
    if (!this.keepAwake) await this.stopHostService();
    const page = this.page; this.page = null;
    this.pending.clear();
    // The WebView's local storage survives the app being closed; the browser context keeps it, and this keeps it across simulator restarts.
    try { if (this.context) await this.context.storageState({ path: join(this.dir, 'storage.json') }); } catch {}
    try { await page?.close(); } catch {}
    await this.stopServer();
  }
  async background() { this.foreground = false; this.later(); this.log('lifecycle', 'app in background'); if (!this.keepAwake) await this.stopHostService(); }
  async foregroundApp() { this.foreground = true; this.log('lifecycle', 'app in foreground'); await this.resumeHostingIfNeeded(); }
  async shutdown() { await this.stopHostService(); await this.closeApp(); }

  // ---- intents ----------------------------------------------------------------------------------
  /** Parses pocketweb://sign|knock|follow|brought like signRequested(); false when the app ignores the link. */
  applyIntent(intent) {
    if (intent.uri) {
      let u; try { u = new URL(intent.uri); } catch { return; }
      const host = u.hostname || u.host;
      if (u.protocol !== 'pocketweb:' || !['sign', 'knock', 'brought', 'follow'].includes(host)) return;
      if (host === 'brought') {
        const by = u.searchParams.get('by');
        if (!by || !isHex(by, 64)) return;
        if (this.pref('brought_to', '')) { this.toastJs(this.w('m.youAlreadyThankedThe')); return; }
        this.setPrefs({ brought_by: by });
        this.toastJs(this.servable() ? this.w('m.thankYouNotedIt') : this.w('m.thankYouNotedIt2'));
        return;
      }
      const site = u.searchParams.get('site');
      if (!site || !isHex(site, 64)) return;
      Hosts.learn(this.root, site, u.searchParams.get('host') || Hosts.PARTY, 'link');
      // MainActivity.signRequested: the knock link on this phone's own away page.
      if (host === 'knock') return void this.publicAddress().then(own => {
        if ((own || '').includes(site)) return this.toastJs(this.w('m.thatIsYourOwn'));
        this.knockSite = site; this.evalJs('window.__pocket&&__pocket.compose&&__pocket.compose()');
      });
      if (host === 'knock') this.knockSite = site; else if (host === 'follow') this.followSite = site; else this.signSite = site;
      this.evalJs('window.__pocket&&__pocket.compose&&__pocket.compose()');
    }
    if (intent.share) this.shareIn(intent.share);
  }
  async onNewIntent(intent) { this.log('intent', clip(intent, 200)); this.applyIntent(intent); this.openForKnock(intent); this.openRequested(intent); }
  openForKnock(intent) {
    if (!intent || !intent.knock) return;
    if (!this.servable() || this.pref('visibility', 'public') === 'link') return;
    this.signedNow().then(() => this.publicRecord()).then(record => this.startHost(this.root, null, record));
  }
  /** A tapped notification names what it was about; the screen opens there. */
  openRequested(intent) {
    if (!intent || !['knock', 'guest', 'callback', 'brought', 'post', 'visit', 'follow', 'week', 'today', 'like', 'friend', 'sent'].includes(intent.open)) return;
    this.openItem = intent.open;
    this.evalJs('window.__pocket&&__pocket.compose&&__pocket.compose()');
  }
  /** MainActivity.servable/signedNow: visitors get live/, the last published copy; nothing here publishes or signs edits. */
  servable() { return existsSync(join(this.root, 'live/manifest.json')) && !existsSync(join(this.root, 'taken-down')); }
  async signedNow() { return this.servable(); }
  /** Photos sent to the app with another app's Share. */
  shareIn(files) {
    if (!existsSync(join(this.root, 'site/index.html'))) { this.toastJs(this.w('m.buildAWebsiteFirst'), true); return; }
    this.importPost(files);
  }

  // ---- notifications / permissions --------------------------------------------------------------
  postNotification(n) {
    if (!n.ongoing && !this.perm.notifications) { this.log('notification-dropped', n.title + ' (no notification permission)'); return; }
    this.notifications = this.notifications.filter(x => x.id !== n.id);
    this.notifications.push({ ...n, at: Date.now() });
    this.log('notification', n.title + ': ' + n.text);
  }
  // KnockService.event/tally/body: one notification per kind with a line for each waiting item (who and their words), counted until
  // the owner dealt with them; an item announced by push is not counted twice and its line replaces the push's. While the app is on
  // screen the news is a banner in the app instead (the LIVE broadcast to MainActivity), except `always`.
  event(kind, title, text, many, { knock = false, always = false, who = '', pushed = false, line = '' } = {}) {
    const file = join(this.root, 'notices.json'), all = parse(existsSync(file) ? readFileSync(file, 'utf8') : '{}') || {};
    const early = num(all[kind + ':pushed']), again = !pushed && early > 0;
    const n = num(all[kind]) + (again ? 0 : 1);
    const had = Array.isArray(all[kind + ':lines']) ? all[kind + ':lines'] : [];
    if (again) { const i = had.map(x => !!x.p).lastIndexOf(true); if (i >= 0) had.splice(i, 1); }
    const lines = [{ t: line || who || title, p: pushed }, ...had].slice(0, 6);
    Object.assign(all, { [kind]: n, [kind + ':lines']: lines, [kind + ':pushed']: pushed ? early + 1 : Math.max(0, early - 1) });
    writeFileSync(file, JSON.stringify(all));
    const body = lines.map(x => x.t).concat(n > lines.length ? [this.w('n.andMore', { n: n - lines.length })] : []).join('\n');
    if (!always && this.alive && this.foreground) {
      // KnockService.later: kept, and put in the shade if the app goes away before the owner dealt with it.
      all[kind + ':banner'] = { title: n > 1 ? many(n) : title, text: n > 1 ? body : text, knock };
      writeFileSync(file, JSON.stringify(all));
      this.log('banner', title + ': ' + text);
      this.evalJs(`window.__pocket&&__pocket.news&&__pocket.news(${JSON.stringify(JSON.stringify({ kind, title, text }))})`);
      return;
    }
    this.postNotification({ id: Phone.ids[kind], title: n > 1 ? many(n) : title, text: n > 1 ? body : text, kind, open: kind, knock });
  }
  /** KnockService.later (MainActivity.onStop): news that only came as a banner and was not dealt with goes into the shade. */
  later() {
    const file = join(this.root, 'notices.json'), all = parse(existsSync(file) ? readFileSync(file, 'utf8') : '{}') || {};
    const waiting = Object.keys(Phone.ids).filter(k => all[k + ':banner']).map(k => [k, all[k + ':banner']]);
    for (const [k] of waiting) delete all[k + ':banner'];
    writeFileSync(file, JSON.stringify(all));
    for (const [kind, b] of waiting) this.postNotification({ id: Phone.ids[kind], title: str(b.title), text: str(b.text), kind, open: kind, knock: !!b.knock });
  }
  static ids = { knock: 8, guest: 9, visit: 10, callback: 11, brought: 12, post: 13, follow: 14, week: 15, today: 16, like: 17, friend: 18, sent: 19 };
  noticesSeen(kinds) {
    const file = join(this.root, 'notices.json'), all = parse(existsSync(file) ? readFileSync(file, 'utf8') : '{}') || {};
    for (const k of kinds) { delete all[k]; delete all[k + ':lines']; delete all[k + ':pushed']; delete all[k + ':banner']; this.notifications = this.notifications.filter(n => n.id !== Phone.ids[k]); }
    writeFileSync(file, JSON.stringify(all));
  }
  /** KnockService.announced: kinds with items announced by push that have not reached the phone yet. */
  announced() {
    const file = join(this.root, 'notices.json'), all = parse(existsSync(file) ? readFileSync(file, 'utf8') : '{}') || {}, out = {};
    for (const k of Object.keys(Phone.ids)) if (num(all[k + ':pushed']) > 0) out[k] = num(all[k + ':pushed']);
    return out;
  }
  /** KnockService.dated: "Day: 2026-12-14" (or "Tag:") as "Day: Mon 14 Dec 2026", in the app's language. */
  static dated(message, w = words('en')) {
    return message.replace(/(?:Day|Tag): (\d{4}-\d{2}-\d{2})/g, (m, d) => { const t = new Date(d + 'T12:00:00Z'); return isNaN(t) ? m : w('n.day', { day: t.toLocaleDateString(w.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/,/g, '') }); });
  }
  // KnockService.requestName(context, kind): the owner's own name for that form ("Book a valet"), else by its kind.
  ownRequestName(kind) {
    try {
      for (const p of JSON.parse(readFileSync(join(this.root, 'last-plan.json'), 'utf8')).pages || [])
        for (const s of p.sections || []) { const r = s.kind === 'callback' && s.rows && s.rows[0]; if (r && r[0] === kind && String(r[1] || '').trim()) return r[1]; }
    } catch { /* no site yet */ }
    return '';
  }
  static requestName(kind, w = words('en')) {
    return w({ 'Work with me': 'req.work', 'Book us': 'req.book', 'Reserve a table': 'req.table', 'Ask about a commission': 'req.commission', 'Send an enquiry': 'req.enquiry', RSVP: 'req.rsvp', 'Join us': 'req.join', Order: 'req.order', 'Ask for a visit': 'req.visit', 'Ask for an appointment': 'req.appointment' }[kind] || 'req.callback');
  }
  guestNotice(m) { const w = this.w, who = str(m.name) || w('n.someone'); this.event('guest', w('n.guest.title', { name: who }), w('n.guest.text', { words: str(m.text).slice(0, 140) }), n => w('n.guest.many', { n }), { who: str(m.name), line: w('n.guest.line', { name: who, words: str(m.text).slice(0, 80) }) }); }
  // KnockService.callback/callbackText: the customer's number or address first, so it can be read off the lock screen.
  callbackNotice(m) {
    const w = this.w, said = Phone.dated(str(m.message), w), c = str(m.contact).trim();
    this.event('callback', w('n.callback.title', { kind: this.ownRequestName(str(m.kind)) || Phone.requestName(str(m.kind), w), name: str(m.name) }), (c ? c.slice(0, 60) + '\n' : '') + said.slice(0, 160), n => w('n.callback.many', { n }), { who: str(m.name), line: str(m.name) + (c ? ' (' + c.slice(0, 40) + ')' : '') + ': ' + said.replace(/\n/g, ' ').slice(0, 90) });
  }
  knockedNotice(m) {
    const w = this.w;
    if (m.kind === 'follow') return this.event('follow', w('n.follow.title', { name: str(m.name) }), w('n.follow.text'), n => w('n.follow.many', { n }), { who: str(m.name) });
    if (m.kind === 'friend') return this.friendNotice(str(m.name));
    if (m.kind === 'like') {
      const post = str(m.post), t = Weekly.pageTitle(this.root, post), what = t && !post.endsWith('/' + t + '.html') ? w('n.like.yourPost', { post: cut(t, 40) }) : w('n.like.onePost');
      return this.event('like', w('n.like.title', { name: str(m.name), what }), w('n.like.text'), n => w('n.like.many', { n }), { who: str(m.name), line: str(m.name) + ': ' + what });
    }
    this.event('knock', w('n.knock.title', { name: str(m.name) }), w('n.knock.text'), n => w('n.knock.many', { n }), { who: str(m.name) });
  }
  friendNotice(name, pushed = false) { const w = this.w; this.event('friend', w('n.friend.title', { name }), w('n.friend.text'), n => w('n.friend.many', { n }), { who: name, pushed }); }
  sentNotice(text) { const w = this.w; this.event('sent', w('n.sent.title'), text, () => w('n.sent.title'), { line: text }); }
  todayNotice(text) { const w = this.w; this.event('today', w('n.today.title'), text, () => w('n.today.title'), { line: text }); }
  weekNotice(text) { const w = this.w; this.event('week', w('n.week.title'), text, () => w('n.week.title'), { line: text }); }
  /** KnockService.brought: the new site is named by its own title, read from its feed. */
  async broughtNotice(id, short, first, pushed = false) {
    const who = ((await Following.title(this.root, id, Math.floor(Date.now() / 1000), (u, c) => this.getUrl(u, c))) || short).slice(0, 40);
    const w = this.w;
    this.event('brought', w('n.brought.title', { name: who || w('n.aFriend') }), w('n.brought.text'), n => w('n.brought.many', { n }), { who, pushed });
  }
  /** KnockService.onMessageReceived: a push from the directory while the site is away. */
  push(data) {
    const name = str(data.name).slice(0, 40).replace(/[\r\n]/g, ''), w = this.w;
    if (data.type === 'knock') {
      if (!name) this.event('knock', w('n.knockAway.title'), w('n.knockAway.text'), n => w('n.knock.many', { n }), { knock: true, always: true });
      else if (data.kind === 'follow') this.event('follow', w('n.follow.title', { name }), w('n.follow.textPush'), n => w('n.follow.many', { n }), { who: name, pushed: true });
      else if (data.kind === 'friend') this.friendNotice(name, true);
      else if (data.kind === 'like') this.event('like', w('n.like.titlePush', { name }), w('n.like.textPush'), n => w('n.like.many', { n }), { who: name, pushed: true });
      else this.event('knock', w('n.knock.title', { name }), w('n.knock.textPush'), n => w('n.knock.many', { n }), { knock: true, who: name, pushed: true });
    } else if (data.type === 'guest') this.event('guest', w('n.guest.title', { name: name || w('n.someone') }), w('n.guest.textPush'), n => w('n.guest.many', { n }), { who: name, pushed: true });
    else if (data.type === 'callback') this.event('callback', w('n.callback.titlePush', { kind: this.ownRequestName(str(data.kind)) || Phone.requestName(str(data.kind), w) }), w(existsSync(join(this.root, 'taken-down')) ? 'n.callback.textOffline' : 'n.callback.textPush'), n => w('n.callback.many', { n }), { pushed: true });
    else if (data.type === 'brought') return this.broughtNotice(str(data.site), '', data.n === '1', true);
  }
  async siteTitles(ids) {
    const now = Math.floor(Date.now() / 1000), titles = {};
    for (const id of (Array.isArray(ids) ? ids : []).slice(0, 10).filter(x => /^[0-9a-f]{64}$/.test(x))) titles[id] = await Following.title(this.root, id, now, (u, c) => this.getUrl(u, c));
    return { titles };
  }
  postedNotice(site, title) { const w = this.w; this.event('post', w('n.post.title', { site }), title, n => w('n.post.many', { n }), { line: (site + ': ' + title).slice(0, 100) }); }
  visitNotice(title) { const w = this.w, page = title || w('n.yourSite'); this.event('visit', w('n.visit.title', { page }), w('n.visit.text'), () => w('n.visit.many'), { line: w('n.visit.line', { page }) }); }
  async tapNotification(index) {
    const n = this.notifications[index];
    if (!n) throw new Error('No such notification');
    if (!n.ongoing) this.notifications.splice(index, 1);
    this.log('notification-tap', n.title);
    const intent = { knock: !!n.knock, ...(n.open ? { open: n.open } : {}) };
    if (this.alive) await this.onNewIntent(intent); else await this.openApp(intent);
    this.foreground = true;
  }
  requestPermission(kind, why) {
    this.log('permission', `system dialog: ${kind} (${why}) -> ${this.autoAllow ? 'allowed' : 'denied'}`);
    if (kind === 'notifications') this.perm.notifications = this.autoAllow; else this.perm.battery = this.autoAllow;
    // Android keeps a granted permission across restarts of the app and of the phone.
    this.setPrefs({ sim_perm: this.perm });
  }

  // ---- native plumbing --------------------------------------------------------------------------
  async evalJs(script) {
    const page = this.page;
    if (!page || page.isClosed()) return;
    try { await page.evaluate(script); } catch {}
  }
  resolveJs(id, payload) {
    const call = this.requestMethods.get(id) || { method: '?', params: '' };
    this.requestMethods.delete(id);
    this.log(['status', 'takePost'].includes(call.method) ? 'poll' : 'native', `${call.method} ${call.params} => ${clip(payload, 300)}`);
    return this.evalJs(`window.PocketNative&&PocketNative.__resolve(${JSON.stringify(id)},${JSON.stringify(JSON.stringify(payload))})`);
  }
  toastJs(message, error = false) { this.log('native-note', (error ? '[error] ' : '') + message); this.evalJs(`window.__pocket&&__pocket.note&&__pocket.note(${JSON.stringify(message)},${error})`); }
  markEngineOffline() { this.evalJs("var n=document.getElementById('engine-name');if(n)n.textContent='On this phone';"); }
  reportGeneration(id, phase, message, preview, slug) {
    const payload = { id, phase, message };
    if (preview) payload.preview = preview;
    if (slug) payload.pageSlug = slug;
    this.evalJs(`window.__pocket&&__pocket.onProgress&&__pocket.onProgress(${JSON.stringify(JSON.stringify(payload))})`);
  }
  setBusy(b) { this.editBusy = b; }
  updateHistoryControls(r) { this.historyCanUndo = !!r.can_undo; this.historyCanRedo = !!r.can_redo; }
  async nativeJson(action, input = '{}') { return this.engine.json(this.root, action, input); }
  /** invoke(): refuses edits while a change runs, else a native call. */
  async invoke(action, input) {
    if (this.editBusy && ['inline', 'structure', 'patch', 'generate'].includes(action)) return { error: this.w('m.aWebsiteChangeIs') };
    return this.nativeJson(action, input);
  }
  async reloadPlan() {
    const r = await this.invoke('plan', '{}');
    if (r.ok) { this.plan = r.plan || null; this.updateHistoryControls(r); this.pushPlanToShell(); }
  }
  pushPlanToShell() {
    const payload = { published: false, can_undo: this.historyCanUndo, can_redo: this.historyCanRedo };
    if (this.plan) payload.draft = this.plan;
    this.evalJs(`window.__pocket&&__pocket.onPlan&&__pocket.onPlan(${JSON.stringify(JSON.stringify(payload))})`);
  }
  siteIndexBytes() { try { return statSync(join(this.root, 'site/index.html')).size; } catch { return 0; } }
  lookup(p, field) {
    if (field === 'site:title') return str(p.title);
    if (field === 'site:tagline') return str(p.tagline);
    const parts = field.split(':');
    for (const page of p.pages || []) {
      if (page.slug !== parts[0]) continue;
      if (parts.length === 2) return str(page[parts[1]]);
      if (parts.length === 4 && parts[1] === 'section') { const sec = (page.sections || [])[parseInt(parts[2], 10)]; return sec ? str(sec[parts[3]]) : null; }
    }
    return null;
  }

  // ---- the Activity's local HTTP server (serve() / send() / serveShell()) -----------------------
  serve(req, res) {
    if (req.method !== 'GET') return req.destroy();
    const url = req.url.split('?')[0];
    if (url.startsWith('/app/')) return this.serveShell(res, url.slice(5));
    const rel = url === '/' ? 'index.html' : url.endsWith('/') ? url.slice(1) + 'index.html' : url.slice(1);
    if (!/^[a-zA-Z0-9_./-]{1,120}$/.test(rel) || rel.split('/').some(x => x === '..' || x.startsWith('.'))) return req.destroy();
    const base = resolve(this.root, 'site'), file = resolve(base, rel);
    if (!file.startsWith(base + sep)) return req.destroy();
    if (!existsSync(file) || !statSync(file).isFile() || statSync(file).size > 100_000_000) { res.writeHead(404, { 'content-length': 9, connection: 'close' }); return res.end('Not found'); }
    const ext = rel.split('.').pop();
    const mime = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mp4: 'video/mp4', jpg: 'image/jpeg', xml: 'application/rss+xml; charset=utf-8', json: 'application/json; charset=utf-8' }[ext] || 'application/octet-stream';
    const size = statSync(file).size;
    let from = 0, to = size - 1, partial = false;
    const m = /^bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (!rel.endsWith('.html') && m && size > 0) {
      const a = Number(m[1]), b = m[2] === '' ? size - 1 : Number(m[2]);
      if (a < size && b >= a) { from = a; to = Math.min(b, size - 1); partial = true; }
    }
    const headers = { 'content-type': mime, 'cache-control': 'no-store', connection: 'close', 'x-content-type-options': 'nosniff', 'content-security-policy': SITE_CSP };
    if (!rel.endsWith('.html')) headers['accept-ranges'] = 'bytes';
    if (partial) headers['content-range'] = `bytes ${from}-${to}/${size}`;
    const buf = Buffer.alloc(Math.max(0, to - from + 1));
    const fd = openSync(file, 'r'); readSync(fd, buf, 0, buf.length, from); closeSync(fd);
    headers['content-length'] = buf.length;
    res.writeHead(partial ? 206 : 200, headers); res.end(buf);
  }
  serveShell(res, rel) {
    if (!rel || rel.includes('..') || rel.startsWith('/') || rel.includes('\\')) return res.destroy();
    const file = join(uiDir, rel);
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404, { 'content-length': 9, connection: 'close' }); return res.end('Not found'); }
    const mime = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2' }[rel.split('.').pop()] || 'application/octet-stream';
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': mime, 'content-length': body.length, 'cache-control': 'no-store', connection: 'close', 'x-content-type-options': 'nosniff', 'content-security-policy': SHELL_CSP });
    res.end(body);
  }

  // ---- relay access (what Kotlin does against https://pocketweb.party) --------------------------
  relayUrl(scheme = 'http', host = this.home()) { return scheme + '://127.0.0.1:' + this.sim.relayPort(host); }
  home() { return Hosts.here(this.root); }
  async relayFetch(path, { method = 'GET', headers = {}, body = null, host = this.home() } = {}) {
    return relayRequest(this.sim.relayPort(host), { host, method, path, headers, body: body && Buffer.from(body) });
  }
  /** HostMove.post: [status or 0, answer]. */
  postUrl = async (url, body) => {
    try {
      const u = new URL(url), res = await this.relayFetch(u.pathname, { host: u.hostname, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return [res.status, parse(res.body.toString()) || {}];
    } catch { return [0, {}]; }
  };
  signedMove = async (id, note) => !!(await this.nativeJson('move-verify', { id, note })).ok;
  async postSigned(path, body, failed, host = this.home()) {
    try {
      const res = await this.relayFetch(path, { host, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (res.status === 200 || res.status === 201) return { ...(parse(res.body.toString()) || {}), ok: true };
      return { error: (parse(res.body.toString()) || {}).error || failed };
    } catch { return { error: failed }; }
  }
  /** Following.get: https only, public hosts only, no redirects, size cap. [status, body] or null. */
  async getUrl(url, cap) {
    if (!url.startsWith('https://') || !Hosts.ok(url.slice(8).split('/')[0])) return null;
    try {
      const u = new URL(url);
      const res = await this.relayFetch(u.pathname + u.search, { host: u.hostname, headers: { 'user-agent': 'PocketWeb' } });
      if (res.status !== 200) return [res.status, Buffer.alloc(0)];
      if (res.body.length > cap) return null;
      return [200, res.body];
    } catch { return null; }
  }
  thumbJpeg = async raw => {
    const size = await this.imaging.size(raw);
    if (!size) return null;
    return this.imaging.jpeg(raw, { maxEdge: 480, quality: 0.7 });
  };
  async publicAddress() {
    const key = str((await this.nativeJson('identity')).public_key);
    if (key.length !== 64) return null;
    return Hosts.base(this.home(), createHash('sha256').update(Buffer.from(key, 'hex')).digest('hex'));
  }
  nameUrl() { const n = this.pref('site_name', ''); return n ? `https://${n}.${this.home()}/` : null; }
  shownUrl() { const m = Hosts.mine(this.root); return m.domain && m.domain_live ? `https://${m.domain}/` : this.nameUrl(); }
  async ownId() { return ((await this.publicAddress()) || '').split('/s/')[1]?.replace(/\/$/, '') || ''; }
  rememberName(name) { this.setPrefs({ site_name: name }); Hosts.change(this.root, all => { all.name = name; }); }
  elsewhere(site) { const h = Hosts.of(this.root, site); return h === this.home() ? null : { error: this.w('m.host.elsewhere', { host: h }) }; }
  async hostView() {
    const m = Hosts.mine(this.root);
    return { host: this.home(), names: m.names !== false, name: this.pref('site_name', ''), id: await this.ownId(), domain: str(m.domain), domain_taken: !!m.domain_taken, domain_live: !!m.domain_live, waiting: Hosts.list(m, 'pending') };
  }
  async hostAsk(raw) {
    const host = Hosts.typed(raw), said = host && await Hosts.ask(host, await this.ownId(), (u, c) => this.getUrl(u, c));
    if (!said || said.host !== host) return host === Hosts.PARTY ? { ok: true, host, names: true } : { error: this.w('m.host.none') };
    if (host === this.home()) Hosts.change(this.root, all => Object.assign(all, { names: said.names !== false, push: !!said.push }));
    return { ...said, ok: true };
  }
  /** MainActivity.domainSet */
  async domainSet(raw) {
    const root = this.root, here = this.home(), domain = Hosts.typed(raw), m = Hosts.mine(root);
    if (!domain && str(raw).trim()) return { error: this.w('m.domain.none') };
    const note = await this.nativeJson('domain-sign', { host: here, domain });
    if (note.error) return { error: this.w('m.domain.none') };
    const answer = async why => ({ ok: true, view: await this.hostView(), public_address: this.shownUrl() || await this.publicAddress(), why: why ? this.w(why, { host: here }) : '' });
    if (!domain) {
      if (m.domain_taken && ![200, 404].includes((await this.postUrl(`https://${here}/v1/domain`, note))[0])) return { error: this.w('m.domain.later') };
      Hosts.change(root, all => { delete all.domain; all.domain_taken = all.domain_live = false; });
      return answer('');
    }
    if (m.domain !== domain) Hosts.change(root, all => Object.assign(all, { domain, domain_taken: false, domain_live: false }));
    const code = (await this.postUrl(`https://${here}/v1/domain`, note))[0];
    Hosts.change(root, all => { all.domain_taken = code === 200; });
    const live = code === 200 && await Hosts.domainLive(root, await this.ownId(), (u, c) => this.getUrl(u, c));
    return answer(live ? '' : { 200: 'm.domain.notPointing', 409: 'm.domain.noRecord', 404: 'm.domain.notHere', 403: 'm.domain.publishFirst', 429: 'm.domain.tooMany' }[code] || 'm.domain.later');
  }
  /** MainActivity.hostMove */
  async hostMove(raw) {
    const to = Hosts.typed(raw), id = await this.ownId(), root = this.root;
    if (!id || !to || to === this.home()) return { error: this.w('m.host.none') };
    const saved = this.readResume(), serving = this.servable() && !!(saved && saved.record) && !!this.readHostStatus().hosting;
    if (!serving && this.pref('visibility', 'public') !== 'link' && existsSync(join(root, 'sequence'))) return { error: this.w('m.host.onlineFirst') };
    const had = this.pref('site_name', '');
    const done = await Hosts.move({
      root, id, get: (u, c) => this.getUrl(u, c), post: this.postUrl, sign: (a, x) => this.nativeJson(a, x),
      arrive: async direct => {
        const record = await this.nativeJson('advertise', { direct, onion: '' });
        if (!record.ok || record.error) return false;
        await this.startService({ move: 'arrive', record: JSON.stringify(record) });
        for (const until = Date.now() + 25_000; Date.now() < until; await new Promise(r => setTimeout(r, 200))) try { if (JSON.parse(readFileSync(join(root, Hosts.ARRIVING), 'utf8')).registry === 'connected') return true; } catch {}
        return false;
      },
      leave: () => this.startService({ move: 'leave' }),
    }, to, had, serving);
    if (done.why) return { error: this.w(done.why, { host: to }) };
    this.rememberName(done.name);
    const listed = existsSync(join(root, 'listing.json'));
    rmSync(join(root, 'listing.json'), { force: true });
    if (serving) await this.startHost(root, str(saved.token) || null, await this.publicRecord());
    return { ok: true, view: await this.hostView(), public_address: this.shownUrl() || await this.publicAddress(), told: done.told, name_lost: serving && had !== done.name ? had : '', listed };
  }

  // ---- hosting ----------------------------------------------------------------------------------
  resumeFile() { return join(this.root, 'host-resume.json'); }
  readResume() { try { return JSON.parse(readFileSync(this.resumeFile(), 'utf8')); } catch { return null; } }
  rememberHosting(token, record) {
    const saved = { root: this.root };
    if (token) saved.token = token;
    if (record) saved.record = record;
    try { writeFileSync(this.resumeFile(), JSON.stringify(saved)); } catch {}
  }
  forgetHosting() { try { rmSync(this.resumeFile(), { force: true }); } catch {} }
  startHost(rootPath, token, record) {
    this.rememberHosting(token, record);
    return this.startService({ root: rootPath, ...(token ? { token } : {}), ...(record ? { record } : {}) });
  }
  /** MainActivity.siteChanged: the hosting service sends the site's new version to the directory. */
  siteChanged() { this.startService({ away: true }); }
  startService(intent) { return new Promise(ok => setImmediate(() => this.host.onStartCommand(intent).then(ok, ok))); }
  async stopHostService() { await this.host.onDestroy(); }
  async stopHosting() { this.forgetHosting(); await this.stopHostService(); }
  async resumeHostingIfNeeded() {
    const saved = this.readResume();
    if (saved) { await this.signedNow(); await this.startHost(str(saved.root) || this.root, str(saved.token) || null, str(saved.record) || null); return; }
    if (this.resumeStarted || !this.keepAwake || !this.servable()) return;
    if (this.pref('visibility', 'public') === 'link') return;
    this.resumeStarted = true;
    await this.signedNow();
    const record = await this.publicRecord();
    if (this.alive) await this.startHost(this.root, null, record);
  }
  readHostStatus() {
    const file = join(this.root, 'host-status.json');
    if (existsSync(file)) return parse(readFileSync(file, 'utf8')) || {};
    return { hosting: false, url: '', visitors: 0, bytes_served: 0, uptime_secs: 0 };
  }
  async publicRecord() {
    const direct = await this.publicAddress();
    if (!direct) return null;
    const ad = await this.nativeJson('advertise', { direct, onion: '' });
    return ad.ok && !ad.error ? JSON.stringify(ad) : null;
  }
  async beginHosting(token, record) {
    this.rememberHosting(token, record);
    rmSync(join(this.root, 'host-status.json'), { force: true });
    this.startService({ root: this.root, ...(token ? { token } : {}), ...(record ? { record } : {}) });
    const file = join(this.root, 'host-status.json');
    const deadline = Date.now() + 12_000;
    let last = '';
    while (Date.now() < deadline) {
      if (existsSync(file)) {
        const json = parse(readFileSync(file, 'utf8'));
        if (json && json.hosting && str(json.url).trim()) return json.url;
        if (json && 'error' in json) last = json.error;
      }
      await sleep(200);
    }
    throw new Error(last.trim() ? last : 'Hosting did not start');
  }
  askToStayOnline() {
    if (!this.keepAwake || this.perm.battery) return;
    this.requestPermission('battery', 'ignore battery optimisations, so the phone stays reachable while idle');
  }

  // ---- the bridge: ShellBridge.post -------------------------------------------------------------
  async post(raw) {
    const msg = parse(raw);
    if (!msg) return;
    const id = str(msg.id), method = str(msg.method), params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    if (!id) return;
    this.requestMethods.set(id, { method, params: clip(params, 240) });
    if (this.editBusy && BUSY.has(method)) return this.resolveJs(id, { error: this.w('m.aWebsiteChangeIs') });
    try { await this.dispatch(id, method, params); }
    catch (e) { this.resolveJs(id, { error: e.message || 'Unknown error' }); }
  }

  async dispatch(id, method, params) {
    const ok = (extra = {}) => ({ ok: true, ...extra });
    const root = this.root;
    switch (method) {
      case 'build': case 'update':
        return generate(this, id, str(params.prompt), method === 'build', !!params.replaceExisting, str(params.pageSlug), str(params.rewriteField), 'selectedSection' in params ? num(params.selectedSection) : -1, { preset: params.preset || null, template: params.template || null });
      case 'cancel': {
        const target = str(params.requestId);
        const active = !!target && target === this.activeGenerationId;
        if (active) this.cancelRequested = true;
        return this.resolveJs(id, ok({ active }));
      }
      case 'interviewQuestion': {
        // ContentWriter.question("", fallback): with no model the fallback question is what comes back.
        const fallback = str(params.next).slice(0, 220);
        return this.resolveJs(id, { question: fallback });
      }
      case 'createContent': {
        const draft = params.draft;
        if (!draft) return this.resolveJs(id, { error: 'Missing content draft.' });
        return generate(this, id, 'Create ' + str(draft.title), false, false, str(params.pageSlug), '', -1, { interview: draft, polish: 'polish' in params ? !!params.polish : true, brief: params.brief || null, sourcePage: str(params.sourcePage), sourcePhotos: params.sourcePhotos || null });
      }
      case 'save': {
        const body = params.plan;
        if (!body) return this.resolveJs(id, { error: 'Missing site' });
        const saved = await this.nativeJson('save', body);
        const fresh = saved.error ? null : await this.nativeJson('plan');
        if (saved.error) return this.resolveJs(id, saved);
        if (fresh) this.updateHistoryControls(fresh);
        this.plan = (fresh && fresh.plan) || body;
        return this.resolveJs(id, ok({ plan: this.plan, can_undo: !!(fresh && fresh.can_undo), can_redo: !!(fresh && fresh.can_redo), bytes: this.siteIndexBytes() }));
      }
      case 'status': return this.resolveJs(id, await this.statusPayload());
      // MainActivity "publish": `restore` serves the copy kept when the site was taken off; edits since stay unpublished.
      case 'publish': {
        const restore = !!params.restore && existsSync(join(root, 'taken-down')) && existsSync(join(root, 'live/manifest.json')) && !existsSync(join(root, 'live/.from'));
        rmSync(join(root, 'taken-down'), { force: true }); return this.publishForShell(id, params, restore);
      }
      case 'served': { const r = await this.nativeJson('served'); delete r.plan; return this.resolveJs(id, r); }
      case 'hostAsk': return this.resolveJs(id, { ...(await this.hostAsk(str(params.host) || this.home())), view: await this.hostView() });
      case 'domainSet': return this.resolveJs(id, await this.domainSet(str(params.domain)));
      case 'hostMove': return this.resolveJs(id, await this.hostMove(str(params.host)));
      case 'claimName': return this.resolveJs(id, await this.claimName(str(params.name)));
      case 'guestSign': return this.resolveJs(id, await this.signNote('guest', params));
      case 'knockSign': return this.resolveJs(id, await this.signNote('knock', params));
      case 'friendsAdd': return this.finishGuestbook(id, await this.friendsAdd(str(params.title), str(params.link), str(params.id)));
      case 'broughtSign': return this.resolveJs(id, await this.broughtSign(str(params.by)));
      case 'report': return this.resolveJs(id, await this.postSigned('/v1/report', { site: str(params.site) || (/[0-9a-f]{64}/.exec((await this.publicAddress()) || '') || [''])[0], reason: str(params.reason), note: cut(str(params.note), 500) }, this.w('m.theReportCouldNot')));
      case 'block': { const site = str(params.site); Blocked.add(root, site, str(params.name)); Following.unfollow(root, site); Followers.remove(root, site); GuestInbox.removeFrom(root, site); KnockInbox.removeFrom(root, site); return this.resolveJs(id, this.blockLists()); }
      case 'unblock': Blocked.remove(root, str(params.site)); return this.resolveJs(id, this.blockLists());
      case 'following': return this.resolveJs(id, Following.view(root));
      case 'siteTitles': return this.resolveJs(id, await this.siteTitles(params.ids));
      case 'followingRefresh': return this.resolveJs(id, await Following.check(root, Math.floor(Date.now() / 1000), (u, c) => this.getUrl(u, c), this.thumbJpeg, params.asked ? Following.ASKED : Following.EVERY, this.signedMove));
      case 'noticesSeen': this.noticesSeen((Array.isArray(params.kinds) ? params.kinds : []).map(str)); return this.resolveJs(id, ok());
      case 'followingAdd': return this.resolveJs(id, await this.followAdd(str(params.address)));
      case 'followingRemove': return this.resolveJs(id, Following.unfollow(root, str(params.id)));
      case 'callbackDelete': CallbackInbox.remove(root, str(params.id)); return this.resolveJs(id, ok({ callbacks: CallbackInbox.list(root) }));
      // MainActivity callbackRestore: a request put under Done by mistake goes back to the waiting ones, with a new id.
      case 'callbackRestore': { const done = CallbackInbox.add(root, params || {}), all = CallbackInbox.list(root); return this.resolveJs(id, { ok: done, callbacks: all, ...(done && all.length ? { id: all[all.length - 1].id } : {}) }); }
      case 'knockDismiss': KnockInbox.remove(root, str(params.id)); return this.resolveJs(id, ok({ knocks: KnockInbox.list(root) }));
      case 'awaySet': return this.resolveJs(id, await this.awaySet(params));
      case 'listingSet': return this.resolveJs(id, await this.listingSet(params));
      case 'nameFree': return this.resolveJs(id, await this.nameFree(str(params.name)));
      case 'identity': return this.resolveJs(id, await this.nativeJson('identity'));
      case 'dictate': {
        // RecognizerIntent: the simulator has no microphone; text queued with `say` is what "was heard".
        this.log('system', 'speech recognizer started');
        const text = this.dictation.shift();
        if (text === undefined) return this.resolveJs(id, { error: this.w('m.dictationUnavailable') });
        return this.resolveJs(id, ok({ text }));
      }
      // MainActivity "language": the app's language from its menu, kept for notifications while the app is closed.
      case 'language': this.setPrefs({ lang: pick(params.lang) || undefined }); return this.resolveJs(id, ok({ lang: this.w.lang }));
      case 'copy': this.clipboard = str(params.text); this.log('clipboard', 'copied', clip(this.clipboard, 200)); return this.resolveJs(id, ok());
      case 'share': this.sim.recordShare(this.name, { text: str(params.text) }); return this.resolveJs(id, ok());
      case 'shareImage': {
        try {
          const png = Buffer.from(str(params.png), 'base64');
          writeFileSync(join(this.cacheDir, 'poster.png'), png);
          const kept = join(this.sim.dir, 'shared', `${this.name}-poster-${Date.now()}.png`);
          mkdirSync(join(this.sim.dir, 'shared'), { recursive: true }); writeFileSync(kept, png);
          this.sim.recordShare(this.name, { image: kept, text: str(params.text), bytes: png.length });
        } catch {}
        return this.resolveJs(id, ok());
      }
      case 'open': {
        const url = str(params.url);
        this.sim.recordOpen(this.name, url);
        return this.resolveJs(id, ok());
      }
      case 'setKeepAwake': {
        this.setPrefs({ keep_awake: params.on !== false });
        return this.resolveJs(id, ok({ keep_awake: this.keepAwake, background: this.keepAwake, message: this.keepAwake ? this.w('m.thisPhoneStaysAwake') : this.w('m.hostingPausesWhenThe') }));
      }
      case 'theme': {
        const patched = await this.nativeJson('patch', { schema: 'pocketweb.patch.v1', theme: str(params.theme) || 'warm' });
        const fresh = patched.error ? patched : await this.nativeJson('plan');
        if (fresh.error && !fresh.plan) return this.resolveJs(id, fresh);
        this.plan = fresh.plan || this.plan;
        return this.resolveJs(id, ok({ plan: this.plan || {} }));
      }
      case 'undo': case 'redo': {
        const step = await this.nativeJson(method);
        const fresh = await this.nativeJson('plan');
        this.plan = fresh.plan || null;
        const out = step.error ? step : { ok: true };
        if (this.plan) out.plan = this.plan;
        out.can_undo = !!fresh.can_undo; out.can_redo = !!fresh.can_redo;
        this.updateHistoryControls(fresh);
        return this.resolveJs(id, out);
      }
      case 'clear': {
        const cleared = await this.nativeJson('clear');
        if (!cleared.error) { this.plan = null; this.updateHistoryControls({}); rmSync(join(root, 'views.json'), { force: true }); }
        return this.resolveJs(id, cleared.error ? cleared : { ...cleared, ok: true });
      }
      case 'bringBack': {
        const back = await this.nativeJson('bring_back', { id: str(params.id) });
        if (back.error) return this.resolveJs(id, back);
        const fresh = await this.nativeJson('plan');
        this.plan = fresh.plan || null; this.updateHistoryControls(fresh);
        return this.resolveJs(id, { ...back, ok: true, plan: this.plan || {}, can_undo: !!fresh.can_undo, can_redo: !!fresh.can_redo });
      }
      case 'settings': this.log('system', 'Settings dialog (AI provider, keys, open model, backup and recovery) shown'); return this.resolveJs(id, ok());
      case 'recovery': {
        // The native dialogs of MainActivity: the recovery words are shown for real, the file pickers are logged.
        const action = str(params.action);
        // MainActivity.showRecoveryPhrase: only "I have written them down" counts; the simulator taps it (it logs that it did).
        if (action === 'words') { this.log('system', 'dialog: Recovery phrase: ' + str((await this.nativeJson('identity-words')).words) + ' -> "I have written them down" (simulator taps it)'); this.setPrefs({ backup_words: Math.floor(Date.now() / 1000) }); }
        // The document picker is not there: the backup file counts as saved (MainActivity.saveBackup).
        else if (action === 'save') { this.log('system', 'dialog: save a backup file (document picker), saved'); this.setPrefs({ backup_file: Math.floor(Date.now() / 1000) }); this.toastJs('Backup saved as “pocketweb-backup.zip” in the folder you chose. Copy it off this phone too (a computer, a USB stick or your email): it goes with the phone otherwise. Keep it private: it holds the key to your address.'); }
        else this.log('system', 'dialog: ' + ({ save: 'save a backup file (document picker)', 'restore-words': this.w('m.restoreFromRecoveryPhrase'), 'restore-file': 'Restore from a backup file (document picker)' }[action] || 'unknown recovery action'));
        return this.resolveJs(id, ok());
      }
      case 'unpublish': {
        writeFileSync(join(root, 'taken-down'), '');
        await this.stopHosting();
        if (str(this.listingNow().category)) await this.listingSet({ category: '', country: '', town: '', line: '' });
        rmSync(join(root, 'host-status.json'), { force: true });
        rmSync(join(root, 'site/manifest.json'), { force: true });
        // The site's own served copy is kept for Put my site back online; an earlier site's goes.
        if (existsSync(join(root, 'live/.from'))) rmSync(join(root, 'live'), { recursive: true, force: true });
        return this.resolveJs(id, ok());
      }
      case 'addMedia': {
        const kind = str(params.kind);
        const gallery = kind === 'gallery' || !!params.multiple;
        if (/^[a-z0-9-]+:section:[0-9]+:(image|video|images)$|^site:cover$/.test(str(params.field))) { if (this.picker || this.importing) this.mediaMessage(this.w('v.aMediaImportIs')); else this.pickMedia(str(params.field), kind === 'video', str(params.field).endsWith(':images')); }
        else this.requestMedia(kind === 'video', gallery, str(params.slug), kind, 'insertAt' in params && num(params.insertAt) >= 0 ? num(params.insertAt) : null);
        return this.resolveJs(id, ok({ message: kind === 'video' ? this.w('m.chooseAVideoOn') : gallery ? this.w('m.chooseOneOrMore') : this.w('m.chooseAPhotoOn') }));
      }
      case 'pickPost': this.requestPost(); return this.resolveJs(id, ok());
      case 'takePost': {
        const out = { images: this.postPhotos.filter(p => p.endsWith('.jpg')), video: this.postPhotos.find(p => p.endsWith('.mp4')) || '', sign: this.signSite, knock: this.knockSite, follow: this.followSite, open: this.openItem };
        this.postPhotos = []; this.signSite = ''; this.knockSite = ''; this.followSite = ''; this.openItem = '';
        return this.resolveJs(id, out);
      }
      case 'dropPost': {
        for (const name of params.images || []) if (/^media\/[0-9a-f]{32}\.jpg$/.test(str(name))) rmSync(join(root, 'site', name), { force: true });
        if (/^media\/[0-9a-f]{32}\.mp4$/.test(str(params.video))) rmSync(join(root, 'site', params.video), { force: true });
        return this.resolveJs(id, ok());
      }
      case 'post': {
        const result = await this.nativeJson('post', params);
        if (result.online) this.siteChanged();
        const fresh = result.error ? result : await this.nativeJson('plan');
        if (fresh.error && !fresh.plan) return this.resolveJs(id, fresh);
        this.plan = fresh.plan || this.plan;
        this.updateHistoryControls(fresh);
        return this.resolveJs(id, ok({ plan: this.plan || {}, slug: str(result.slug), online: !!result.online, new_page: str(result.new_page), can_undo: !!fresh.can_undo, can_redo: !!fresh.can_redo }));
      }
      case 'guestbookSet': return this.finishGuestbook(id, await this.nativeJson('guestbook', { on: !!params.on }));
      case 'guestbookApprove': {
        const note = GuestInbox.find(root, str(params.id));
        if (!note) return this.resolveJs(id, { error: this.w('m.thatNoteIsGone') });
        const own = ((await this.publicAddress()) || '').split('/s/')[1]?.replace(/\/+$/, '') || '';
        const result = await this.nativeJson('guestbook-add', { public_key: note.public_key, host: note.host || Hosts.PARTY, site: own, issued: note.issued, name: note.name, text: note.text, signature: note.signature, link: note.link, at: note.at });
        if (!result.error) GuestInbox.remove(root, note.id);
        return this.finishGuestbook(id, result);
      }
      case 'guestbookDelete': GuestInbox.remove(root, str(params.id)); return this.resolveJs(id, ok({ guests: GuestInbox.list(root) }));
      case 'structure': {
        const result = await this.nativeJson('structure', params);
        const fresh = result.error ? result : await this.nativeJson('plan');
        if (fresh.error && !fresh.plan) return this.resolveJs(id, fresh);
        this.plan = fresh.plan || this.plan;
        this.updateHistoryControls(fresh);
        this.resolveJs(id, ok({ plan: this.plan || {}, can_undo: !!fresh.can_undo, can_redo: !!fresh.can_redo }));
        return this.pushPlanToShell();
      }
      case 'engine': return this.resolveJs(id, { nano: false, engine: this.lastEngine });
      case 'models': {
        const fake = !!this.sim.options.fakeModel;
        return this.resolveJs(id, { ready: fake, nano: fake ? 'ready' : 'none', open: 'none', openPercent: 0 });
      }
      default: return this.resolveJs(id, { error: 'Unknown action' });
    }
  }

  async finishGuestbook(id, result) {
    if (result.online) this.siteChanged();
    const fresh = result.error ? result : await this.nativeJson('plan');
    if (fresh.error && !fresh.plan) return this.resolveJs(id, fresh);
    this.plan = fresh.plan || this.plan;
    this.updateHistoryControls(fresh);
    return this.resolveJs(id, { ok: true, plan: this.plan || {}, guests: GuestInbox.list(this.root), can_undo: !!fresh.can_undo, can_redo: !!fresh.can_redo, ...(result.online ? { online: true } : {}), ...(result.told ? { told: true } : {}) });
  }

  async statusPayload() {
    const root = this.root;
    const fresh = await this.nativeJson('plan');
    if (!fresh.ok) return { error: fresh.error || this.w('m.couldNotReadSaved') };
    const host = this.readHostStatus();
    const out = { can_undo: !!fresh.can_undo, can_redo: !!fresh.can_redo };
    if (fresh.plan) { out.draft = fresh.plan; out.bytes = this.siteIndexBytes(); }
    out.published = !!host.hosting;
    out.url = str(host.url);
    const named = this.shownUrl();
    out.host = await this.hostView();
    out.names = out.host.names;
    const pub = str(host.public_url);
    out.public_url = named && pub.includes('/s/') ? named : pub;
    out.public_address = named || (await this.publicAddress()) || '';
    out.visitors = num(host.visitors); out.bytes_served = num(host.bytes_served); out.uptime_secs = num(host.uptime_secs);
    out.hosting = !!host.hosting;
    out.sequence = num((() => { try { return readFileSync(join(root, 'sequence'), 'utf8').trim(); } catch { return 0; } })());
    out.down = existsSync(join(root, 'taken-down'));
    out.changed = !!fresh.changed;
    { const e = await this.nativeJson('earlier'); out.earlier = Array.isArray(e.earlier) ? e.earlier : []; out.earlier_online = !!e.kept_online; }
    out.new_site = existsSync(join(root, 'new-site'));
    try { out.changed_at = Math.floor(statSync(join(root, 'last-plan.json')).mtimeMs / 1000); } catch { out.changed_at = 0; }
    out.backedUp = num(this.pref('backup_words', 0)) > 0 || num(this.pref('backup_file', 0)) > 0;
    out.prefs = { address: this.pref('address', ''), visibility: this.pref('visibility', 'public'), keep_awake: this.keepAwake };
    out.nano = false;
    out.ask_battery = this.keepAwake && !this.perm.battery;
    out.ask_notify = this.sdk >= 33 && !this.perm.notifications;
    try { out.stats = JSON.parse(readFileSync(join(root, 'stats.json'), 'utf8')); } catch {}
    out.guests = GuestInbox.list(root); out.knocks = KnockInbox.list(root); out.blocked = Blocked.list(root); out.views = ViewLog.recent(root); out.callbacks = CallbackInbox.list(root);
    out.listing = (() => { try { return JSON.parse(readFileSync(join(root, 'listing.json'), 'utf8')); } catch { return {}; } })();
    out.away = this.awayStatus();
    out.brought_to = this.pref('brought_to', ''); out.brought_by = this.pref('brought_by', ''); out.brought_to_id = this.pref('brought_to_id', '');
    out.followers = Followers.list(root); out.week = Weekly.view(root); out.announced = this.announced(); out.likes = Likes.counts(root); out.likers = Likes.names(root); out.push = existsSync(join(root, 'push-token')) && readFileSync(join(root, 'push-token'), 'utf8').length > 0;
    out.registry = str(host.registry); out.connected_at = num(host.connected_at);
    out.backup = { words: num(this.pref('backup_words', 0)), file: num(this.pref('backup_file', 0)) };
    return out;
  }

  async publishForShell(id, params, restore = false) {
    if (!this.plan) return this.resolveJs(id, { error: this.w('m.buildAWebsiteBefore') });
    const address = str(params.address).toLowerCase().replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 32);
    const visibility = params.visibility === 'link' ? 'link' : 'public';
    const keepAwake = 'keep_awake' in params ? !!params.keep_awake : this.keepAwake;
    this.setPrefs({ address, visibility, keep_awake: keepAwake });
    this.askToStayOnline();
    if (this.sdk >= 33 && !this.perm.notifications) this.requestPermission('notifications', 'for the hosting notice and for knocks');
    const result = restore ? { ok: true, sequence: Number(readFileSync(join(this.root, 'sequence'), 'utf8').trim()) || 0 } : await this.invoke('publish', '{}');
    if (result.error || !result.ok) return this.resolveJs(id, { error: str(result.error) || this.w('m.couldNotSignThe') });
    try {
      const token = visibility === 'link' ? randomHex(9) : null;
      const record = visibility === 'public' ? await this.publicRecord() : null;
      const url = await this.beginHosting(token, record);
      const snap = this.readHostStatus();
      Object.assign(snap, { ok: true, url, sequence: num(result.sequence), keep_awake: this.keepAwake, hosting: true });
      if (record) snap.public_url = parse(record).direct;
      return this.resolveJs(id, snap);
    } catch (e) { return this.resolveJs(id, { error: e.message || this.w('m.couldNotStartHosting') }); }
  }

  async claimName(wanted) {
    const name = wanted.trim().toLowerCase();
    if (name === this.pref('site_name', '')) return { ok: true, name };
    const claim = await this.nativeJson('claim-name', { name, host: this.home() });
    if (claim.error) return claim;
    try {
      const res = await this.relayFetch('/v1/name', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(claim) });
      if (res.status === 200) { this.rememberName(name); return { ok: true, name }; }
      return { error: this.nameRefusal(name, res.status, str((parse(res.body.toString()) || {}).error)) };
    } catch { return { error: this.w('m.theShortNameCould') }; }
  }
  /** MainActivity.nameRefusal */
  nameRefusal(name, code, said) {
    const w = this.w, keep = ' ' + w('m.name.keep');
    if (code === 409) return w('m.name.taken', { name, host: this.home() }) + keep;
    if (code === 429 && said.includes('names')) return w('m.name.daily') + keep;
    if (code === 429) return w('m.name.tooMany') + keep;
    if (code === 422 && said.includes('not available')) return w('m.name.keptBack', { name, host: this.home() }) + keep;
    if (code === 422) return w('m.name.notShort', { name }) + keep;
    if (code === 403 && said.includes('removed')) return w('m.thisSiteWasRemoved');
    if (code === 403) return w('m.name.notOnline') + keep;
    return w('m.name.later') + keep;
  }

  blockLists() { const r = this.root; return { ok: true, blocked: Blocked.list(r), guests: GuestInbox.list(r), knocks: KnockInbox.list(r), followers: Followers.list(r), following: Following.view(r) }; }
  /** guestSign / knockSign: sign with this site's key and title and hand it to the directory. */
  async signNote(kind, params) {
    const label = kind === 'guest' ? ['m.publishYourOwnSite', 'm.giveYourSiteA', this.w('m.theNoteCouldNot'), '/v1/guest', 'guest-sign'] : ['m.publishYourOwnSite2', 'm.giveYourSiteA2', this.w('m.theKnockCouldNot'), '/v1/knock', 'knock-sign'];
    if (!(await this.signedNow())) return { error: this.w(label[0]) };
    const title = cut(str(this.plan && this.plan.title), 40);
    if (!title) return { error: this.w(label[1]) };
    if (this.elsewhere(str(params.site))) return this.elsewhere(str(params.site));
    const input = { host: this.home(), site: str(params.site), name: title };
    if (kind === 'guest') input.text = str(params.text);
    const signed = await this.nativeJson(label[4], input);
    if (signed.error) return signed;
    // MainActivity.knockSign: the kind is not signed; a heart carries its post's address.
    if (kind === 'knock' && ['follow', 'unfollow', 'friend'].includes(params.kind)) signed.kind = params.kind;
    if (kind === 'knock' && params.kind === 'like') { if (!POST.test(str(params.post))) return { error: this.w('m.thatIsNotA') }; signed.kind = 'like'; signed.post = params.post; }
    const sent = await this.postSigned(label[3], signed, label[2]);
    if (kind === 'guest' && /guestbook is turned off/.test(str(sent.error))) return { error: this.w('m.theirGuestbookIsTurned'), guestbook_off: true };
    return sent;
  }
  async broughtSign(by) {
    if (!(await this.signedNow())) return { error: this.w('m.publishYourOwnSite3') };
    let site = '';
    if (isHex(by, 64)) site = by;
    else try { const res = await this.relayFetch('/v1/name/' + encodeURIComponent(by)); if (res.status === 200) site = str((parse(res.body.toString()) || {}).id); } catch {}
    if (!isHex(site, 64)) return { error: this.w('m.thereIsNoSite') };
    if (this.elsewhere(site)) return this.elsewhere(site);
    const record = await this.nativeJson('brought-sign', { host: this.home(), by: site });
    if (record.error) return record;
    const res = await this.postSigned('/v1/brought', record, this.w('m.itCouldNotBe'));
    if (res.ok) this.setPrefs({ brought_to: str(res.link), brought_to_id: site, brought_by: undefined });
    return res;
  }
  /** MainActivity.friendsAdd */
  async friendsAdd(title, link, friendId = '') {
    const at = [Hosts.linkHost(link), Hosts.of(this.root, friendId), this.home(), Hosts.PARTY].find(h => Hosts.linkAt(h, link));
    if (!at) return { error: this.w('m.thatIsNotThe') };
    const current = (await this.nativeJson('plan')).plan;
    if (!current) return { error: this.w('m.yourSiteCouldNot') };
    // The link carries this site's address (?pw-from=), so the directory counts who goes from here to there.
    const mine = (/[0-9a-f]{64}/.exec((await this.publicAddress()) || '') || [''])[0];
    const name = cut(title.trim(), 40) || link.replace(/^https:\/\//, '').replace(/\/$/, '');
    const next = Friends.add(current, name, link, mine);
    if (!next) return { ok: true, unchanged: true };
    const saved = await this.nativeJson('save', next);
    if (saved.error) return saved;
    // A publish by nature: the served copy gets the Friends block too, and nothing else being edited.
    const served = (await this.nativeJson('served')).plan;
    const also = served && Friends.add(served, name, link, mine);
    saved.online = !!(also && (await this.nativeJson('serve', also)).online);
    // They are told with a knock of kind "friend", only when the Friends block really is online.
    let site = isHex(friendId, 64) ? friendId : (/\/s\/([0-9a-f]{64})\/$/.exec(link) || [])[1] || '';
    const short = link.slice(8).split('.')[0];
    if (!site && short) { const got = await this.getUrl(`https://${at}/v1/name/` + short, 4000); if (got && got[0] === 200) site = str((parse(got[1].toString()) || {}).id); }
    if (saved.online && isHex(site, 64) && await this.signedNow()) saved.told = !!(await this.signNote('knock', { site, kind: 'friend' })).ok;
    return saved;
  }
  async followAdd(address) {
    const parsed = await Hosts.find(this.root, address, (u, c) => this.getUrl(u, c));
    if (!parsed) return { error: this.w('m.typeAShortName') };
    let [host, id, name] = parsed;
    if (!id) {
      if (!name) return { error: this.w('m.typeAShortName') };
      const got = await this.getUrl(`https://${host}/v1/name/` + name, 4000);
      if (!got || got[0] !== 200) return { error: this.w('m.theDirectoryCouldNot') };
      id = str((parse(got[1].toString()) || {}).id);
      if (!isHex(id, 64)) return { error: 'No site has the name “' + name + '”.' };
    }
    if (!Following.view(this.root).sites.some(s => s.id === id)) Hosts.learn(this.root, id, host, 'site');
    return Following.follow(this.root, id, Math.floor(Date.now() / 1000), (u, c) => this.getUrl(u, c), this.thumbJpeg, name);
  }
  listingNow() { try { return JSON.parse(readFileSync(join(this.root, 'listing.json'), 'utf8')); } catch { return {}; } }
  async listingSet(params) {
    const spec = {};
    for (const k of ['category', 'country', 'town', 'line']) spec[k] = str(params[k]);
    const signed = await this.nativeJson('listing-sign', { ...spec, host: this.home() });
    if (signed.error) return signed;
    const sent = await this.postSigned('/v1/listing', signed, this.w('m.theListingCouldNot'));
    if (sent.error) return sent;
    const file = join(this.root, 'listing.json');
    if (!spec.category) rmSync(file, { force: true }); else writeFileSync(file, JSON.stringify(spec));
    return { ok: true, listing: this.listingNow() };
  }
  awayStatus() { try { return JSON.parse(readFileSync(join(this.root, 'away.json'), 'utf8')); } catch { return {}; } }
  async awaySet(params) {
    const clean = (t, n) => take(str(t).replace(/[\p{Cc}\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, ' ').replace(/ +/g, ' ').trim(), n).trim();
    const line = clean(params.line, 160), hours = clean(params.hours, 40), open = !!params.open;
    const file = join(this.root, 'away.json');
    if (!line && !open) rmSync(file, { force: true }); else writeFileSync(file, JSON.stringify({ line, open, hours }));
    this.startService({ away: true });
    return { ok: true, away: this.awayStatus() };
  }
  async nameFree(name) {
    try {
      const res = await this.relayFetch('/v1/name/' + encodeURIComponent(name));
      if (res.status !== 200) return { free: false };
      const row = parse(res.body.toString()) || {};
      const holder = str(row.id);
      return { free: !!row.free || (holder.length === 64 && ((await this.publicAddress()) || '').includes(holder)), kept: !!row.kept, limited: !!row.limited };
    } catch { return { offline: true }; }
  }

  // ---- starter plans (MainActivity.starterPlan / offlinePlan) -----------------------------------
  titleFrom(prompt) {
    let t = prompt.trim();
    t = t.replace(/^(please\s+)?(create|build|make|design|write)\s+(me\s+)?(a|an|the)\s+/i, '').replace(/^a\s+/i, '').replace(/[.!?].*$/, '').trim();
    if (t.length < 2) t = this.w('m.myPocketweb');
    return (t[0].toLowerCase() === t[0] && t[0].toUpperCase() !== t[0] ? t[0].toUpperCase() + t.slice(1) : t).slice(0, 90);
  }
  async starterPlan(prompt, preset, previous) {
    const lastLayout = str(previous && previous.design && previous.design.layout) || this.pref('last_starter_layout', '');
    const lastTheme = str(previous && previous.theme) || this.pref('last_starter_theme', '');
    const options = { ...(preset || {}), prompt, title: this.titleFrom(prompt), seed: Math.floor(Math.random() * 1_000_000_000), previous_layout: lastLayout, previous_theme: lastTheme };
    const starter = await this.nativeJson('starter', options);
    if (!starter.ok) throw new Error(starter.error || this.w('m.couldNotPrepareSite'));
    return starter;
  }
  async offlinePlan(prompt, preset, previous) { return (await this.starterPlan(prompt, preset, previous)).plan; }
  rememberStarter(draft) { this.setPrefs({ last_starter_layout: str(draft.design && draft.design.layout), last_starter_theme: str(draft.theme) }); }

  // ---- media pickers (VisualEditor) -------------------------------------------------------------
  pages() { return ((this.plan && this.plan.pages) || []).map(p => [str(p.slug), str(p.title)]); }
  sections() {
    const out = [];
    for (const page of (this.plan && this.plan.pages) || []) (page.sections || []).forEach((s, j) => out.push({ slug: str(page.slug), index: j, label: str(page.title) + ' · ' + str(s && s.title) }));
    return out;
  }
  mediaMessage(text) { this.toastJs(text, true); }
  requestMedia(video, multiple, slug, kind, insertAt) {
    if (this.picker || this.importing) return this.mediaMessage(this.w('v.aMediaImportIs'));
    if (slug) {
      const page = ((this.plan && this.plan.pages) || []).find(p => p.slug === slug);
      if (!page) return this.mediaMessage(this.w('v.thisPageIsNo'));
      const count = (page.sections || []).length, at = insertAt ?? count;
      if (at < 0 || at > count) return this.mediaMessage(this.w('v.thisInsertionPositionIs'));
      const content = (page.sections || []).filter(s => s && s.kind !== 'collection').length;
      if (content >= 5) return this.mediaMessage(this.w('v.maximumFiveContentSections'));
      return this.pickMedia('', video, multiple || kind === 'gallery', slug, at, JSON.stringify(page));
    }
    if (multiple || kind === 'gallery') {
      const first = this.pages()[0];
      if (!first) return this.mediaMessage(this.w('v.openAPageBefore'));
      return this.requestMedia(video, multiple, first[0], kind, insertAt);
    }
    const options = this.sections();
    if (!options.length) return this.mediaMessage('Add a section to this page before attaching media.');
    this.log('system', 'dialog: add ' + (video ? 'video' : 'photo') + ' to which section? (simulator picks the first)');
    const t = options[0];
    this.pickMedia(`${t.slug}:section:${t.index}:${video ? 'video' : 'image'}`, video);
  }
  requestPost() { this.pickMedia('', false, true, '', null, null, true); }
  pickMedia(field, video, multiple = false, slug = '', insertAt = null, snapshot = null, post = false) {
    if (this.picker || this.importing) return this.mediaMessage(this.w('v.aMediaImportIs'));
    this.picker = { field, video, multiple, slug, insertAt, snapshot, post, gallery: multiple };
    this.log('picker', `document picker opened (${post ? 'photos and one video' : video ? 'video' : 'photos'}${multiple ? ', several allowed' : ''})`);
    if (this.pickerMode === 'auto') setImmediate(() => this.pickFiles(null).catch(e => this.log('error', e.message)));
  }
  fixtureFiles(video) { const d = this.sim.fixturesDir; return readdirSync(d).filter(n => (video ? /\.mp4$/i : /\.(jpe?g|png)$/i).test(n)).sort().map(n => join(d, n)); }
  /** Completes the open picker with files (paths or fixture names); null picks the next fixtures. */
  async pickFiles(files) {
    const p = this.picker;
    if (!p) throw new Error('No picker is open on ' + this.name);
    this.picker = null;
    let uris = files && files.length ? files.map(f => (existsSync(f) ? resolve(f) : join(this.sim.fixturesDir, f))) : null;
    if (!uris) {
      const kind = p.video ? 'video' : 'image', list = this.fixtureFiles(p.video);
      const n = p.post || p.multiple ? 2 : 1;
      uris = Array.from({ length: n }, () => list[this.fixtureCursor[kind]++ % list.length]);
    }
    uris = [...new Set(uris)].slice(0, 12);
    if (p.post) return this.importPost(uris);
    return this.afterPick(p, uris);
  }
  cancelPicker() { if (this.picker) { this.log('picker', 'picker cancelled'); this.picker = null; } }
  async saveJpeg(file, dest) {
    const raw = readFileSync(file);
    const out = await this.imaging.jpeg(raw, { maxEdge: 2000, quality: 0.85 });
    if (!out) throw new Error(this.w('v.unableToDecodeThis'));
    if (out.length > 12_000_000) throw new Error(this.w('v.thePhotoIsToo'));
    writeFileSync(dest, out);
  }
  copyMp4(file, dest, limit = 80_000_000) {
    const raw = readFileSync(file);
    if (raw.length > limit) throw new Error(limit < 80_000_000 ? this.w('v.videoOver', { mb: limit / 1_000_000 }) : this.w('v.videoExceedsMbChoose'));
    writeFileSync(dest, raw);
    if (raw.length < 12 || raw.subarray(4, 8).toString('latin1') !== 'ftyp') throw new Error(this.w('v.thisFileIsNot'));
  }
  async importFiles(uris, video, limit) {
    const media = join(this.root, 'site/media'); mkdirSync(media, { recursive: true });
    const paths = []; let issue = null;
    for (const uri of uris) {
      const name = randomUUID().replace(/-/g, '') + (video(uri) ? '.mp4' : '.jpg'), dest = join(media, name);
      try { if (video(uri)) this.copyMp4(uri, dest, limit); else await this.saveJpeg(uri, dest); paths.push('media/' + name); }
      catch (e) { rmSync(dest, { force: true }); issue = e.message || this.w('v.importFailed'); break; }
    }
    return { paths, issue };
  }
  async importPost(uris) {
    if (this.importing) return this.mediaMessage(this.w('v.aMediaImportIs'));
    const isVideo = u => /\.mp4$/i.test(u);
    const clips = uris.filter(isVideo);
    if (clips.length > 1) return this.mediaMessage(this.w('v.chooseOnlyOneVideo'));
    this.importing = true;
    this.toastJs(clips.length ? this.w('v.importingVideo') : this.w('v.preparingPhotos', { n: uris.length }));
    const { paths, issue } = await this.importFiles(uris.slice(0, 12), isVideo, 25_000_000);
    this.importing = false;
    if (issue || !paths.length) { paths.forEach(p => rmSync(join(this.root, 'site', p), { force: true })); return this.mediaMessage(issue || this.w('v.noPhotosOrVideo')); }
    this.postPhotos = paths;
    this.evalJs('window.__pocket&&__pocket.compose&&__pocket.compose()');
  }
  async afterPick(p, uris) {
    this.importing = true;
    const gallery = p.multiple || p.gallery;
    this.toastJs(p.video ? this.w('v.importingVideo') : gallery ? this.w('v.preparingPhotos', { n: uris.length }) : this.w('v.preparingPhoto'));
    const { paths, issue } = await this.importFiles(uris, () => p.video, 80_000_000);
    if (issue || !paths.length) { this.importing = false; paths.forEach(x => rmSync(join(this.root, 'site', x), { force: true })); return this.mediaMessage(issue || this.w('v.noMediaCouldBe')); }
    let action, payload;
    if (p.insertAt !== null) {
      const page = ((this.plan && this.plan.pages) || []).find(x => x.slug === p.slug);
      if (!page || JSON.stringify(page) !== p.snapshot) {
        this.importing = false; paths.forEach(x => rmSync(join(this.root, 'site', x), { force: true }));
        return this.mediaMessage(this.w('v.theTargetPageChanged'));
      }
      action = 'structure';
      payload = { action: 'add-section', slug: p.slug, insert_at: p.insertAt, title: gallery ? 'Gallery' : p.video ? 'Video' : 'Photo', kind: gallery ? 'gallery' : 'text' };
      if (p.video) payload.video = paths[0]; else payload.images = paths;
    } else { action = 'inline'; payload = { field: p.field, value: p.field.endsWith(':images') ? paths.join('\n') : paths[0] }; }
    const response = await this.invoke(action, JSON.stringify(payload));
    this.importing = false;
    if (response.ok) { await this.reloadPlan(); this.toastJs(p.video ? this.w('v.addedVideo') : paths.length === 1 ? this.w('v.addedPhoto') : this.w('v.addedPhotos', { n: paths.length })); }
    else this.mediaMessage(str(response.error) || this.w('v.couldNotInsertMedia'));
  }
}
export { copyFileSync, basename, extname, ToolEditPlanner, kotlinDir };
