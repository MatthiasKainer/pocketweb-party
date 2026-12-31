#!/usr/bin/env node
// End-to-end check of the simulator: new site from a template, edit a heading, add a section, publish,
// visit as a visitor, knock, see the knock in the app. Exits non-zero on the first failure.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'pocketweb-sim-smoke-'));
const sim = (...a) => execFileSync('node', [join(here, 'sim.mjs'), ...a, '--dir', dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
let step = 0;
const ok = msg => console.log(`ok ${++step}  ${msg}`);
async function until(what, fn, tries = 40) {
  let last = '';
  for (let i = 0; i < tries; i++) {
    try { last = fn(); if (last) return last; } catch (e) { last = String(e.message || e); }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for: ${what}`);
}
const has = (target, text) => sim('text', target).split('--- tappable ---')[0].includes(text);
let failed = false;
try {
  console.log(sim('start', '--phones', '1').split('\n')[0]);
  ok('simulator started');
  await until('home screen', () => sim('text', 'phone1').toLowerCase().includes('what is your site for?'));
  ok('home screen shows');

  sim('tap', 'phone1', '#new-site');
  sim('tap', 'phone1', '#content-chat button[data-kit=""]');
  sim('fill', 'phone1', '#content-answer', 'Smoke Test Journal');
  sim('tap', 'phone1', 'Send message');
  sim('tap', 'phone1', 'Make my site');
  await until('editor with the new site', () => has('phone1', 'Smoke Test Journal') && has('phone1', 'on this phone'));
  ok('site built from a template');

  sim('select', 'phone1', 'Smoke Test Journal', '--in', 'h1[data-slug]');
  sim('type', 'phone1', 'Edited Heading');
  sim('key', 'phone1', 'Tab');
  await until('edited heading', () => has('phone1', 'Edited Heading'));
  ok('heading edited');

  sim('tap', 'phone1', 'Add something here');
  sim('tap', 'phone1', 'Ask for a call back');
  await until('new section', () => has('phone1', 'Leave your number and say what it is about.'));
  ok('section added');

  sim('tap', 'phone1', '#open-publish');
  await until('publish sheet', () => has('phone1', 'Publish my site'));
  sim('tap', 'phone1', '#do-publish');
  sim('tap', 'phone1', '#terms-ok');
  await until('live screen', () => has('phone1', 'is online while PocketWeb is open') || has('phone1', 'stays online after you close the app'));
  ok('published');

  await until('site served as a visitor', () => { sim('goto', 'visitor', 'https://smoketestjournal.pocketweb.party/'); return has('visitor', 'Edited Heading'); });
  ok('visitor sees the published site');

  // The phone goes away (Keep online off), so the visitor gets the away page with the Knock button.
  sim('tap', 'phone1', '#published-close');
  sim('tap', 'phone1', '#back-home');
  sim('tap', 'phone1', '#dash-edit');
  sim('tap', 'phone1', '#open-publish');
  sim('tap', 'phone1', '#keep-awake');
  sim('close-app', 'phone1');
  await until('away page', () => { sim('goto', 'visitor', 'https://smoketestjournal.pocketweb.party/?away=1'); return has('visitor', 'Away right now'); });
  ok('visitor sees the away page');
  sim('tap', 'visitor', 'Knock');
  await until('knock notification', () => sim('notifications', 'phone1').includes('Someone knocked on your door'));
  ok('the phone got the knock notification');

  // Tapping the notification opens the app (as Android does); hosting resumes and the dashboard shows.
  sim('tap-notification', 'phone1', /\[(\d+)\] Someone knocked/.exec(sim('notifications', 'phone1'))[1]);
  await until('app reopened on the dashboard', () => has('phone1', 'Edit site'));
  ok('tapping the knock notification opens the app on the dashboard');
  await until('hosting again', () => { sim('goto', 'visitor', 'https://smoketestjournal.pocketweb.party/?back=1'); return has('visitor', 'Edited Heading'); });
  ok('the site is online again after the app opened');
} catch (e) {
  failed = true;
  console.error('FAIL at step ' + (step + 1) + ': ' + (e.stderr || e.message));
  try { console.error(sim('log', '--tail', '25')); } catch {}
} finally {
  try { sim('stop'); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? 'SMOKE FAILED' : `SMOKE PASSED (${step} checks)`);
process.exit(failed ? 1 : 0);
