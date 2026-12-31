#!/usr/bin/env node
// Runs requests through the app's own site-writing code with a small local model, checks what came out and photographs it.
//   node tools/lab/lab.mjs                      the quick set (about two minutes)
//   node tools/lab/lab.mjs --all | --heldout    every request | the ones never used while tuning
//   node tools/lab/lab.mjs --ask "…" [--on dir] one request of your own, on a new site or on an earlier result
// See README.md.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { existsSync, mkdirSync, readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { check, signs } from './checks.mjs';

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, '../..');
const args = process.argv.slice(2);
const flag = (name, other) => { const i = args.indexOf('--' + name); return i < 0 ? other : args[i + 1]; };
const has = name => args.includes('--' + name);
const model = flag('model', 'gemma4:e2b'), url = flag('url', 'http://localhost:11434');
const out = resolve(flag('out', join(here, 'out/latest'))), jobs = Number(flag('jobs', 2)), seeds = Number(flag('seeds', 1)), first = Number(flag('seed', 1));
const prompts = JSON.parse(readFileSync(flag('prompts', join(here, 'prompts.json')), 'utf8'));
let list = has('heldout') ? prompts.heldout : has('all') ? prompts.suite : prompts.suite.filter(p => p.quick || flag('prompts'));
if (flag('ask')) list = [{ id: flag('id', 'ask'), kind: flag('on') || has('edit') ? 'edit' : 'create', want: 'any', request: flag('ask'), on: flag('on') }];
if (flag('only')) list = [...prompts.suite, ...(prompts.heldout || [])].filter(p => flag('only').split(',').includes(p.id));
// The quick set checks what is chosen; writing the words of every page takes most of a creation and is left to the longer runs.
const quick = !has('heldout') && !has('all') && !flag('ask') && !flag('only') && !flag('prompts') && !has('copy');
const work = list.flatMap(p => Array.from({ length: seeds }, (_, i) => ({ ...p, seed: first + i, name: seeds > 1 ? p.id + '-' + (first + i) : p.id })));

const engine = join(repo, 'tools/sim/engine/target/release/pocketweb-sim-engine'), lab = join(here, 'build/install/pocketweb-lab/bin/pocketweb-lab');
if (!has('no-build')) {
  const run = (cmd, a, cwd) => { const r = spawnSync(cmd, a, { cwd, encoding: 'utf8' }); if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); } };
  run('cargo', ['build', '--release', '-q'], join(repo, 'tools/sim/engine'));
  run(process.env.GRADLE || 'gradle', ['installDist', '-q', '--no-daemon'], here);
}

class Lines {
  constructor(cmd, a) {
    this.child = spawn(cmd, a, { stdio: ['pipe', 'pipe', 'inherit'] }); this.wait = [];
    createInterface({ input: this.child.stdout }).on('line', l => { if (l.startsWith('{')) this.wait.shift()?.(JSON.parse(l)); });
    this.child.on('exit', code => { this.gone = code; this.wait.splice(0).forEach(f => f({ error: 'stopped with ' + code })); });
  }
  ask(o) { return this.gone !== undefined ? Promise.reject(new Error('A program stopped with ' + this.gone)) : new Promise(done => { this.wait.push(done); this.child.stdin.write(JSON.stringify(o) + '\n'); }); }
  end() { this.child.stdin.end(); }
}

mkdirSync(out, { recursive: true });
const direct = new Lines(engine, []);
const native = async (root, action, json) => JSON.parse((await direct.ask({ id: 1, root, action, json: JSON.stringify(json) })).result);
const results = [];
let next = 0, stalled = false;
const started = Date.now();
await Promise.all(Array.from({ length: Math.min(jobs, work.length) }, async () => {
  const bench = new Lines(lab, [engine, url, model, join(repo, 'android/app/src/main/assets/i18n/en.json')]);
  while (next < work.length) {
    const p = work[next++], root = join(out, p.name);
    rmSync(root, { recursive: true, force: true }); mkdirSync(root, { recursive: true });
    if (p.kind === 'edit') {
      if (p.on) cpSync(resolve(p.on), root, { recursive: true });
      else { const r = await native(root, 'save', p.base || prompts.base); if (!r.ok) throw new Error(r.error); }
    }
    const before = p.kind === 'edit' ? (await native(root, 'plan', {})).plan : null;
    const r = await bench.ask({ id: p.name, root, request: p.request, fill: !!p.fill, lang: p.lang || '', name: p.called || '', seed: p.seed, page: p.page || 'home', section: p.section ?? -1, copy: !quick });
    r.prompt = p; r.before = before; r.root = root;
    // The model did not answer in time (a busy computer): that says nothing about the app, so it is no miss, and the rest would fare no better.
    if (/timed out/i.test(r.error || '')) { next = work.length; stalled = true; console.log(`none ${p.name}: the model did not answer in time. Stopping.`); continue; }
    r.problems = check(p, r, before);
    writeFileSync(join(root, 'run.json'), JSON.stringify(r, null, 1));
    results.push(r);
    const top = Math.max(0, ...(r.asks || []).map(a => a.prompt_tokens));
    console.log(`${r.problems.length ? 'MISS' : 'ok  '} ${p.name.padEnd(20)} ${String(((r.ms || 0) / 1000).toFixed(1)).padStart(5)}s  ${(r.asks || []).length} asks, largest ${top} tokens  ${signs(r.plan).join(' ').slice(0, 90)}${r.problems.length ? '\n     ' + r.problems.join('\n     ') : ''}`);
  }
  bench.end();
}));
direct.end();
if (stalled) process.exitCode = 2;
results.sort((a, b) => work.findIndex(w => w.name === a.prompt.name) - work.findIndex(w => w.name === b.prompt.name));

