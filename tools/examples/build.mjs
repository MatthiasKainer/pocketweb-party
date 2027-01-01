#!/usr/bin/env node
// Builds the example sites (sites.mjs) with the app's own engine and writes them, with a picture of each, into the relay:
// registry/src/examples/{pages,pictures}.js. Needs a Rust toolchain and `npm install --ignore-scripts` in tools/sim (Chromium).
//   node tools/examples/build.mjs [--shots <dir>]      also keeps full-length pictures at phone and desktop size there
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sites } from './sites.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(repo, 'registry/src/examples');
const shots = process.argv.includes('--shots') ? resolve(process.argv[process.argv.indexOf('--shots') + 1]) : '';
const cargo = spawnSync('cargo', ['build', '--release', '-q'], { cwd: join(repo, 'tools/sim/engine'), stdio: 'inherit' });
if (cargo.status !== 0) process.exit(1);
const engine = spawn(join(repo, 'tools/sim/engine/target/release/pocketweb-sim-engine'), [], { stdio: ['pipe', 'pipe', 'inherit'] }), waiting = [];
createInterface({ input: engine.stdout }).on('line', l => { if (l.startsWith('{')) waiting.shift()?.(JSON.parse(l)); });
const work = mkdtempSync(join(tmpdir(), 'pocketweb-examples-'));

// The style sheets of all sites are mostly the same lines: each line is kept once.
const lines = [], at = new Map();
const css = text => text.split('\n').map(l => { if (!at.has(l)) { at.set(l, lines.length); lines.push(l); } return at.get(l); });
const built = [];
for (const { slug, ...plan } of sites) {
  const root = join(work, slug); mkdirSync(root);
  const answer = await new Promise(done => { waiting.push(done); engine.stdin.write(JSON.stringify({ id: 1, root, action: 'save', json: JSON.stringify({ schema: 'pocketweb.site.v2', ...plan }) }) + '\n'); });
  const result = JSON.parse(answer.result);
  if (!result.ok) { console.error(slug + ': ' + result.error); process.exit(1); }
  const files = {};
  const walk = dir => { for (const f of readdirSync(join(root, 'site', dir), { withFileTypes: true })) {
    const path = dir + f.name;
    if (f.isDirectory()) { walk(path + '/'); continue; }
    // No news feed, no search and no link list of its own: an example has the pages of its plan and what they load.
    if (!/\.(html|css|js)$/.test(path) || /(^|\/)(404|discover)\./.test(path)) continue;
    const text = readFileSync(join(root, 'site', path), 'utf8');
    files['/' + path] = path.endsWith('.css') ? css(text) : text.replace(/<link rel="alternate"[^>]*>/g, '').replace(/ · <a href="\/feed\.xml">[^<]*<\/a>/g, '');
  } };
  walk('');
  built.push({ slug, lang: plan.lang, title: plan.title, files });
}
engine.stdin.end();
const from = createHash('sha256').update(readFileSync(join(repo, 'tools/examples/sites.mjs'))).digest('hex');
mkdirSync(out, { recursive: true });
const made = '// Made by tools/examples/build.mjs from sites.mjs. Do not edit.\n';
writeFileSync(join(out, 'pages.js'), made + 'export const from=' + JSON.stringify(from) + ';\nexport const lines=[\n' + lines.map(l => JSON.stringify(l)).join(',\n') + '];\nexport const sites=[\n' + built.map(s => JSON.stringify(s)).join(',\n') + '];\n');
if (!existsSync(join(out, 'pictures.js'))) writeFileSync(join(out, 'pictures.js'), 'export const pictures={};\n');

// The pictures are taken from what the relay serves, without the line that says it is an example.
const { exampleFile } = await import(pathToFileURL(join(repo, 'registry/src/examples.js')));
const { chromium } = createRequire(join(repo, 'tools/sim/package.json'))('playwright-core');
const server = createServer((q, a) => {
  const [, , slug, ...rest] = new URL(q.url, 'http://x').pathname.split('/'), file = exampleFile(slug, '/' + rest.join('/'));
  if (!file) return a.writeHead(404).end();
  a.writeHead(200, { 'content-type': file.type }).end(file.body);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = 'http://127.0.0.1:' + server.address().port + '/examples/';
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : existsSync(chromium.executablePath()) ? {} : { channel: 'chromium' });
const pictures = {}, wrong = [];
if (shots) mkdirSync(shots, { recursive: true });
const queue = [...built];
await Promise.all(Array.from({ length: 4 }, async () => { for (let next; (next = queue.shift());) {
  const { slug, files } = next;
  const p = await browser.newPage({ viewport: { width: 400, height: 500 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => wrong.push(slug + ': ' + e)); p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && wrong.push(slug + ': ' + m.text()));
  await p.goto(base + slug + '/'); await p.waitForTimeout(900);
  pictures[slug] = (await p.screenshot({ type: 'jpeg', quality: 62 })).toString('base64');
  for (const [kind, width] of [['phone', 390], ['wide', 1200]]) {
    await p.setViewportSize({ width, height: 800 });
    for (const path of Object.keys(files).filter(f => f.endsWith('.html'))) {
      await p.goto(base + slug + path);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) wrong.push(`${slug}${path}: ${over}px too wide at ${width}`);
      if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: join(shots, `${slug}-${path.replace(/\W+/g, '_')}-${kind}.jpg`), type: 'jpeg', quality: 70, fullPage: true }); }
    }
  }
  await p.close();
} }));
await browser.close(); server.close(); rmSync(work, { recursive: true, force: true });
writeFileSync(join(out, 'pictures.js'), made + 'export const pictures={\n' + built.map(({ slug }) => slug + ':' + JSON.stringify(pictures[slug])).join(',\n') + '};\n');
if (wrong.length) { console.error([...new Set(wrong)].join('\n')); process.exitCode = 1; }
console.log(built.length + ' example sites, ' + lines.length + ' style lines');
