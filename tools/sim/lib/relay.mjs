// The real relay (registry/src/index.js) in wrangler's local mode, set up the way registry/test/*.test.js does it:
// a local D1 with schema.sql applied, HOST_FROM so a header can stand in for the short-name host, nothing remote.
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { repo } from './edits.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
export const HOST_HEADER = 'x-test-host';

/** `host`: the address this relay runs at; `peers`: where the others are, as { host: local address } (there is no DNS here). */
export async function startRelay(dir, { port = 0, fcm = true, onLog = () => {}, host = 'pocketweb.party', peers = {} } = {}) {
  const persist = join(dir, host === 'pocketweb.party' ? 'relay' : 'relay-' + host);
  mkdirSync(persist, { recursive: true });
  const config = join(persist, 'wrangler.toml');
  // A push goes nowhere: with PUSH_ECHO the relay writes it to its log (token and data), and the simulator hands it to the
  // phone whose token it is, as Firebase would. The account only has to exist.
  const vars = `HOST_FROM = "${HOST_HEADER}"\nRELAY_HOST = "${host}"\nRELAY_OPERATOR = "The simulator"\nPEERS = '${JSON.stringify(peers)}'\n` + (fcm ? `FCM_SERVICE_ACCOUNT = '{"project_id":"sim","client_email":"sim@sim.invalid","private_key":"not-a-key"}'\nPUSH_ECHO = "1"\n` : '');
  writeFileSync(config, `name = "pocketweb-registry"
main = "${join(repo, 'registry/src/index.js')}"
compatibility_date = "2026-10-01"
[vars]
${vars}
[[d1_databases]]
binding = "DB"
database_name = "pocketweb-registry"
database_id = "00000000-0000-4000-8000-000000000001"
[[durable_objects.bindings]]
name = "PHONE"
class_name = "PhoneLink"
[[migrations]]
tag = "v1"
new_sqlite_classes = ["PhoneLink"]
`);
  const bin = join(new URL('..', import.meta.url).pathname, 'node_modules', '.bin', 'wrangler');
  const setup = spawnSync(bin, ['d1', 'execute', 'pocketweb-registry', '--local', '--persist-to', persist, '--config', config, '--file', join(repo, 'registry/schema.sql')], { encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  if (setup.status !== 0) throw new Error('Could not set up the local D1: ' + (setup.stderr || setup.stdout));
  // Worker console output comes through this process's stdout/stderr; pick out what the simulator needs.
  const tap = stream => {
    const write = stream.write.bind(stream);
    stream.write = (chunk, ...rest) => { try { onLog(String(chunk)); } catch {} return write(chunk, ...rest); };
    return () => { stream.write = write; };
  };
  const untap = [tap(process.stdout), tap(process.stderr)];
  const worker = await unstable_dev(join(repo, 'registry/src/index.js'), {
    config, persistTo: persist, local: true, ip: '127.0.0.1', port, inspectorPort: 0, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, showInteractiveDevSession: false },
  });
  return { port: worker.port, address: worker.address, worker, async stop() { await worker.stop(); untap.forEach(f => f()); } };
}
