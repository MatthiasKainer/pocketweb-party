// The real engine (mobile-core) in a child process. Kotlin calls nativeCall(root, action, json) -> json string;
// this does the same, one request at a time like MainActivity's nativeLock.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from './util.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const engineDir = join(here, '..', 'engine');
export const engineBin = join(engineDir, 'target', 'release', 'pocketweb-sim-engine');

export function buildEngine() {
  // Always ask cargo: it does nothing when the engine is current, and a stale engine misleads every test.
  const r = spawnSync('cargo', ['build', '--release', '--manifest-path', join(engineDir, 'Cargo.toml')], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('Could not build the engine (cargo build failed)');
}

export class Engine {
  constructor() {
    buildEngine();
    this.child = spawn(engineBin, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.pending = new Map();
    this.seq = 0;
    this.calls = 0;
    createInterface({ input: this.child.stdout }).on('line', line => {
      const msg = parse(line);
      const done = msg && this.pending.get(msg.id);
      if (done) { this.pending.delete(msg.id); done(msg.result); }
    });
    this.child.on('exit', () => { for (const done of this.pending.values()) done('{"error":"Internal Rust error"}'); this.pending.clear(); });
  }
  /** Raw call: the JSON text the engine returns. */
  call(root, action, json) {
    return new Promise(resolve => {
      const id = ++this.seq;
      this.pending.set(id, resolve);
      this.calls++;
      this.child.stdin.write(JSON.stringify({ id, root, action, json }) + '\n');
    });
  }
  /** Like MainActivity.nativeJson: a JSON object, or {error} when the call itself failed. */
  async json(root, action, input = '{}') {
    const text = await this.call(root, action, typeof input === 'string' ? input : JSON.stringify(input));
    return parse(text) || { error: 'Native call failed' };
  }
  close() { try { this.child.kill(); } catch {} }
}
