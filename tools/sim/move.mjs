#!/usr/bin/env node
// End-to-end check with two relays: a site moves from pocketweb.party to other.example while it is online. Its visitors are sent
// on, a site that follows it follows along, and it can come back. Exits non-zero on the first failure.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pocketweb-sim-move-')), port = process.env.PORT || '9180';
const sim = (...a) => execFileSync('node', [join(here, 'sim.mjs'), ...a, '--dir', dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
let step = 0, failed = false;
const ok = msg => console.log(`ok ${++step}  ${msg}`);
async function until(what, fn, tries = 40) {
  let last = '';
  for (let i = 0; i < tries; i++) { try { last = fn(); if (last) return last; } catch (e) { last = String(e.message || e); } await sleep(250); }
  throw new Error(`Timed out waiting for: ${what} (${last})`);
}
const has = (target, text) => sim('text', target).split('--- tappable ---')[0].includes(text);
const said = (phone, id) => sim('eval', phone, `document.getElementById('${id}').textContent`);
const visit = url => { sim('goto', 'visitor', url); return JSON.parse(sim('eval', 'visitor', 'location.hostname')); };
async function publish(phone, title) {
  await until('home screen', () => sim('text', phone).toLowerCase().includes('what is your site for?'));
  sim('tap', phone, '#new-site');
  sim('tap', phone, '#content-chat button[data-kit=""]');
  sim('fill', phone, '#content-answer', title);
  sim('tap', phone, 'Send message');
  sim('tap', phone, 'Make my site');
  await until('editor', () => has(phone, title) && has(phone, 'on this phone'));
  sim('tap', phone, '#open-publish');
  await until('publish sheet', () => has(phone, 'Publish my site'));
  sim('tap', phone, '#do-publish');
  sim('tap', phone, '#terms-ok');
  await until('live screen', () => has(phone, 'is online while PocketWeb is open') || has(phone, 'stays online after you close the app'));
  sim('tap', phone, '#published-close');
  sim('tap', phone, '#back-home');
}
async function move(phone, to, result) {
  sim('tap', phone, '#menu-btn'); sim('tap', phone, '#host-btn');
  sim('fill', phone, '#host-input', to); sim('tap', phone, '#host-look');
  await until('what the other host says', () => sim('eval', phone, "document.getElementById('host-offer').hidden") === 'false');
  if (process.env.SHOT && to === 'other.example') console.log(sim('shot', phone));
  sim('tap', phone, '#host-go');
  await until('moved', () => said(phone, 'host-note').includes(result), 120);
}
try {
  sim('start', '--phones', '2', '--hosts', 'other.example', '--port', port);
  await publish('phone1', 'Moving Ann'); await publish('phone2', 'Staying Ben');
  ok('two sites are online at pocketweb.party');
  await until('short name', () => { visit('https://movingann.pocketweb.party/'); return has('visitor', 'Moving Ann'); });
  sim('tap', 'phone2', '#dash-follow'); sim('fill', 'phone2', '#follow-address', 'movingann'); sim('key', 'phone2', 'Enter');
  sim('tap', 'phone2', '#follow-quiet');
  await until('followed', () => has('phone2', 'Moving Ann'));
  ok('the second follows the first');

  await move('phone1', 'https://Other.example/near', 'movingann.other.example');
  ok('the first moved to other.example, with its short name');
  await until('site at the new host', () => { visit('https://movingann.other.example/?new=1'); return has('visitor', 'Moving Ann'); });
  const at = visit('https://movingann.pocketweb.party/?old=1');
  if (!at.startsWith('movingann.other.example')) throw new Error('the old link led to ' + at);
  if (!has('visitor', 'Moving Ann')) throw new Error('the old link does not show the site');
  ok('the old link leads to the site at the new host');

  sim('read-following', 'phone2');
  const known = JSON.parse(sim('cat', 'phone2', 'site-hosts.json').replace(/^[^{]*/, ''));
  if (!Object.values(known).includes('other.example')) throw new Error('the follower did not follow: ' + JSON.stringify(known));
  ok('the follower follows it there');

  // The app opens again: it is still at the new host, and online.
  sim('close-app', 'phone1'); sim('open-app', 'phone1');
  await until('dashboard', () => has('phone1', 'movingann.other.example'));
  await until('online after opening again', () => { visit('https://movingann.other.example/?again=1'); return has('visitor', 'Moving Ann'); });
  ok('after the app opens again it is online at the new host');

  await move('phone1', 'pocketweb.party', 'movingann.pocketweb.party');
  const back = visit('https://movingann.other.example/?back=1');
  if (!back.startsWith('movingann.localhost')) throw new Error('the way back led to ' + back);
  if (!has('visitor', 'Moving Ann')) throw new Error('the site is not back');
  ok('it moved back, and links of the second host lead home');
} catch (e) {
  failed = true;
  console.error('FAIL at step ' + (step + 1) + ': ' + (e.stderr || e.message));
  try { console.error(sim('log', '--tail', '25')); } catch {}
} finally {
  try { sim('stop'); } catch {}
  if (!process.env.SHOT) rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? 'MOVE FAILED' : `MOVE PASSED (${step} checks)`);
process.exit(failed ? 1 : 0);
