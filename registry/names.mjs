// The operator's hand on short names and reported sites. The phones cannot do any of this; it
// changes the directory's tables directly, with the Cloudflare login of whoever runs it.
//
//   (npm run name:party for pocketweb.party, npm run name for a relay of your own)
//   npm run name -- who cocacola            who holds it
//   npm run name -- give cocacola <site id> hand it to that site (64 hex characters, from its long link)
//   npm run name -- hold cocacola           keep it from everyone
//   npm run name -- free cocacola           make it available again
//   npm run name -- waitlist                the waiting list from the front page: counts by phone, then everyone
//   npm run name -- reports                 reported sites, most reported first, then the latest reports
//   npm run name -- brought <site id>       the sites this site brought, and who brought it
//   npm run name -- block <site id> [why]   stop relaying a site; its name is held back
//   npm run name -- listings [town]         the directory's listings: towns with counts, or one town's listings
//   npm run name -- unlist <site id>        take a listing down (block does it too)
//   npm run name -- unblock <site id>       relay it again (its name stays held until you free it)
import { spawnSync } from 'node:child_process';
import { townKey } from './src/index.js';

const args = process.argv.slice(2), config = args[0] === '--config' ? args.splice(0, 2)[1] : 'wrangler.toml';
const [action, name, id, ...why] = args;
const fail = (text) => { console.error(text); process.exit(1); };
const now = Math.floor(Date.now() / 1000);
const isId = (s) => /^[0-9a-f]{64}$/.test(s || '');
let sql;
if (action === 'listings') {
  // The key is letters, digits and hyphens only, so it can go into the statement.
  const key = townKey([name, id, ...why].filter(Boolean).join(' '));
  sql = key
    ? `SELECT l.id, l.category, l.country, l.town, l.title, l.line, datetime(l.seen, 'unixepoch') AS seen FROM listings l WHERE l.town_key='${key}' ORDER BY l.country, l.category, l.title LIMIT 100`
    : `SELECT country, town_key, count(*) AS listings FROM listings GROUP BY country, town_key ORDER BY listings DESC LIMIT 40`;
} else if (action === 'unlist') {
  if (!isId(name)) fail('The site id is the 64 characters after /s/ in the long link.');
  sql = `DELETE FROM listings WHERE id='${name}'`;
} else if (action === 'waitlist') {
  sql = `SELECT device, count(*) AS people FROM waitlist GROUP BY device; SELECT email, phone, device, brought_by, datetime(created, 'unixepoch') AS joined FROM waitlist ORDER BY created`;
} else if (action === 'reports') {
  sql = `SELECT r.site, count(*) AS reports, count(DISTINCT r.reporter) AS people, group_concat(DISTINCT r.reason) AS reasons, datetime(max(r.created), 'unixepoch') AS latest, b.id IS NOT NULL AS blocked FROM reports r LEFT JOIN blocked b ON b.id=r.site GROUP BY r.site ORDER BY reports DESC, max(r.created) DESC LIMIT 30; SELECT datetime(created, 'unixepoch') AS at, site, reason, note FROM reports ORDER BY created DESC LIMIT 20`;
} else if (action === 'brought') {
  if (!isId(name)) fail('The site id is the 64 characters after /s/ in the long link.');
  sql = `SELECT b.site, m.name, datetime(b.created, 'unixepoch') AS at, k.id IS NOT NULL AS blocked FROM brought b LEFT JOIN names m ON m.id=b.site LEFT JOIN blocked k ON k.id=b.site WHERE b.bringer='${name}' ORDER BY b.created DESC; SELECT bringer AS brought_by FROM brought WHERE site='${name}'`;
} else if (action === 'block' || action === 'unblock') {
  // The id goes into SQL, so only its shape gets through; the reason has its quotes doubled.
  if (!isId(name)) fail('The site id is the 64 characters after /s/ in the long link.');
  const reason = [id, ...why].filter(Boolean).join(' ').slice(0, 200).replace(/'/g, "''");
  // Its name stays in the table as held, so nobody else takes it by surprise.
  sql = action === 'block'
    ? `INSERT OR REPLACE INTO blocked (id,reason,created) VALUES ('${name}','${reason}',${now}); DELETE FROM listings WHERE id='${name}'; UPDATE names SET id='held:'||name WHERE id='${name}'`
    : `DELETE FROM blocked WHERE id='${name}'`;
} else {
  // Both values go into SQL, so only these shapes get through.
  if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(name || '')) fail('A name is 3 to 32 small letters, digits or hyphens.');
  if (action === 'who') sql = `SELECT name, id, datetime(claimed, 'unixepoch') AS since FROM names WHERE name='${name}'`;
  else if (action === 'give') {
    if (!isId(id)) fail('The site id is the 64 characters after /s/ in the long link.');
    // One name per site: whatever that site held before is given back.
    sql = `DELETE FROM names WHERE id='${id}' OR name='${name}'; INSERT INTO names (name,id,claimed) VALUES ('${name}','${id}',${now})`;
  } else if (action === 'hold') sql = `DELETE FROM names WHERE name='${name}'; INSERT INTO names (name,id,claimed) VALUES ('${name}','held:${name}',${now})`;
  else if (action === 'free') sql = `DELETE FROM names WHERE name='${name}'`;
  else fail('Use: who <name> | give <name> <site id> | hold <name> | free <name> | reports | waitlist | brought <site id> | listings [town] | unlist <site id> | block <site id> [reason] | unblock <site id>');
}

const run = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--config', config, '--remote', '--command', sql], { stdio: 'inherit' });
process.exit(run.status ?? 1);
