// The relay's words in each language: src/i18n/<lang>.js, one file per language with the same keys as en.js. A value is a
// string with {name} placeholders (filled as given: escape a visitor's words before passing them), {one, other} chosen by
// Intl.PluralRules with {n}, a list (the knock lines) or a function (the rules page). A third language is one more file
// here and one more line in LANGS.
import en from './i18n/en.js';
import de from './i18n/de.js';
export const LANGS={en,de};
export const supported=Object.keys(LANGS);
const LOCALES={en:'en-GB',de:'de-DE'};
// A language tag ("de-AT", "DE") as one of ours, or ''.
export const pick=tag=>{const l=String(tag||'').trim().toLowerCase().split(/[-_]/)[0];return supported.includes(l)?l:''};
// words('de')('away.title', {name}) ; .lang, .locale, .num(n), .date(date, options).
export function words(lang){
 const l=pick(lang)||'en',cat=LANGS[l],locale=LOCALES[l]||l;
 const t=(key,vars={})=>{
  let m=Object.hasOwn(cat,key)?cat[key]:en[key];
  if(m===undefined)return key;
  if(typeof m==='function'||Array.isArray(m))return m;
  if(m&&typeof m==='object')m=m[new Intl.PluralRules(locale).select(Number(vars.n)||0)]??m.other;
  return String(m).replace(/\{(\w+)\}/g,(all,k)=>k in vars?(typeof vars[k]==='number'?t.num(vars[k]):String(vars[k])):all);
 };
 t.lang=l;t.locale=locale;
 t.num=n=>new Intl.NumberFormat(locale).format(n);
 t.date=(d,o)=>d.toLocaleDateString(locale,{timeZone:'UTC',...o});
 return t;
}
// The language of the relay's own pages: ?lang= (remembered in a cookie), else the cookie, else the browser's Accept-Language,
// else English. `remember` is the cookie to set when ?lang= chose it.
export function chosen(request,url){
 const asked=pick(url.searchParams.get('lang'));
 if(asked)return {lang:asked,remember:'pw_lang='+asked+'; Path=/; Max-Age=31536000; Secure; SameSite=Lax'};
 const kept=pick((/(?:^|;\s*)pw_lang=([a-z]{2,3})(?:;|$)/.exec(request.headers.get('cookie')||'')||[])[1]);
 if(kept)return {lang:kept,remember:''};
 const wanted=String(request.headers.get('accept-language')||'').split(',').map((p,i)=>{const [tag,...o]=p.trim().split(';');const q=o.map(x=>/^\s*q=([\d.]+)/.exec(x)).find(Boolean);return {l:pick(tag),q:q?Number(q[1]):1,i}})
  .filter(x=>x.l&&x.q>0).sort((a,b)=>b.q-a.q||a.i-b.i);
 return {lang:wanted.length?wanted[0].l:'en',remember:''};
}
