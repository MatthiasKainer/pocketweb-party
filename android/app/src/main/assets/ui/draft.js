/* Draft helpers shared by the app shell. The on-device model is not wired;
   a prompt becomes a pocketweb.edit.v1 plan, same as the previous Create preview action. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PocketDraft = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Default words for a site without them, in the app's language (i18n.js) when it is loaded.
  function W(key) { var I = (typeof globalThis !== 'undefined' ? globalThis : this).PocketI18n; return I ? I.t(key) : key; }
  var RESERVED = { index: 1, search: 1, wander: 1, assets: 1, pages: 1, style: 1, manifest: 1, collections: 1 };

  function safeHttpUrl(url) {
    var rest = null;
    if (url.indexOf('https://') === 0) rest = url.slice(8);
    else if (url.indexOf('http://') === 0) rest = url.slice(7);
    else return false;
    if (!rest || rest.length > 300) return false;
    for (var i = 0; i < rest.length; i++) {
      var c = rest.charCodeAt(i);
      var ok = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ||
        '. / ? = & % - _ ~ : # +'.indexOf(rest.charAt(i)) !== -1;
      if (!ok) return false;
    }
    return true;
  }

  function tokenize(raw) {
    var src = String(raw == null ? '' : raw);
    var out = [];
    var i = 0;
    function pushText(s) {
      if (!s) return;
      var last = out[out.length - 1];
      if (last && last.t === 'text') last.v += s;
      else out.push({ t: 'text', v: s });
    }
    while (i < src.length) {
      if (src.slice(i, i + 2) === '**') {
        var endB = src.indexOf('**', i + 2);
        if (endB > i + 2 && src.slice(i + 2, endB).indexOf('\n') === -1) {
          out.push({ t: 'strong', v: src.slice(i + 2, endB) });
          i = endB + 2;
          continue;
        }
      }
      if (src.charAt(i) === '*') {
        var endE = src.indexOf('*', i + 1);
        var body = endE > i ? src.slice(i + 1, endE) : '';
        if (endE > i + 1 && body.indexOf('\n') === -1 && body.indexOf('*') === -1) {
          out.push({ t: 'em', v: body });
          i = endE + 1;
          continue;
        }
      }
      if (src.charAt(i) === '[') {
        var close = src.indexOf(']', i + 1);
        if (close > i + 1 && src.charAt(close + 1) === '(') {
          var endL = src.indexOf(')', close + 2);
          if (endL > close + 2) {
            var label = src.slice(i + 1, close);
            var href = src.slice(close + 2, endL);
            if (label && safeHttpUrl(href)) {
              out.push({ t: 'link', v: label, href: href });
              i = endL + 1;
              continue;
            }
          }
        }
      }
      pushText(src.charAt(i));
      i++;
    }
    return out;
  }

  function planFromPrompt(words) {
    var text = String(words || '').trim();
    var title = text.slice(0, 90) || W('draft.site');
    return {
      schema: 'pocketweb.edit.v1',
      site_title: title,
      pages: [{ slug: 'my-page', title: title, paragraphs: [text.slice(0, 3500)] }]
    };
  }

  function clip(value, limit) {
    var text = String(value == null ? '' : value).replace(/\u0000/g, '').trim();
    if (!text) text = W('draft.note');
    return text.length > limit ? text.slice(0, limit).trim() : text;
  }

  // Words the owner may leave empty (the line under the name, a page's lead, a section's heading or words): empty stays empty,
  // never a filler like "Note" or "Welcome." that would then be published.
  function soft(value, limit) {
    var text = String(value == null ? '' : value).replace(/\u0000/g, '').trim();
    return text.length > limit ? text.slice(0, limit).trim() : text;
  }
  function isSite(plan) {
    return !!(plan && plan.pages && plan.pages[0] && (plan.schema === 'pocketweb.site.v2' || plan.pages[0].heading != null || plan.pages[0].intro != null));
  }

  function draftFromPlan(plan) {
    if (isSite(plan)) {
      return {
        site_title: plan.title || W('draft.site'),
        tagline: plan.tagline || '',
        theme: plan.theme || 'editorial',
        design: plan.design || {},
        // The sign before the name: undefined is the "✳", "" none.
        mark: typeof plan.mark === 'string' ? plan.mark : undefined,
        pages: (plan.pages || []).map(function (p) {
          var sections = (p.sections || []).map(function (section) { return Object.assign({}, section); });
          var paragraphs = [String(p.intro || '')];
          sections.forEach(function (section) { paragraphs.push(String(section.text || '')); });
          var media = [];
          var videos = [];
          (p.sections || []).forEach(function (section) {
            if (section.image) media.push(section.image);
            if (section.video) videos.push(section.video);
            (section.images || []).forEach(function (src) { if (media.indexOf(src) < 0) media.push(src); });
          });
          return {
            slug: p.slug,
            title: p.heading || p.title || W('draft.untitled'),
            nav: p.title || W('draft.page'),
            styles: p.styles || {},
            parent: p.parent || '',
            content_type: p.content_type || '',
            paragraphs: paragraphs,
            sections: sections,
            media: media,
            videos: videos
          };
        })
      };
    }
    var pages = (plan.pages || []).map(function (p) {
      return {
        slug: p.slug,
        title: p.title || W('draft.untitled'),
        nav: p.title || W('draft.page'),
        paragraphs: (p.paragraphs || []).map(function (x) { return String(x); })
      };
    });
    return { site_title: plan.site_title || plan.title || W('draft.site'), tagline: plan.tagline || '', theme: plan.theme || 'warm', pages: pages };
  }

  function mergeDraft(plan, draft) {
    var base = {
      schema: 'pocketweb.site.v2',
      title: clip(draft.site_title || W('draft.site'), 90),
      tagline: soft(draft.tagline != null ? draft.tagline : plan && plan.tagline, 240),
      theme: draft.theme || (plan && plan.theme) || 'warm',
      pages: []
    };
    if (draft.design || (plan && plan.design)) base.design = draft.design || plan.design;
    if (plan && plan.phone_country) base.phone_country = plan.phone_country;
    var mark = typeof draft.mark === 'string' ? draft.mark : plan && plan.mark;
    if (typeof mark === 'string') base.mark = mark;
    var previous = (plan && plan.pages) || [];
    (draft.pages || []).slice(0, 206).forEach(function (page) {
      var prior = null;
      previous.forEach(function (candidate) { if (candidate.slug === page.slug) prior = candidate; });
      var extras = (page.paragraphs || []).slice(1, 7);
      var sections = extras.map(function (text, index) {
        var old = page.sections ? (page.sections[index] || {}) : (prior && prior.sections && prior.sections[index] || {});
        var section = { title: soft(old.title, 100), text: soft(text, 950) };
        if (old.image) section.image = old.image;
        if (old.video) section.video = old.video;
        if (old.kind) section.kind = old.kind;
        if (old.styles) section.styles = old.styles;
        if (old.rows && old.rows.length) section.rows = old.rows;
        if (old.images && old.images.length) section.images = old.images.slice(0, 12);
        return section;
      });
      base.pages.push({
        slug: page.slug,
        title: clip(page.nav || (prior && prior.title) || page.title, 70),
        heading: clip(page.title || W('draft.untitled'), 110),
        intro: soft(page.paragraphs && page.paragraphs[0], 480),
        sections: sections,
        styles: page.styles || (prior && prior.styles) || {},
        parent: page.parent || (prior && prior.parent) || undefined,
        content_type: page.content_type || (prior && prior.content_type) || undefined
      });
    });
    return base;
  }

  function planFromDraft(draft) {
    return {
      schema: 'pocketweb.edit.v1',
      site_title: String(draft.site_title || W('draft.site')).slice(0, 200),
      pages: (draft.pages || []).slice(0, 20).map(function (p) {
        return {
          slug: p.slug,
          title: String(p.title || W('draft.untitled')).slice(0, 180),
          paragraphs: (p.paragraphs || []).slice(0, 20).map(function (x) { return String(x).slice(0, 3500); })
        };
      })
    };
  }

  function addressFromTitle(title) {
    var words = String(title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    var s = '';
    for (var i = 0; i < words.length; i++) {
      if ((s + words[i]).length > 24 && s) break;
      s += words[i];
      if (s.length >= 12) break;
    }
    s = s.replace(/[^a-z0-9]/g, '').slice(0, 32);
    return s || 'mysite';
  }

  // TODO(registry): there is no directory lookup. This only checks the label shape.
  function checkAddress(slug) {
    var available = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(String(slug || ''));
    return { available: available, source: 'local-format' };
  }

  function slugify(title) {
    var s = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
    if (!s || RESERVED[s]) s = 'page';
    return s;
  }

  function uniqueSlug(draft, base) {
    var used = {};
    (draft.pages || []).forEach(function (p) { used[p.slug] = 1; });
    if (!used[base]) return base;
    for (var i = 2; i < 40; i++) {
      var cut = base.slice(0, 28);
      var next = cut + '-' + i;
      if (!used[next]) return next;
    }
    return base.slice(0, 40) + '-x';
  }

  function shortenParagraph(text) {
    var t = String(text || '').trim();
    var m = t.match(/^[\s\S]*?[.!?](?:\s|$)/);
    if (m && m[0].trim().length < t.length && m[0].trim().length > 0) return m[0].trim();
    if (t.length > 90) {
      var cut = t.slice(0, 90).replace(/\s+\S*$/, '').trim();
      return (cut || t.slice(0, 90)) + '…';
    }
    return t;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function inlineHtml(raw) {
    return tokenize(raw).map(function (tok) {
      if (tok.t === 'em') return '<em>' + escapeHtml(tok.v) + '</em>';
      if (tok.t === 'strong') return '<strong>' + escapeHtml(tok.v) + '</strong>';
      if (tok.t === 'link') return '<a href="' + escapeHtml(tok.href) + '">' + escapeHtml(tok.v) + '</a>';
      return escapeHtml(tok.v);
    }).join('');
  }

  function standaloneHtml(draft) {
    var title = escapeHtml(draft.site_title || W('draft.site'));
    var pages = draft.pages || [];
    var links = pages.filter(function (p) { return p.slug.indexOf('note-') !== 0; }).map(function (p) {
      return '<a href="pages/' + escapeHtml(p.slug) + '.html">' + escapeHtml(p.title) + '</a>';
    }).join('');
    var first = pages[0];
    var body = '';
    if (first) {
      body = '<h1>' + inlineHtml(first.title) + '</h1>' +
        (first.paragraphs || []).map(function (p) { return '<p>' + inlineHtml(p) + '</p>'; }).join('') +
        '<div class="art"></div>';
    }
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      title + '</title><link rel="stylesheet" href="style.css"></head><body><nav><a href="./">' + title + '</a>' + links +
      '</nav><main><p class="eyebrow">' + escapeHtml(W('draft.corner')) + '</p>' + body + '</main></body></html>';
  }

  return {
    safeHttpUrl: safeHttpUrl,
    tokenize: tokenize,
    planFromPrompt: planFromPrompt,
    draftFromPlan: draftFromPlan,
    planFromDraft: planFromDraft,
    mergeDraft: mergeDraft,
    isSite: isSite,
    addressFromTitle: addressFromTitle,
    checkAddress: checkAddress,
    slugify: slugify,
    uniqueSlug: uniqueSlug,
    shortenParagraph: shortenParagraph,
    escapeHtml: escapeHtml,
    inlineHtml: inlineHtml,
    standaloneHtml: standaloneHtml
  };
});
