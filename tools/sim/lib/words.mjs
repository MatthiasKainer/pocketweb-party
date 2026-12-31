// I18n.kt: the phone side's words from android/app/src/main/assets/i18n/<lang>.json, in the app's language (the choice the
// screen sends with "language", kept in the phone's preferences as `lang`; else the phone's language, --locale; else English).
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../../android/app/src/main/assets/i18n');
const cache = {};
export const supported = ['en', 'de'];
export const pick = tag => { const base = String(tag || '').toLowerCase().split(/[-_]/)[0]; return supported.includes(base) ? base : ''; };
const load = lang => cache[lang] || (cache[lang] = existsSync(join(dir, lang + '.json')) ? JSON.parse(readFileSync(join(dir, lang + '.json'), 'utf8')) : {});

/** words('de')('n.knock.title', { name: 'Ana' }); a key the language lacks comes from English. */
export function words(lang) {
  const l = pick(lang) || 'en', locale = l === 'en' ? 'en-GB' : l;
  const w = (key, vars = {}) => {
    let m = Object.prototype.hasOwnProperty.call(load(l), key) ? load(l)[key] : load('en')[key];
    if (m === undefined) return key;
    if (m && typeof m === 'object') m = m[new Intl.PluralRules(locale).select(Number(vars.n) || 0)] ?? m.other;
    return String(m).replace(/\{(\w+)\}/g, (all, k) => k in vars ? (typeof vars[k] === 'number' ? new Intl.NumberFormat(locale).format(vars[k]) : String(vars[k])) : all);
  };
  w.lang = l; w.locale = locale;
  return w;
}
