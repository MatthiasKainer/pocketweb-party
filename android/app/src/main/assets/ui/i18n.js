/* The app's words. One catalogue per language in i18n/<lang>.js (English is the source), keyed by stable ids.
   A message is a string with {name} placeholders, or {one, other, ...} chosen by Intl.PluralRules with vars.n.
   The language is the owner's choice from the menu ('' = the phone's), else English. */
(function (g) {
  'use strict';
  var cats = {}, order = [];
  var I = g.PocketI18n = {
    choice: '', lang: 'en', locale: 'en',
    // The host this site is at: {host} in any message, unless the call names another.
    host: 'pocketweb.party',
    add: function (lang, messages) { if (!cats[lang]) order.push(lang); cats[lang] = messages; },
    supported: function () { return order.slice(); },
    has: function (key, lang) { return Object.prototype.hasOwnProperty.call(cats[lang || I.lang] || {}, key); },
    // The language a tag like "de-AT" or "en_GB" is read in, if there is a catalogue for it.
    pick: function (tag) {
      var base = String(tag || '').toLowerCase().split(/[-_]/)[0];
      return cats[base] ? base : '';
    },
    phone: function () {
      var nav = g.navigator || {};
      var list = (nav.languages && nav.languages.length ? nav.languages : [nav.language]).filter(Boolean);
      for (var i = 0; i < list.length; i++) if (I.pick(list[i])) return { lang: I.pick(list[i]), tag: list[i] };
      return { lang: 'en', tag: 'en' };
    },
    // choice '' follows the phone; Intl uses the phone's own region when it speaks the chosen language (de-AT dates in Vienna).
    set: function (choice) {
      I.choice = I.pick(choice) || '';
      var phone = I.phone();
      I.lang = I.choice || phone.lang;
      I.locale = phone.lang === I.lang ? phone.tag : I.lang;
      if (g.document && g.document.documentElement) g.document.documentElement.lang = I.lang;
      return I.lang;
    },
    t: function (key, vars, lang) {
      var m = msg(key, lang || I.lang);
      if (m && typeof m === 'object') m = m[plural(vars && vars.n, lang)] || m.other;
      return fill(m == null ? key : m, vars, lang);
    },
    // A ready plural phrase for a count: t('x', {n}) where the catalogue holds {one, other}.
    num: function (n, opts, lang) { try { return new Intl.NumberFormat(loc(lang), opts).format(n); } catch (e) { return String(n); } },
    date: function (d, opts, lang) {
      var t = d instanceof Date ? d : new Date(d);
      try { return t.toLocaleDateString(loc(lang), opts); } catch (e) { return t.toDateString(); }
    },
    time: function (d, opts, lang) {
      var t = d instanceof Date ? d : new Date(d);
      try { return t.toLocaleTimeString(loc(lang), opts || { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
    },
    // "3 minutes ago" (v < 0) or "in 2 days": Intl.RelativeTimeFormat, always with a number.
    rel: function (v, unit, lang) {
      try { return new Intl.RelativeTimeFormat(loc(lang), { numeric: 'always' }).format(v, unit); } catch (e) { return Math.abs(v) + ' ' + unit + (Math.abs(v) === 1 ? '' : 's') + (v < 0 ? ' ago' : ''); }
    },
    // "a, b and c": the joining words come from the catalogue (list.sep, list.and), so a language says it its own way.
    list: function (items, lang) {
      var l = (items || []).filter(function (x) { return x !== '' && x != null; });
      return l.length < 2 ? l.join('') : l.slice(0, -1).join(I.t('list.sep', null, lang)) + I.t('list.and', null, lang) + l[l.length - 1];
    },
    // Static words in index.html: data-t (text), data-th (markup from the catalogue), data-ta="attr:key;attr:key".
    apply: function (root) {
      var doc = root || g.document;
      if (!doc || !doc.querySelectorAll) return;
      Array.prototype.forEach.call(doc.querySelectorAll('[data-t]'), function (n) { n.textContent = I.t(n.getAttribute('data-t')); });
      Array.prototype.forEach.call(doc.querySelectorAll('[data-th]'), function (n) { n.innerHTML = I.t(n.getAttribute('data-th')); });
      Array.prototype.forEach.call(doc.querySelectorAll('[data-ta]'), function (n) {
        n.getAttribute('data-ta').split(';').forEach(function (pair) {
          var at = pair.indexOf(':');
          if (at > 0) n.setAttribute(pair.slice(0, at), I.t(pair.slice(at + 1)));
        });
      });
      // Words the stylesheet shows (content: var(--t-name)): every css.<name> key, as a quoted CSS string on the root.
      var top = doc.documentElement;
      if (top && top.style && top.style.setProperty) Object.keys(cats.en || {}).forEach(function (k) {
        if (k.indexOf('css.') === 0) top.style.setProperty('--t-' + k.slice(4), JSON.stringify(String(I.t(k))));
      });
    }
  };
  function msg(key, lang) {
    var c = cats[lang] || {};
    if (Object.prototype.hasOwnProperty.call(c, key)) return c[key];
    return Object.prototype.hasOwnProperty.call(cats.en || {}, key) ? cats.en[key] : null;
  }
  function loc(lang) { return lang && lang !== I.lang ? lang : I.locale; }
  function plural(n, lang) {
    try { return new Intl.PluralRules(loc(lang)).select(Number(n) || 0); } catch (e) { return Number(n) === 1 ? 'one' : 'other'; }
  }
  function fill(text, vars, lang) {
    return String(text).replace(/\{(\w+)\}/g, function (all, name) {
      if (!vars || !Object.prototype.hasOwnProperty.call(vars, name)) return name === 'host' ? I.host : all;
      var v = vars[name];
      return typeof v === 'number' ? I.num(v, null, lang) : String(v);
    });
  }
  // The site engine speaks English. What it refuses is said in the app's language; {} stands for a part that changes.
  var engine = {};
  I.engine = function (lang, words) {
    engine[lang] = Object.keys(words).map(function (k) { return [new RegExp('^' + k.split('{}').map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('(.*?)') + '$'), words[k]]; });
  };
  I.say = function (message) {
    var text = String(message == null ? '' : message), all = engine[I.lang] || [];
    for (var i = 0; i < all.length; i++) {
      var m = all[i][0].exec(text);
      if (m) return all[i][1].replace(/\{(\d)\}/g, function (x, n) { return m[n] || ''; });
    }
    return text;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
