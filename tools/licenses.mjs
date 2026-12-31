// Writes the licence texts of everything compiled into the Android app to android/app/src/main/assets/licenses.txt.
// Run it after changing a dependency, once the app has been built (Gradle has fetched the libraries by then):
//   node tools/licenses.mjs        (GRADLE_USER_HOME is respected; needs cargo and unzip)
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'android/app/src/main/assets/licenses.txt');
const run = (cmd, args, encoding = 'utf8') => execFileSync(cmd, args, { encoding, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const parts = [], add = (title, text) => parts.push('='.repeat(78) + '\n' + title + '\n' + '='.repeat(78) + '\n\n' + text.replace(/\r/g, '').replace(/[ \t]+$/gm, '').trim() + '\n');

// The site engine: the crates that are linked, not those that only help to build.
const meta = JSON.parse(run('cargo', ['metadata', '--format-version', '1', '--manifest-path', join(root, 'mobile-core/Cargo.toml'), '--filter-platform', 'aarch64-linux-android']));
const nodes = new Map(meta.resolve.nodes.map(n => [n.id, n])), linked = new Set(), todo = [meta.resolve.root];
while (todo.length) {
  const id = todo.pop(); if (linked.has(id)) continue; linked.add(id);
  for (const d of nodes.get(id).deps) if (d.dep_kinds.some(k => k.kind === null)) todo.push(d.pkg);
}
const texts = new Map(), bare = [];
for (const p of meta.packages.filter(p => linked.has(p.id) && p.id !== meta.resolve.root).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!p.license && !p.license_file) throw new Error(p.name + ' names no licence');
  const dir = dirname(p.manifest_path), files = readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice|unlicense)/i.test(f)).sort(), who = `${p.name} (${p.license})`;
  if (!files.length) bare.push(who + (p.repository ? '  ' + p.repository : ''));
  for (const f of files) { const t = readFileSync(join(dir, f), 'utf8').trim(); texts.set(t, [...(texts.get(t) || []), who]); }
}
for (const [t, who] of texts) add('Rust: ' + who.join(', '), t);
if (bare.length) add('Rust, no licence file in the package', bare.join('\n'));

// Google's libraries carry theirs inside the package, where the build leaves them behind.
const gradle = readFileSync(join(root, 'android/app/build.gradle.kts'), 'utf8');
const cache = join(process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'), 'caches/modules-2/files-2.1');
const aar = (group, name, version) => {
  const dir = join(cache, group, name, version), hash = existsSync(dir) && readdirSync(dir).find(h => existsSync(join(dir, h, `${name}-${version}.aar`)));
  if (!hash) throw new Error(`${group}:${name}:${version} is not in the Gradle cache; build the app first`);
  return join(dir, hash, `${name}-${version}.aar`);
};
const pinned = (group, name) => { const m = gradle.match(new RegExp(`"${group.replace(/\./g, '\\.')}:${name}:([^"]+)"`)); if (!m) throw new Error(name + ' is not in build.gradle.kts'); return m[1]; };
const lite = aar('com.google.ai.edge.litertlm', 'litertlm-android', pinned('com.google.ai.edge.litertlm', 'litertlm-android'));
for (const f of ['LICENSE', 'THIRD_PARTY_NOTICE.txt']) add('LiteRT-LM: ' + f, run('unzip', ['-p', lite, f]));
const kit = pinned('com.google.mlkit', 'genai-prompt');
for (const name of ['genai-prompt', 'genai-common']) add(`ML Kit ${name}: third-party licences`, run('unzip', ['-p', aar('com.google.mlkit', name, kit), 'third_party_licenses.txt']));

const mit = readFileSync(join(root, 'LICENSE'), 'utf8').replace(/^Copyright.*$/m, '');
add('QR Code Generator for JavaScript', mit.replace('MIT License\n', 'MIT License\n\nCopyright (c) 2009 Kazuhiko Arase\n') + "\nThe word 'QR Code' is registered trademark of DENSO WAVE INCORPORATED.");
writeFileSync(out, 'PocketWeb is MIT licensed. It contains the work of others, whose licences follow. An overview is in THIRD_PARTY.md.\n'
  + 'AndroidX, Firebase, Kotlin and kotlinx.coroutines, Gson and Guava are under the Apache License 2.0, printed below under LiteRT-LM.\n'
  + 'The fonts and their licence are in ui/fonts.\n\n' + parts.join('\n'));
console.log(`${linked.size - 1} crates, ${texts.size} texts, ${bare.length} without a file, ${(readFileSync(out).length / 1024) | 0} KB`);
