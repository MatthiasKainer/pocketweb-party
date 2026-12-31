// The simulator: engine, relay, visitor proxy, browser, phones, event log and the commands the CLI sends.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';
import { Engine } from './engine.mjs';
import { Imaging } from './imaging.mjs';
import { startRelay } from './relay.mjs';
import { relayRequest } from './net.mjs';
import { Phone } from './phone.mjs';
import { Driver } from './driver.mjs';
import { clip, isHex, parse, sleep } from './util.mjs';

const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240505.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.0.0 Mobile Safari/537.36';

function findChromium() {
  const base = join(homedir(), '.cache', 'ms-playwright');
  const dirs = existsSync(base) ? readdirSync(base).sort().reverse() : [];
  for (const d of dirs) {
    if (!d.startsWith('chromium_headless_shell-')) continue;
    const sub = readdirSync(join(base, d)).find(n => n.startsWith('chrome-headless-shell'));
    const exe = sub && join(base, d, sub, 'chrome-headless-shell');
    if (exe && existsSync(exe)) return exe;
  }
  for (const d of dirs) {
    if (!d.startsWith('chromium-')) continue;
    const sub = readdirSync(join(base, d)).find(n => n.startsWith('chrome-linux'));
    const exe = sub && join(base, d, sub, 'chrome');
    if (exe && existsSync(exe)) return exe;
  }
  throw new Error('No Chromium found under ~/.cache/ms-playwright');
}

export class Sim {
  constructor(options) {
    this.options = options;
    this.dir = options.dir;
    this.fixturesDir = join(options.root, 'fixtures');
    this.events = []; this.seq = 0; this.cursor = 0;
    this.phones = []; this.shares = []; this.opens = [];
    this.visitorIp = '203.0.113.7';
    this.deepLinkTarget = 'phone1';
  }

  log(who, kind, text, extra) {
    const e = { seq: ++this.seq, t: new Date().toISOString().slice(11, 23), who, kind, text: String(text), ...(extra ? { extra } : {}) };
    this.events.push(e);
    if (this.events.length > 5000) this.events.splice(0, 1000);
    if (this.options.echo) console.log(`${e.t} ${who} ${kind} ${e.text}`);
  }
  recordShare(who, what) { this.shares.push({ who, ...what }); this.log(who, 'share', what.image ? `poster image ${what.image} (${what.bytes} bytes) text=${clip(what.text || '', 120)}` : 'text: ' + what.text); }
  recordOpen(who, url) {
    this.opens.push({ who, url });
    this.log(who, 'open-url', url + ' (opened in the visitor browser)');
    this.visitorGoto(url).catch(e => this.log('visitor', 'error', e.message));
  }

