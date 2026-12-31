// The app's languages: every catalogue complete and consistent with English, no English shown without a key, the mechanism
// (plurals, numbers, dates, the phone's language), the German starter sites and German descriptions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { untranslated } = require('../../tools/i18n/html.cjs');

const MAIN = path.join(__dirname, '../app/src/main');
const UI = path.join(MAIN, 'assets/ui');
const read = f => fs.readFileSync(f, 'utf8');
const load = (g, ...files) => { for (const f of files) new Function('globalThis', 'module', 'window', 'self', read(path.join(UI, f)))(g, undefined, g, g); return g; };
const holes = v => (JSON.stringify(v).match(/\{\w+\}/g) || []).sort();
const LANGS = fs.readdirSync(path.join(UI, 'i18n')).map(f => f.replace(/\.js$/, ''));

// Same keys as English, same placeholders, plural objects with at least `other` (and `one` where English has it).
function same(name, en, other) {
  assert.deepEqual(Object.keys(en).filter(k => !(k in other)), [], name + ': keys missing');
  assert.deepEqual(Object.keys(other).filter(k => !(k in en)), [], name + ': keys English does not have');
  for (const [k, v] of Object.entries(en)) {
    const o = other[k];
    assert.equal(typeof o, typeof v, name + ' ' + k + ': shape');
    if (v && typeof v === 'object') for (const form of Object.keys(v)) assert.ok(form in o || form !== 'other', name + ' ' + k + ': plural ' + form);
    assert.deepEqual(holes(o), holes(v), name + ' ' + k + ': placeholders');
  }
}

test('every app catalogue has every English key, with the same placeholders', () => {
  // Read the catalogues through add() so the test sees exactly what the app sees.
  const seen = {}; load({ PocketI18n: { add: (l, m) => { seen[l] = m; } } }, ...LANGS.map(l => 'i18n/' + l + '.js'));
  assert.ok(seen.en && seen.de, 'English and German are there');
  for (const l of LANGS) if (l !== 'en') same('ui/i18n/' + l, seen.en, seen[l]);
});

test('the phone side has every English key in every language', () => {
  const dir = path.join(MAIN, 'assets/i18n'), en = JSON.parse(read(path.join(dir, 'en.json')));
  for (const f of fs.readdirSync(dir)) if (f !== 'en.json') same('assets/i18n/' + f, en, JSON.parse(read(path.join(dir, f))));
  // Every key the Kotlin code asks for by name is in English.
  const kt = fs.readdirSync(path.join(MAIN, 'java/dev/pocketweb/app')).filter(f => f.endsWith('.kt')).map(f => read(path.join(MAIN, 'java/dev/pocketweb/app', f))).join('\n');
  const asked = [...new Set([...kt.matchAll(/\bw\("([a-zA-Z]\w*\.[\w.-]+)"/g)].map(m => m[1]))];
  assert.ok(asked.length > 100);
  assert.deepEqual(asked.filter(k => !(k in en)), [], 'Kotlin asks for keys English does not have');
});

test('index.html shows no English without a key, and every key it names exists', () => {
  const html = read(path.join(UI, 'index.html'));
  const left = untranslated(html).map(x => x.text);
  assert.deepEqual(left, [], 'English in index.html without data-t/data-th/data-ta');
  // Words a stylesheet shows come from the catalogue too (css.<name> keys as var(--t-name)).
  for (const f of fs.readdirSync(UI).filter(f => f.endsWith('.css'))) assert.deepEqual(read(path.join(UI, f)).match(/content:\s*"[^"]*[A-Za-z]{2}[^"]*"/g) || [], [], f + ' shows English from CSS');
  const seen = {}; load({ PocketI18n: { add: (l, m) => { seen[l] = m; } } }, 'i18n/en.js');
  const keys = [...html.matchAll(/data-th?="([^"]+)"/g)].map(m => m[1]).concat([...html.matchAll(/data-ta="([^"]+)"/g)].flatMap(m => m[1].split(';').map(p => p.split(':')[1])));
  assert.deepEqual(keys.filter(k => !(k in seen.en)), [], 'index.html names keys English does not have');
  // And every key the ui scripts ask for by name.
  const js = fs.readdirSync(UI).filter(f => f.endsWith('.js') && !f.startsWith('kits')).map(f => read(path.join(UI, f))).join('\n');
  const asked = [...new Set([...js.matchAll(/\b[tT]\('([a-zA-Z][\w.-]*)'/g)].map(m => m[1]))].filter(k => k !== 'x' && !k.endsWith('.')); // 'enq.' + n: a prefix
  assert.ok(asked.length > 200);
  assert.deepEqual(asked.filter(k => !(k in seen.en)), [], 'ui scripts ask for keys English does not have');
});

test('the mechanism: the phone’s language, the owner’s choice, plurals, numbers, dates and lists', () => {
  const g = load({ navigator: { languages: ['de-AT', 'en-GB'] } }, 'i18n.js', 'i18n/en.js', 'i18n/de.js');
  const I = g.PocketI18n;
  assert.equal(I.set(''), 'de');
  assert.equal(I.locale, 'de-AT', 'the phone’s own region for dates');
  assert.equal(I.t('week.followers', { n: 1 }), '1 neue Website folgt dir');
  assert.equal(I.t('week.followers', { n: 3 }), '3 neue Websites folgen dir');
  assert.match(I.num(1234.5), /^1\D234,5$/);
  assert.equal(I.date(new Date(Date.UTC(2026, 4, 2, 12)), { day: 'numeric', month: 'long', timeZone: 'UTC' }), '2. Mai');
  assert.equal(I.list(['a', 'b', 'c']), 'a, b und c');
  assert.equal(I.set('en'), 'en');
  assert.equal(I.t('week.followers', { n: 3 }), '3 new followers');
  assert.equal(I.list(['a', 'b', 'c']), 'a, b and c');
  // A key a language lacks falls back to English; an unknown language to English.
  assert.equal(I.set('fr'), 'de', 'an unsupported choice follows the phone');
  g.navigator.languages = ['fr-FR'];
  assert.equal(I.set(''), 'en');
});

test('the German starter sites match the English ones in everything but the words', () => {
  const g = load({}, 'kits.de.js', 'kits.js');
  const shape = kits => kits.map(k => ({ id: k.id, ic: k.ic, theme: k.theme, layout: k.layout, pages: k.pages.map(p => ({ slug: p.slug, sections: (p.sections || []).map(s => s.kind) })) }));
  for (const l of Object.keys(g.PocketKitsByLang)) assert.deepEqual(shape(g.PocketKitsByLang[l]), shape(g.PocketKitsByLang.en), l + ' kits');
  assert.deepEqual(Object.keys(g.PocketKitWords.de).sort(), g.PocketKitsByLang.en.map(k => k.id).sort());
  assert.ok(g.PocketCafeMenu.de && g.PocketCafeMenu.de.length);
});

test('a German description becomes a German site’s facts', () => {
  const g = load({}, 'seed.js');
  const s = g.PocketSeed.read('Fensterputzer Tom in Bretten, Mo–Fr 8–17 Uhr, ab 40 €, 0171 2345678', '', 'de');
  assert.equal(s.name, 'Tom');
  assert.equal(s.tagline, 'Fensterputzer in Bretten');
  assert.equal(s.phone, '0171 2345678');
  assert.equal(s.from, '40\u00a0€');
  assert.deepEqual(s.hours.map(r => r[0] + '-' + r[1]), ['08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '-', '-']);
});
