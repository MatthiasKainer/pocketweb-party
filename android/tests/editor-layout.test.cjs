// The editor draws the page with the published page's own rules: layout-editor.css is generated from
// mobile-core/src/base-published.css and layout-published.css (node mobile-core/generate-design.cjs --check fails when it
// is stale). These checks keep hand-written editor rules from drifting away from it again.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ui = f => fs.readFileSync(path.join(__dirname, '../app/src/main/assets/ui', f), 'utf8');

test('the editor loads the generated layout rules after its own and before the design tokens', () => {
  const html = ui('index.html');
  const at = f => html.indexOf('href="' + f + '"');
  assert.ok(at('app.css') >= 0 && at('app.css') < at('layout-editor.css') && at('layout-editor.css') < at('design.css'));
});

test('the rules testers saw differ come from the published page: cover above the name, the mark, a menu that wraps', () => {
  const css = ui('layout-editor.css');
  assert.match(css, /\.site:where\(\[data-layout=showcase\]:not\(\.s-article\)\) \.s-art\{order:-1/);
  assert.match(css, /\.site \.s-logo i\{color:var\(--accent\)\}/);
  assert.match(css, /\.site \.s-nav \.s-links\{display:flex!important;flex-wrap:wrap/);
  assert.match(css, /@media\(max-width:700px\)\{\n\.site \.s-nav\{align-items:flex-start;flex-direction:column\}/);
  // Opening hours, prices and forms take a whole row of a grid of cards (the rule is on the slot that holds the section).
  assert.match(css, /\.site:where\(\[data-layout\]\) \.s-sections>\.s-section-slot\.s-wide\{grid-column:1\/-1\}/);
});

test('the editor has no layout rules of its own and nothing that overrides the menu, name or header by force', () => {
  const css = ui('app.css');
  assert.equal(/\[data-layout=(?!grid\]|stack\])/.test(css), false, 'layout rules belong in the published CSS');
  for (const rule of css.match(/[^{}]+\{[^{}]*!important[^{}]*\}/g) || [])
    assert.equal(/\.s-(links|nav|logo|hero|art|h)\b/.test(rule.split('{')[0]), false, rule.trim());
});

test('showing the recovery words does not count as written down: only the owner’s “I have written them down” does', () => {
  const kt = fs.readFileSync(path.join(__dirname, '../app/src/main/java/dev/pocketweb/app/MainActivity.kt'), 'utf8');
  const show = kt.slice(kt.indexOf('private fun showRecoveryPhrase'), kt.indexOf('private fun askRecoveryPhrase'));
  // The buttons' words come from the phone side's catalogue (assets/i18n/en.json).
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, '../app/src/main/assets/i18n/en.json'), 'utf8'));
  const key = words => Object.keys(en).find(k => en[k] === words);
  const confirm = show.indexOf('setPositiveButton(w("' + key('I have written them down') + '"))');
  assert.ok(confirm > 0 && show.indexOf('putLong("backup_words"') > confirm, 'backup_words is set only in the confirm button');
  assert.ok(show.includes('setNegativeButton(w("' + key('Not yet') + '"),null)'));
});
