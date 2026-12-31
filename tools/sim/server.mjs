// The simulator daemon. Normally started by `node sim.mjs start`; can be run directly for debugging.
import { writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Sim } from './lib/sim.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const options = {
  root,
  dir: resolve(String(flag('dir', join(root, 'state')))),
  phones: Number(flag('phones', 1)),
  basePort: Number(flag('port', 8780)),
  width: Number(flag('width', 390)), height: Number(flag('height', 844)), scale: Number(flag('scale', 1)), locale: String(flag('locale', '')), visitorLocale: String(flag('visitor-locale', '')),
  fakeModel: flag('fake-model', false) === true,
  picker: String(flag('picker', 'auto')),
  fcm: flag('no-fcm', false) !== true,
  hosts: String(flag('hosts', '')),
  echo: flag('echo', false) === true,
};
const sim = new Sim(options);
process.on('SIGTERM', () => sim.shutdown().then(() => process.exit(0)));
process.on('SIGINT', () => sim.shutdown().then(() => process.exit(0)));
process.on('unhandledRejection', e => sim.log('sim', 'unhandled', e && e.stack || e));
process.on('uncaughtException', e => sim.log('sim', 'uncaught', e && e.stack || e));
try {
  await sim.start();
  writeFileSync(join(options.dir, 'sim.json'), JSON.stringify({ pid: process.pid, ...sim.info(), options: { phones: options.phones, fakeModel: options.fakeModel, fcm: options.fcm } }, null, 1));
  console.log('READY ' + JSON.stringify(sim.info()));
} catch (e) {
  console.error('FAILED ' + (e && e.stack || e));
  try { rmSync(join(options.dir, 'sim.json'), { force: true }); } catch {}
  await sim.shutdown().catch(() => {});
  process.exit(1);
}
