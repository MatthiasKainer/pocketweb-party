// Bugs found on real Androids (15 and 12) by tapping through the app, December 2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = path.join(__dirname, '../app/src/main/assets/ui');
const app = fs.readFileSync(path.join(ui, 'app.js'), 'utf8');
function words(lang) {
  const g = { navigator: { languages: [lang] }, Intl }; g.globalThis = g; vm.createContext(g);
  for (const f of ['i18n.js', 'i18n/en.js', 'i18n/de.js']) vm.runInContext(fs.readFileSync(path.join(ui, f), 'utf8'), g);
  g.PocketI18n.set('');
  return g.PocketI18n;
}

test('what the engine refuses is said in the app\'s language', () => {
  const de = words('de-DE'), en = words('en-GB');
  assert.equal(de.say('Give a start time like 18:00.'), 'Gib eine Startzeit an, zum Beispiel 18:00.');
  assert.match(de.say('An answer needs 1 to 600 characters.'), /1 bis 600 Zeichen/);
  assert.match(de.say('Link 3: a web address starts with https://, for example https://instagram.com/yourname.'), /^Link 3: Eine/);
  assert.equal(en.say('Give a start time like 18:00.'), 'Give a start time like 18:00.');
  assert.equal(de.say('Schon deutsch.'), 'Schon deutsch.');
});

test('every message the row editors can refuse with has German words', () => {
  const de = words('de-DE'), src = fs.readFileSync(path.join(__dirname, '../../mobile-core/src/kit_rows.rs'), 'utf8').split('#[cfg(test)]')[0];
  const said = [...src.matchAll(/(?:Err\(|ok_or\(|format!\()"([A-Z{][^"]*\.)"/g)].map(m => m[1].replace(/\{[^}]*\}/g, '7')).filter(x => / /.test(x));
  assert.ok(said.length > 5);
  for (const x of said) assert.notEqual(de.say(x), x, 'no German words for: ' + x);
});

test('half an emoji never leaves the page', () => {
  const src = /function wholeText\(value\) \{.*\}/.exec(app)[0];
  const whole = vm.runInNewContext('(' + src + ')');
  assert.equal(whole('Rad 🚲'.slice(0, 5)), 'Rad ');
  assert.equal(whole('Rad 🚲 ok'), 'Rad 🚲 ok');
  assert.equal(whole('🚲'.slice(1) + 'x'), 'x');
});

test('a business name that contains what it is stays whole', () => {
  const g = {}; new Function('globalThis', 'module', fs.readFileSync(path.join(ui, 'seed.js'), 'utf8'))(g, undefined);
  const S = g.PocketSeed;
  for (const x of ['Käthe Müllers Fahrradwerkstatt & Café', 'Bäckerei & Restaurant Huber', 'Studio Yoga', 'Rad und Tat']) assert.equal(S.onlyName(x), true, x);
  for (const x of ['Leeds Chess Club, we meet Tuesdays', 'my bakery in Linz', 'Tom repariert Fahrräder']) assert.equal(S.onlyName(x), false, x);
  // Also in a description: a name never ends in "&".
  assert.equal(S.name('Bäckerei & Restaurant Huber, seit 1950').name, 'Bäckerei & Restaurant Huber');
});