if (!has('no-shots')) { await shots(); for (const r of results) writeFileSync(join(r.root, 'run.json'), JSON.stringify(r, null, 1)); }
report();
const good = results.filter(r => !r.problems.length).length;
console.log(`${good}/${results.length} as asked, ${((Date.now() - started) / 1000).toFixed(0)} s, ${model}. ${join(out, 'index.html')}`);

async function shots() {
  const { chromium } = createRequire(join(repo, 'tools/sim/package.json'))('playwright-core');
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.xml': 'application/xml' };
  const policy = "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'";
  const server = createServer((q, a) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), [, name, ...rest] = path.split('/');
    const file = join(out, name, 'site', rest.join('/') || 'index.html');
    if (!file.startsWith(out) || !existsSync(file)) { a.writeHead(404).end(); return; }
    let body = readFileSync(file); const type = types[extname(file)] || 'application/octet-stream';
    if (/html|css/.test(type)) body = body.toString().replace(/(href=|src=|url\()(["']?)\//g, `$1$2/${name}/`);
    a.writeHead(200, { 'content-type': type, 'content-security-policy': policy }).end(body);
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const browser = await chromium.launch(executable(chromium));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const queue = results.filter(r => existsSync(join(r.root, 'site/index.html')));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let r; (r = queue.shift());) {
      for (const [kind, viewport] of [['phone', { width: 412, height: 900 }], ['wide', { width: 1200, height: 800 }]]) {
        const page = await browser.newPage({ viewport }); const said = [];
        page.on('console', m => m.type() === 'error' && said.push(m.text())); page.on('pageerror', e => said.push(String(e)));
        await page.goto(base + r.prompt.name + '/', { waitUntil: 'load' }); await page.waitForTimeout(700);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        await page.screenshot({ path: join(r.root, kind + '.png'), fullPage: true });
        if (over > 1) r.problems.push(`${kind}: ${over}px wider than the screen`);
        for (const s of said.filter(s => !/404/.test(s))) r.problems.push(kind + ': ' + s.slice(0, 200));
        await page.close();
      }
    }
  }));
  await browser.close(); server.close();
}
function executable(chromium) {
  if (process.env.CHROMIUM) return { executablePath: process.env.CHROMIUM };
  return existsSync(chromium.executablePath()) ? {} : { channel: 'chromium' };
}
function report() {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset=utf-8><title>PocketWeb testbench</title><style>body{font:15px system-ui;margin:24px;background:#eee}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:20px}article{background:#fff;padding:14px;border-radius:8px}.s{display:flex;gap:8px;height:420px;overflow:auto}.s img{width:49%;height:max-content}.bad{color:#b00}pre{white-space:pre-wrap;max-height:300px;overflow:auto;background:#f6f6f6;padding:8px}</style><h1>${esc(model)}</h1><main>${results.map(r => `<article><h2>${esc(r.prompt.name)}</h2><p>“${esc(r.prompt.request)}”</p>${r.problems.map(p => `<p class=bad>${esc(p)}</p>`).join('')}<div class=s><img src="${r.prompt.name}/phone.png"><img src="${r.prompt.name}/wide.png"></div><p>${esc(signs(r.plan).join(' '))}</p><details><summary>${(r.asks || []).length} model calls, ${((r.ms || 0) / 1000).toFixed(1)} s</summary>${(r.asks || []).map(a => `<p>${a.prompt_tokens}+${a.answer_tokens} tokens, ${a.ms} ms</p><pre>${esc(a.answer)}</pre><details><summary>prompt</summary><pre>${esc(a.prompt)}</pre></details>`).join('')}</details></article>`).join('')}</main>`);
}