  async start() {
    mkdirSync(this.dir, { recursive: true });
    this.engine = new Engine();
    this.browser = await chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox', '--host-resolver-rules=MAP *.localhost 127.0.0.1'].concat(this.options.locale ? ['--lang=' + this.options.locale] : []),
      // Date fields take their dd/mm/yyyy or mm/dd/yyyy from the browser's own language, as a phone's WebView takes it from the phone's.
      ...(this.options.locale ? { env: { ...process.env, LANG: this.options.locale.replace('-', '_') + '.UTF-8', LANGUAGE: this.options.locale.replace('-', '_') } } : {}) });
    const util = await this.browser.newContext();
    this.utilPage = await util.newPage();
    await this.utilPage.goto('about:blank');
    this.imaging = new Imaging(this.utilPage);
    // Relay number one is pocketweb.party; with --hosts there are others, each a relay of its own at its own address.
    const names = ['pocketweb.party', ...String(this.options.hosts || '').split(',').map(h => h.trim()).filter(Boolean)];
    const at = Object.fromEntries(names.map((h, i) => [h, this.options.basePort + 90 + i]));
    this.relays = new Map();
    for (const h of names) this.relays.set(h, await startRelay(this.dir, { host: h, port: names.length > 1 ? at[h] : 0, peers: Object.fromEntries(names.map(n => [n, 'http://127.0.0.1:' + at[n]])), fcm: this.options.fcm !== false && h === names[0], onLog: s => this.relayLog(s) }));
    this.relay = this.relays.get(names[0]);
    await this.startVisitorProxy();
    await this.startVisitorBrowser();
    const base = this.options.basePort;
    for (let i = 0; i < this.options.phones; i++) {
      const ports = { app: base + 10 + i * 2, wifi: base + 11 + i * 2 };
      const phone = new Phone(this, i, join(this.dir, 'phone' + (i + 1)), ports);
      this.phones.push(phone);
    }
    // Start every phone like a phone that was just switched on: app opened, hosting resumed if it had been.
    for (const p of this.phones) await p.openApp();
    await this.startControl();
  }

  /** The relay at this address or one of its short names; port 9 (nothing there) for a host that is not running. */
  relayPort(host) { for (const [h, r] of this.relays) if (host === h || host.endsWith('.' + h)) return r.port; return 9; }
  relayLog(text) {
    for (const m of String(text).matchAll(/pocketweb-push (\{.*\})/g)) {
      let push; try { push = JSON.parse(m[1]); } catch { continue; }
      const phone = this.phones.find(p => push.token === 'sim-fcm-token-' + p.name);
      this.log('relay', 'fcm', `the relay sent a push (simulated Firebase) to ${phone ? phone.name : 'no phone'}: ${JSON.stringify(push.data)}`);
      if (phone) Promise.resolve(phone.push(push.data || {})).catch(() => {});
    }
  }

  // ---- visitor side -----------------------------------------------------------------------------
  /** https://pocketweb.party/x and https://name.pocketweb.party/x become addresses on the local proxy. */
  localUrl(url) {
    let u;
    try { u = new URL(url, 'https://pocketweb.party/'); } catch { throw new Error('Not a URL: ' + url); }
    const port = this.visitorPort;
    if (u.hostname === 'pocketweb.party' || u.hostname === 'www.pocketweb.party') return `http://127.0.0.1:${port}${u.pathname}${u.search}`;
    const m = /^([a-z0-9-]+)\.pocketweb\.party$/.exec(u.hostname);
    if (m) return `http://${m[1]}.localhost:${port}${u.pathname}${u.search}`;
    if (this.relayPort(u.hostname) !== 9) return `http://${u.hostname}.localhost:${port}${u.pathname}${u.search}`;
    if (u.hostname === '127.0.0.1' || u.hostname.endsWith('.localhost')) return u.href;
    return u.href;
  }
  publicUrl(local) {
    const u = new URL(local), other = u.hostname.replace(/\.localhost$/, '');
    if (other.includes('.') && this.relayPort(other) !== 9) return `https://${other}${u.pathname}${u.search}`;
    const m = /^([a-z0-9-]+)\.localhost$/.exec(u.hostname);
    return m ? `https://${m[1]}.pocketweb.party${u.pathname}${u.search}` : `https://pocketweb.party${u.pathname}${u.search}`;
  }
  async startVisitorProxy() {
    const port = this.options.basePort + 1;
    this.visitorPort = port;
    this.proxy = createServer(async (req, res) => {
      try {
        const hostHeader = (req.headers.host || '').split(':')[0].toLowerCase();
        let host;
        if (hostHeader === '127.0.0.1' || hostHeader === 'localhost' || hostHeader === '[::1]') host = 'pocketweb.party';
        else if (hostHeader.endsWith('.localhost')) { host = hostHeader.slice(0, -'.localhost'.length); if (!host.includes('.') || this.relayPort(host) === 9) host += '.pocketweb.party'; }
        else { res.writeHead(404); return res.end('unknown host'); }
        const chunks = []; for await (const c of req) chunks.push(c);
        const body = chunks.length ? Buffer.concat(chunks) : null;
        const headers = {};
        for (const k of ['accept', 'accept-language', 'cookie', 'range', 'user-agent', 'content-type', 'if-none-match']) if (req.headers[k]) headers[k] = req.headers[k];
        headers['cf-connecting-ip'] = this.visitorIp;
        const out = await relayRequest(this.relayPort(host), { host, method: req.method, path: req.url, headers, body });
        this.log('relay', 'request', `${req.method} ${host}${req.url} -> ${out.status}`);
        const type = String(out.headers['content-type'] || '');
        let payload = out.body;
        const h = { ...out.headers };
        delete h['content-length']; delete h['transfer-encoding']; delete h['connection'];
        if (/^(text\/html|text\/css|application\/(rss\+)?xml)/.test(type)) {
          payload = Buffer.from(out.body.toString('utf8')
            .replace(/https:\/\/([a-z0-9-]+)\.pocketweb\.party/g, (m, n) => (n === 'www' ? `http://127.0.0.1:${port}` : `http://${n}.localhost:${port}`))
            .replace(/https:\/\/pocketweb\.party/g, `http://127.0.0.1:${port}`));
        }
        if (h.location) h.location = /^https:/.test(h.location) && this.relayPort(new URL(h.location).hostname) !== 9 ? this.localUrl(h.location) : String(h.location).replace(/^https:\/\/([a-z0-9-]+)\.pocketweb\.party/, (m, n) => `http://${n}.localhost:${port}`).replace(/^https:\/\/pocketweb\.party/, `http://127.0.0.1:${port}`);
        h['content-length'] = payload.length;
        res.writeHead(out.status, h); res.end(payload);
      } catch (e) { res.writeHead(502); res.end('relay unreachable: ' + e.message); }
    });
    await new Promise((ok, fail) => { this.proxy.once('error', fail); this.proxy.listen(port, '127.0.0.1', ok); });
  }
  async startVisitorBrowser() {
    // The visitor's browser has its own language with --visitor-locale (a German site read in an English browser), else the phones'.
    const visitorLocale = this.options.visitorLocale || this.options.locale;
    this.visitorContext = await this.browser.newContext({ viewport: { width: this.options.width, height: this.options.height }, deviceScaleFactor: this.options.scale, isMobile: true, hasTouch: true, ...(visitorLocale ? { locale: visitorLocale } : {}) });
    this.visitorPage = await this.visitorContext.newPage();
    await this.visitorPage.exposeFunction('__simDeepLink', href => this.deepLink(this.deepLinkTarget, href));
    await this.visitorPage.addInitScript(() => {
      document.addEventListener('click', e => {
        const a = e.target && e.target.closest && e.target.closest('a[href^="pocketweb:"]');
        if (a) { e.preventDefault(); window.__simDeepLink(a.getAttribute('href')); }
      }, true);
    });
    this.visitorPage.on('dialog', d => d.accept().catch(() => {}));
    this.visitorPage.on('console', m => { if (m.type() === 'error') this.log('visitor', 'console', m.text()); });
    this.visitorPage.on('pageerror', e => this.log('visitor', 'pageerror', e.message));
    this.visitor = new Driver(this.visitorPage);
    await this.visitorPage.goto(`http://127.0.0.1:${this.visitorPort}/near`).catch(() => {});
  }
  async visitorGoto(url) {
    const local = this.localUrl(url);
    await this.visitorPage.goto(local, { waitUntil: 'load' });
    return local;
  }

  // ---- phones' browser pages --------------------------------------------------------------------
  async newPhonePage(phone) {
    if (!phone.context) {
      const storage = join(phone.dir, 'storage.json');
      phone.context = await this.browser.newContext({
        viewport: { width: this.options.width, height: this.options.height }, deviceScaleFactor: this.options.scale, isMobile: true, hasTouch: true, userAgent: PHONE_UA, ...(this.options.locale ? { locale: this.options.locale } : {}),
        ...(existsSync(storage) ? { storageState: storage } : {}),
      });
      // The WebView only loads its own origin. Links out go to Android (ACTION_VIEW) and nothing else leaves the phone.
      await phone.context.route('**/*', route => {
        const req = route.request(), u = new URL(req.url());
        if (u.origin === phone.origin || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
        // A link the WebView hands to Android leaves the app's page where it is (shouldOverrideUrlLoading): "aborted" cancels the
        // navigation without Chromium's error page taking the app's place.
        if (req.isNavigationRequest() && req.frame() === phone.page?.mainFrame()) { this.log(phone.name, 'external-link', `${u.href} (the WebView hands https/tel/mailto links to Android; navigation blocked)`); return route.abort('aborted'); }
        this.log(phone.name, 'blocked-request', u.href);
        return route.abort();
      });
    }
    const page = await phone.context.newPage();
    await page.exposeFunction('__simPost', raw => phone.post(raw));
    await page.exposeFunction('__simToast', (kind, text) => this.log(phone.name, kind, text));
    await page.addInitScript(() => {
      window.PocketBridge = { post(raw) { window.__simPost(raw); } };
      // Toasts vanish after a few seconds; the log keeps them.
      document.addEventListener('DOMContentLoaded', () => {
        for (const [id, kind] of [['toast', 'toast'], ['error-message', 'error-toast']]) {
          const node = document.getElementById(id);
          if (!node) continue;
          new MutationObserver(() => { const t = node.textContent.trim(); if (t) window.__simToast(kind, t); }).observe(node, { childList: true, characterData: true, subtree: true });
        }
      });
    });
    page.on('dialog', d => { this.log(phone.name, 'dialog', `${d.type()}: ${d.message()} -> accepted`); d.accept().catch(() => {}); });
    const seen = new Map();
    page.on('console', m => {
      if (!['error', 'warning'].includes(m.type())) return;
      // The same message again (a CSP violation repeats for every element) is logged once per page load.
      const text = m.text().replace(/'sha256-[^']*'/g, "'sha256-...'").replace(/\(.*?\) is required.*$/, '').slice(0, 220);
      const n = (seen.get(text) || 0) + 1;
      seen.set(text, n);
      if (n === 1) this.log(phone.name, 'console.' + m.type(), m.text().startsWith('Applying inline style') ? "CSP blocked an inline style (shell CSP style-src 'self' has no style-src-attr); repeats are not logged" : m.text());
    });
    page.on('pageerror', e => this.log(phone.name, 'pageerror', e.message));
    page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(phone.origin)) this.log(phone.name, 'http-' + r.status(), r.url()); });
    phone.driver = new Driver(page);
    return page;
  }

  // ---- intents ----------------------------------------------------------------------------------
  /** A pocketweb:// link clicked somewhere: onNewIntent on the chosen phone, starting the app if it is closed. */
  async deepLink(phoneName, href) {
    const phone = this.phone(phoneName);
    this.log('visitor', 'deep-link', `${href} -> ${phone.name}`);
    if (phone.alive) await phone.onNewIntent({ uri: href }); else await phone.openApp({ uri: href });
    phone.foreground = true;
    this.deepLinked = { text: `the link opened the app on ${phone.name}` };
    return `opened ${href} in ${phone.name}`;
  }

  phone(name) {
    const p = this.phones.find(x => x.name === name || x.name === 'phone' + name);
    if (!p) throw new Error(`No such phone: ${name}. Phones: ${this.phones.map(x => x.name).join(', ')}`);
    return p;
  }
  target(name) {
    if (name === 'visitor') return { page: this.visitorPage, driver: this.visitor, label: 'visitor' };
    const p = this.phone(name);
    if (!p.alive) throw new Error(`${p.name} is closed. Run: open-app ${p.name}`);
    return { page: p.page, driver: p.driver, label: p.name, phone: p };
  }

  // ---- control API ------------------------------------------------------------------------------
  async startControl() {
    this.control = createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(c);
      const msg = parse(Buffer.concat(chunks).toString()) || {};
      let out;
      try { out = { ok: true, ...(await this.command(msg.cmd, msg.args || [], msg.opts || {})) }; }
      catch (e) { out = { ok: false, error: e.message }; this.log('sim', 'command-error', `${msg.cmd}: ${e.message}`); }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    await new Promise((ok, fail) => { this.control.once('error', fail); this.control.listen(this.options.basePort, '127.0.0.1', ok); });
  }

  info() {
    return {
      control: `http://127.0.0.1:${this.options.basePort}`,
      visitor: `http://127.0.0.1:${this.visitorPort}/`,
      relay: `http://127.0.0.1:${this.relay.port} (needs a Host header; use the visitor address)`,
      phones: this.phones.map(p => ({ name: p.name, app: p.origin + '/app/index.html', wifi: 'http://127.0.0.1:' + p.ports.wifi + '/', open: p.alive, root: p.root })),
      dir: this.dir,
    };
  }

  async command(cmd, args, opts) {
    const need = (n, usage) => { if (args.length < n) throw new Error('usage: ' + usage); };
    switch (cmd) {
      case 'info': return { info: this.info() };
      case 'shot': {
        need(2, 'shot <phone|visitor> <out.png> [--full]');
        const t = this.target(args[0]);
        await t.page.screenshot({ path: args[1], fullPage: !!opts.full });
        return { text: `saved ${args[1]}` };
      }
      case 'text': {
        need(1, 'text <phone|visitor>');
        const s = await this.target(args[0]).driver.scan();
        return opts.json ? { json: s } : { text: this.target(args[0]).driver.format(s, !!opts.covered) };
      }
      case 'tap': {
        need(2, 'tap <phone|visitor> <selector|index|"visible text">'); const t = this.target(args[0]), before = this.deepLinked;
        const msg = await t.driver.tap(args.slice(1).join(' ')); this.log(t.label, 'tap', msg);
        // A pocketweb:// link on a visitor page opens the app on one phone (deeplink-target): say which, so nobody looks at another phone for it.
        if (t.label === 'visitor') for (let i = 0; i < 10 && this.deepLinked === before; i++) await sleep(100);
        return { text: msg + (this.deepLinked !== before && this.deepLinked ? '\n' + this.deepLinked.text + ' (deeplink-target <phone> picks the phone; its sheet is listed at the end of `text <phone>`)' : '') };
      }
      case 'choose': { need(3, 'choose <target> <select selector|index> <option label|value>'); return { text: await this.target(args[0]).driver.choose(args[1], args.slice(2).join(' ')) }; }
      case 'longpress': { need(2, 'longpress <phone> <selector|index|text>'); return { text: await this.target(args[0]).driver.longpress(args.slice(1).join(' ')) }; }
      case 'type': { need(2, 'type <target> <text> [--into <spec>] [--clear]'); return { text: await this.target(args[0]).driver.type(args.slice(1).join(' '), { into: opts.into, clear: !!opts.clear }) }; }
      case 'fill': { need(3, 'fill <target> <selector|index|text> <text>'); return { text: await this.target(args[0]).driver.fill(args[1], args.slice(2).join(' ')) }; }
      case 'key': {
        need(2, 'key <target> <Enter|Back|...>');
        const key = args[1];
        if (key.toLowerCase() === 'back' && args[0] !== 'visitor') {
          // MainActivity.onBackPressed: the page closes a sheet or goes one screen back; only when it says no does the activity finish.
          const p = this.phone(args[0]);
          const handled = p.page && !p.page.isClosed() ? await p.page.evaluate('window.__pocket&&__pocket.back?__pocket.back():false').catch(() => false) : false;
          if (handled === true) { this.log(p.name, 'key', 'Back: handled by the page'); return { text: `${p.name}: back (${await p.page.evaluate('window.__pocket.state.screen')})` }; }
          this.log(p.name, 'key', 'Back on home: Android finishes the activity'); await p.closeApp(); return { text: `${p.name} closed by Back` };
        }
        if (key.toLowerCase() === 'back') { await this.visitorPage.goBack().catch(() => {}); return { text: 'back' }; }
        await this.target(args[0]).driver.key(key);
        return { text: 'pressed ' + key };
      }
      case 'select': { need(2, 'select <target> <text> [--in <selector>]'); return { text: await this.target(args[0]).driver.select(args.slice(1).join(' '), { within: opts.in }) }; }
      case 'scroll': { need(1, 'scroll <target> [up|down|top|bottom|px] [--at <spec>]'); return { text: await this.target(args[0]).driver.scroll(args[1] || 'down', opts.at) }; }
      case 'wait': { need(2, 'wait <target> <text|ms> [--timeout ms]'); if (/^\d+$/.test(args[1])) { await sleep(Number(args[1])); return { text: 'waited' }; } return { text: await this.target(args[0]).driver.waitFor(args.slice(1).join(' '), Number(opts.timeout) || 10_000) }; }
      case 'eval': { need(2, 'eval <target> <js expression>'); const v = await this.target(args[0]).page.evaluate(args.slice(1).join(' ')); return { text: JSON.stringify(v, null, 1) }; }
      case 'goto': {
        need(2, 'goto visitor <url>');
        if (args[0] !== 'visitor') throw new Error('goto works on the visitor browser only. The app has one page.');
        const local = await this.visitorGoto(args.slice(1).join(' '));
        return { text: `visitor at ${local}` };
      }
      case 'visitor-as': { need(1, 'visitor-as <ip-or-name>'); this.visitorIp = args[0]; return { text: 'the relay now sees the visitor as ' + args[0] }; }
      case 'deeplink-target': { need(1, 'deeplink-target <phone>'); this.deepLinkTarget = this.phone(args[0]).name; return { text: 'pocketweb:// links on visitor pages go to ' + this.deepLinkTarget }; }
      case 'deeplink': { need(2, 'deeplink <phone> <pocketweb://...>'); return { text: await this.deepLink(args[0], args[1]) }; }
      case 'open-app': { need(1, 'open-app <phone>'); const p = this.phone(args[0]); await p.openApp(); return { text: p.name + ' opened' }; }
      case 'close-app': { need(1, 'close-app <phone>'); const p = this.phone(args[0]); await p.closeApp(); return { text: p.name + ' closed' }; }
      case 'background': { need(1, 'background <phone>'); await this.phone(args[0]).background(); return { text: 'in background' }; }
      case 'foreground': { need(1, 'foreground <phone>'); await this.phone(args[0]).foregroundApp(); return { text: 'in foreground' }; }
      case 'pick': {
        need(1, 'pick <phone> [fixture-or-path ...]');
        await this.phone(args[0]).pickFiles(args.slice(1));
        return { text: 'picked' };
      }
      case 'pick-cancel': { need(1, 'pick-cancel <phone>'); this.phone(args[0]).cancelPicker(); return { text: 'cancelled' }; }
      case 'picker': { need(2, 'picker <phone> auto|manual'); this.phone(args[0]).pickerMode = args[1]; return { text: 'picker mode ' + args[1] }; }
      case 'share-in': { need(2, 'share-in <phone> <file ...>'); const p = this.phone(args[0]); const files = args.slice(1).map(f => (existsSync(f) ? f : join(this.fixturesDir, f))); if (p.alive) p.shareIn(files); else await p.openApp({ share: files }); return { text: 'shared into ' + p.name }; }
      case 'say': { need(2, 'say <phone> <text>'); this.phone(args[0]).dictation.push(args.slice(1).join(' ')); return { text: 'the next dictation hears that' }; }
      case 'perm': { need(2, 'perm <phone> allow|deny'); const p = this.phone(args[0]); p.autoAllow = args[1] === 'allow'; return { text: 'system permission dialogs will be ' + (p.autoAllow ? 'allowed' : 'denied') }; }
      case 'notifications': {
        need(1, 'notifications <phone>');
        const p = this.phone(args[0]);
        return { text: p.notifications.length ? p.notifications.map((n, i) => `[${i}] ${n.title}: ${n.text}${n.ongoing ? ' (ongoing)' : ''}`).join('\n') : '(none)' };
      }
      case 'read-following': {
        // The host process reads followed sites every half hour; this runs that read now (no fake clock).
        need(1, 'read-following <phone>');
        const h = this.phone(args[0]).host;
        if (!h.readNow) throw new Error('That phone is not serving, so it does not read the sites it follows.');
        const r = await h.readNow();
        return { text: `read ${r.checked} site(s), ${r.fresh.length} new post(s)` };
      }
      case 'tap-notification': { need(1, 'tap-notification <phone> [index]'); const p = this.phone(args[0]); await p.tapNotification(Number(args[1] || 0)); return { text: 'tapped' }; }
      case 'clipboard': { need(1, 'clipboard <phone>'); return { text: this.phone(args[0]).clipboard }; }
      case 'shares': return { text: this.shares.length ? this.shares.map(s => JSON.stringify(s)).join('\n') : '(nothing shared)' };
      case 'keyboard': {
        need(2, 'keyboard <phone> on|off');
        const t = this.target(args[0]);
        const kb = 300, h = this.options.height;
        // adjustResize: the view shrinks by the keyboard, so what MainActivity measures as still covered is 0 (it reports the rest only).
        if (args[1] === 'on') { await t.page.evaluate(k => window.__pocket && __pocket.setKeyboard(k, 0), kb); await t.page.setViewportSize({ width: this.options.width, height: h - kb }); }
        else { await t.page.setViewportSize({ width: this.options.width, height: h }); await t.page.evaluate(() => window.__pocket && __pocket.setKeyboard(0, 0)); }
        return { text: 'keyboard ' + args[1] };
      }
      case 'files': {
        need(1, 'files <phone> [subdir]');
        const p = this.phone(args[0]); const base = join(p.root, args[1] || '');
        const walk = (d, pre = '') => readdirSync(d).sort().flatMap(n => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f, pre + n + '/') : [`${pre}${n} (${statSync(f).size})`]; });
        return { text: walk(base).join('\n') };
      }
      case 'cat': { need(2, 'cat <phone> <file under the phone root>'); const p = this.phone(args[0]); if (args[1].includes('..')) throw new Error('inside the phone root only'); return { text: readFileSync(join(p.root, args[1]), 'utf8') }; }
      case 'log': {
        const since = opts.all ? 0 : this.cursor;
        let list = this.events.filter(e => e.seq > since);
        if (opts.who) list = list.filter(e => e.who === opts.who);
        if (opts.kind) list = list.filter(e => String(opts.kind).split(',').some(k => e.kind.startsWith(k)));
        if (!opts.verbose) list = list.filter(e => (e.kind !== 'request' || opts.relay) && e.kind !== 'poll');
        if (opts.tail) list = list.slice(-Number(opts.tail));
        if (!opts.who && !opts.kind && !opts.tail) this.cursor = this.seq;
        return { text: list.map(e => `${e.t} ${e.who.padEnd(8)} ${e.kind.padEnd(14)} ${e.text}`).join('\n') || '(no new events)', events: opts.json ? list : undefined };
      }
      case 'stop': setTimeout(() => this.shutdown().then(() => process.exit(0)), 50); return { text: 'stopping' };
      default: throw new Error('unknown command: ' + cmd);
    }
  }

  async shutdown() {
    for (const p of this.phones) {
      try { await p.stopHostService(); } catch {}
      try { if (p.context) await p.context.storageState({ path: join(p.dir, 'storage.json') }); } catch {}
      try { await p.closeApp(); } catch {}
    }
    try { await this.browser.close(); } catch {}
    for (const r of (this.relays || new Map()).values()) try { await r.stop(); } catch {}
    this.engine.close();
    this.control?.close(); this.proxy?.close();
  }
}
