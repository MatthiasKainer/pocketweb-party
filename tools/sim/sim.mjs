#!/usr/bin/env node
// Driver CLI for the PocketWeb simulator. `node tools/sim/sim.mjs help` lists the commands.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const BOOL = new Set(['covered', 'full', 'json', 'all', 'verbose', 'clear', 'relay', 'fake-model', 'no-fcm', 'echo']);
const opts = {}, args = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const name = a.slice(2);
    if (BOOL.has(name)) opts[name] = true; else opts[name] = argv[++i];
  } else args.push(a);
}
const dir = resolve(opts.dir || process.env.POCKETWEB_SIM_DIR || join(here, 'state'));
const cmd = args.shift();

const HELP = `PocketWeb simulator

  node tools/sim/sim.mjs start [--phones N] [--dir DIR] [--port 8780] [--fake-model] [--picker auto|manual] [--no-fcm] [--scale 1] [--locale en-GB] [--visitor-locale de-DE] [--hosts other.example]
  node tools/sim/sim.mjs stop
  node tools/sim/sim.mjs info                       ports, addresses, which phones are open

  targets are phone1, phone2, ... or visitor
  text <target> [--json] [--covered]                         visible text and numbered tappable elements
  shot <target> <out.png> [--full]                  screenshot
  tap <target> <index|selector|"visible text">      tap (real mouse events at the element)
  choose <target> <select> <option>                 pick an option of a <select> by label or value
  longpress <phone> <index|selector|text>           long press: selects the word, like Android
  type <target> <text> [--into <spec>] [--clear]    type into the focused element
  fill <target> <spec> <text>                       tap a field, replace its content
  select <target> <text> [--in <selector>]          real DOM selection of that text in an editable block
  key <target> <Enter|Back|Tab|...>                 Back on a phone finishes the activity (the app has no back handling)
  scroll <target> [up|down|top|bottom|px] [--at spec]
  wait <target> <text|ms>
  eval <target> <js>                                evaluate in the page
  goto visitor <url>                                https://pocketweb.party/... and https://name.pocketweb.party/... map to the local relay
  visitor-as <ip>                                   who the relay sees as the visitor (each distinct value is another visitor)
  deeplink-target <phone>                           where pocketweb:// links clicked on visitor pages go (default phone1)
  deeplink <phone> <pocketweb://...>
  open-app <phone> | close-app <phone> | background <phone> | foreground <phone>
  pick <phone> [fixture|path ...] | pick-cancel <phone> | picker <phone> auto|manual
  share-in <phone> <file ...>                       another app shares photos to PocketWeb
  say <phone> <text>                                what the next dictation hears
  perm <phone> allow|deny                           system permission dialogs
  notifications <phone> | tap-notification <phone> [i] | clipboard <phone> | shares
  read-following <phone>                            run the serving phone's five-minute check of followed sites now
  keyboard <phone> on|off                           shrink the viewport like the soft keyboard
  files <phone> [dir] | cat <phone> <file>          the phone's private files
  log [--all] [--who X] [--kind k1,k2] [--tail N] [--verbose] [--relay]   events since the last call
Global: --dir DIR (state directory; default tools/sim/state, or POCKETWEB_SIM_DIR)`;

async function call(info, command, a, o) {
  const res = await fetch(info.control, { method: 'POST', body: JSON.stringify({ cmd: command, args: a, opts: o }) });
  return res.json();
}
function readInfo() {
  const file = join(dir, 'sim.json');
  if (!existsSync(file)) return null;
  try { const info = JSON.parse(readFileSync(file, 'utf8')); process.kill(info.pid, 0); return info; } catch { return null; }
}

if (!cmd || cmd === 'help' || cmd === '--help') { console.log(HELP); process.exit(0); }

if (cmd === 'start') {
  if (readInfo()) { console.error('A simulator is already running in ' + dir + '. Use `stop` first.'); process.exit(1); }
  mkdirSync(dir, { recursive: true });
  rmSync(join(dir, 'sim.json'), { force: true });
  const out = openSync(join(dir, 'sim.log'), 'w');
  const flags = ['--dir', dir];
  for (const k of ['phones', 'port', 'picker', 'width', 'height', 'scale', 'locale', 'visitor-locale', 'hosts']) if (opts[k]) flags.push('--' + k, opts[k]);
  for (const k of ['fake-model', 'no-fcm', 'echo']) if (opts[k]) flags.push('--' + k);
  const child = spawn(process.execPath, [join(here, 'server.mjs'), ...flags], { detached: true, stdio: ['ignore', out, out] });
  child.unref();
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 300));
    const log = readFileSync(join(dir, 'sim.log'), 'utf8');
    if (log.includes('FAILED')) { console.error(log); process.exit(1); }
    const info = readInfo();
    if (info) {
      console.log(`PocketWeb simulator running (pid ${info.pid}), state in ${dir}`);
      console.log(`visitor:  ${info.visitor}`);
      console.log(`control:  ${info.control}`);
      for (const p of info.phones) console.log(`${p.name}:   app ${p.app}   (wifi ${p.wifi})`);
      process.exit(0);
    }
  }
  console.error('The simulator did not start in time. See ' + join(dir, 'sim.log'));
  process.exit(1);
}

const info = readInfo();
if (!info) { console.error('No simulator is running in ' + dir + '. Start one: node tools/sim/sim.mjs start'); process.exit(1); }

if (cmd === 'stop') {
  await call(info, 'stop', [], {}).catch(() => {});
  for (let i = 0; i < 100; i++) { try { process.kill(info.pid, 0); await new Promise(r => setTimeout(r, 200)); } catch { break; } }
  rmSync(join(dir, 'sim.json'), { force: true });
  console.log('stopped');
  process.exit(0);
}

// Paths given to shot are relative to where the user is, but the daemon runs elsewhere.
if (cmd === 'shot' && args[1]) args[1] = resolve(args[1]);
const res = await call(info, cmd, args, opts);
if (!res.ok) { console.error('error: ' + res.error); process.exit(1); }
if (opts.json && res.json) console.log(JSON.stringify(res.json, null, 1));
else if (opts.json && res.events) console.log(JSON.stringify(res.events, null, 1));
else if (res.info) console.log(JSON.stringify(res.info, null, 1));
else console.log(res.text ?? '');
