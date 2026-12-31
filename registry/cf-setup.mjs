// Makes the D1 database if there is none yet, applies the schema (safe to repeat) and deploys: `npm run deploy`.
// With --config another file than wrangler.toml. Also what the "Deploy to Cloudflare" button runs, which has filled in the id.
import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = dirname(fileURLToPath(import.meta.url));
const given = process.argv.indexOf('--config');
const config = given > 0 ? process.argv[given + 1] : 'wrangler.toml';
const tomlPath = join(root, config);
const wrangler = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
const PLACEHOLDER = 'REPLACE_WITH_YOUR_D1_DATABASE_ID';

function run(args, { silent = false, allowFail = false } = {}) {
  const result = spawnSync(wrangler, [...args, '--config', config], {
    cwd: root,
    encoding: 'utf8',
    stdio: silent ? ['inherit', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) {
    console.error(result.error.message);
    console.error('Run npm install in registry/ so the local wrangler is available.');
    process.exit(1);
  }
  if (result.status !== 0 && !allowFail) process.exit(result.status ?? 1);
  return result;
}

function parseJson(text) {
  const raw = String(text || '');
  const start = raw.search(/[\[{]/);
  if (start < 0) return null;
  try { return JSON.parse(raw.slice(start)); } catch { return null; }
}

function rowsFrom(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.result)) return value.result;
  if (value && typeof value === 'object') return [value];
  return [];
}

function idFrom(row) {
  return row && (row.uuid || row.database_id || row.id || '');
}

function named(rows, name) {
  return rows.find((row) => {
    const label = String(row.name || row.database_name || '');
    return label.toLowerCase() === name;
  });
}

let toml = readFileSync(tomlPath, 'utf8');
const database = /^database_name\s*=\s*"([^"]+)"/m.exec(toml)[1];
if (toml.includes(PLACEHOLDER)) {
  if (run(['whoami'], { silent: true, allowFail: true }).status !== 0) {
    console.error('Cloudflare login required. Run: npx wrangler login');
    process.exit(1);
  }
  let id = '';
  const listed = run(['d1', 'list', '--json'], { silent: true, allowFail: true });
  const found = named(rowsFrom(parseJson(listed.stdout)), database);
  id = idFrom(found);
  if (!id) {
    const info = run(['d1', 'info', database, '--json'], { silent: true, allowFail: true });
    id = idFrom(parseJson(info.stdout));
  }
  if (!id) {
    const created = run(['d1', 'create', database], { silent: true, allowFail: true });
    const blob = `${created.stdout || ''}\n${created.stderr || ''}`;
    const match = blob.match(/database_id\s*=\s*"([0-9a-f-]{36})"/i)
      || blob.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    if (!match) {
      process.stderr.write(blob);
      console.error(`Could not find or create the D1 database ${database}.`);
      process.exit(created.status || 1);
    }
    id = match[1];
  }
  toml = toml.replaceAll(PLACEHOLDER, id);
  writeFileSync(tomlPath, toml);
  console.log(`Using D1 database ${database} (${id})`);
}

run(['d1', 'execute', 'DB', '--remote', '--yes', '--file=./schema.sql']);
run(['deploy']);
