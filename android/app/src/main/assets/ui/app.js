(function () {
  var D = window.PocketDraft;
  var P = window.PocketProgress;
  var Design = window.PocketDesign;
  var Content = window.PocketContent;
  var Retro = window.PocketRetro, Presets = window.PocketPresets;
  // The app's words (i18n.js, i18n/<lang>.js): the owner's choice from the menu, else the phone's language.
  var I18N = window.PocketI18n, T = I18N.t;
  I18N.set((function () { try { return localStorage.getItem('pocketweb.lang') || ''; } catch (e) { return ''; } })());
  I18N.apply();
  // The kinds of entry (content.js) and the look's names (presets.js) as the owner reads them; ids and aliases stay.
  function localized(key, own) { return I18N.has(key, 'en') ? T(key) : own; }
  var contentMatch = Content.match;
  Content = Object.assign({}, Content, { match: function (words) {
    // Requests are read in every language the app has (content.<id>.aliases, separated by |).
    var more = {}; Content.types.forEach(function (t) { more[t.id] = []; I18N.supported().forEach(function (l) { var k = 'content.' + t.id + '.aliases'; if (I18N.has(k, l)) more[t.id] = more[t.id].concat(T(k, null, l).toLowerCase().split('|')); }); });
    var m = contentMatch(words, more);
    return m && { type: Content.types.find(function (t) { return t.id === m.type.id; }), seed: m.seed };
  }, types: Content.types.map(function (t) {
    var k = 'content.' + t.id + '.';
    return Object.assign({}, t, { label: localized(k + 'label', t.label), collection: localized(k + 'collection', t.collection), summary: localized(k + 'summary', t.summary),
      slots: t.slots.map(function (s, n) { return Object.assign({}, s, { title: localized(k + 's' + n + '.title', s.title), question: localized(k + 's' + n + '.question', s.question) }); }) });
  }) });
  var pending = new Map();
  var seq = 0;
  var session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  var saveQueue = Promise.resolve();
  var saveVersion = 0;
  var SUBS = [
    [T('load.sub1a'), T('load.sub1b')],
    [T('load.sub2a'), T('load.sub2b')],
    [T('load.sub3a'), T('load.sub3b')],
    [T('load.sub4a'), T('load.sub4b')],
    [T('load.sub5a'), T('load.sub5b')]
  ];
  var state = {
    screen: 'home',
    plan: null,
    draft: null,
    pageSlug: null,
    selected: null,
    address: '',
    visibility: 'public',
    keepAwake: true,
    published: false,
    bytes: 0,
    sequence: 0,
    liveUrl: '',
    publicAddress: '',
    wifiUrl: '',
    visitors: 0,
    bytesServed: 0,
    uptimeSecs: 0,
    hosting: false,
    preview: false,
    previewToken: 0,
    previewHtml: '',
    prompt: '',
    p: 0,
    editDone: false,
    editError: null,
    activeRequest: null,
    cancelRequested: false,
    phaseMessage: '',
    buildToken: 0,
    hold: false,
    subIndex: 0,
    subTimer: 0,
    saved: true,
    addKind: 'section',
    insertAt: null,
    linkRange: null,
    rewriteField: '',
    jobContext: null,
    canUndo: false,
    canRedo: false,
    historyBusy: false,
    renderVersion: 0,
    errors: [],
    interview: null,
    collectionPages: {},
    loadingDraft: null,
    loadingSlug: '',
    interviewWaiting: false,
    modelHint: false,
    agentHistory: [],
    recentMedia: null,
    assistantOpen: false,
    modelReady: null,
    down: false
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // The language the site's visitors read (its plan.lang, set when it was made): the words the preview shows as the engine would.
  function siteLang() { var l = (state.plan && state.plan.lang) || (state.draft && state.draft.lang) || 'en'; return I18N.pick(l) || 'en'; }
  function el(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    return n;
  }
  function svgPlus(w) {
    return '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  }
  function svgSpark(w) {
    return '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg>';
  }

  function native(method, params) {
    var id = session + ':' + (++seq);
    var isGeneration = method === 'build' || method === 'update' || method === 'createContent';
    var timeout = isGeneration ? 270000 : method === 'dictate' ? 120000 : method === 'publish' ? 90000 : 30000;
    var request = new Promise(function (resolve) {
      var timer;
      function finish(payload) {
        clearTimeout(timer);
        pending.delete(id);
        var result = payload || {};
        // Following by a name that is not there, and a note to a site whose guestbook is off, are said where they happened, not as errors.
        // A build or change that failed says so on its own card.
        if (result.error && method !== 'build' && method !== 'update' && method !== 'dictate' && method !== 'interviewQuestion' && !result.no_model && method !== 'followingAdd' && !result.guestbook_off) errorToast(result.error);
        if (result.warning) errorToast(result.warning);
        updateHistory(result);
        // The phone answered a status: its lists (knocks, notes, requests) are here from now on, not only the copy the app kept.
        if (method === 'status' && !result.error) state.heard = true;
        resolve(result);
      }
      pending.set(id, finish);
      timer = setTimeout(function () {
        finish({ error: T('err.engineSilent', { method: method }) });
        if (isGeneration) native('cancel', { requestId: id });
      }, timeout);
      var msg = JSON.stringify({ id: id, method: method, params: params || {} }, function (key, value) { return typeof value === 'string' ? wholeText(value) : value; });
      try {
        if (window.PocketBridge && window.PocketBridge.post) window.PocketBridge.post(msg);
        else if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pocket) window.webkit.messageHandlers.pocket.postMessage(msg);
        else finish(localNative(method, params || {}));
      } catch (e) {
        finish({ error: T('err.engineUnreachable', { error: e.message || String(e) }) });
      }
    });
    request.requestId = id;
    return request;
  }
  window.PocketNative = {
    __resolve: function (id, payload) {
      var fn = pending.get(String(id));
      if (!fn) return; // Ignore late or duplicate callbacks.
      var data = payload;
      if (typeof payload === 'string') {
        try { data = JSON.parse(payload); } catch (e) { data = { error: payload }; }
      }
      fn(data || {});
    }
  };

  function loadLocal() {
    try { return JSON.parse(localStorage.getItem('pocketweb.shell') || 'null'); }
    catch (e) { return null; }
  }
  function saveLocal() {
    try {
      localStorage.setItem('pocketweb.shell', JSON.stringify({
        plan: state.plan, draft: state.draft, address: state.address, visibility: state.visibility,
        keepAwake: state.keepAwake, published: state.published, bytes: state.bytes, sequence: state.sequence,
        interview:state.interview, pageSlug:state.pageSlug,
        agentHistory:state.agentHistory, recentMedia:state.recentMedia,
        lookedAt: state.lookedAt, broughtKnown: state.broughtKnown,
        marks: state.marks, handled: state.handled, titles: state.titles, backupOffered: state.backupOffered, heldListing: state.heldListing,
        replies: state.replies, phoneCountry: state.phoneCountry, newSite: state.newSite
      }));
    } catch (e) {}
  }
  function pagePhotos(plan,slug,index){
    var photos=[];
    (plan&&plan.pages||[]).forEach(function(page){
      if(slug&&page.slug!==slug)return;
      (page.sections||[]).forEach(function(section,i){
        if(index!=null&&i!==index)return;
        [section.image].concat(section.images||[]).forEach(function(photo){
          if(typeof photo==='string'&&/^media\/[A-Za-z0-9-]+\.jpg$/.test(photo)&&photos.indexOf(photo)<0)photos.push(photo);
        });
      });
    });
    return photos;
  }
  function rememberNewMedia(before,after){
    if(!before||!after)return;
    var known=pagePhotos(before),added=[];
    (after.pages||[]).forEach(function(page){
      var fresh=pagePhotos(after,page.slug).filter(function(photo){return known.indexOf(photo)<0;});
      if(fresh.length)added.push({page:page.slug,photos:fresh.slice(-3)});
    });
    if(added.length){
      state.recentMedia=added.find(function(a){return a.page===state.pageSlug;})||added[added.length-1];
      rememberTurn(T('agent.addedPhoto',{n:state.recentMedia.photos.length}),state.recentMedia.page,'saved',T('agent.photoAdded'));
    }
    pruneRecentMedia(after);
  }
  function pruneRecentMedia(plan){
    if(!state.recentMedia)return;
    var known=pagePhotos(plan,state.recentMedia.page);
    state.recentMedia.photos=state.recentMedia.photos.filter(function(p){return known.indexOf(p)>=0;});
    if(!state.recentMedia.photos.length)state.recentMedia=null;
  }
  function selectedPhotoContext(){
    var selection=state.selected;
    if(selection&&selection.slug===state.pageSlug){
      var index=selection.field==='section-title'?Number(selection.index):selection.field==='p'&&Number(selection.index)>0?Number(selection.index)-1:-1;
      if(index>=0){
        var photos=pagePhotos(state.plan,selection.slug,index);
        if(photos.length)return {page:selection.slug,photos:photos.slice(0,3)};
      }
    }
    pruneRecentMedia(state.plan);
    return state.recentMedia;
  }
  function editorContext(){
    return {history:state.agentHistory.slice(-8),recent_media:selectedPhotoContext()};
  }
  function rememberTurn(request,page,outcome,reply){
    state.agentHistory.push({request:String(request||'').slice(0,1600),page:page||'',outcome:outcome,reply:String(reply||'').slice(0,1200)});
    state.agentHistory=state.agentHistory.slice(-12);
    saveLocal();
  }
  function resetAgentContext(){
    state.agentHistory=[];state.recentMedia=null;state.assistantOpen=false;
  }
  function paintAssistantHistory(){
    var panel=$('assistant-history'),log=$('assistant-log');
    panel.hidden=!state.agentHistory.length;
    panel.open=state.assistantOpen;
    log.textContent='';
    state.agentHistory.forEach(function(turn){
      var page=pageBySlug(turn.page),label=page?(page.nav||page.title):'';
      if(turn.request)bubble(log,'user',(label?'['+label+'] ':'')+turn.request);
      if(turn.reply)bubble(log,'assistant',turn.reply);
    });
    if(panel.open)log.scrollTop=log.scrollHeight||99999;
  }
  function localNative(method, params) {
    if (method === 'build' || method === 'update' || method === 'createContent') return { error: T('err.noEngine') };
    if (method === 'edit') {
      var prev = loadLocal() || {};
      prev.draft = D.draftFromPlan(params.plan);
      prev.bytes = JSON.stringify(params.plan).length;
      prev.published = false;
      localStorage.setItem('pocketweb.shell', JSON.stringify(prev));
      return { ok: true, pages: params.plan.pages.length, bytes: prev.bytes, local: true };
    }
    if (method === 'publish') {
      var stored = loadLocal() || {};
      stored.published = true;
      stored.sequence = (stored.sequence || 0) + 1;
      stored.prefs = params;
      stored.address = params.address;
      localStorage.setItem('pocketweb.shell', JSON.stringify(stored));
      // TODO(hosting): browser preview does not sign. The device shell calls Rust publish.
      return { ok: true, sequence: stored.sequence, bytes: stored.bytes || 0, local: true };
    }
    if (method === 'status') {
      var cur = loadLocal();
      if (!cur || !cur.draft) return { published: false, draft: null, bytes: 0, sequence: 0, local: true };
      return {
        published: !!cur.published, sequence: cur.sequence || 0, bytes: cur.bytes || 0,
        draft: cur.plan || D.mergeDraft(null, cur.draft), prefs: cur.prefs || null, local: true
      };
    }
    if (method === 'read') {
      var site = loadLocal();
      if (!site || !site.draft) return { error: 'not found' };
      return { html: D.standaloneHtml(site.draft), local: true };
    }
    if (method === 'identity') return { error: T('err.noNative') };
    if (method === 'models') return { ready: true };
    if (method === 'nameFree') return { offline: true };
    if (method === 'interviewQuestion') return {question: params.next};
    if (method === 'dictate') return { error: T('err.noVoice') };
    if (method === 'copy') {
      if (navigator.clipboard) navigator.clipboard.writeText(params.text || '').catch(function () {});
      return { ok: true };
    }
    if (method === 'shareImage') return { ok: true };
    if (method === 'share') {
      if (navigator.share) navigator.share({ title: 'PocketWeb', url: params.text, text: params.text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(params.text || '').catch(function () {});
      return { ok: true };
    }
    // TODO(media): pocketweb.edit.v1 cannot store photos or video.
    if (method === 'addMedia') return { todo: true, message: T('err.noMedia') };
    // TODO(hosting): screen-off hosting is not started from the UI shell.
    if (method === 'setKeepAwake') return { todo: true, stored: true };
    return { error: 'unknown action' };
  }

  var toastTimer = 0, toastAt = 0;
  // A toast may carry one action, such as Undo right after removing something. It sits in the notices stack, never over a sheet.
  function toast(message, action) {
    var node = $('toast');
    toastAt = Date.now();
    node.textContent = String(message || '');
    if (action) {
      var b = el('button', 'toast-action'); b.type = 'button'; b.textContent = action.label;
      b.addEventListener('click', function () { node.hidden = true; action.run(); });
      node.appendChild(b);
    }
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.hidden = true; }, 8000);
  }
  // A note that was read goes with the next tap elsewhere: it never sits over what the person does next.
  // While a sheet is up the page behind it is not tapped: a sheet that only shows or asks closes, one with something typed in stays.
  // The look sheet is meant to be used with the site in view.
  ['pointerdown', 'mousedown', 'click'].forEach(function (kind) {
    document.addEventListener(kind, function (event) {
      if (!document.querySelectorAll || !event.target || !event.target.closest || !event.target.closest('main.app')) return;
      var sheet = Array.prototype.slice.call(document.querySelectorAll('.id-sheet')).filter(function (x) { return !x.hidden && x.id !== 'look-sheet'; })[0];
      if (!sheet) return;
      event.preventDefault(); event.stopPropagation();
      if (kind !== 'click' || sheet.querySelector('input:not([type=checkbox]),textarea,select')) return;
      var close = sheet.querySelector('[id$="-cancel"],[id$="-close"]');
      if (close) close.click(); else sheet.hidden = true;
    }, true);
  });
  document.addEventListener('click', function (event) { var node = $('toast'); if (!node.hidden && Date.now() - toastAt > 1500 && !(event.target && event.target.closest && event.target.closest('#toast'))) node.hidden = true; }, true);

  // Errors and partial-success warnings never disappear automatically.
  // Keep the full recent messages, including failures from the native bridge.
  // What the directory answers, in the app's own words: never its raw message.
  var PLAIN = [
    [/already knocked on this site today/, 'plain.knockedToday'],
    [/too many knocks today/, 'plain.knockLimit'],
    [/too many notes today/, 'plain.noteLimit'],
    [/too many sites credited from this address today/, 'plain.creditLimit'],
    [/too many (requests|changes)[^]*minute/, 'plain.minuteLimit'],
    [/too many changes today/, 'plain.listingLimit'],
    [/^that site is not here$/, 'plain.notHere'],
    [/^that site was removed$/, 'plain.removed'],
    [/^this site was removed$/, 'plain.ownRemoved'],
    [/^publish (your site|the site) first$/, 'plain.publishFirst'],
    [/^invalid signature/, 'plain.badSignature'],
    [/could not be sent; try again later/, 'plain.notSent'],
    [/only a site less than 14 days old/, 'plain.broughtTooOld'],
    [/already named who brought it/, 'plain.broughtTwice'],
    [/^you cannot (knock on|sign|bring) your own|^you cannot bring yourself/, 'plain.ownSite']
  ];
  function plainWords(text) {
    for (var i = 0; i < PLAIN.length; i++) if (PLAIN[i][0].test(text)) return T(PLAIN[i][1]);
    return text;
  }
  // A text cut to a length can end in half an emoji, which is no valid text for the phone side.
  function wholeText(value) { return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (x) { return x.length === 2 ? x : ''; }); }
  function errorToast(message) {
    message = I18N.say(message);
    var words = plainWords(String(message || '').trim());
    if (!words) return;
    if (state.errors.indexOf(words) < 0) state.errors.push(words);
    if (state.errors.length > 8) state.errors.shift();
    $('error-message').textContent = state.errors.join('\n\n');
    $('error-toast').hidden = false;
  }
  function dismissErrors() {
    state.errors = [];
    $('error-message').textContent = '';
    $('error-toast').hidden = true;
  }
  function updateHistory(res) {
    if (res && typeof res.can_undo === 'boolean') state.canUndo = res.can_undo;
    if (res && typeof res.can_redo === 'boolean') state.canRedo = res.can_redo;
    if (res && res.plan) refreshServed();
    paintHistory();
  }
  function paintHistory() {
    $('editor-undo').disabled = !state.canUndo || state.historyBusy;
    $('editor-redo').disabled = !state.canRedo || state.historyBusy;
    $('undo-btn').disabled = !state.canUndo || state.historyBusy;
    $('redo-btn').disabled = !state.canRedo || state.historyBusy;
  }
  async function travelHistory(method) {
    if (state.historyBusy || state.screen === 'loading') return;
    if (method === 'undo' && !state.canUndo || method === 'redo' && !state.canRedo) return;
    flushEditable();
    state.historyBusy = true;
    paintHistory();
    try {
      await saveQueue;
      var before = state.plan;
      var res = await native(method, {});
      if (res.error) { errorToast(res.error); return; }
      clearRewrite();
      reloadFrom(res);
      // Say what was taken back (or done again), so nobody has to hunt for it.
      // The change itself is named: for Undo it went from the restored site to the one before Undo.
      if (res.plan) toast(method === 'undo' ? T('toast.undone', { what: changeWords(res.plan, before) }) : T('toast.redone', { what: changeWords(before, res.plan) }));
      if(state.draft)rememberTurn(method==='undo'?T('agent.undo'):T('agent.redo'),state.pageSlug,'history','The saved site is now the source of truth.');
      state.selected = null;
      if (state.screen === 'editor') renderEditor();
    } catch (e) { errorToast(e.message || T('err.history')); }
    finally { state.historyBusy = false; paintHistory(); }
  }

  // A few plain words for the change from site a to site b: what it was, and on which page.
  function changeWords(a, b) {
    if (!a || !b) return T('change.last');
    var name = function (p) { return T('q', { text: String(p.title || p.heading || p.slug).replace(/\*/g, '') }); };
    var pa = a.pages || [], pb = b.pages || [], find = function (list, slug) { return list.find(function (p) { return p.slug === slug; }); };
    if (a.title !== b.title) return T('change.siteName');
    if (a.tagline !== b.tagline) return T('change.tagline');
    if (JSON.stringify(a.design || {}) !== JSON.stringify(b.design || {}) || a.theme !== b.theme) return T('change.look');
    if (JSON.stringify(a.alt || {}) !== JSON.stringify(b.alt || {})) return T('change.caption');
    var gone = pa.find(function (p) { return !find(pb, p.slug); }), added = pb.find(function (p) { return !find(pa, p.slug); });
    if (gone && !added) return T('change.pageOut', { page: name(gone) });
    if (added && !gone) return T('change.pageNew', { page: name(added) });
    if (pa.map(function (p) { return p.slug; }).join() !== pb.map(function (p) { return p.slug; }).join()) return T('change.menuOrder');
    for (var i = 0; i < pb.length; i++) {
      var x = find(pa, pb[i].slug), y = pb[i];
      if (!x || JSON.stringify(x) === JSON.stringify(y)) continue;
      var on = function (what) { return T('change.onPage', { what: what, page: name(y) }); };
      if (x.title !== y.title) return T('change.menuName', { page: name(y) });
      if (x.heading !== y.heading) return on(T('change.heading'));
      if (x.intro !== y.intro) return on(T('change.intro'));
      var sa = x.sections || [], sb = y.sections || [];
      if (sa.length !== sb.length) return on(sa.length > sb.length ? T('change.sectionOut') : T('change.sectionNew'));
      for (var j = 0; j < sb.length; j++) {
        if (JSON.stringify(sa[j]) === JSON.stringify(sb[j])) continue;
        var what = String(sb[j].title || sa[j].title || '').replace(/\*/g, '');
        var photos = function (s) { return JSON.stringify([s.image, s.images, s.video]); };
        var part = photos(sa[j]) !== photos(sb[j]) ? T('change.photos') : JSON.stringify(sa[j].rows) !== JSON.stringify(sb[j].rows) ? T('change.list') : T('change.words');
        return on(what && !sameText(what, y.heading) && !sameText(what, y.title) ? T('change.partIn', { part: part, section: what }) : part);
      }
      return on(T('change.some'));
    }
    return T('change.last');
  }
  function pageBySlug(slug) {
    var pages = (state.draft && state.draft.pages) || [];
    for (var i = 0; i < pages.length; i++) if (pages[i].slug === slug) return pages[i];
    return null;
  }
  // Running text, badges, stickers, a pet, a tune: beside the five content sections a page can hold (retro.rs KINDS).
  var TOYS = { ticker: 1, badges: 1, stickers: 1, pet: 1, tune: 1 };
  function contentSectionCount(page) {
    return (page.sections||[]).length ? page.sections.filter(function(s){return s.kind!=='collection'&&!TOYS[s.kind];}).length : Math.max(0,page.paragraphs.length-1);
  }
  function rootPages(draft) {
    return ((draft||state.draft) && (draft||state.draft).pages || []).filter(function(p){return !p.parent;});
  }
  // Pages of the person's own: Posts and Guestbook are made by the app and do not count toward the six.
  function ownPages() { return rootPages().filter(function (p) { return p.slug !== 'posts' && p.slug !== 'guestbook'; }).length; }
  function currentPage() {
    if (!state.draft || !state.draft.pages.length) return null;
    return pageBySlug(state.pageSlug) || state.draft.pages[0];
  }
    function publicUrl() {
      return state.liveUrl || '';
    }
    function formatServed(n) {
      n = Number(n) || 0;
      if (n <= 0) return '0 KB';
      if (n < 1048576) return Math.max(1, Math.round(n / 1024)) + ' KB';
      return (n / 1048576).toFixed(1) + ' MB';
    }
    function formatUptime(secs) {
      secs = Math.max(0, Number(secs) || 0);
      if (!state.hosting) return '—';
      if (secs < 60) return secs + 's';
      if (secs < 3600) return Math.floor(secs / 60) + 'm';
      return Math.floor(secs / 3600) + 'h ' + Math.floor((secs % 3600) / 60) + 'm';
    }
    // What this app can do and what Publish will ask for. Only a status answer carries
    // these, and it does so before there is a site, so they are read on their own.
    function applyAbilities(st) {
      if (typeof st.names==='boolean') state.names=st.names;
      if (st.host && typeof st.host === 'object') takeHost(st.host);
      if (typeof st.ask_battery==='boolean') state.askBattery=st.ask_battery;
      if (typeof st.ask_notify==='boolean') state.askNotify=st.ask_notify;
    }
    function applyHost(st) {
      if (!st) return;
      applyAbilities(st);
      if (st.public_address) state.publicAddress=st.public_address;
      if (typeof st.url==='string') state.wifiUrl=st.url;
      if (typeof st.public_url==='string') state.liveUrl=st.public_url || state.wifiUrl;
      else if (!state.liveUrl && st.url) state.liveUrl=st.url;
      if(st.hosting===false)state.liveUrl='';
      if (st.stats) {
        state.stats = st.stats;
        // The first count ever is the baseline, not news; a friend credited later stays news until put on the site or put aside.
        var credited = st.stats.budget && Array.isArray(st.stats.budget.sites) ? st.stats.budget.sites.map(function (x) { return x.id; }) : null;
        if (credited && !state.broughtSeen) { state.broughtSeen = credited; state.broughtKnown = credited; }
      }
      if (Array.isArray(st.guests)) state.guests = st.guests;
      if (Array.isArray(st.knocks)) state.knocks = st.knocks;
      // Only a phone that can report and block sends this list; elsewhere the buttons are left out.
      if (Array.isArray(st.blocked)) { state.blocked = st.blocked; $('ai-report-btn').hidden = false; }
      if (typeof st.brought_to === 'string') state.broughtTo = st.brought_to;
      if (typeof st.brought_to_id === 'string') state.broughtToId = st.brought_to_id;
      // Sites that said they follow this one, the phone's own counts for the week, what a push announced that is not here yet,
      // when the phone last reached the directory, and when a backup was made.
      if (Array.isArray(st.followers)) state.followers = st.followers;
      if (st.likes && typeof st.likes === 'object') state.likes = st.likes;
      if (st.likers && typeof st.likers === 'object') state.likers = st.likers;
      if (typeof st.push === 'boolean') state.push = st.push;
      if (st.week && typeof st.week === 'object') state.week = st.week;
      if (st.announced && typeof st.announced === 'object') state.announced = st.announced;
      if (typeof st.registry === 'string') { state.registry = st.registry; state.connectedAt = Number(st.connected_at) || 0; }
      if (typeof st.changed_at === 'number') state.changedAt = st.changed_at;
      // Visitors get this site and the working copy differs from what they get.
      if (typeof st.changed === 'boolean') state.changed = st.changed;
      if (st.backup && typeof st.backup === 'object') { state.backup = st.backup; if (!$('identity').hidden) $('identity-state').textContent = backupWords(); }
      if (st.brought_by && st.sequence && !st.brought_to && !broughtTried) { broughtTried = true; sendBrought(st.brought_by); }
      if (Array.isArray(st.views)) { state.views = st.views; state.viewsAt = Date.now(); }
      if (Array.isArray(st.callbacks)) state.callbacks = st.callbacks;
      if (st.away && !awayDirty) { state.away = st.away; fillAway(); }
      if (st.listing && !listDirty) { state.listing = st.listing; fillListing(); }
      if (typeof st.visitors === 'number') state.visitors = st.visitors;
      if (typeof st.bytes_served === 'number') state.bytesServed = st.bytes_served;
      if (typeof st.uptime_secs === 'number') state.uptimeSecs = st.uptime_secs;
      if (typeof st.hosting === 'boolean') state.hosting = st.hosting;
      if (typeof st.keep_awake === 'boolean') state.keepAwake = st.keep_awake;
      if (typeof st.down === 'boolean') state.down = st.down;
      if (Array.isArray(st.earlier)) { state.earlier = st.earlier; state.earlierOnline = !!st.earlier_online; paintEarlier(); }
      if (typeof st.new_site === 'boolean') state.newSite = st.new_site;
    }
  function formatKb(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return '1 KB';
    if (n < 1048576) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }

  function show(name) {
    flushTyping();
    // A note belongs to the screen it was shown on; a build or edit finishing on the editor keeps its notes.
    if (name !== state.screen && name !== 'loading' && !(name === 'editor' && state.screen === 'loading')) dismissErrors();
    $('menu-pop').hidden = true; $('menu-btn').setAttribute('aria-expanded', 'false');
    // The look sheet stays while the changed site is drawn under it. The dashboard's own sheets stay with it; a toast that was read goes with the screen it was about.
    ['look-sheet', 'rename-sheet', 'caption-sheet', 'helper-sheet', 'host-sheet', 'lang-sheet', 'identity'].forEach(function (id) { if (id !== 'look-sheet' || name !== state.screen) $(id).hidden = true; });
    if (name !== state.screen && Date.now() - toastAt > 2500) $('toast').hidden = true;
    state.screen = name;
    if (hostTimer) { clearInterval(hostTimer); hostTimer = 0; }
    if (name !== 'editor') { closeSheet(true); hideInterview(); }
    document.querySelectorAll('.screen').forEach(function (node) {
      node.classList.toggle('on', node.id === 'screen-' + name);
    });
    // The dashboard asks the phone at once: an edit marks the draft unpublished here while the phone keeps serving.
    if (name === 'home') { renderHome(); refreshHost(); hostTimer = setInterval(refreshHost, 15000); }
    if (name === 'editor') renderEditor();
    if (name === 'publish') renderPublish();
    if (name === 'published') {
      renderPublished();
      refreshHost();
      hostTimer = setInterval(refreshHost, 2000);
    }
  }

  // A preset's name (site-presets.json) in the app's words: preset.<group>.<id>, else the catalogue's own label.
  // A label inside a sentence: "Write blog post" in English; German keeps its capital nouns (style.lowerInSentence).
  function inSentence(label) { return T('style.lowerInSentence') === 'yes' ? label.toLowerCase() : label; }
  function presetLabel(group, item){ return localized('preset.' + group + '.' + item.id, item.label); }
  // A kit's label and hint in the app's language (kits.<lang>.js), else the kit's own English words.
  function kitWords(k){ var w = (window.PocketKitWords || {})[I18N.lang] || {}, own = w[k.id] || {}; return Object.assign({}, k, { label: own.label || k.label, hint: own.hint || k.hint }); }
  function chosenPreset(){
    return {archetype:$('site-type').value||'',layout:$('site-layout').value||'',theme:$('site-theme').value||'',world:$('site-world').value||''};
  }
  function populatePresets(){
    [['site-type',Presets.archetypes,'preset.autoType','archetypes'],['site-layout',Presets.layouts,'preset.autoLayout','layouts'],['site-theme',Presets.themes.filter(function(t){return !t.retro;}),'preset.autoTheme','themes']].forEach(function(group){
      var select=$(group[0]);select.textContent='';option(select,'',T(group[2]));
      group[1].forEach(function(item){option(select,item.id,presetLabel(group[3],item));});
      select.value='';
    });
    var worlds=$('site-world');worlds.textContent='';option(worlds,'',T('preset.autoWorld'));option(worlds,'none',T('look.world.none'));
    Retro.worlds.forEach(function(w){option(worlds,w.id,T('look.world.'+w.id));});
  }
  // The first screen offers every kind of site at once; "Something else" asks a few questions instead.
  (function paintKinds() {
    var grid = $('ideas');
    if (!grid) return;
    (window.PocketKits || []).map(kitWords).concat([{ id: '', label: T('kits.else'), hint: T('kits.elseHint'), ic: '…' }]).forEach(function (k) {
      var b = el('button', 'card'); b.type = 'button';
      if (k.id) b.dataset.startKit = k.id; else b.id = 'all-kits';
      var ic = el('span', 'ic'); ic.setAttribute('aria-hidden', 'true'); ic.textContent = k.ic;
      var words = el('span'), t = el('span', 't'), d = el('span', 'd'); t.textContent = k.label; d.textContent = k.hint; words.append(t, d);
      b.append(ic, words); grid.appendChild(b);
    });
  })();
  function renderHome() {
    paintEarlier();
    // Typing here with a site starts a new one: said before anything is replaced.
    $('home-hint').textContent = state.draft ? T(online() ? 'home.hintKeptOnline' : 'home.hintKept', { site: state.draft.site_title }) : T('home.hintExample');
    $('home-input').placeholder = state.draft ? T('home.describeNew') : T('h.home-input.describe-your-site');
    var label = $('sites-label');
    label.textContent = '';
    var b = el('b');
    if (!state.draft) {
      b.textContent = T('home.mySites');
      label.append(b, document.createTextNode(T('home.nothingLive')));
      $('sites-count').textContent = '0';
    } else {
      b.textContent = state.draft.site_title;
      label.append(b, document.createTextNode(state.published ? T('home.siteOnline') : T('home.siteNotOnline')));
      $('sites-count').textContent = '1';
    }
    renderDash();
  }

  // The directory's counts, cut to the last seven days (UTC). `days` is oldest first.
  function dashStats() {
    var raw = state.stats || {}, days = raw.days || {};
    var out = { total: raw.total || {}, days: [], week: { visitors: 0, visits: 0, away: 0, knocks: 0, feed: 0, pages: {}, sent: {}, came: {} } };
    var add = function (into, m) { Object.keys(m || {}).forEach(function (p) { into[p] = (into[p] || 0) + (Number(m[p]) || 0); }); };
    for (var i = 6; i >= 0; i--) {
      var key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10), d = days[key] || {};
      out.days.push({ key: key, visitors: d.visitors || 0 });
      ['visitors', 'visits', 'away', 'knocks', 'feed'].forEach(function (k) { out.week[k] += d[k] || 0; });
      add(out.week.pages, d.pages); add(out.week.sent, d.sent); add(out.week.came, d.came);
    }
    // People sent to friends' sites by the Friends block, and who came from theirs, per site, over the thirty days the directory keeps.
    out.month = { sent: {}, came: {} };
    Object.keys(days).forEach(function (k) { add(out.month.sent, days[k].sent); add(out.month.came, days[k].came); });
    out.today = days[out.days[6].key] || {};
    out.budget = raw.budget && raw.budget.day === out.days[6].key ? raw.budget : null;
    return out;
  }
  function pageName(path) {
    if (path === '/') return T('dash.home', null, siteLang()); // in the site's language, as its menu says it
    var slug = path.replace(/^.*\//, '').replace(/\.html$/, ''), page = pageBySlug(slug);
    return (page && page.title) || slug;
  }
  // "Right now": the page views of the last five minutes. The relay passes the phone no visitor token, so these are page views, not people.
  function renderNow(s) {
    var waited = (Date.now() - (state.viewsAt || Date.now())) / 1000, rows = [], seen = {};
    (state.views || []).forEach(function (v) {
      var age = v.age + waited;
      if (age >= 300) return;
      if (seen[v.path]) { seen[v.path].n++; return; }
      seen[v.path] = { title: v.title || pageName(v.path), path: v.path, age: age, n: 1 };
      rows.push(seen[v.path]);
    });
    var list = $('now-list'), total = rows.reduce(function (n, r) { return n + r.n; }, 0);
    list.textContent = '';
    $('now-box').classList.toggle('live', total > 0);
    $('now-head').textContent = total ? (total === 1 ? T('now.someone') : T('now.views', { n: total })) : s.today.visitors ? T('now.nobodyToday', { n: s.today.visitors }) : T('now.nobody');
    // Page views, not people, and the owner's own from another browser among them: said, so the two numbers are not read as one.
    $('now-own').hidden = !total;
    $('now-own').textContent = T('now.own');
    var base = onWeb(state.liveUrl) ? state.liveUrl.replace(/\/?$/, '/') : '';
    rows.forEach(function (r) {
      // A row opens the page being read, on the public site.
      var row = el('li'), open = el('button');
      open.type = 'button';
      open.textContent = r.title + (r.n > 1 ? T('now.rowViews', { n: r.n }) : '') + ' \u00b7 ' + (r.age < 60 ? T('time.justNow') : T('now.minAgo', { n: Math.round(r.age / 60) }));
      if (base) open.dataset.followOpen = base + r.path.replace(/^\//, '');
      row.append(open);
      list.append(row);
    });
  }
  // The dashboard is these two lists. A new number is a new entry; `s` comes from dashStats().
  // A visitor is one browser on one day (the directory keeps no more); the owner's own visits opened from this app are left out.
  var DASH_TILES = [
    { label: 'tile.today', value: function (s) { return s.today.visitors || 0; } },
    { label: 'tile.week', value: function (s) { return s.week.visitors; } },
    { label: 'tile.all', value: function (s) { return s.total.visitors || 0; } }
  ];
  var DASH_FACTS = [
    function (s) {
      if (!s.week.away) return '';
      // People who found the site closed are not visitors in the counts above; the fact says so, and what helps.
      return T('fact.away', { n: s.week.away });
    },
    // Visits are pages opened, so one visitor can make several: the fact says pages, not people.
    function (s) {
      var top = Object.keys(s.week.pages).sort(function (a, b) { return s.week.pages[b] - s.week.pages[a]; })[0];
      return top ? T('fact.mostRead', { page: pageName(top), n: s.week.pages[top] }) : '';
    },
    // The newest post, how often it was opened this week (the relay counts visits per page) and the hearts other sites gave it.
    function (s) {
      var post = latestPost();
      if (!post) return '';
      return T('fact.newestPost', { title: post.title || T('post.untitled'), reads: postReads(s, post) });
    },
    // Visitors who came from a friend's site by its Friends block.
    function (s) {
      var ids = Object.keys(s.week.came), n = ids.reduce(function (a, id) { return a + s.week.came[id]; }, 0);
      if (!n) return '';
      wantTitles(ids);
      var top = ids.sort(function (a, b) { return s.week.came[b] - s.week.came[a]; })[0];
      var from = nameOf(top, '', T('fact.aFriendsSite'));
      return ids.length > 1 ? T('fact.cameFromMany', { n: n, sites: T('fact.friendsSites', { n: ids.length }), site: from })
        : T('fact.cameFrom', { n: n, site: from });
    },
    function (s) { var b = s.budget; return b && (b.used >= b.limit * 0.8 || b.video >= b.videoLimit * 0.8) ? T('fact.budget', { used: b.used, limit: b.limit, video: b.video, videoLimit: b.videoLimit }) : ''; }
    // How often apps and feed readers checked the feed is not said: it counts machines, not people.
  ];
  // "read 6 times this week · ♥ 2": a post's reads (page views counted by the directory) and hearts (each a site that gave one).
  function postReads(s, post) {
    var n = s.week.pages['/pages/' + post.slug + '.html'] || 0, likes = ((state.likes || {})['/pages/' + post.slug + '.html']) || 0;
    return T('post.reads', { n: n }) + (likes ? ' \u00b7 \u2665 ' + T('post.hearts', { n: likes }) : '');
  }
  // "♥ 3": a tap shows who gave them (the sites' names, newest first), a second tap hides them again.
  function heartsButton(path) {
    var n = ((state.likes || {})[path]) || 0;
    if (!n) return null;
    var b = button('\u2665 ' + n, { likers: path }, 'dhearts');
    b.setAttribute('aria-label', T('like.whoLabel', { n: n }));
    return b;
  }
  function likersLine(path) {
    var names = (((state.likers || {})[path]) || []).map(function (x) { return currentName(x.from, x.name); }).filter(Boolean);
    var line = el('small', 'dlikers'); line.textContent = names.length ? T('like.who', { names: listNames(names) }) : '';
    return line;
  }
  // This site's posts, newest first: slug, title, when (seconds).
  function ownPosts() {
    return ((state.plan && state.plan.pages) || []).map(function (p) { var at = /^post-(\d+)/.exec(p.slug || ''); return p.parent && at ? { slug: p.slug, title: p.title, at: Number(at[1]) } : null; })
      .filter(Boolean).sort(function (a, b) { return b.at - a.at; });
  }
  // The newest post of this site (a page under a collection), or null.
  function latestPost() {
    var best = null;
    ((state.plan && state.plan.pages) || []).forEach(function (p) {
      var at = /^post-(\d+)$/.exec(p.slug || '');
      if (p.parent && at && (!best || Number(at[1]) > best.at)) best = { slug: p.slug, title: p.title, at: Number(at[1]) };
    });
    return best;
  }
  function plainLink(link) { return String(link || '').replace(/^https?:\/\//, '').replace(/\/$/, ''); }
  // A short name from a site link, else empty: never a raw address in a sentence.
  function shortName(link) { var m = /^https:\/\/([a-z0-9-]{3,32})\.([a-z0-9.-]+)\/$/.exec(link || ''); return m && hostKnown(m[2]) ? m[1] : ''; }
  // Hosts. A public address is https; the one on the Wi-Fi is not.
  function onWeb(url) { return /^https:\/\//.test(url || ''); }
  function homeHost() { return (state.host && state.host.host) || 'pocketweb.party'; }
  // The hosts whose addresses are taken for sites: the first one, this site's, and those of the sites it follows. Never one that only a link names.
  function hostKnown(host) { return host === 'pocketweb.party' || host === homeHost() || ((state.following && state.following.sites) || []).some(function (x) { return x.host === host; }); }
  // Whether `url` is a PocketWeb site's address, or a page of one (`page`).
  function isSite(url, page) {
    var m = /^https:\/\/([a-z0-9.-]+)\/(s\/[0-9a-f]{64}\/)?(.*)$/.exec(url || '');
    if (!m || m[3] && !page) return false;
    return !!m[2] && hostKnown(m[1]) || !!shortName('https://' + m[1] + '/') || !!(state.host && state.host.domain_live && state.host.domain === m[1]);
  }
  // What another site calls itself: followed, read for a title (siteTitles), or what it signed with; else its short name, else `fallback`.
  function nameOf(id, link, fallback) {
    var f = ((state.following && state.following.sites) || []).filter(function (x) { return x.id === id; })[0];
    if (f && f.title && f.title !== 'A site not read yet') return f.title;
    return (state.titles || {})[id] || shortName(link) || (fallback === undefined ? 'A friend\u2019s site' : fallback);
  }
  // Titles not known yet are read from those sites' feeds (one request each; the phone asks a site that was away again after ten
  // minutes), then the dashboard is drawn again.
  var titlesAsked = {}, titlesDone = {}, openLikers = '';
  function wantTitles(ids) {
    var need = ids.filter(function (id) { return /^[0-9a-f]{64}$/.test(id || '') && !(state.titles || {})[id] && Date.now() - (titlesAsked[id] || 0) > 600000; }).slice(0, 10);
    if (!need.length) return;
    need.forEach(function (id) { titlesAsked[id] = Date.now(); });
    native('siteTitles', { ids: need }).then(function (res) {
      var got = (res && res.titles) || {}, any = false;
      need.forEach(function (id) { titlesDone[id] = true; });
      state.titles = state.titles || {};
      Object.keys(got).forEach(function (id) { if (typeof got[id] === 'string' && got[id]) { state.titles[id] = got[id].slice(0, 60); any = true; } });
      if (any) { saveLocal(); if (state.screen === 'home') renderDash(); if (!$('follow-sheet').hidden) openFollow(followSiteId); }
    });
  }
  // Every name: "A", "A and B", "A, B and C"; only past ten "and 3 more".
  function listNames(names) {
    var shown = names.slice(0, 10), rest = names.length - shown.length;
    if (rest > 0) return I18N.list(shown.concat([T('list.more', { n: rest })]));
    return I18N.list(shown);
  }
  // A followed site's name; the phone says 'A site not read yet' (Following.kt) for one it could not read, shown in the app's words.
  function siteTitle(title) { return !title || title === 'A site not read yet' ? T('follow.notRead') : title; }
  function following(id) { return ((state.following && state.following.sites) || []).some(function (x) { return x.id === id; }); }
  // The name a followed site has now, else the one given.
  function currentName(id, name) { var f = ((state.following && state.following.sites) || []).filter(function (x) { return x.id === id; })[0]; return f && f.title && f.title !== 'A site not read yet' ? f.title : name; }
  // The sites this one brought, and who showed this one. The directory counts; the phone only shows.
  var broughtTried = false;
  function sendBrought(by) {
    native('broughtSign', { by: by }).then(function (res) {
      if (res.error) { errorToast(res.error); return; }
      state.broughtTo = res.link;
      state.broughtToId = res.by || '';
      toast(T('brought.thanked', { site: shortName(res.link) || T('brought.theirSite') }));
      renderDash();
    });
  }
  var SITE_LINK = { test: function (link) { return isSite(link); } };
  // A link in a links section without the marker the app adds (?pw-from=), which lets the directory count who went from here.
  function bareLink(link) { return String(link || '').split('?')[0]; }
  // The other sites in this site's links sections (the Friends block or anywhere else): link and the name it is shown by.
  function linkedSites() {
    var out = [];
    ((state.plan && state.plan.pages) || []).forEach(function (p) { (p.sections || []).forEach(function (x) { if (x.kind === 'links') (x.rows || []).forEach(function (r) { if (r && SITE_LINK.test(bareLink(r[1]))) out.push({ link: bareLink(r[1]), title: r[0] || '' }); }); }); });
    return out;
  }
  // Whether a site is in a links section of this site already (the Friends block, or anywhere else).
  function onMySite(link) { return linkedSites().some(function (x) { return x.link === bareLink(link); }); }
  // The address of a site known by its link: from a knock, a note, a follower, a friend or a followed site that named it.
  function idOfLink(link) {
    var m = /\/s\/([0-9a-f]{64})\/$/.exec(link || ''), b = (state.stats || {}).budget || {};
    if (m) return m[1];
    var hit = (state.knocks || []).concat(state.guests || [], state.followers || [], b.sites || []).filter(function (x) { return x && x.link === link && (x.from || x.id); })[0];
    return hit ? hit.from || hit.id : link === state.broughtTo ? state.broughtToId || '' : '';
  }
  // "Put Lia Bakes on my site", or the mark once it is there. Never added without this tap.
  // `name`: what the site called itself (a knock carries it), when its title was not read yet.
  function putFriend(id, link, cls, label, name) {
    if (!SITE_LINK.test(link || '')) return null;
    return onMySite(link) ? mark(T('friend.onYourSite')) : button(label || T('friend.putNamed', { site: nameOf(id, link) }), { friendPut: link, friendId: id || '', friendName: name || '' }, cls);
  }
  var friendBusy = false;
  function addFriend(id, link, name) {
    if (friendBusy) return;
    var who = nameOf(id, link, '') || name || nameOf(id, link);
    if (name && !(state.titles || {})[id] && !following(id)) who = name;
    friendBusy = true;
    native('friendsAdd', { title: who, link: link, id: id || '' }).then(function (res) {
      friendBusy = false;
      if (res.error) return;
      if (res.plan) { state.plan = res.plan; state.draft = D.draftFromPlan(res.plan); }
      if (id) setMark('brought:' + id);
      saveLocal();
      if (state.screen === 'home') renderHome();
      toast(T(res.online ? 'friend.addedOnline' : 'friend.added', { site: who }) + (res.told ? ' ' + T('friend.told') : '') + ' ' + T('friend.editable'));
    });
  }
  // People sent to a friend's site from this one, and who came from theirs, in the directory's thirty days: "4 went there from your site".
  function sentWords(id, s) {
    var m = s.month, out = m.sent[id] || 0, back = m.came[id] || 0;
    return out && back ? T('friend.sentBoth', { out: T('friend.wentOut', { n: out }), back: T('friend.cameBack', { n: back }) })
      : out ? T('friend.sentOut', { n: out })
      : back ? T('friend.sentBack', { n: back }) : '';
  }
  // Friends, the lasting list: sites this one brought, the one that showed it PocketWeb, sites on it and sites that sent or got visitors.
  // A friend whose card is up in What happened is not here too. A site that never used any of this sees the box as one closed line.
  function renderFriends(link, s, carded) {
    var b = (state.stats || {}).budget, box = $('brought-box'), mine = SITE_LINK.test(state.broughtTo || '') ? state.broughtTo : '', mid = state.broughtToId || '';
    var counted = !!b && typeof b.brought === 'number', n = counted ? b.brought : 0, sites = (counted && b.sites) || [];
    var sent = Number(s.total.sent) || 0, rows = {}, order = [];
    var put = function (key, id, link, said) { key = key || link; if (!key) return; if (!rows[key]) { rows[key] = { id: id, link: link, said: [] }; order.push(key); } if (id) rows[key].id = id; if (link) rows[key].link = link; if (said) rows[key].said.push(said); };
    sites.slice(0, 10).forEach(function (x) { put(x.id, x.id, x.link, T('friend.madeSite')); });
    if (mine) put(mid || mine, mid, mine, T('friend.showedYou'));
    (state.knocks || []).filter(function (k) { return k.kind === 'friend'; }).forEach(function (k) { put(k.from, k.from, k.link, T('friend.putYours')); });
    linkedSites().forEach(function (x) { var id = idOfLink(x.link); put(id || x.link, id, x.link, ''); });
    // Sites this one follows, so any of them can be put on the site from here.
    ((state.following && state.following.sites) || []).filter(function (x) { return x.id !== ownId(); }).slice(0, 12).forEach(function (x) { put(x.id, x.id, rows[x.id] ? rows[x.id].link : followedLink(x), T('friend.youFollow')); });
    Object.keys(s.month.sent).concat(Object.keys(s.month.came)).forEach(function (id) { put(id, id, rows[id] ? rows[id].link : '', ''); });
    var keys = order.filter(function (k) { return !carded[k] && !carded[rows[k].id || '']; });
    wantTitles(keys.map(function (k) { return rows[k].id; }).filter(Boolean));
    var used = !!(n || mine || sent || keys.length || Object.keys(s.month.came).length);
    // One plain number that is the owner's own: friends who made a site, and visits this site sent to friends' sites.
    $('brought-sum').textContent = used ? [n ? T('friend.sumMade', { n: n }) : '', sent ? T(n ? 'friend.sumSentThem' : 'friend.sumSent', { n: sent }) : ''].filter(Boolean).join(' · ') || T('fact.friendsSites', { n: keys.length })
      : T('friend.sumNone');
    if (box.dataset.used !== String(used)) { box.dataset.used = String(used); box.open = used; }
    box.hidden = !counted && !mine && !link && !keys.length;
    if (!used && keys.length) $('brought-sum').textContent = T('friend.sumFollowed', { n: keys.length });
    var list = $('brought-list');
    list.textContent = '';
    keys.slice(0, 20).forEach(function (k) {
      var r = rows[k], name = r.id ? nameOf(r.id, r.link) : (linkedSites().filter(function (x) { return x.link === r.link; })[0] || {}).title || plainLink(r.link);
      list.append(newsRow({ kind: T('kind.friend'), title: name, text: r.said.concat(r.id ? [sentWords(r.id, s)] : []).filter(Boolean).join(' '),
        actions: [onMySite(r.link) || linkedSites().some(function (x) { return r.id && idOfLink(x.link) === r.id; }) ? mark(T('friend.onYourSite')) : SITE_LINK.test(r.link || '') ? button(T('friend.put'), { friendPut: r.link, friendId: r.id || '', friendName: r.id ? nameOf(r.id, r.link) : '' }) : null, r.link ? button(T('act.visit'), { followOpen: r.link }) : null] }));
    });
    list.hidden = !list.children.length;
    $('brought-line').textContent = used ? '' : T('friend.explain');
    $('brought-next').textContent = n && sites.every(function (x) { return onMySite(x.link); }) ? T('friend.shareNext') : '';
    $('brought-share').hidden = !onWeb(link);
    $('brought-share').dataset.link = link;
    // Quiet last line: the smaller PocketWeb note (a visit limit means nothing to an owner, so it is not said).
    $('brought-goal').hidden = !n;
    $('brought-goal').textContent = n ? T('friend.smallerNote') : '';
    $('brought-ask').hidden = !state.sequence || !!state.broughtTo || !(counted && b.ask);
  }
  // What a request is called, by the kind of form that sent it. Keep in step with KnockService.requestName.
  // The owner's own name for a request ("Book a valet"), from the site's form of that kind, or ''.
  function requestLabel(row) { return row && row[1] ? String(row[1]) : ''; }
  function ownRequestName(kind) {
    var found = '';
    ((state.plan && state.plan.pages) || []).some(function (p) { return (p.sections || []).some(function (x) { if (x.kind === 'callback' && x.rows && x.rows[0] && x.rows[0][0] === kind && x.rows[0][1]) { found = x.rows[0][1]; return true; } return false; }); });
    return found;
  }
  // Keys are the stable English kinds the relay validates; only the names shown are translated.
  var REQUEST_NAMES = { 'Work with me': 'req.work', 'Book us': 'req.book', 'Reserve a table': 'req.table', 'Ask about a commission': 'req.commission', 'Send an enquiry': 'req.enquiry', 'RSVP': 'req.rsvp', 'Join us': 'req.join', 'Order': 'req.order', 'Ask for a visit': 'req.visit', 'Ask for an appointment': 'req.appointment' };
  function requestName(kind) { return ownRequestName(kind) || T(REQUEST_NAMES[kind] || 'req.callback'); }
  // The day a form asked for, as the relay writes it ("Day: 2026-12-14"), as people say it. Keep in step with KnockService.dated.
  function dated(message) {
    return String(message || '').replace(/Day: (\d{4}-\d{2}-\d{2})/g, function (m, d) {
      var t = new Date(d + 'T12:00:00Z');
      return isNaN(t.getTime()) ? m : T('req.day', { date: I18N.date(t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) });
    });
  }
  function button(label, data, cls) {
    var b = el('button', 'dbtn' + (cls ? ' ' + cls : ''));
    b.type = 'button'; b.textContent = label;
    Object.keys(data).forEach(function (k) { b.dataset[k] = data[k]; });
    return b;
  }
  // Knock back, follow, open: what any other site's entry offers. `id` is its address, `link` where it lives. `quiet`: no knock.
  function siteActions(id, link, quiet) {
    var out = [];
    if (/^[0-9a-f]{64}$/.test(id || '')) {
      if (!quiet) out.push(knocked(id) ? mark(T('act.knockedToday')) : button(T(helloWords() ? 'act.sayHelloBack' : 'act.knockBack'), { followKnock: id }));
      if (!following(id)) out.push(button(T('act.follow'), { followSite: id }));
    }
    if (link) out.push(button(T('act.visit'), { followOpen: link }));
    return out;
  }
  // What the owner already did, in place of the button that did it.
  function mark(text) { var m = el('span', 'dmark'); m.textContent = '✓ ' + text; return m; }
  // Knocked on that site today (a site can knock on another once a day).
  function knocked(id) { var at = (state.marks || {})['knock:' + id]; return !!at && new Date(at * 1000).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10); }
  // On a business's or a club's site a knock is called a hello ("Say hello (knock)"): the word alone was not understood there.
  function helloWords() { return business() || formKinds().some(function (k) { return k === 'Join us' || k === 'RSVP'; }); }
  // A followed site's link for its Friends block: its short name when it was followed by one, else its long address.
  function followedLink(site) { return /^[a-z0-9-]{3,32}$/.test(site.short || '') ? 'https://' + site.short + '.' + (site.host || 'pocketweb.party') + '/' : 'https://' + (site.host || 'pocketweb.party') + '/s/' + site.id + '/'; }
  // Knock, or what it was today: a site can knock on another once a day, so the mark says when it can again.
  // On a business's or a club's site the button says what a knock is ("Say hello (knock)").
  function knockAction(id, label) {
    if (knocked(id)) return mark(T('act.knockedToday'));
    return button(label || T(helloWords() ? 'act.sayHello' : 'act.knock'), { followKnock: id });
  }
  // "Knock back" is explained until the owner has knocked once.
  function knockGloss() { return Object.keys(state.marks || {}).some(function (k) { return /^knock:/.test(k); }) ? '' : ' ' + T('knock.gloss'); }
  function answered(id) { return !!(state.marks || {})['note:' + id]; }
  function setMark(key) { state.marks = state.marks || {}; state.marks[key] = Math.floor(Date.now() / 1000); saveLocal(); }
  // Requests marked done and notes approved stay here for a while: the last twenty, at most thirty days.
  function keepHandled(item) {
    var month = Math.floor(Date.now() / 1000) - 30 * 86400;
    state.handled = [item].concat((state.handled || []).filter(function (x) { return x.id !== item.id && (x.done || 0) > month; })).slice(0, 20);
    saveLocal();
  }
  // Write back only to a site whose guestbook takes notes: the directory says so with each note, and a refusal is remembered.
  function writeBack(g) {
    if (!/^[0-9a-f]{64}$/.test(g.from || '') || g.gb === false || (state.marks || {})['nogb:' + g.from]) return null;
    return answered(g.id) ? mark(T('act.writtenBack')) : button(T('act.writeBack'), { followSign: g.from, signNote: g.id });
  }
  // Calling codes for the countries the directory form offers and a few more. Italy and San Marino keep the leading 0; in the
  // countries of `NO_TRUNK` a local number has no 0 to drop.
  var CALLING = { DE: '49', AT: '43', CH: '41', LI: '423', GB: '44', IE: '353', FR: '33', ES: '34', IT: '39', SM: '378', NL: '31', BE: '32', LU: '352', DK: '45', SE: '46', NO: '47', FI: '358', IS: '354', PL: '48', CZ: '420', SK: '421', HU: '36', SI: '386', HR: '385', RO: '40', BG: '359', GR: '30', PT: '351', TR: '90', US: '1', CA: '1', AU: '61', NZ: '64', ZA: '27', IN: '91', BR: '55', MX: '52' };
  var KEEP_ZERO = { IT: 1, SM: 1 }, NO_TRUNK = { DK: 8, NO: 8, IS: 7, LU: 0, GR: 10, PT: 9, US: 10, CA: 10, ES: 9 };
  // Where the owner's customers' numbers are: one fact for the whole app, the site's plan.phone_country (a calling code, also used by
  // the WhatsApp buttons on the site). Without it: the directory listing's country, else a number with a country code the owner
  // published on the site, else what an older app version kept on this phone. Asked on a request only when none of these says.
  function phoneCountry() {
    var code = (state.plan && state.plan.phone_country) || guessCalling();
    var l = state.listing && state.listing.category ? state.listing : state.heldListing || {};
    if (CALLING[l.country] && CALLING[l.country] === code) return l.country;
    var hit = Object.keys(CALLING).filter(function (c) { return CALLING[c] === code; })[0];
    return hit || (CALLING[state.phoneCountry] ? state.phoneCountry : '');
  }
  // A calling code the site already says: the listing's country, or the code of a number written with one ("+44 7700 900123").
  function guessCalling() {
    var l = state.listing && state.listing.category ? state.listing : state.heldListing || {};
    if (CALLING[l.country]) return CALLING[l.country];
    var found = '';
    ((state.plan && state.plan.pages) || []).forEach(function (p) { (p.sections || []).forEach(function (x) { if (x.kind === 'buttons') (x.rows || []).forEach(function (r) {
      var d = String((r && r[1]) || '').replace(/[\s().\/-]/g, '').replace(/^00/, '+');
      if (found || !/^\+\d{8,15}$/.test(d)) return;
      // The longest calling code that fits (Ireland's 353 before 3…).
      found = Object.keys(CALLING).map(function (c) { return CALLING[c]; }).filter(function (c) { return d.indexOf('+' + c) === 0; }).sort(function (a, b) { return b.length - a.length; })[0] || '';
    }); }); });
    return found;
  }
  // The owner chose a country on a request card: it is written to the site (plan.phone_country), so neither the site nor a request asks again.
  function setPhoneCountry(country) {
    if (!CALLING[country] || !state.plan) return;
    state.phoneCountry = country;
    state.plan.phone_country = CALLING[country];
    saveLocal();
    if (state.screen === 'home') renderDash();
    persistDraft().then(function () { if (state.screen === 'home') refreshHost(); }).catch(function (e) { errorToast(e.message || T('err.save')); });
  }
  // The phone's own region (its language setting, "en-GB"), used for a number written the national way only when the
  // number fits that country's way of writing them ("07700 …" fits GB, not US).
  function phoneRegion() { var m = /-([A-Z]{2})\b/i.exec(String((window.navigator && window.navigator.language) || '')); return m ? m[1].toUpperCase() : ''; }
  // The money sign of a region, and the region a typed sign points to on its own.
  var CURRENCY = { GB: '£', US: '$', CA: '$', AU: '$', NZ: '$', CH: 'CHF ', LI: 'CHF ' }, CURRENCY_LAND = { '£': 'GB', 'CHF ': 'CH' };
  function regionFor(digits, land) {
    var c = land || phoneRegion();
    digits = String(digits || '').replace(/[\s().\/-]/g, '');
    // A country without a leading 0 in its numbers does not fit "07700 …"; one with it fits only "0…".
    var fits = c in NO_TRUNK ? !/^0/.test(digits) && waNumber(digits, c) : /^0[1-9]/.test(digits);
    return CALLING[c] && fits ? c : '';
  }
  // A number in international form without "+" for wa.me, or '' when the country it belongs to is not known.
  function waNumber(digits, country) {
    if (/^(\+|00)\d/.test(digits)) return digits.replace(/^(\+|00)/, '');
    var code = CALLING[country];
    if (!code || /^\+/.test(digits)) return '';
    if (/^0[1-9]/.test(digits)) return code + (KEEP_ZERO[country] ? digits : digits.slice(1));
    if (country in NO_TRUNK && (!NO_TRUNK[country] || digits.length === NO_TRUNK[country])) return code + digits;
    return '';
  }
  function localNumber(digits) { return !/^(\+|00)/.test(digits); }
  // A request's Call, WhatsApp and text message (a number), or Reply (an address). WhatsApp needs the country code: a local
  // number gets it from the owner's country (asked once on the card). A tap marks the request as replied; the quick answer the
  // owner picked goes with WhatsApp, the text message and the mail.
  function contactActions(q, quiet) {
    var digits = String(q.contact).replace(/\(0\)/g, '').replace(/[\s().\/-]/g, ''), phone = /^\+?\d{6,15}$/.test(digits), mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q.contact);
    var link = function (label, href, cls, body) { var a = el('a', 'dbtn' + (cls ? ' ' + cls : '')); a.textContent = label; a.href = href; a.dataset.reply = q.id; if (body) a.dataset.body = body; return a; };
    if (mail) return [link(T('act.replyMail'), 'mailto:' + q.contact + '?subject=' + encodeURIComponent(replySubject(q)), quiet ? '' : 'primary', 'mail')];
    if (!phone) return [];
    var out = [link(T('act.call', { number: q.contact }), 'tel:' + digits, quiet ? '' : 'primary')], intl = waNumber(digits, phoneCountry());
    if (intl) out.push(link('WhatsApp', 'https://wa.me/' + intl, '', 'wa'));
    out.push(link(T('act.sms'), 'sms:' + digits, '', 'sms'));
    return out;
  }
  // Quick answers: two honest ones that fit the kind of request, and the owner's own last three. A tap puts the words in a box under
  // the card, where they can be changed; nothing is sent until the owner taps WhatsApp, Text message, Call or Reply by mail.
  var ANSWERS = {
    'Join us': ['ans.join1', 'ans.join2'],
    'Send an enquiry': ['ans.ask1', 'ans.ask2'],
    'Work with me': ['ans.ask1', 'ans.ask2'],
    'Ask about a commission': ['ans.commission1', 'ans.commission2'],
    'Order': ['ans.order1', 'ans.order2'],
    'Ask for an appointment': ['ans.appointment1', 'ans.appointment2'],
    'Reserve a table': ['ans.table1', 'ans.table2'],
    'Book us': ['ans.book1', 'ans.book2'],
    'Ask for a call back': ['ans.callback1', 'ans.callback2'],
    'Ask for a visit': ['ans.visit1', 'ans.visit2'],
    'RSVP': ['ans.rsvp1', 'ans.rsvp2']
  };
  var ANSWERS_ANY = ['ans.any1', 'ans.any2'];
  // The kind's two answers in the app's language (the kinds are the relay's stable English names). A request that is a question
  // (it asks no day and ends with "?") gets answers to a question instead. A "…" in an answer is where the owner's own words go.
  function asksQuestion(q) { var m = String((q && (q.message || q.text)) || '').trim(); return !!q && !/(?:Day|Tag): \d{4}-/.test(m) && /\?$/.test(m); }
  function answersFor(kind, q) { return (asksQuestion(q) && DATED.indexOf(kind) >= 0 ? ANSWERS_QUESTION : ANSWERS[kind] || ANSWERS_ANY).map(function (k) { return T(k); }); }
  // Kinds whose answers say yes or no to a day or a time: a question sent through them ("Do you teach in February?") gets question answers.
  var DATED = ['Ask for a visit', 'Ask for an appointment', 'Reserve a table', 'Book us', 'Order', 'Ask for a call back', 'Send an enquiry', 'Work with me', ''];
  var ANSWERS_QUESTION = ['ans.question1', 'ans.question2'];
  function ourAnswer(r) { return Object.keys(ANSWERS).concat(['']).some(function (k) { return answersFor(k).indexOf(r) >= 0; }) || ANSWERS_QUESTION.some(function (k) { return T(k) === r; }); }
  // The kind of form a request came from (a request kept under Done has it as `kind_of`).
  function reqKind(q) { return q.kind_of !== undefined ? q.kind_of || '' : q.kind || ''; }
  // "Re: Request to join · Greta's Books": the subject of a reply by mail.
  function replySubject(q) { return T('reply.subject', { kind: requestName(reqKind(q)), site: (state.draft && state.draft.site_title) || T('reply.mySite') }); }
  function answerParts(q) {
    var chips = el('div', 'dchips danswers'), box = el('textarea', 'danswer'), words = (state.answers || {})[q.id], ours = answersFor(reqKind(q), q);
    ours.concat((state.replies || []).filter(function (r) { return ours.indexOf(r) < 0 && !ourAnswer(r); })).forEach(function (t) { var c = el('button'); c.type = 'button'; c.textContent = t; c.dataset.answer = t; c.dataset.answerFor = q.id; chips.append(c); });
    box.dataset.answerBox = q.id; box.setAttribute('aria-label', T('reply.yourAnswer')); box.rows = 2; box.value = words || ''; box.hidden = words === undefined;
    return [chips, box];
  }
  // The answer goes into the link as it is tapped: wa.me?text=, sms:?body=, mailto:?body=.
  function withAnswer(a) {
    var words = ((state.answers || {})[a.dataset.reply] || '').trim(), base = a.href.split('?')[0];
    if (!words || !a.dataset.body) return;
    var q = (state.callbacks || []).concat(state.handled || []).filter(function (x) { return x.id === a.dataset.reply; })[0] || {};
    a.href = base + (a.dataset.body === 'wa' ? '?text=' : a.dataset.body === 'sms' ? '?body=' : '?subject=' + encodeURIComponent(replySubject(q)) + '&body=') + encodeURIComponent(words);
    var ours = answersFor(reqKind(q), q);
    // What was sent stays on the card: "You answered: …".
    state.answered = state.answered || {}; state.answered[a.dataset.reply] = words; saveLocal();
    if (ours.indexOf(words) < 0 && (state.replies || []).indexOf(words) < 0) { state.replies = [words].concat(state.replies || []).slice(0, 3); saveLocal(); }
  }
  function replied(id) { return !!(state.marks || {})['reply:' + id]; }
  // "✓ You answered: “See you Saturday”", or "✓ Replied" for a call or an answer without words.
  function repliedMark(id) { var said = String((state.answered || {})[id] || '').trim(); return mark(said ? T('act.repliedWith', { text: clipWords(said, 90) }) : T('act.replied')); }
  // One entry of "What happened": a label, who and what, when, and buttons that go somewhere.
  function newsRow(item) {
    var row = el('li', 'dnews-item' + (item.fresh ? ' fresh' : '')), kind = el('small', 'dkind'), title = el('b'), btns = el('div', 'dbtns');
    row.dataset.kind = item.key || '';
    row.dataset.at = String(item.at || 0);
    kind.textContent = item.kind;
    title.textContent = item.title;
    row.append(kind, title);
    if (item.text) { var text = el('p'); text.textContent = item.text; row.append(text); }
    if (/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(item.photo || '')) { var img = el('img'); img.src = item.photo; img.setAttribute('alt', ''); row.append(img); }
    if (item.when) { var when = el('small', 'dwhen'); when.textContent = item.when; row.append(when); }
    // Quick answers and a question go above the buttons they feed; why a button is missing goes with them.
    (item.extra || []).forEach(function (x) { if (x) row.append(x); });
    if (item.note) { var note = el('small', 'dwhy'); note.textContent = item.note; row.append(note); }
    (item.actions || []).forEach(function (a) { if (a) btns.append(a); });
    if (btns.children.length) row.append(btns);
    return row;
  }
  // Why a note has no Write back, in a few words.
  function noBack(g) { return /^[0-9a-f]{64}$/.test(g.from || '') ? T('guest.noBack', { name: currentName(g.from, g.name) }) : ''; }
  // Asked once, on the first request with a local number: the country it belongs to.
  var COUNTRY_NAMES = { AT: 'Austria', BE: 'Belgium', CA: 'Canada', HR: 'Croatia', CZ: 'Czechia', DK: 'Denmark', FI: 'Finland', FR: 'France', DE: 'Germany', GR: 'Greece', HU: 'Hungary', IE: 'Ireland', IT: 'Italy', LU: 'Luxembourg', NL: 'Netherlands', NZ: 'New Zealand', NO: 'Norway', PL: 'Poland', PT: 'Portugal', RO: 'Romania', SK: 'Slovakia', SI: 'Slovenia', ES: 'Spain', SE: 'Sweden', CH: 'Switzerland', TR: 'Turkey', GB: 'United Kingdom', US: 'United States', AU: 'Australia', ZA: 'South Africa', IN: 'India', BR: 'Brazil', MX: 'Mexico' };
  // A country's name in the app's language (Intl.DisplayNames); the English list is the fallback where Intl has none.
  function countryName(c) { try { return new Intl.DisplayNames([I18N.locale], { type: 'region' }).of(c) || COUNTRY_NAMES[c]; } catch (e) { return COUNTRY_NAMES[c]; } }
  function countryAsk() {
    var box = el('label', 'dask dcountry'), pick = el('select'), none = el('option');
    box.textContent = T('country.ask');
    none.value = ''; none.textContent = T('country.choose'); pick.append(none);
    Object.keys(COUNTRY_NAMES).map(function (c) { return [c, countryName(c)]; }).sort(function (a, b) { return a[1].localeCompare(b[1], I18N.locale); }).forEach(function (c) { var o = el('option'); o.value = c[0]; o.textContent = c[1]; pick.append(o); });
    pick.dataset.waCountry = '1';
    box.append(pick);
    return box;
  }
  // Posts of followed sites not opened or put aside yet, found since the app was last opened.
  function freshPosts() { return ((state.following && state.following.posts) || []).filter(function (p) { return (p.found || 0) > state.since && !(state.marks || {})['post:' + p.link]; }); }
  // Everything that happened and still asks for something, newest kinds of business first: requests, notes, knocks and
  // follows, then friends who made a site (until put on the site or put aside) and new posts of followed sites.
  function newsItems() {
    var items = [];
    // Requests first, one waiting for an answer for more than a day before the others: it is what Next step would say.
    var day = Date.now() / 1000 - 86400, late = function (q) { return q.at < day && !replied(q.id); };
    (state.callbacks || []).slice().reverse().sort(function (a, b) { return late(b) - late(a); }).forEach(function (q) {
      var actions = contactActions(q), digits = String(q.contact).replace(/\(0\)/g, '').replace(/[\s().\/-]/g, '');
      if (replied(q.id)) actions.push(repliedMark(q.id));
      actions.push(button(T('act.done'), { reqDelete: q.id }));
      if (state.blocked) actions.push(button(T('report.request'), { reportRequest: '1' }));
      // A local number and no country known yet: asked once, then every local number gets WhatsApp.
      var ask = /^\+?\d{6,15}$/.test(digits) && localNumber(digits) && !phoneCountry() ? countryAsk() : null;
      items.push({ key: 'callback', kind: requestName(q.kind), title: q.name + (contactActions(q).length ? '' : ' · ' + q.contact), text: dated(q.message), when: T('req.sent', { when: guestWhen(q.at) }) + (late(q) ? ' · ' + T('req.notAnswered') : ''), at: q.at, actions: actions,
        extra: (contactActions(q).length > 1 || /@/.test(q.contact) ? answerParts(q) : []).concat(ask ? [ask] : []), note: T('req.doneKeeps') });
    });
    (state.guests || []).forEach(function (g) {
      // Approve and write back in one step where their site takes notes; where it does not, the card says why there is no Write back.
      var back = writeBack(g), can = !!back && !answered(g.id);
      var actions = [can ? button(T('guest.approveBack'), { guestApprove: g.id, signBack: g.from }, 'primary') : null, button(T('guest.approve'), { guestApprove: g.id }, can ? '' : 'primary'), button(T('act.delete'), { guestDelete: g.id }), can ? null : back];
      if (g.link) actions.push(button(T('act.visit'), { followOpen: g.link }));
      actions.push(reportButton(g.from, currentName(g.from, g.name)));
      // Approving puts the note online at once, said before the tap.
      items.push({ key: 'guest', kind: T('kind.guest'), title: T('guest.signed', { name: currentName(g.from, g.name) }), text: g.text, when: guestWhen(g.at), at: g.at, actions: actions, note: [back ? '' : noBack(g), online() ? T('guest.approveNow') : ''].filter(Boolean).join(' ') });
    });
    // Hearts on one post are one card: "Tom Reads liked your post “Pumpkin soup…”", or "3 sites liked …" with their names.
    var hearts = {};
    (state.knocks || []).filter(function (k) { return k.kind === 'like'; }).forEach(function (k) { (hearts[k.post] = hearts[k.post] || []).push(k); });
    Object.keys(hearts).forEach(function (post) {
      var list = hearts[post], slug = post.replace(/^.*\//, '').replace(/\.html$/, ''), page = pageBySlug(slug);
      var names = list.map(function (k) { return currentName(k.from, k.name); }), total = (state.likes || {})[post] || list.length;
      var who = list.length === 1 ? names[0] : T('like.sites', { n: list.length });
      items.push({ key: 'like', kind: T('kind.heart'), title: page ? T('like.title', { who: who, post: clipWords(page.title, 40) }) : T('like.titleAny', { who: who }), text: (list.length > 1 ? listNames(names) + '. ' : '') + (total > list.length ? T('like.total', { n: total }) : ''),
        when: guestWhen(list[0].at), at: list[0].at, extra: [openLikers === post ? likersLine(post) : null], actions: [heartsButton(post), list.length === 1 && list[0].link ? button(T('act.visit'), { followOpen: list[0].link }) : null, button(T('act.done'), { knockDismiss: list[0].id }), list.length === 1 ? reportButton(list[0].from, names[0]) : null] });
    });
    (state.knocks || []).forEach(function (k) {
      // The name is what that site calls itself (now, if it is followed); its address is what the directory checked.
      var who = currentName(k.from, k.name);
      if (k.kind === 'like') return;
      // Another site put this one on theirs: the same offer the other way round.
      // A site this one brought that also put it on theirs is one card, not two: it says both.
      if (k.kind === 'friend') {
        var made = ((((state.stats || {}).budget || {}).sites) || []).some(function (x) { return x.id === k.from; });
        items.push({ key: 'friend', kind: T('kind.friend'), fresh: true, title: T('friend.putYoursTitle', { name: who }), text: (made ? T('friend.madeTheirs') + ' ' : '') + T(business() ? 'friend.canFindBiz' : 'friend.canFind') + (onMySite(k.link) ? ' ' + T('friend.onYoursToo') + ' ' + T('friend.afterPut') : ''), when: guestWhen(k.at), at: k.at,
          actions: [putFriend(k.from, k.link, 'primary', T('friend.putOnMine', { name: who }), who)].concat(siteActions(k.from, k.link, true), [button(T('act.done'), { knockDismiss: k.id, friendSeen: k.from }), reportButton(k.from, who)]) });
        return;
      }
      if (k.kind === 'follow') {
        items.push({ key: 'follow', kind: T('kind.follower'), title: T('follow.title', { name: who }), text: T('follow.text'), when: guestWhen(k.at), at: k.at,
          actions: [following(k.from) ? mark(T('follow.youFollow')) : button(T('follow.back'), { followSite: k.from }, 'primary'), k.link ? button(T('act.visit'), { followOpen: k.link }) : null, button(T('act.done'), { knockDismiss: k.id }), reportButton(k.from, who)] });
        return;
      }
      items.push({ key: 'knock', kind: T('kind.knock'), title: T('knock.title', { name: who }), text: T('knock.text') + knockGloss() + (shortName(k.link) ? ' ' + plainLink(k.link) : ''), when: guestWhen(k.at), at: k.at, actions: siteActions(k.from, k.link).concat([button(T('act.dismiss'), { knockDismiss: k.id }), reportButton(k.from, who)]) });
    });
    var b = (state.stats || {}).budget;
    if (b && Array.isArray(b.sites) && Array.isArray(state.broughtSeen)) {
      var told = (state.knocks || []).filter(function (k) { return k.kind === 'friend'; }).map(function (k) { return k.from; });
      var fresh = b.sites.filter(function (x) { return state.broughtSeen.indexOf(x.id) < 0 && !(state.marks || {})['brought:' + x.id] && told.indexOf(x.id) < 0; });
      wantTitles(fresh.map(function (x) { return x.id; }));
      fresh.forEach(function (x) {
        var who = nameOf(x.id, x.link);
        items.push({ key: 'brought', kind: T('kind.friend'), fresh: true, title: T('friend.madeTitle', { name: who }),
          text: onMySite(x.link) ? T('friend.inBlock') + ' ' + T('friend.afterPut') : T('friend.blockExplain') + ' ' + T(business() ? 'friend.worthBiz' : 'friend.worth'),
          actions: [putFriend(x.id, x.link, 'primary')].concat(siteActions(x.id, x.link, true), [button(T('act.done'), { broughtDone: x.id })]) });
      });
    }
    // The site that showed this one: the same offer the other way round, once, until it is on the site or put aside.
    var mine = SITE_LINK.test(state.broughtTo || '') ? state.broughtTo : '', mid = state.broughtToId || '';
    if (mine && !onMySite(mine) && !(state.marks || {})['brought:' + (mid || mine)]) items.push({ key: 'brought', kind: T('kind.friend'), title: T('friend.showedTitle', { name: nameOf(mid, mine) }),
      text: T('friend.blockExplain') + ' ' + T(business() ? 'friend.worthBiz' : 'friend.worth'), actions: [putFriend(mid, mine, 'primary')].concat(siteActions(mid, mine, true), [button(T('act.done'), { broughtDone: mid || mine })]) });
    freshPosts().slice(0, 3).forEach(function (p) {
      items.push({ key: 'post', kind: T('kind.post'), fresh: true, title: T('post.posted', { site: p.site_title }), text: p.title || p.text, photo: p.photo, when: p.at ? postWhen(p.at) : '', at: p.found, actions: [button(T('act.open'), { postOpen: p.link }, 'primary'), heart(p), button(T('act.done'), { postSeen: p.link })] });
    });
    return items;
  }
  // The kinds of request a business takes; a club's "Join us", an RSVP or an artist's commission are not.
  var BUSINESS_FORMS = ['Ask for a call back', 'Ask for an appointment', 'Book us', 'Reserve a table', 'Send an enquiry', 'Order', 'Ask for a visit', 'Work with me'];
  function sectionsOfKind(kind) { var out = []; ((state.plan && state.plan.pages) || []).forEach(function (p) { (p.sections || []).forEach(function (x) { if (x.kind === kind) out.push(x); }); }); return out; }
  function formKinds() { return sectionsOfKind('callback').map(function (x) { return String(((x.rows || [])[0] || [])[0] || 'Ask for a call back'); }); }
  // Whether the site is a business: it shows hours or prices, or takes a business's kind of request. Such a site is offered the local
  // directory; a teenager's, a club's or an artist's site is not.
  function business() { return sectionsOfKind('hours').length > 0 || sectionsOfKind('prices').length > 0 || formKinds().some(function (k) { return BUSINESS_FORMS.indexOf(k) >= 0; }); }
  // What a post is about, by the kind of site: what Post news asks for.
  function postPrompt() {
    var forms = formKinds(), has = function (k) { return forms.indexOf(k) >= 0; };
    if (has('Ask for a call back') || has('Ask for a visit')) return T('prompt.job');
    if (has('Order') || has('Reserve a table') || sectionsOfKind('prices').length || sectionsOfKind('hours').length) return T('prompt.week');
    if (has('Ask about a commission') || /gallery|galerie/.test(JSON.stringify(sectionsOfKind('text').map(function (x) { return x.title; })).toLowerCase())) return T('prompt.made');
    if (has('Join us') || has('RSVP')) return T('prompt.club');
    return T('prompt.any');
  }
  function backedUp() { var b = state.backup || {}; return !!(b.words || b.file); }
  function backupWords() {
    var b = state.backup || {}, day = function (t) { return I18N.date(t * 1000, { day: 'numeric', month: 'short' }); };
    // Only what is true: the words bring the address back; only a backup file brings pages and photos back, and only as they were then.
    var words = b.words ? T('backup.wordsDone') : T('backup.wordsNot');
    var file = !b.file ? T('backup.fileNot') : T(state.changedAt && state.changedAt > b.file ? 'backup.fileOld' : 'backup.file', { day: day(b.file) });
    return words + ' ' + file;
  }
  // The one thing worth doing on a day when nothing waits, from what is really on the phone: the first of these that applies.
  // Never the same offer as a card or box on the same screen (the directory box is at the end, closed, and this opens it).
  function nextStep(s) {
    var today = new Date().toISOString().slice(0, 10), passed = null;
    sectionsOfKind('dates').forEach(function (sec) { (sec.rows || []).forEach(function (r) { if (/^\d{4}-\d{2}-\d{2}$/.test(r[0]) && r[0] < today && (!passed || r[0] > passed[0])) passed = r; }); });
    var post = latestPost(), days = post ? (Date.now() / 1000 - post.at) / 86400 : Infinity;
    var link = $('dash-share').dataset.link || '';
    var all = [];
    // (A request that waited more than a day is not here: it is a card, first in What happened, marked "not answered yet".)
    // A friend posted in the last week and it was not opened yet: the newest one not opened, never one older than an opened post of the same site.
    var posts = (state.following && state.following.posts) || [], marks = state.marks || {}, when = function (p) { return p.at || p.found || 0; };
    // A post opened, put aside or given a heart is seen: it is never suggested again.
    var seenPost = function (p) { return marks['post:' + p.link] || marks['like:' + p.link]; };
    var friend = posts.filter(function (p) { return (p.found || 0) > Date.now() / 1000 - 7 * 86400 && p.site !== ownId() && !seenPost(p) && !posts.some(function (q) { return q.site === p.site && seenPost(q) && when(q) > when(p); }); })
      .sort(function (a, b) { return when(b) - when(a); })[0];
    if (friend) all.push({ text: T('next.friendPost', { site: friend.site_title, title: String(friend.title || friend.text || '').slice(0, 80) }), label: T('next.look'), act: 'look', arg: friend.link });
    // The newest post, three days old and read by nobody yet: share it.
    var read = 0, sd = (state.stats || {}).days || {};
    if (post) Object.keys(sd).forEach(function (d) { read += ((sd[d].pages || {})['/pages/' + post.slug + '.html']) || 0; });
    // The newest post did well (hearts, or read by a few): post again while people look. Only from the second day on, so not right after posting.
    var hearts = post ? ((state.likes || {})['/pages/' + post.slug + '.html']) || 0 : 0;
    if (post && days >= 2 && days <= 14 && (hearts || read >= 3))
      all.push({ text: T('next.postAgain', { title: clipWords(post.title || T('next.newestPost'), 50), what: I18N.list([hearts ? T('post.hearts', { n: hearts }) : '', read ? T('next.reads', { n: read }) : ''].filter(Boolean)) }), label: T('h.dash-post'), act: 'post' });
    if (post && link && days >= 3 && !read)
      all.push({ text: T('next.unread', { title: clipWords(post.title || T('next.newestPost'), 50) }), label: T('next.shareIt'), act: 'sharepost', arg: link.replace(/\/?$/, '/') + 'pages/' + post.slug + '.html' });
    if (passed && (!post || post.at < Date.parse(passed[0] + 'T00:00:00Z') / 1000)) all.push({ text: T('next.datePassed', { title: passed[2] || T('next.yourDate'), day: I18N.date(passed[0] + 'T12:00:00Z', { day: 'numeric', month: 'long' }) }), label: T('next.postAbout'), act: 'post' });
    if (days > 14) all.push({ text: (post ? T('next.quiet', { n: Math.floor(days) }) + ' ' : T('next.noPosts') + ' ') + postPrompt() + ' ' + T('next.followersSee'), label: T('h.dash-post'), act: 'post' });
    if (!backedUp() && state.sequence) all.push({ text: T('next.backup'), label: T('h.dsite-rows.if-you-lose-your'), act: 'backup' });
    if (business() && !(state.listing || {}).category && link) all.push({ text: T('next.list'), label: T('next.getListed'), act: 'list' });
    if (!hasGuestbook()) all.push({ text: T('next.guestbook'), label: T('next.guestbookOn'), act: 'guestbook' });
    if (!((state.following && state.following.sites) || []).length) all.push({ text: T('next.follow'), label: T('next.followSite'), act: 'follow' });
    var week = s.week.visitors ? T('next.week', { n: s.week.visitors }) + ' ' : '';
    if (link) all.push(!(s.total.visitors || 0) ? { text: T('next.nobodyYet'), label: T('h.dash-share'), act: 'share' } : { text: week + T('next.shareBest'), label: T('h.dash-share'), act: 'share' });
    return all[0] || { text: (week || T('next.nobodyWeek') + ' ') + T('next.nothingWaits'), label: T('h.dash-edit'), act: 'edit' };
  }
  // Whether the site has a page that lists posts: without one, a post has nowhere to go.
  function canPost() { return ((state.plan && state.plan.pages) || []).some(function (p) { return (p.sections || []).some(function (x) { return x.kind === 'collection'; }); }); }
  // When the app was closed for a day or more: what happened in between, in one sentence.
  function sinceSummary(s) {
    var gone = Date.now() / 1000 - state.since;
    if (gone < 86400) return '';
    var from = new Date(state.since * 1000).toISOString().slice(0, 10), visitors = 0, days = Math.round(gone / 86400);
    Object.keys((state.stats || {}).days || {}).forEach(function (d) { if (d >= from) visitors += state.stats.days[d].visitors || 0; });
    var after = function (list) { return (list || []).filter(function (x) { return (x.at || 0) > state.since; }).length; };
    var posts = ((state.following && state.following.posts) || []).filter(function (p) { return (p.found || 0) > state.since; }).length;
    var parts = [visitors ? T('since.visitors', { n: visitors }) : '', after(state.callbacks) ? T('since.requests', { n: after(state.callbacks) }) : '', after(state.guests) ? T('since.notes', { n: after(state.guests) }) : '',
      after(state.knocks) ? T('since.knocks', { n: after(state.knocks) }) : '', posts ? T('since.posts', { n: posts }) : ''].filter(Boolean);
    if (!parts.length) return days < 2 ? T('since.yesterdayNone') : T('since.daysNone', { n: days });
    return days < 2 ? T('since.yesterday', { list: I18N.list(parts) }) : T('since.days', { n: days, list: I18N.list(parts) });
  }
  // Right after the app opens, what waited for this phone is still on its way: until it is here, the dashboard says so
  // instead of "nothing is waiting". Items a push announced, or a phone that has not reached the directory yet (or did so a
  // moment ago); at most twenty seconds.
  var openedAt = Date.now(), fetchTimer = 0;
  function fetching() {
    if (Date.now() - openedAt > 20000) return '';
    var ann = state.announced || {}, n = ['knock', 'guest', 'callback', 'follow'].reduce(function (sum, k) { return sum + (Number(ann[k]) || 0); }, 0);
    if (n) return T('fetch.things', { n: n });
    if (state.sequence && !state.down && state.hosting && state.registry && (state.registry !== 'connected' || Date.now() - (state.connectedAt || 0) < 3000)) return T('fetch.checking');
    return '';
  }
  // The week's counts: visitors, knocks and the most read page from the directory, the rest from what reached the phone. `end`: 0 this week, 7 the one before.
  function weekCounts(end) {
    var theirs = (state.stats || {}).days || {}, mine = ((state.week || {}).days) || {}, out = {}, pages = {};
    for (var i = end; i < end + 7; i++) {
      var day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10), d = theirs[day], m = mine[day];
      if (d) {
        ['visitors', 'knocks'].forEach(function (k) { out[k] = (out[k] || 0) + (d[k] || 0); });
        Object.keys(d.pages || {}).forEach(function (p) { pages[p] = (pages[p] || 0) + d.pages[p]; });
        ['sent', 'came'].forEach(function (k) { Object.keys(d[k] || {}).forEach(function (id) { out[k] = out[k] || {}; out[k][id] = (out[k][id] || 0) + d[k][id]; }); });
      }
      if (m) ['callback', 'guest', 'follow', 'brought', 'like'].forEach(function (k) { out[k] = (out[k] || 0) + (m[k] || 0); });
    }
    out.top = Object.keys(pages).sort(function (a, b) { return pages[b] - pages[a]; })[0] || '';
    return out;
  }
  // The request page (a page with a form) and how many people opened it this week: "5 opened the form, 2 sent it".
  function formPages() { return ((state.plan && state.plan.pages) || []).filter(function (p) { return (p.sections || []).some(function (x) { return x.kind === 'callback'; }); }).map(function (p) { return p.slug === 'home' ? '/' : '/pages/' + p.slug + '.html'; }); }
  function formOpens(end) {
    var theirs = (state.stats || {}).days || {}, forms = formPages(), n = 0;
    for (var i = end; i < end + 7; i++) { var d = theirs[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] || {}, by = d.readers || {}; forms.forEach(function (f) { n += by[f] || 0; }); }
    return n;
  }
  // People this site sent to friends' sites by its Friends block, and who came from theirs: "4 went on to friends' sites from yours; 3 came from Ben Breads".
  function friendsWords(sent, came) {
    var part = function (m, went) {
      var ids = Object.keys(m || {}), n = ids.reduce(function (a, id) { return a + m[id]; }, 0);
      if (!n) return '';
      wantTitles(ids);
      var top = ids.sort(function (a, b) { return m[b] - m[a]; })[0], name = nameOf(top, '', T('fact.aFriendsSite')), sites = T('fact.friendsSites', { n: ids.length });
      return went ? (ids.length === 1 ? T('week.wentTo', { n: n, site: name }) : T('week.wentToMany', { n: n, sites: sites, site: name }))
        : (ids.length === 1 ? T('week.cameFrom', { n: n, site: name }) : T('week.cameFromMany', { n: n, sites: sites, site: name }));
    };
    return [part(sent, true), part(came, false)].filter(Boolean).join('; ');
  }
  // "How your site did": the same facts as the weekly notification, on the first screen whenever nothing waits (and for three days
  // after the notification, or when it was tapped, until Done). This week against the one before, each of the last posts with its
  // reads and hearts, the request form opened and sent, people sent to and from friends, new followers. Each row leads somewhere.
  function renderWeek(quiet) {
    var sent = Number((state.week || {}).sent) || 0, box = $('week-box'), list = $('week-list');
    var told = !!sent && (state.weekOpen || (Date.now() / 1000 - sent < 3 * 86400 && !(state.marks || {})['week:' + sent]));
    box.hidden = !state.sequence || !!state.down || !!state.newSite || !(told || quiet);
    $('week-done').hidden = !told;
    if (box.hidden) return;
    var now = weekCounts(0), before = weekCounts(7);
    // In the order the weekly notification says them; visitors and requests always, the rest when there were any.
    var forms = formPages().length > 0;
    var parts = [['visitors', 'since.visitors'], ['knocks', 'since.knocks'], ['callback', 'since.requests'], ['guest', 'since.notes'], ['follow', 'week.followers'], ['brought', 'week.brought'], ['like', 'week.hearts']]
      .filter(function (k) { return k[0] === 'visitors' || (k[0] === 'callback' && forms) || now[k[0]] || before[k[0]]; })
      .map(function (k) { return T('week.before', { now: T(k[1], { n: now[k[0]] || 0 }), before: before[k[0]] || 0 }); });
    $('week-text').textContent = T('week.last7', { list: parts.join(', ') }) + (now.top && now.visitors ? ' ' + T('week.mostRead', { page: pageName(now.top) }) : '');
    list.textContent = '';
    var row = function (text, data, extra) { var li = el('li'), b = button(text, data, 'dweek-row'); li.append(b); (extra || []).forEach(function (x) { if (x) li.append(x); }); list.append(li); };
    // The last three posts: reads this week and hearts (a tap on the hearts lists who gave them).
    var s = dashStats(), base = onWeb(state.liveUrl || state.publicAddress) ? (state.liveUrl || state.publicAddress).replace(/\/?$/, '/') : '';
    ownPosts().slice(0, 3).forEach(function (p) {
      var path = '/pages/' + p.slug + '.html', reads = s.week.pages[path] || 0;
      row(T('week.postRow', { title: clipWords(p.title || T('post.untitled'), 40), reads: T('post.reads', { n: reads }) }), base ? { followOpen: base + path.slice(1) } : { weekPost: '1' }, [heartsButton(path), heartsButton(path) && openLikers === path ? likersLine(path) : null]);
    });
    var opened = formOpens(0);
    if (forms && (opened || now.callback)) row(T('week.form', { opened: opened, sent: now.callback || 0 }), { weekScroll: 'requests-box' });
    var friends = friendsWords(now.sent, now.came);
    if (friends) row(friends + '.', { weekScroll: 'brought-box' });
    var weekAgo = Date.now() / 1000 - 7 * 86400, fresh = (Array.isArray(state.followers) ? state.followers : []).filter(function (f) { return (f.at || 0) > weekAgo; });
    if (fresh.length) row(T('week.newFollowers', { n: fresh.length, names: listNames(fresh.map(function (f) { return currentName(f.id, f.name); })) }), { weekScroll: 'followers-row' });
    list.hidden = !list.children.length;
    // A site nobody has seen yet and that has no posts has nothing to report: Next step says what to do instead.
    if (!told && !now.visitors && !before.visitors && list.hidden) box.hidden = true;
    $('week-done').dataset.weekDone = String(sent);
  }
  // Sites that said they follow this one, listed for good (not only while their card is up). Followers who chose not to say,
  // and feed readers, cannot be told apart from anyone else reading the site, so no total is claimed.
  function renderFollowers() {
    var list = Array.isArray(state.followers) ? state.followers : [], ul = $('followers-list');
    $('followers-row').hidden = !list.length;
    ul.textContent = '';
    if (!list.length) return;
    $('followers-head').textContent = list.length === 1 ? T('follow.title', { name: currentName(list[0].id, list[0].name) }) : T('followers.head', { n: list.length });
    $('followers-who').textContent = T('followers.who');
    list.slice(0, 30).forEach(function (f) {
      ul.append(newsRow({ kind: T('kind.followsYou'), title: currentName(f.id, f.name), actions: [following(f.id) ? mark(T('follow.youFollow')) : button(T('follow.back'), { followSite: f.id }), SITE_LINK.test(f.link || '') ? button(T('act.visit'), { followOpen: f.link }) : null] }));
    });
  }
  // A new post: text, photos, a video, or a mix. Native code holds imported photos (from the picker
  // or from another app's Share); this asks for the text.
  var postImages = [], postVideo = '', postBusy = false;
  // On a site that is online a post is online the moment it is sent: the button says so.
  function postLabel() { return T(online() ? 'post.sendOnline' : 'post.send'); }
  function syncPost() {
    var n = postImages.length, items = n + (postVideo ? 1 : 0);
    // A first post makes a Posts page in the menu: said before it happens.
    var what = I18N.list([n ? T('post.photos', { n: n }) : '', postVideo ? T('post.oneVideo') : ''].filter(Boolean));
    $('post-count').textContent = items ? T(canPost() ? 'post.readyPosts' : 'post.readyNew', { what: what, n: items }) : postPrompt() + (canPost() ? '' : ' ' + T('post.firstMakesPage'));
    // What was picked, as small pictures: every photo, and the video's first frame.
    var thumbs = $('post-thumbs');
    thumbs.textContent = '';
    // Each photo can be taken out again before it is posted.
    postImages.forEach(function (path) {
      var cell = el('span', 'post-thumb'), img = el('img'), out = el('button', 'post-thumb-out');
      img.src = '/' + path; img.alt = T('post.photoAlt');
      out.type = 'button'; out.textContent = '\u2715'; out.dataset.postRemove = path; out.setAttribute('aria-label', T('post.removePhoto'));
      cell.append(img, out); thumbs.appendChild(cell);
    });
    if (postVideo) { var v = el('video'); v.src = '/' + postVideo; v.preload = 'metadata'; v.muted = true; v.setAttribute('aria-label', T('post.videoAlt')); thumbs.appendChild(v); }
    $('post-send').disabled = postBusy || (!n && !postVideo && !$('post-caption').value.trim());
    if (!postBusy) $('post-send').textContent = postLabel();
  }
  function openPost() {
    flushTyping();
    if ($('post-sheet').hidden && !sheetFree('post-sheet')) return;
    if ($('post-sheet').hidden) { $('post-caption').value = ''; $('post-title').value = ''; }
    $('post-sheet').hidden = false;
    // The last few posts, how often each was read this week, and their hearts.
    var mine = $('post-mine'), s = dashStats();
    mine.textContent = '';
    ownPosts().slice(0, 3).forEach(function (p) {
      var li = el('li'), b = el('b'), sm = el('small'), path = '/pages/' + p.slug + '.html', hb = heartsButton(path);
      b.textContent = p.title || T('post.untitled'); sm.textContent = postWhen(p.at) + ' \u00b7 ' + T('post.reads', { n: s.week.pages[path] || 0 });
      li.append(b, sm);
      if (hb) { li.append(hb); if (openLikers === path) li.append(likersLine(path)); }
      mine.append(li);
    });
    $('post-mine-box').hidden = !mine.children.length;
    syncPost();
    $('post-caption').focus();
  }
  // Opens a PocketWeb site in the browser. The owner's own site is opened with ?pw-own, so the relay leaves that browser out of the counts.
  function openLink(url) {
    if (!isSite(url, true)) return;
    var own = [state.liveUrl, state.publicAddress].filter(onWeb).some(function (x) { return url.indexOf(x.replace(/\/?$/, '/')) === 0; });
    native('open', { url: own ? url + (url.indexOf('?') < 0 ? '?' : '&') + 'pw-own' : url });
  }
  // A tapped notification or in-app banner: only that kind's notification goes, and the app opens at its item. Posts of
  // followed sites are under Sites I follow; the rest on the dashboard, where the item is marked once it is there.
  function openItem(kind) {
    native('noticesSeen', { kinds: [kind] });
    openedAt = Date.now();
    if (kind === 'post') { openFollowing(); return; }
    if (!state.draft) return;
    if (kind === 'week') state.weekOpen = true;
    state.openKind = kind; state.openAt = Date.now();
    if (state.screen !== 'home') show('home'); else { renderDash(); refreshHost(); }
  }
  // News while the app is on screen (KnockService.event): a banner over any screen, and the lists read again at once.
  var bannerTimer = 0;
  function news(ev) {
    if (!ev || !ev.kind) return;
    if (ev.kind !== 'visit') {
      var node = $('banner'), b = el('b'), t = el('span');
      b.textContent = String(ev.title || '');
      t.textContent = String(ev.text || '');
      node.textContent = '';
      node.append(b, t);
      node.dataset.open = ev.kind;
      node.hidden = false;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(function () { node.hidden = true; }, 12000);
    }
    if (ev.kind === 'post') native('following', {}).then(function (res) { if (takeFollowing(res) && state.screen === 'home') renderDash(); });
    if (state.screen === 'home') refreshHost();
  }
  function compose() {
    native('takePost', {}).then(function (res) {
      if (res && res.sign) openSign(res.sign);
      if (res && res.knock) openKnock(res.knock);
      if (res && res.follow) openFollow(res.follow);
      // A tapped notification: the item it was about.
      if (res && res.open) openItem(res.open);
      if (!res || !res.images || !res.images.length && !res.video) return;
      postImages = postImages.concat(res.images);
      if (res.video) {
        if (postVideo) native('dropPost', { video: postVideo });
        postVideo = res.video;
      }
      openPost();
    });
  }
  function closePost(drop) {
    $('post-sheet').hidden = true;
    postBusy = false;
    $('post-send').textContent = postLabel();
    if (drop && (postImages.length || postVideo)) native('dropPost', postVideo ? { images: postImages, video: postVideo } : { images: postImages });
    postImages = [];
    postVideo = '';
    syncPost();
  }
  $('post-caption').addEventListener('input', syncPost);
  $('post-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var images = postImages, video = postVideo;
    if (postBusy || (!images.length && !video && !$('post-caption').value.trim())) return;
    // The sheet stays up while the phone signs the site again.
    postBusy = true;
    syncPost();
    $('post-send').textContent = T('post.sending');
    var said = { caption: $('post-caption').value, images: images }, title = $('post-title').value.trim();
    if (title) said.title = title;
    if (video) said.video = video;
    native('post', said).then(function (res) {
      closePost(false);
      if (res.error || !res.plan) {
        if (images.length || video) native('dropPost', video ? { images: images, video: video } : { images: images });
        errorToast(res.error || T('err.post'));
        return;
      }
      state.plan = res.plan;
      state.draft = D.draftFromPlan(res.plan);
      saveLocal();
      if (state.screen === 'home') renderHome();
      if (state.screen === 'editor') renderEditor();
      // Only the post went online: other changes being edited wait for Publish changes.
      toast((res.online ? T('post.doneOnline') : T('post.doneOffline')) + (res.new_page ? ' ' + T('post.pageAdded') : ''));
    });
  });
  // Report or block: for anything another site put in front of the owner. `site` is empty for what no site is behind.
  var reporting = null, reportBusy = false;
  function reportButton(site, name) { return state.blocked && /^[0-9a-f]{64}$/.test(site || '') ? button(T('report.button'), { report: site, reportName: name }) : null; }
  function openReport(about) {
    if (!sheetFree('report-sheet')) return;
    reporting = about;
    $('report-head').textContent = T(about.site ? 'report.head' : about.kind === 'ai' ? 'report.aiHead' : 'report.requestHead', { name: about.name || '' });
    $('report-what').textContent = T(about.site ? 'report.what' : about.kind === 'ai' ? 'report.aiWhat' : 'report.requestWhat');
    $('report-why').hidden = $('report-block-row').hidden = $('report-only-block').hidden = !about.site;
    $('report-note').value = ''; $('report-block').checked = true;
    $('report-sheet').hidden = false;
  }
  function takeBlocked(res) {
    if (!res || res.error) return false;
    ['blocked', 'guests', 'knocks', 'followers'].forEach(function (k) { if (Array.isArray(res[k])) state[k] = res[k]; });
    if (res.following && !res.following.error) state.following = res.following;
    saveLocal();
    if (state.screen === 'following') renderFollowing();
    if (state.screen === 'home') renderDash();
    return true;
  }
  function blockSite(about) {
    return native('block', { site: about.site, name: about.name }).then(function (res) { if (takeBlocked(res)) { $('report-sheet').hidden = true; toast(T('report.blocked', { name: about.name })); } });
  }
  function sendReport() {
    var about = reporting, note = $('report-note').value.trim(), block = !!about.site && $('report-block').checked;
    if (reportBusy) return;
    if (!about.site && !note) { $('report-note').focus(); return; }
    reportBusy = true;
    native('report', { site: about.site, reason: about.site ? $('report-reason').value : 'other', note: (about.site ? '' : about.kind === 'ai' ? '[AI text] ' : '[Visitor request] ') + note }).then(function (res) {
      reportBusy = false;
      if (res.error) return;
      $('report-sheet').hidden = true;
      if (block) return blockSite(about).then(function () { toast(T('report.sentBlocked', { name: about.name })); });
      toast(T('report.sent'));
    });
  }
  function renderBlocked() {
    var list = $('blocked-sites'), all = state.blocked || [];
    list.textContent = '';
    $('blocked-head').hidden = !all.length;
    all.forEach(function (x) { var row = el('li'), name = el('b'), acts = el('div', 'dbtns'); name.textContent = x.name || x.id.slice(0, 12); acts.append(button(T('report.unblock'), { unblock: x.id })); row.append(name, acts); list.append(row); });
  }
  // The rules are agreed to once, before anything of this site is public.
  var RULES = 'terms:1', afterTerms = null;
  function agreed(next) {
    if ((state.marks || {})[RULES]) return true;
    if (sheetFree('terms-sheet')) { afterTerms = next; $('terms-sheet').hidden = false; }
    return false;
  }
  function openPrivacy() { native('open', { url: 'https://matka-holding.trade/info/privacy/pocketweb/' }); }
  // A guestbook link opened the app: the note is signed with this site and sent to the other site's phone.
  var signSite = '', signBusy = false, signNote = '';
  // `noteId`: the note on this phone being answered (Write back), shown above the reply and marked when it is sent.
  function openSign(site, noteId) {
    if (!state.draft) { toast(T('sign.noSite')); return; }
    if (!sheetFree('sign-sheet')) return;
    var note = noteId ? (state.guests || []).concat(state.handled || []).filter(function (g) { return g.id === noteId; })[0] : null;
    signSite = site;
    signNote = note ? note.id : '';
    var who = note ? currentName(note.from, note.name) : nameOf(site, '', '');
    $('sign-text').value = '';
    var mine = state.draft.site_title || T('sign.yourSite');
    $('sign-head').textContent = note ? T('sign.writeBackTo', { name: who }) : who ? T('sign.headNamed', { name: who }) : T('sign.head');
    $('sign-reply').hidden = !note;
    $('sign-reply').textContent = note ? T('sign.wrote', { name: who, text: note.text }) : '';
    $('sign-as').textContent = note ? T('sign.asAnswer', { name: who, site: mine }) : T('sign.as', { site: mine });
    $('sign-send').textContent = note ? T('sign.send') : T('sign.sign');
    $('sign-sheet').hidden = false;
    $('sign-text').focus();
  }
  $('rows-form').addEventListener('submit', function (event) { event.preventDefault(); saveRows(); });
  $('sign-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var text = $('sign-text').value.trim();
    if (signBusy || !text) return;
    signBusy = true;
    var site = signSite, note = signNote, who = nameOf(site, '', T('sign.thatSite'));
    native('guestSign', { site: site, text: text }).then(function (res) {
      signBusy = false;
      $('sign-sheet').hidden = true;
      // Shown by native(); a site whose guestbook is off is said so there, the note is not marked as answered, and Write back is not offered again.
      if (res.error) { if (res.guestbook_off) { setMark('nogb:' + site); toast(T('guest.noBackNow', { name: who })); if (state.screen === 'home') renderDash(); } return; }
      if (note) { setMark('note:' + note); if (state.screen === 'home') renderDash(); }
      toast(res.waiting ? T('sign.sentAway', { name: who }) : T('sign.sent', { name: who }));
    });
  });
  // A knock link opened the app: the owner confirms, then this site knocks as itself.
  var knockSite = '', knockBusy = false;
  // Who knocked on this phone, by address: their name as they signed it.
  function knockerName(id) { var k = (state.knocks || []).concat(state.guests || []).filter(function (x) { return x.from === id; })[0]; return k ? currentName(id, k.name) : ''; }
  function openKnock(site) {
    if (!state.draft) { toast(T('knock.noSite')); return; }
    if (!sheetFree('knock-sheet')) return;
    knockSite = site;
    var who = knockerName(site) || nameOf(site, '', '');
    wantTitles([site]);
    $('knock-as').textContent = T(who ? 'knock.askNamed' : 'knock.ask', { name: who, site: state.draft.site_title || T('sign.yourSite') });
    $('knock-sheet').hidden = false;
  }
  // Following: the newest posts of other sites. The phone reads their feeds natively, only while this view is open or on a refresh, and at most every half hour per site.
  var followBusy = false, followSiteId = '', followAddress = '';
  function followNote(text) { $('follow-note').textContent = text || ''; $('follow-note').hidden = !text; }
  // A site that was away when last asked. `seen` is when its posts were last read, 0 if never.
  function awayMark(item) { return !item.away ? '' : item.seen ? T('follow.awayRead', { when: guestWhen(item.seen) }) : T('follow.awayNone'); }
  // When a post was made, as people say it: "3 hours ago", "yesterday", "on Tuesday", "on 3 Dec".
  function postWhen(at) {
    var days = (Date.now() / 1000 - at) / 86400, d = new Date(at * 1000);
    if (days < 1) return guestWhen(at);
    if (days < 2) return T('when.yesterday');
    return T('when.on', { day: I18N.date(d, days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }) });
  }
  // A post's address on its own site ("/pages/post-1.html"), for a heart.
  function postPath(link) { var m = /^https:\/\/[^\/]+\/(?:s\/[0-9a-f]{64}\/)?(pages\/post-\d{1,12}x{0,5}\.html)$/.exec(link || ''); return m ? '/' + m[1] : ''; }
  // The heart on a followed site's post: one tap, then shown as given. Only a published site of one's own can give one (it is signed).
  function heart(p) {
    if (!canTell() || !postPath(p.link)) return null;
    if ((state.marks || {})['like:' + p.link]) { var m = el('span', 'dmark fheart on' + (likedNow === p.link ? ' pop' : '')); m.textContent = '♥ ' + T('like.given'); return m; }
    var b = button('♡ ' + T('like.like'), { postLike: p.link, likeSite: p.site }, 'fheart');
    b.setAttribute('aria-label', T('like.label', { site: p.site_title, mine: (state.draft && state.draft.site_title) || T('sign.yourSite') }));
    return b;
  }
  // A post's photos: the first large, the next ones small beside each other, and how many more there are on the site.
  // One photo large; two side by side; three or more: the first wide above, the next ones in a row of squares under it.
  function postPhotos(p, into) {
    var ok = function (x) { return /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(x || ''); }, all = [p.photo].concat(p.strip || []).filter(ok);
    if (all.length) {
      var grid = el('div', 'fgrid'); grid.dataset.n = String(Math.min(all.length, 4));
      all.forEach(function (x, i) { var img = el('img', i ? '' : 'fbig'); img.src = x; img.setAttribute('alt', ''); grid.append(img); });
      into.append(grid);
    }
    var shown = all.length;
    if (p.photos > shown) { var more = el('small', 'fphotos'); more.textContent = shown ? T('follow.morePhotos', { n: p.photos - shown }) : T('follow.photos', { n: p.photos }); into.append(more); }
  }
  // This site's own address, from its long link: its own posts are never news to its owner.
  function ownId() { if (state.host && state.host.id) return state.host.id; var m = /[0-9a-f]{64}/.exec(state.publicAddress || ''); return m ? m[0] : ''; }
  // Where to find sites to follow when there are none yet: sites that follow this one, friends' sites, and for a business its town in the local directory.
  function followIdeas() {
    var out = [], seen = {}, add = function (id, name, link) { if (!id || seen[id] || following(id) || id === ownId()) return; seen[id] = 1; out.push({ id: id, name: name, link: link }); };
    (Array.isArray(state.followers) ? state.followers : []).forEach(function (x) { add(x.id, currentName(x.id, x.name), x.link); });
    (((state.stats || {}).budget || {}).sites || []).forEach(function (x) { add(x.id, nameOf(x.id, x.link), x.link); });
    (state.knocks || []).forEach(function (k) { add(k.from, currentName(k.from, k.name), k.link); });
    return out.slice(0, 6);
  }
  function renderFollowing() {
    renderBlocked();
    var f = state.following, sites = f ? f.sites.filter(function (x) { return x.id !== ownId(); }) : [], feed = $('follow-feed'), list = $('follow-sites');
    if (f) f = { sites: sites, posts: f.posts.filter(function (p) { return p.site !== ownId(); }) };
    feed.textContent = '';
    list.textContent = '';
    $('follow-empty').hidden = !f || sites.length > 0;
    // Nothing followed yet: the sites that already know this one, each one tap away, and the local directory for a business.
    var ideas = $('follow-ideas'), near = state.listing && state.listing.category ? state.listing : state.heldListing;
    ideas.textContent = '';
    if (!sites.length) followIdeas().forEach(function (x) { ideas.append(newsRow({ kind: T('follow.ideaKind'), title: x.name, actions: [button(T('act.follow'), { followSite: x.id }, 'primary'), SITE_LINK.test(x.link || '') ? button(T('act.visit'), { followOpen: x.link }) : null] })); });
    ideas.hidden = !ideas.children.length;
    $('follow-near').hidden = !!sites.length || !(business() && near && near.town);
    if (!$('follow-near').hidden) { $('follow-near').dataset.near = 'https://pocketweb.party/near?country=' + encodeURIComponent(near.country) + '&town=' + encodeURIComponent(near.town); $('follow-near').textContent = T('follow.nearTown', { town: near.town }); }
    $('follow-sites-head').hidden = !sites.length;
    if (!f) return;
    // When the sites she follows are quiet, that is said plainly above what they posted before.
    var newest = f.posts.reduce(function (a, p) { return Math.max(a, p.at || p.found || 0); }, 0), quiet = (Date.now() / 1000 - newest) / 86400;
    if (sites.length && !f.posts.length) { var none = el('li', 'follow-none'); none.textContent = sites.length === 1 ? T('follow.noPostsOne') : T('follow.noPosts', { n: sites.length }); feed.append(none); }
    else if (sites.length && newest && quiet >= 7) { var calm = el('li', 'follow-none'); calm.textContent = sites.length === 1 ? T('follow.quietOne', { days: Math.floor(quiet) }) : T('follow.quiet', { n: sites.length, days: Math.floor(quiet) }); feed.append(calm); }
    f.posts.forEach(function (p) {
      // Everything here came from another site: it is set as text, never as markup. The post is one button that opens it here in
      // the app; the heart beside it is its own button. Who and when first, then the photos, a title only when it is not the start of the text, the text.
      var row = el('li', 'fpost'), open = el('button', 'fopen'), who = el('small', 'fwho'), seen = !!(state.marks || {})['post:' + p.link];
      who.textContent = p.site_title + (p.at || p.found ? ' · ' + postWhen(p.at || p.found) : '') + (p.found > state.since && !seen ? ' · ' + T('follow.new') : '');
      open.type = 'button'; open.dataset.postOpen = p.link;
      open.append(who);
      postPhotos(p, open);
      var head = String(p.title || '').replace(/…$/, '').trim(), body = String(p.text || '');
      if (head && body.indexOf(head) !== 0) { var t = el('b', 'post-title'); t.textContent = p.title; open.append(t); }
      var text = el('p', 'ftext'); text.textContent = body || p.title; open.append(text);
      row.classList.toggle('seen', seen);
      row.append(open);
      var acts = el('div', 'dbtns'), h = heart(p);
      if (h) acts.append(h);
      acts.append(knockAction(p.site));
      row.append(acts);
      feed.append(row);
    });
    // "Knock: a hello without words", said once on this screen, under the first Knock.
    var gloss = feed.querySelector && feed.querySelector('.dbtns [data-follow-knock]');
    if (gloss) { var g = el('small', 'dwhy'); g.textContent = T('knock.what'); gloss.parentNode.after(g); }
    sites.forEach(function (site) {
      var row = el('li'), name = el('b'), note = el('small'), sign = el('button'), drop = el('button');
      name.textContent = siteTitle(site.title);
      note.textContent = awayMark(site) || ((state.marks || {})['told:' + site.id] ? T('follow.told') : T('follow.notTold'));
      sign.type = 'button'; sign.className = 'dbtn'; sign.textContent = T('follow.sign'); sign.dataset.followSign = site.id;
      drop.type = 'button'; drop.className = 'dbtn'; drop.textContent = T('follow.unfollow'); drop.dataset.followRemove = site.id;
      var btns = el('div', 'dbtns'), put = putFriend(site.id, followedLink(site), '', T('friend.put'), siteTitle(site.title));
      btns.append(knockAction(site.id, T('follow.knockAs')));
      if (put) btns.append(put);
      var bad = reportButton(site.id, siteTitle(site.title));
      btns.append(sign, drop);
      if (bad) btns.append(bad);
      row.append(name, note, btns);
      list.append(row);
    });
  }
  // A followed site's post, opened here in the app: its words and photos, a heart, and the site itself as a second choice.
  var openedPost = '';
  function openFeedPost(link) {
    var p = ((state.following && state.following.posts) || []).filter(function (x) { return x.link === link; })[0];
    if (!p) { openLink(link); return; }
    if (!sheetFree('fpost-sheet')) return;
    openedPost = link;
    setMark('post:' + link);
    if (!freshPosts().length) native('noticesSeen', { kinds: ['post'] });
    $('fpost-who').textContent = p.site_title + (p.at || p.found ? ' · ' + postWhen(p.at || p.found) : '');
    var head = String(p.title || '').replace(/…$/, '').trim(), body = String(p.text || '');
    $('fpost-title').textContent = p.title || '';
    $('fpost-title').hidden = !head || body.indexOf(head) === 0;
    var photos = $('fpost-photos');
    photos.textContent = '';
    postPhotos(p, photos);
    $('fpost-text').textContent = body || p.title || '';
    var acts = $('fpost-acts'), h = heart(p);
    acts.textContent = '';
    if (h) acts.append(h);
    acts.append(knockAction(p.site));
    var bad = reportButton(p.site, siteTitle(p.site_title));
    if (bad) acts.append(bad);
    $('fpost-site').dataset.followOpen = link;
    $('fpost-sheet').hidden = false;
    if (state.screen === 'following') renderFollowing();
    if (state.screen === 'home') renderDash();
  }
  var likeBusy = false, likedNow = '';
  function likePost(link, site) {
    var path = postPath(link);
    if (likeBusy || !path) return;
    likeBusy = true;
    native('knockSign', { site: site, kind: 'like', post: path }).then(function (res) {
      likeBusy = false;
      if (res.error && !/already|again/.test(res.error)) { errorToast(res.error); return; }
      setMark('like:' + link);
      // The heart that was just given grows once (app.css .pop); a heart given earlier is shown still.
      likedNow = link; setTimeout(function () { if (likedNow === link) likedNow = ''; }, 1200);
      if (state.screen === 'home') renderDash();
      toast(T('like.sent', { site: nameOf(site, '', T('like.they')), mine: (state.draft && state.draft.site_title) || T('sign.yourSite') }));
      if (!$('fpost-sheet').hidden && openedPost === link) openFeedPost(link);
      if (state.screen === 'following') renderFollowing();
    });
  }
  // One sheet at a time: a sheet with words typed or a send under way is never replaced by another; an untouched one is closed.
  function sheetFree(want) {
    flushTyping();
    var busy = [['sign-sheet', function () { return signBusy || !!$('sign-text').value.trim(); }, 'busy.note'], ['knock-sheet', function () { return knockBusy; }, 'busy.knock'],
      ['follow-sheet', function () { return followBusy; }, 'busy.follow'], ['post-sheet', function () { return postBusy || !!$('post-caption').value.trim() || postImages.length > 0; }, 'busy.post']];
    for (var i = 0; i < busy.length; i++) {
      if (busy[i][0] === want || $(busy[i][0]).hidden) continue;
      if (busy[i][1]()) { toast(T(busy[i][2])); return false; }
      $(busy[i][0]).hidden = true;
    }
    if (want !== 'fpost-sheet') $('fpost-sheet').hidden = true;
    ['terms-sheet', 'report-sheet'].forEach(function (s) { if (s !== want) $(s).hidden = true; });
    return true;
  }
  function takeFollowing(res) {
    if (res.error || !Array.isArray(res.sites)) return false;
    state.following = { sites: res.sites, posts: res.posts || [] };
    renderFollowing();
    return true;
  }
  // The cache first, then one read of whatever is due. `asked`: the owner tapped Refresh (a site is read again after five
  // minutes instead of half an hour), and the note always says what the read did.
  var followReading = false;
  function refreshFollowing(asked) {
    if (followReading) return;
    if (!state.following || !state.following.sites.length) { if (asked) followNote(T('follow.none')); return; }
    followReading = true;
    followNote(T('follow.reading'));
    native('followingRefresh', asked ? { asked: true } : {}).then(function (res) {
      followReading = false;
      takeFollowing(res);
      if (state.screen === 'home') renderDash();
      if (res.error) { followNote(asked ? res.error : ''); return; }
      var fresh = (res.fresh || []).length, wait = Math.max(1, Math.ceil((res.next || 0) / 60));
      // Said about what this read found, never about the list below (which keeps what earlier reads found).
      followNote(!asked && !fresh ? '' : fresh ? T('follow.fresh', { n: fresh })
        : !res.checked && !res.unchanged ? T('follow.wait', { n: wait })
        : T('follow.noNewer') + (res.away ? ' ' + T('follow.unreachable', { n: res.away }) : ''));
    });
  }
  function openFollowing() {
    show('following');
    followNote('');
    renderFollowing();
    native('following', {}).then(function (res) { if (takeFollowing(res)) refreshFollowing(false); });
  }
  // Whether this site can tell another that it follows it: only a published site signs.
  function canTell() { return !!state.sequence && !state.down; }
  // `tell`: the owner chose to be named, so the followed site hears "<this site> follows you" (a knock of kind follow). `target` is
  // the site's address, or a short name or link typed under Sites I follow.
  function addFollow(target, tell) {
    if (followBusy) return;
    followBusy = true;
    // The sheet goes at once; the screen it was opened from stays (a follow back on the dashboard stays on the dashboard).
    $('follow-sheet').hidden = true;
    if (state.screen === 'following') followNote(T('follow.looking')); else toast(T('follow.looking'));
    native('followingAdd', { address: target }).then(function (res) {
      followBusy = false;
      followNote('');
      // A name nobody has: said under the box, and gone with the next thing typed or after a while.
      if (res.error) { if (state.screen === 'following') { followNote(res.error); clearTimeout(followNoteTimer); followNoteTimer = setTimeout(function () { followNote(''); }, 8000); } else errorToast(res.error); return; }
      if (!takeFollowing(res)) return;
      $('follow-address').value = '';
      if (state.screen === 'home') renderDash();
      var title = siteTitle((res.sites.filter(function (x) { return x.id === res.followed; })[0] || {}).title);
      if (!tell || !canTell() || !res.followed) { toast(T('follow.addedQuiet', { site: title })); return; }
      native('knockSign', { site: res.followed, kind: 'follow' }).then(function (sent) {
        if (!sent.error) { setMark('told:' + res.followed); renderFollowing(); if (state.screen === 'home') renderDash(); }
        toast(T(sent.error ? 'follow.addedNotTold' : 'follow.addedTold', { site: title }));
      });
    });
  }
  var followNoteTimer = 0;
  $('follow-address').addEventListener('input', function () { if (!followReading && !followBusy) followNote(''); });
  // Following asks first, and the choice is made here, before anything is sent: tell them it is you, or follow without saying.
  function openFollow(site, address) {
    if (!sheetFree('follow-sheet')) return;
    followSiteId = site || '';
    followAddress = address || '';
    // The link carries only the address: its name is read from its feed (once), never shown as a raw address.
    var who = site ? nameOf(site, '', '') : address;
    if (site && !who) wantTitles([site]);
    $('follow-as').textContent = T('follow.ask', { site: who || T('follow.justOn') });
    var tell = canTell(), mine = (state.draft && state.draft.site_title) || T('sign.yourSite');
    $('follow-why').textContent = tell ? T('follow.whyTell', { site: mine })
      : T('follow.whyQuiet');
    $('follow-send').textContent = tell ? T('follow.tell') : T('act.follow');
    $('follow-quiet').hidden = !tell;
    $('follow-sheet').hidden = false;
  }
  $('follow-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var address = $('follow-address').value.trim();
    if (address) openFollow('', address);
  });
  // A pull down from the top of the list reads the sites that are due.
  var pullFrom = -1;
  $('screen-following').addEventListener('touchstart', function (event) { pullFrom = (document.scrollingElement || document.documentElement).scrollTop <= 0 ? event.touches[0].clientY : -1; });
  $('screen-following').addEventListener('touchend', function (event) { if (pullFrom >= 0 && event.changedTouches[0].clientY - pullFrom > 90) refreshFollowing(); pullFrom = -1; });
  // What visitors read while the phone is away, and whether today is open.
  var awayDirty = false;
  function fillAway() {
    var a = state.away || {};
    $('away-line').value = a.line || '';
    awayCount();
    $('away-open').checked = !!a.open;
    $('away-hours').value = a.hours || '';
    $('away-hours').hidden = !a.open;
    $('away-now').textContent = a.line || a.open ? T('q', { text: a.line || T('away.openToday') }) : T('away.none');
  }
  function awayCount() { $('away-count').textContent = T('away.letters', { n: Array.from($('away-line').value).length }); $('holiday-count').textContent = T('away.letters', { n: Array.from($('holiday-line').value).length }); }
  ['away-line', 'away-hours'].forEach(function (name) { $(name).addEventListener('input', function () { awayDirty = true; awayCount(); }); });
  $('holiday-line').addEventListener('input', awayCount);
  function saveAway(params) {
    native('awaySet', params).then(function (res) {
      if (res.error) { errorToast(res.error); return; }
      awayDirty = false;
      state.away = res.away || params;
      fillAway();
      toast(params.line || params.open ? T('away.saved') : T('away.cleared'));
    });
  }
  // The directory "near you": opt in with a category, country, town and one line. No place, no address.
  var LIST_CATEGORIES = ['Food and drink', 'Caf\u00e9', 'Bakery', 'Market stall', 'Handyman', 'Plumber', 'Electrician', 'Gardener', 'Cleaning', 'Hairdresser', 'Beauty', 'Health', 'Fitness', 'Tutor', 'Music lessons', 'Photographer', 'Artist', 'Maker', 'Repair', 'Car care', 'Removals', 'Bike shop', 'Shop', 'Pet care', 'Childcare', 'Events', 'Holiday rental', 'Club or society', 'Other'];
  var listDirty = false;
  // The values are the relay's stable English categories (CATEGORIES in registry/src/index.js); only the label is translated.
  function categoryName(name) { return T(categoryKey(name)); }
  function categoryKey(name) { return 'cat.' + name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '-'); }
  LIST_CATEGORIES.forEach(function (name) { var o = el('option'); o.value = name; o.textContent = categoryName(name); $('list-cat').appendChild(o); });
  // Before the first listing the sheet starts from what the site says: the trade in the line under the name ("Electrician in
  // Leeds and Bradford" is Electrician in Leeds), the country of the owner's numbers or the phone's region.
  var CATEGORY_WORDS = [['Plumber', /plumb|klempner|installateur|sanit(?:ä|a)r|heating|boiler|gas engineer|heizung/i], ['Electrician', /electric|elektri/i], ['Gardener', /garden|g(?:ä|a)rtner|landscap|tree surgeon|gartenbau/i],
    ['Cleaning', /clean|reinig|putz/i], ['Hairdresser', /hair|friseur|barber/i], ['Beauty', /beauty|nails|kosmetik|lashes|brows/i], ['Bakery', /bakery|baker\b|b(?:ä|a)cker/i], ['Caf\u00e9', /caf(?:e|é)|coffee/i],
    ['Food and drink', /restaurant|food|pizza|bistro|pub\b|imbiss|kneipe/i], ['Fitness', /yoga|fitness|pilates|personal trainer|gym/i], ['Tutor', /tutor|nachhilfe|lehrer|teacher/i], ['Music lessons', /piano|guitar|music lessons|klavier|gitarre/i],
    ['Photographer', /photograph|fotograf/i], ['Artist', /artist|illustrat|k(?:ü|u)nstler/i], ['Maker', /ceramic|pottery|handmade|keramik|maker|jewell?ery|schmuck/i], ['Car care', /\bcar\b|valet|kfz|auto/i], ['Removals', /removal|man with a van|umz(?:ü|u)g/i],
    ['Bike shop', /\bbike|fahrrad/i], ['Pet care', /\bdogs?\b|pet sitt|hunde|tiersitt/i], ['Childcare', /childcare|babysit|kinderbetreu/i], ['Holiday rental', /holiday|ferien|guest ?house/i], ['Club or society', /\bclub\b|choir|society|verein|\bchor\b/i],
    ['Repair', /repair|reparatur/i], ['Handyman', /handy ?man|odd jobs|hausmeister|builder|carpenter|joiner|roof|painter|decorat|maler|tiler|plaster|locksmith|schreiner|tischler|dachdecker|fliesen/i]];
  function listingGuess() {
    var plan = state.plan || {}, line = String(plan.tagline || '').trim(), said = line + ' ' + (plan.title || '');
    var cat = (CATEGORY_WORDS.find(function (c) { return c[1].test(said); }) || ['Shop'])[0];
    var at = /\b(?:in|covering|around|near|im|rund um|bei)\s+(\p{Lu}[\p{L}'’ .-]{1,38}?)(?=\s+(?:and|und|&|or|oder)\s|[,;.]|$)/u.exec(line);
    var code = (plan.phone_country) || '', country = Object.keys(CALLING).filter(function (c) { return CALLING[c] === code; })[0];
    if (code === '1') country = phoneRegion() === 'CA' ? 'CA' : 'US';
    return { category: cat, town: at ? at[1].trim() : '', country: country || (COUNTRY_NAMES[phoneRegion()] ? phoneRegion() : ''), line: window.PocketStock.text(line) ? '' : Array.from(line).slice(0, 80).join('') };
  }
  function fillListing() {
    var l = state.listing || {}, on = !!l.category, g = on ? {} : listingGuess();
    $('list-cat').value = l.category || g.category;
    $('list-country').value = l.country || g.country || '';
    $('list-town').value = l.town || g.town || '';
    $('list-line').value = l.line || g.line || '';
    $('list-save').textContent = on ? T('list.change') : T('h.list-save');
    $('list-remove').hidden = !on;
    $('list-link').hidden = !on;
    $('list-now').textContent = on ? T('list.now', { category: categoryName(l.category), town: l.town, country: l.country }) : T('list.not');
    if (on) $('list-more').open = true;
    if (on) $('list-link').href = 'https://pocketweb.party/near?country=' + encodeURIComponent(l.country) + '&town=' + encodeURIComponent(l.town);
    $('list-link').textContent = on ? T('list.see', { town: l.town }) : '';
  }
  ['list-cat', 'list-country', 'list-town', 'list-line'].forEach(function (name) { $(name).addEventListener('input', function () { listDirty = true; }); });
  function saveListing(params, done) {
    native('listingSet', params).then(function (res) {
      if (res.error) { errorToast(res.error); return; }
      listDirty = false;
      state.listing = res.listing || {};
      fillListing();
      toast(done);
    });
  }
  // Notes visitors left are held on the phone until the owner approves them here.
  function guestWhen(at) {
    var m = Math.max(0, Math.round((Date.now() / 1000 - at) / 60));
    return m < 2 ? T('time.justNow') : m < 90 ? I18N.rel(-m, 'minute') : m < 2160 ? I18N.rel(-Math.round(m / 60), 'hour') : I18N.rel(-Math.round(m / 1440), 'day');
  }
  function hasGuestbook() { return !!state.draft && state.draft.pages.some(function (p) { return p.slug === 'guestbook'; }); }
  function guestbook(method, params, done, after) {
    native(method, params).then(function (res) {
      if (res.error) { errorToast(res.error); return; }
      if (after) after();
      if (res.plan) { state.plan = res.plan; state.draft = D.draftFromPlan(res.plan); saveLocal(); }
      if (Array.isArray(res.guests)) state.guests = res.guests;
      if (state.screen === 'home') renderHome();
      if (state.screen === 'editor') renderEditor();
      toast(done);
    });
  }
  // The two addresses the QR poster can show: the public one (the short name if it has one) and the local Wi-Fi one while this phone serves it.
  function posterAddresses() {
    var open = state.hosting && state.visibility !== 'link' && onWeb(state.liveUrl);
    var web = open ? state.liveUrl : !state.hosting && state.sequence ? state.publicAddress : '';
    return { web: onWeb(web) ? web : '', wifi: state.hosting && state.wifiUrl ? state.wifiUrl : '' };
  }
  // A white poster on a canvas, the same pixels on screen and in the shared PNG: the code, the address in large type, a line under it.
  var posterShown = '';
  function drawPoster(kind) {
    var a = posterAddresses(), url = a[kind];
    if (!url || typeof qrcode !== 'function') return;
    posterShown = kind;
    $('poster-tabs').hidden = !(a.web && a.wifi);
    $('poster-web').classList.toggle('on', kind === 'web');
    $('poster-wifi').classList.toggle('on', kind === 'wifi');
    var cv = $('poster-canvas'), g = cv.getContext && cv.getContext('2d');
    if (!g) return;
    var qr = qrcode(0, 'M'), W = cv.width, H = cv.height;
    qr.addData(url);
    qr.make();
    // The poster carries the site's name in its own colours above the code, so it is clear what the code opens.
    var colors = siteColors(state.draft), title = String((state.draft && state.draft.site_title) || '').trim();
    var band = title ? 240 : 0;
    var n = qr.getModuleCount(), cell = Math.floor((title ? 820 : 900) / (n + 8)), side = cell * (n + 8), x0 = (W - side) / 2, y0 = band + 40;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    if (title) {
      g.fillStyle = colors.accent;
      g.fillRect(0, 0, W, band);
      g.fillRect(0, H - 24, W, 24);
      g.fillStyle = readableInk('#ffffff', colors.accent);
      g.textAlign = 'center';
      var big = 96;
      g.font = 'bold ' + big + 'px Georgia, serif';
      while (big > 44 && g.measureText && g.measureText(title).width > W - 120) { big -= 6; g.font = 'bold ' + big + 'px Georgia, serif'; }
      g.fillText(title, W / 2, band / 2 + big / 3, W - 80);
    }
    g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(x0 + (c + 4) * cell, y0 + (r + 4) * cell, cell, cell);
    var text = url.replace(/^https?:\/\//, '').replace(/\/$/, ''), size = Math.max(44, Math.min(76, Math.floor(W * 0.92 / (text.length * 0.58))));
    var per = Math.floor(W * 0.92 / (size * 0.58)), lines = [], y = y0 + side + 40 + size;
    for (var i = 0; i < text.length; i += per) lines.push(text.slice(i, i + per));
    g.textAlign = 'center';
    g.font = 'bold ' + size + 'px system-ui, sans-serif';
    lines.forEach(function (line) { g.fillText(line, W / 2, y); y += size * 1.2; });
    g.font = '40px system-ui, sans-serif';
    // The poster is for the site's visitors: in the site's language.
    [T('poster.lives', null, siteLang())].concat(kind === 'wifi' ? [T('poster.wifi', null, siteLang())] : []).forEach(function (line) { y += 20; g.fillText(line, W / 2, y + 40, W - 80); y += 40; });
  }
  // A day of the dashboard's week ("2026-12-14") by name, in the app's language.
  function dayName(key, width) { return I18N.date(key + 'T00:00:00Z', { weekday: width || 'short', timeZone: 'UTC' }); }
  function renderDash() {
    var has = !!state.draft;
    $('dash').hidden = !has;
    $('home-hero').hidden = has;
    // "My sites" says nothing before there is one; the dashboard shows the site once there is.
    $('my-sites').hidden = true;
    // With a site, the starting points would replace it; the Look sheet in the editor changes its design.
    $('site-presets').hidden = has;
    if (!has) return;
    var open = state.hosting && state.visibility !== 'link' && onWeb(state.liveUrl);
    // A site taken off the internet has no link to share until it is published again.
    var link = state.down ? '' : open ? state.liveUrl : !state.hosting && state.sequence ? state.publicAddress : '';
    $('dash-share').hidden = !onWeb(link);
    $('dash-qr').hidden = state.down || !posterAddresses().web && !posterAddresses().wifi;
    $('dash-share').dataset.link = link;
    $('dash-name').textContent = state.draft.site_title;
    if (state.newSite) { open = false; link = ''; $('dash-share').hidden = $('dash-qr').hidden = true; }
    $('dash-state').textContent = open ? T('h.live-chip') : state.newSite ? T('dash.notOnline') : state.hosting ? T('dash.wifi') : state.down ? T('dash.down') : state.sequence ? T('dash.away') : T('dash.notOnline');
    $('dash-chip').classList.toggle('away', !state.hosting);
    // A site without a short name is not shown by its long address: Share link sends it.
    $('dash-url').textContent = state.newSite ? (state.earlierOnline ? T('dash.urlEarlier') : T('dash.urlNot')) : state.hosting && state.liveUrl ? (/\/s\/[0-9a-f]{64}/.test(state.liveUrl) ? T('dash.urlLong') : state.liveUrl.replace(/^https?:\/\//, '')) : state.down ? T('dash.urlDown') : state.sequence ? T('dash.urlAway') : T('dash.urlNot');
    var s = dashStats();
    renderState(!!state.newSite);
    renderToday(s);
    var tiles = $('dash-tiles');
    tiles.textContent = '';
    DASH_TILES.forEach(function (tile) {
      var box = el('div', 'dtile'), value = el('b'), label = el('small');
      value.textContent = String(tile.value(s));
      label.textContent = T(tile.label);
      box.append(value, label);
      tiles.append(box);
    });
    var week = $('dash-week'), note = $('dash-week-note');
    var max = Math.max.apply(null, s.days.map(function (d) { return d.visitors; }));
    var describe = function (d) {
      var date = new Date(d.key + 'T00:00:00Z');
      return T('dash.dayVisitors', { day: dayName(d.key), date: String(date.getUTCDate()), n: d.visitors });
    };
    week.textContent = '';
    week.setAttribute('aria-label', T('dash.perDay') + ' ' + s.days.map(describe).join(', '));
    s.days.forEach(function (d, i) {
      var bar = el('button', 'dbar' + (i === 6 ? ' on' : '')), fill = el('i'), label = el('span');
      bar.type = 'button';
      bar.dataset.day = describe(d);
      fill.style.setProperty('--share', String(max ? d.visitors / max : 0));
      label.textContent = dayName(d.key, 'narrow');
      bar.append(fill, label);
      week.append(bar);
    });
    note.textContent = (max ? T('dash.tapBar') : T('dash.noVisitors')) + ' ' + T('dash.visitorIs');
    var facts = $('dash-facts');
    facts.textContent = '';
    DASH_FACTS.forEach(function (fact) {
      var text = fact(s);
      if (!text) return;
      var row = el('li');
      row.textContent = text;
      facts.append(row);
    });
    facts.hidden = !facts.children.length;
    renderNow(s);
    // A site that is off has nobody on it: no "right now" (and none of the old site's pages for a new one).
    $('now-box').hidden = !!state.down || !!state.newSite;
    $('holiday-more').hidden = !online();
    $('guest-toggle').textContent = hasGuestbook() ? T('guest.turnOff') : T('h.guest-toggle');
    // What turning it on does, before the tap: on an online site the Guestbook page is online at once; a site taken off pauses it.
    $('guest-state').textContent = hasGuestbook() ? T(state.down ? 'guest.paused' : 'guest.on') : T(online() ? 'guest.offOnline' : 'guest.off');
    // Where guests matter more than customers (a teenager's, a club's, an artist's site), the guestbook switch comes near the top.
    var gb = $('guest-row'), up = !business();
    if (gb.parentNode && gb.parentNode.insertBefore) { if (up && gb.parentNode !== $('guest-top')) $('guest-top').appendChild(gb); else if (!up && gb.parentNode === $('guest-top')) $('dsite-rows').insertBefore(gb, $('dsite-rows').firstChild); }
    $('guest-top').hidden = !up;
    $('backup-state').textContent = backupWords();
    renderFollowers();
    // The local directory is for businesses (and a site listed already); it stays closed at the end, and Next step opens it.
    $('list-more').hidden = !business() && !(state.listing || {}).category;
    var items = newsItems(), list = $('news-list'), wait = fetching();
    // Friends: a friend with a card up in What happened is not also in the Friends box.
    var carded = {};
    items.forEach(function (x) { (x.actions || []).forEach(function (a) { if (a && a.dataset && (a.dataset.friendId || a.dataset.broughtDone)) carded[a.dataset.friendId || a.dataset.broughtDone] = 1; if (a && a.dataset && a.dataset.friendPut) carded[a.dataset.friendPut] = 1; }); });
    renderFriends(link, s, carded);
    if (wait && !fetchTimer) fetchTimer = setTimeout(function () { fetchTimer = 0; if (state.screen === 'home') refreshHost(); }, 2500);
    // A notification stays while its items wait: requests and notes go when the owner dealt with the last of them (or tapped it),
    // never because another kind was opened. A knock from a visitor has no item, so knocks go once nothing of theirs waits.
    // Friends, followers, the week, today's visits and visits are news to see, so theirs go once the dashboard shows them.
    var kinds = items.map(function (x) { return x.key; }), waiting = state.waiting || {};
    var settled = ['guest', 'callback'].filter(function (k) { var n = kinds.filter(function (x) { return x === k; }).length, was = waiting[k] || 0; waiting[k] = n; return was > 0 && n === 0; });
    state.waiting = waiting;
    // The evening line, the week and people sent on are said once a day or a week: they go when tapped (openItem) or put aside (Done),
    // not because the dashboard was drawn, so a banner nobody tapped still lands in the shade when the app goes (KnockService.later).
    var done = (kinds.indexOf('knock') < 0 && !wait ? ['knock'] : []).concat(['brought', 'follow', 'friend', 'like'].filter(function (k) { return kinds.indexOf(k) >= 0; }), ['visit']).sort().join();
    // Only once the phone's own lists are here: drawn from what the app kept, a knock that just came is not there yet.
    if (state.heard && done !== state.noticed) { state.noticed = done; native('noticesSeen', { kinds: done.split(',') }); }
    if (settled.length) native('noticesSeen', { kinds: settled });
    // The posts of followed sites, read once a session at most every half hour per site (the dashboard shows what is new).
    if (!state.followingAsked) {
      state.followingAsked = true;
      native('following', {}).then(function (res) { if (takeFollowing(res)) { refreshFollowing(false); if (state.screen === 'home') renderDash(); } });
    }
    // A quick answer being written keeps its place and cursor when the list is drawn again.
    var typing = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.answerBox, caret = typing ? document.activeElement.selectionStart : 0;
    list.textContent = '';
    items.forEach(function (item) { list.append(newsRow(item)); });
    if (wait) { var fetch = el('li', 'dnews-wait'); fetch.textContent = wait; list.append(fetch); }
    if (typing && list.querySelector) { var again = list.querySelector('[data-answer-box="' + typing + '"]'); if (again) { again.focus(); if (again.setSelectionRange) again.setSelectionRange(caret, caret); } }
    $('news-box').hidden = !items.length && !wait;
    var since = wait ? '' : sinceSummary(s);
    $('since-box').hidden = !since;
    $('since-text').textContent = since;
    renderHandled();
    renderAllRequests();
    // How many requests still wait for an answer, said with the heading.
    var unanswered = (state.callbacks || []).filter(function (q) { return !replied(q.id); }).length;
    $('news-head').textContent = items.length || wait ? T('h.news-head') + (unanswered ? ' \u00b7 ' + T('news.unanswered', { n: unanswered }) : '') : '';
    // Nothing waiting: the first screen leads with how the site did.
    var quiet = !items.length && !wait;
    renderWeek(quiet);
    var weekBox = $('week-box'), anchor = quiet ? $('today-box') : $('next-box');
    if (weekBox.parentNode && weekBox.nextSibling !== anchor && weekBox.parentNode.insertBefore) weekBox.parentNode.insertBefore(weekBox, anchor);
    // Nothing waiting: one next step instead of a still page.
    var next = items.length || wait || state.down || state.newSite ? null : nextStep(s);
    $('next-box').hidden = !next;
    if (next) { $('next-text').textContent = next.text; $('next-do').textContent = next.label; $('next-do').dataset.next = next.act; $('next-do').dataset.arg = next.arg || ''; }
    // A tapped notification: its item is marked and scrolled to once the phone's lists are here (within ten seconds).
    if (state.openKind && Date.now() - state.openAt > 10000) state.openKind = '';
    if (state.openKind === 'week' && !$('week-box').hidden) { if ($('week-box').scrollIntoView) $('week-box').scrollIntoView({ block: 'center' }); state.openKind = ''; }
    if ((state.openKind === 'today' || state.openKind === 'sent') && !$('today-box').hidden) { $('today-box').classList.add('hl'); if ($('today-box').scrollIntoView) $('today-box').scrollIntoView({ block: 'center' }); state.openKind = ''; }
    if (state.openKind) {
      // The newest item of that kind: the one the notification named.
      var hit = Array.prototype.filter.call(list.children, function (r) { return r.dataset.kind === state.openKind; }).sort(function (a, b) { return Number(b.dataset.at) - Number(a.dataset.at); })[0];
      if (hit) { state.hlKey = hit.dataset.kind + ':' + hit.dataset.at; state.hlUntil = Date.now() + 60000; if (hit.scrollIntoView) hit.scrollIntoView({ block: 'center' }); state.openKind = ''; }
    }
    // It stays marked for a minute: the dashboard is drawn again every few seconds.
    if (state.hlKey && Date.now() < state.hlUntil) Array.prototype.forEach.call(list.children, function (r) { if (r.dataset.kind + ':' + r.dataset.at === state.hlKey) r.classList.add('hl'); });
  }

  // The site's state when it asks for something: taken down (bring it back), or edited while the phone is not serving it.
  function renderState(fresh) {
    var box = $('state-box'), say = '', act = '';
    // A new site that is not published yet: the visits and views on this screen would be the earlier site's.
    if (fresh) { var was = (state.earlier || []).filter(function (x) { return x.online; })[0]; say = T('state.notOnline') + (was && state.earlierOnline ? ' ' + T('state.earlierSeen', { site: was.title }) : ''); act = T('h.open-publish-word'); }
    else if (state.down && !fresh) { say = (state.away || {}).line ? T('state.downNote') : T('state.down'); act = T('state.backOnline'); }
    else if (state.changed && !fresh && !state.down && online()) { say = siteStatus() + '.'; act = T('state.publishChanges'); }
    box.hidden = !say;
    $('state-text').textContent = say;
    $('state-do').hidden = !act;
    $('state-do').textContent = act;
  }
  // One plain sentence about visits, always on the first screen: today, else this week. Keep the pages part in step with Weekly.today:
  // the two pages most people opened today ("4 read Posts, 2 opened Order"), people not page views; a page with a request form is opened.
  function todayLine(d) {
    var n = d.visitors || 0, readers = d.readers && Object.keys(d.readers).length ? d.readers : null, pages = readers || d.pages || {};
    var top = Object.keys(pages).sort(function (a, b) { return pages[b] - pages[a]; });
    if (!n) return '';
    var head = T('today.head', { n: n });
    if (!readers) return head + (top[0] ? ' ' + T('week.mostRead', { page: pageName(top[0]) }) : '');
    var form = function (p) { var pg = pageBySlug(p.replace(/^.*\//, '').replace(/\.html$/, '')); return !!pg && (pg.sections || []).some(function (x) { return x.kind === 'callback'; }); };
    return head + ' ' + top.slice(0, 2).map(function (p) { return T(form(p) ? 'today.opened' : 'today.read', { n: readers[p], page: pageName(p) }); }).join(', ') + '.';
  }
  function renderToday(s) {
    var box = $('today-box'), week = s.week.visitors, n = s.today.visitors || 0;
    box.hidden = !state.sequence || !!state.down || !!state.newSite;
    if (box.hidden) return;
    $('today-text').textContent = n ? todayLine(s.today) + (week > n ? ' ' + T('today.week', { n: week }) : '')
      : week ? T('today.noneYet') + ' ' + T('today.week', { n: week }) : T('today.noneWeek');
    // People sent on to friends' sites and who came from theirs, this week, on the front (the Friends box has them per friend).
    var friends = friendsWords(s.week.sent, s.week.came);
    $('today-friends').hidden = !friends;
    $('today-friends').textContent = friends ? T('today.friends', { list: friends }) : '';
    // What the phone will say by itself (Weekly.evening and Weekly.due), until it has said it once.
    var w = state.week || {};
    $('today-note').hidden = !!(w.today || w.sent);
    $('today-note').textContent = T('today.note');
  }
  // Requests marked done and approved notes, kept a while so they can be found again.
  function renderHandled() {
    var month = Math.floor(Date.now() / 1000) - 30 * 86400, rows = (state.handled || []).filter(function (x) { return (x.done || 0) > month; }), list = $('handled-list');
    list.textContent = '';
    rows.forEach(function (x) {
      var actions = [];
      if (x.kind === 'callback') { actions = contactActions(x, true); if (replied(x.id)) actions.push(repliedMark(x.id)); actions.push(button(T('act.notDone'), { reqRestore: x.id })); }
      else { var back = writeBack(x); if (back) actions.push(back); }
      list.append(newsRow({ kind: (x.kind === 'callback' ? requestName(x.kind_of) : T('kind.guest')) + ' \u00b7 ' + T(x.kind === 'callback' ? 'handled.done' : 'handled.approved', { when: guestWhen(x.done) }),
        title: x.kind === 'callback' ? x.name + (contactActions(x).length ? '' : ' \u00b7 ' + x.contact) : T('guest.signed', { name: x.name }), text: x.kind === 'callback' ? dated(x.text) : x.text, when: guestWhen(x.at), actions: actions }));
    });
    $('handled-box').hidden = !rows.length;
    var reqs = rows.filter(function (x) { return x.kind === 'callback'; }).length, notes = rows.length - reqs;
    $('handled-count').textContent = rows.length ? T('handled.what', { list: I18N.list([reqs ? T('handled.requests', { n: reqs }) : '', notes ? T('handled.notes', { n: notes }) : ''].filter(Boolean)) }) : '';
  }
  // Every request on this phone in one plain list (waiting ones and those under Done): name, day, kind, replied, and how to reach
  // them. "Copy all" takes it out, for a waiting list or a spreadsheet.
  function allRequests() {
    var month = Math.floor(Date.now() / 1000) - 30 * 86400;
    return (state.callbacks || []).map(function (q) { return { id: q.id, name: q.name, contact: q.contact, kind: q.kind || '', at: q.at, message: q.message || '', done: false }; })
      .concat((state.handled || []).filter(function (x) { return x.kind === 'callback' && (x.done || 0) > month; }).map(function (x) { return { id: x.id, name: x.name, contact: x.contact, kind: x.kind_of || '', at: x.at, message: x.text || '', done: true }; }))
      .sort(function (a, b) { return b.at - a.at; });
  }
  // A visit form's "It is urgent" comes first in the message the relay writes ("Urgent · Day: …").
  function urgent(r) { return /^Urgent\b/.test(String(r.message || '')); }
  function requestLine(r) { return [r.name, I18N.date(r.at * 1000, { day: 'numeric', month: 'short', year: 'numeric' }), requestName(r.kind), urgent(r) ? T('reqline.urgent') : '', r.contact, replied(r.id) ? T('reqline.replied') : T('reqline.notReplied'), r.done ? T('reqline.done') : T('reqline.waiting')].filter(Boolean).join(' \u00b7 '); }
  // Each row opens to the whole message, what was answered, how to reach them, and Done or Not done.
  function renderAllRequests() {
    var rows = allRequests(), list = $('requests-list'), open = {};
    Array.prototype.forEach.call(list.querySelectorAll ? list.querySelectorAll('details[open]') : [], function (d) { open[d.dataset.req] = 1; });
    $('requests-box').hidden = rows.length < 2;
    var waiting = rows.filter(function (r) { return !replied(r.id); }).length;
    $('requests-count').textContent = T('requests.count', { n: rows.length }) + (waiting ? ' \u00b7 ' + T('news.unanswered', { n: waiting }) : '');
    list.textContent = '';
    rows.forEach(function (r) {
      var li = el('li', urgent(r) ? 'urgent' : ''), d = el('details'), sum = el('summary'), msg = el('p'), btns = el('div', 'dbtns');
      d.dataset.req = r.id; d.open = !!open[r.id];
      sum.textContent = requestLine(r);
      msg.textContent = dated(r.message);
      d.append(sum, msg);
      if (replied(r.id)) d.append(repliedMark(r.id));
      contactActions(r, true).forEach(function (a) { btns.append(a); });
      btns.append(r.done ? button(T('act.notDone'), { reqRestore: r.id }) : button(T('act.done'), { reqDelete: r.id }));
      d.append(btns);
      li.append(d);
      list.append(li);
    });
  }
  // A line that is a list item, as the engine reads it (text_blocks): "- ", "• ", "– ", "1. " or "1) ". [numbered, words] or null.
  function listItem(line) {
    var l = String(line).replace(/^\s+/, ''), m = /^[-•–] (.*)$/.exec(l) || /^(\d{1,3})[.)] (.*)$/.exec(l);
    return m ? [m.length === 3, m[m.length - 1].trim()] : null;
  }
  // Long words as visitors get them: a blank line between paragraphs, lines that are all list items a list (after one line that
  // leads into them, "House rules:"). The editor shows the same, and domToMarkdown reads it back.
  // A first-time explanation with "Got it", closed for good on this phone.
  function tipNote(words, tip) {
    var why = el('p', 's-off-note'); why.textContent = words + ' ';
    var gotIt = el('button', 's-off-close'); gotIt.type = 'button'; gotIt.dataset.dismissTip = tip; gotIt.textContent = T('edit.gotIt'); why.appendChild(gotIt);
    return why;
  }
  function fillLongText(node, raw) {
    node.textContent = '';
    var blocks = String(raw == null ? '' : raw).replace(/\r\n/g, '\n').split(/\n{2,}/).map(function (b) { return b.trim(); }).filter(Boolean), last = '';
    blocks.forEach(function (block) {
      var lines = block.split('\n').filter(function (l) { return l.trim(); }), lead = lines.length > 2 && !listItem(lines[0]) ? 1 : 0;
      var items = lines.slice(lead).map(listItem).filter(Boolean), list = lines.length - lead >= 2 && items.length === lines.length - lead;
      var words = list ? lines.slice(0, lead).join('\n') : block;
      if (words) { if (last === 'text') node.appendChild(document.createTextNode('\n\n')); fillInline(node, words, true); last = 'text'; }
      if (!list) return;
      var ul = el(items.every(function (i) { return i[0]; }) ? 'ol' : 'ul', 's-list');
      items.forEach(function (i) { var li = el('li'); fillInline(li, i[1]); ul.appendChild(li); });
      node.appendChild(ul); last = 'list';
    });
  }
  function fillInline(node, raw, more) {
    if (!more) node.textContent = '';
    D.tokenize(raw).forEach(function (tok) {
      if (tok.t === 'text') node.appendChild(document.createTextNode(tok.v));
      else if (tok.t === 'em') { var em = el('em'); em.textContent = tok.v; node.appendChild(em); }
      else if (tok.t === 'strong') { var strong = el('strong'); strong.textContent = tok.v; node.appendChild(strong); }
      else if (tok.t === 'link') {
        var a = el('a');
        a.textContent = tok.v;
        a.href = tok.href;
        a.rel = 'noopener noreferrer';
        node.appendChild(a);
      }
    });
  }

  function toolbar(long) {
    var bar = el('div', 'tb');
    bar.innerHTML =
      '<button type="button" data-cmd="bold"><b>B</b></button>' +
      '<button type="button" data-cmd="italic"><i class="serif-i">I</i></button>' +
      // Long words get a list: the lines picked become "- " items, as visitors see them.
      (long ? '<button type="button" data-cmd="list" class="tb-list">' + esc(T('sel.list')) + '</button>' : '') +
      '<button type="button" data-cmd="link" aria-label="' + esc(T('sel.link')) + '"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg></button>' +
      (state.modelReady ? '<span class="vr"></span><button type="button" class="ai" data-cmd="rewrite">' + svgSpark(14) + esc(T('sel.rewrite')) + '</button>' : '');
    return bar;
  }
  function handles() {
    var box = el('span');
    ['h1', 'h2', 'h3', 'h4'].forEach(function (name) {
      var h = el('span', 'hd ' + name);
      box.appendChild(h);
    });
    return box;
  }
  function selected(slug, field, index) {
    if (!state.selected || state.preview) return false;
    if (state.selected.slug !== slug || state.selected.field !== field) return false;
    if (field === 'p' || field === 'section-title') return state.selected.index === index;
    return true;
  }
  function editable(node, slug, field, index) {
    node.dataset.slug = slug;
    node.dataset.field = field;
    node.dataset.renderVersion = String(state.renderVersion);
    if (index != null) node.dataset.index = String(index);
    if (selected(slug, field, index)) {
      node.contentEditable = 'true';
      node.spellcheck = true;
    }
  }

  // Words a kit or the engine put there for the owner to replace (kits.js PocketStock, read by the engine too). Not changed, they are
  // not shown to visitors: the editor shows them as notes ("Only you see this") and a tap selects them whole so typing replaces them.
  // Kit headings ("Opening hours", "Upcoming gigs") are shown, and a tap selects them whole too.
  var Stock = window.PocketStock;
  var KIT_HEADS = (function () {
    var set = {};
    (window.PocketKits || []).forEach(function (k) { k.pages.forEach(function (p) { set[p.heading] = 1; set[p.title] = 1; (p.sections || []).forEach(function (x) { set[x.title] = 1; }); }); });
    ['Gallery', 'Contact', 'Get in touch', 'Opening hours', 'Prices', 'Ask for a call back', 'Find me online', 'In numbers', 'Coming up', 'What people say', 'Questions and answers', 'Experience', 'Weekly timetable'].forEach(function (t) { set[t] = 1; });
    return set;
  })();
  function isStarter(text) { return Stock.title(text) || !!KIT_HEADS[String(text || '').trim()]; }
  function isInstruction(text) { return Stock.text(text); }
  // The line shown in the editor where the site has none: a note, never published (it is in PocketStockTexts).
  var NO_TAGLINE = T('edit.noTagline');
  // The draft as the engine reads it, so the editor and Publish judge with the same rules as the published page.
  function draftPlan(draft) {
    draft = draft || state.draft;
    return { tagline: draft.tagline, pages: (draft.pages || []).map(function (p) {
      return { slug: p.slug, title: p.nav, heading: p.title, intro: p.paragraphs[0], parent: p.parent || null,
        sections: (p.sections || []).map(function (x, i) { return Object.assign({}, x, { text: p.paragraphs[i + 1] == null ? x.text : p.paragraphs[i + 1] }); }) };
    }) };
  }
  function leftovers(draft) { return Stock.leftovers(draftPlan(draft)); }
  var PALETTES = {};
  Presets.themes.forEach(function(t){PALETTES[t.id]=t;});
  function hexByte(hex, i) { return parseInt(String(hex).slice(1 + i * 2, 3 + i * 2), 16) || 0; }
  function mixHex(a, b, t) {
    function h(n) { return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'); }
    var out = '#';
    for (var i = 0; i < 3; i++) out += h(hexByte(a, i) * (1 - t) + hexByte(b, i) * t);
    return out;
  }
  function hexLum(hex) {
    return (0.2126 * hexByte(hex, 0) + 0.7152 * hexByte(hex, 1) + 0.0722 * hexByte(hex, 2)) / 255;
  }
  function siteColors(draft, scoped) {
    var theme = (draft && draft.theme) || 'editorial';
    var colors = {};
    var base = PALETTES[theme] || PALETTES.editorial;
    ['bg','ink','accent','soft','card'].forEach(function (key) { colors[key] = base[key]; });
    var design = (draft && draft.design) || {};
    if (/^#[0-9a-fA-F]{6}$/.test(design.background || '')) colors.bg = design.background;
    if (/^#[0-9a-fA-F]{6}$/.test(design.foreground || '')) colors.ink = design.foreground;
    if (/^#[0-9a-fA-F]{6}$/.test(design.accent || '')) colors.accent = design.accent;
    if (/^#[0-9a-fA-F]{6}$/.test(design.card || '')) colors.card = design.card;
    if (/^#[0-9a-fA-F]{6}$/.test(design.soft || '')) colors.soft = design.soft;
    scoped = scoped || {};
    var aliases = {'page.background':'bg','page.color':'ink','accent.color':'accent','card.background':'card','secondary.background':'soft'};
    Object.keys(aliases).forEach(function (key) {
      if (/^#[0-9a-fA-F]{6}$/.test(scoped[key] || '')) colors[aliases[key]] = scoped[key];
    });
    return colors;
  }
  function relativeLum(hex) {
    var c = [0, 1, 2].map(function (i) {
      var x = hexByte(hex, i) / 255;
      return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function readableInk(ink, bg) {
    var a = relativeLum(ink), b = relativeLum(bg);
    return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) >= 4.5 ? ink : b > 0.179 ? '#000000' : '#ffffff';
  }
  function paintSite(root, draft, scoped) {
    var colors = siteColors(draft, scoped);
    root.style.setProperty('--s-bg', colors.bg);
    root.style.setProperty('--s-ink', colors.ink);
    root.style.setProperty('--s-ink2', mixHex(colors.ink, colors.bg, 0.38));
    root.style.setProperty('--s-teal', colors.accent);
    root.style.setProperty('--s-mist', colors.soft);
    root.style.setProperty('--s-soft-ink', readableInk(colors.ink,colors.soft));
    root.style.setProperty('--s-sand', mixHex(colors.soft, colors.card, 0.4));
    root.style.setProperty('--s-card', colors.card);
    var cardInk = readableInk(colors.ink, colors.card);
    root.style.setProperty('--s-card-ink', cardInk);
    root.style.setProperty('--s-card-ink2', cardInk);
    root.style.setProperty('--s-pop', colors.accent);
    // The published page's own names, for the rules layout-editor.css takes from it.
    [['--bg', colors.bg], ['--ink', colors.ink], ['--accent', colors.accent], ['--soft', colors.soft], ['--card', colors.card], ['--soft-ink', readableInk(colors.ink, colors.soft)], ['--card-ink', cardInk]].forEach(function (v) { root.style.setProperty(v[0], v[1]); });
    var design = draft.design || {};
    ['font', 'layout', 'radius', 'spacing', 'motion'].forEach(function (key) {
      if (design[key]) root.dataset[key] = design[key];
    });
    return colors;
  }

  // The playful parts, drawn from the same catalogue as the page (retro.js; retro.rs html, effect_html, stickers_html).
  function utf8Length(text) { return new TextEncoder().encode(String(text || '')).length; }
  function sticker(id) {
    var s = Retro.art[id], n = el('span', 'sticker');
    if (s) { n.dataset.move = s.move || 'bob'; n.innerHTML = s.svg; }
    return n;
  }
  function ruleLine() { var n = el('div', 'rule'); n.setAttribute('aria-hidden', 'true'); return n; }
  function effectLayer(name) {
    var fx = Retro.effects[name]; if (!fx) return null;
    var layer = el('div', 'fx'), signs = ['0', '1', 'ア', 'カ', '7', 'ミ', 'ネ', '#', 'Z', 'ワ', '+', '3'];
    layer.dataset.mode = fx.mode; layer.setAttribute('aria-hidden', 'true');
    for (var n = 0; n < fx.count; n++) {
      var one = el('i');
      if (fx.art) one.innerHTML = Retro.art[fx.art].svg;
      else if (fx.mode === 'code') { var lines = []; for (var k = 0; k < 26; k++) lines.push(signs[(n * 7 + k * k * 5 + n * k) % 12]); one.textContent = lines.join('\n'); }
      else one.textContent = fx.text;
      layer.appendChild(one);
    }
    return layer;
  }
  function toy(section) {
    var rows = section.rows || [], lang = siteLang(), box;
    if (!rows.length) return null;
    if (section.kind === 'ticker') {
      box = el('div', 'ticker'); var said = rows.map(function (r) { return r[0]; }).join(' ★ ') + ' ★';
      for (var i = 0; i < 3; i++) { var run = el('span'); run.textContent = said; if (i) run.setAttribute('aria-hidden', 'true'); box.appendChild(run); }
    } else if (section.kind === 'badges') {
      box = el('ul', 'badges');
      rows.forEach(function (r, i) { var li = el('li', 'badge'), b = el('b'); b.textContent = r[0]; li.append(sticker(r[1] || ['globe', 'computer', 'star', 'mailbox', 'eye', 'bolt'][i % 6]), b); box.appendChild(li); });
    } else if (section.kind === 'stickers') {
      box = el('div', 'sticker-wall'); rows.forEach(function (r) { box.appendChild(sticker(r[0])); });
    } else if (section.kind === 'pet') {
      box = el('div', 'pet'); var name = el('p', 'pet-name'), acts = el('div', 'pet-acts');
      name.textContent = rows[0][0] || T('sticker.' + rows[0][1], null, lang);
      ['eat', 'play', 'sleep'].forEach(function (a) { var b = el('span'); b.textContent = T('pet.' + a, null, lang); acts.appendChild(b); });
      box.append(sticker(rows[0][1]), name, acts);
    } else {
      box = el('div', 'tune'); var play = el('span', 'tune-play'), bars = el('span', 'tune-bars'), called = el('span', 'tune-name');
      play.textContent = T('tune.play', null, lang); called.textContent = T('tune.' + rows[0][0], null, lang); box.append(play, bars, called);
    }
    return box;
  }

  function buildSite(opts) {
    opts = opts || {};
    var draft = opts.draft || state.draft;
    var page = opts.page || currentPage();
    var root = el('div', 'site');
    if (!draft || !page) return root;
    var isArticle=page.parent && (page.sections||[]).some(function(s){return s.kind==='prose';});
    var rawStyles = Design.merged((draft.design || {}).styles, page.styles);
    var layout=rawStyles['page.layout']||(draft.design||{}).layout||'grid';
    var legacy=(layout==='grid'||layout==='stack')&&!(rawStyles['page.world']&&rawStyles['page.world']!=='none');
    if(isArticle)root.className+=' s-article';
    var palette = siteColors(draft);
    var scoped = Design.colors(rawStyles, palette, readableInk);
    var nav = el('nav', 's-nav');
    var logo = el('span', 's-logo');
    var mark = el('i');
    mark.textContent = typeof draft.mark === 'string' ? draft.mark : '✳';
    // In the editor the sign opens the same sheet as the name (the sign, the name); on the page it is decoration.
    if (!opts.plain && !state.preview) { mark.dataset.openRename = '1'; mark.setAttribute('role', 'button'); mark.setAttribute('aria-label', T('edit.signLabel')); } else mark.setAttribute('aria-hidden', 'true');
    var name = el('b');
    name.textContent = draft.site_title;
    // As on the page: on Home, where the big heading is the site's name, the header keeps only the sign; the name is edited there.
    var sameName = page.slug === 'home' && sameText(page.title, draft.site_title);
    if (sameName) name.className = 's-same-name';
    if (!opts.plain && !sameName) editable(name, page.slug, 'site-title');
    if (mark.textContent) logo.append(mark, document.createTextNode(' '));
    logo.append(name);
    var links = el('span', 's-links');
    var judged = draftPlan(draft), anyOff = false;
    rootPages(draft).filter(function (p) { return p.slug.indexOf('note-') !== 0; }).forEach(function (p, i) {
      // A page with nothing of the owner's on it is not in the published menu: here it is marked, there it is left out.
      var off = !Stock.pageShown(judged, judged.pages.find(function (x) { return x.slug === p.slug; }));
      if (off && opts.plain && p.slug !== page.slug) return;
      // The current page's own entry is renamed in place; the published menu shows every top-level title, Home included.
      var editing = !opts.plain && p.slug === page.slug && selected(p.slug, 'nav');
      var btn = el(editing ? 'span' : 'button');
      // Renaming shows as renaming: a box with the name selected, so typing replaces it.
      if (editing) { editable(btn, p.slug, 'nav'); btn.className = 's-pick s-nav-edit'; btn.setAttribute('aria-label', T('edit.menuName')); }
      else { btn.type = 'button'; btn.dataset.nav = p.slug; }
      btn.textContent = p.nav || p.title;
      if (!opts.plain && !editing && p.slug === page.slug && !page.parent) { btn.dataset.rename = '1'; btn.setAttribute('aria-label', T('edit.renameMenu', { page: p.nav || p.title })); }
      if (!editing && (p.slug === page.slug || p.slug === page.parent)) btn.className = 'on';
      // An empty page carries a small "empty" tag: visitors do not get it until something of the owner's is on it.
      if (off) { btn.classList.add('s-off'); btn.title = T('edit.offMenu'); var tag = el('small', 's-tag'); tag.textContent = T('edit.emptyTag'); btn.append(' ', tag); btn.setAttribute('aria-label', (p.nav || p.title) + ', ' + T('edit.emptyHidden')); anyOff = true; }
      links.appendChild(btn);
      // Renaming a page is where it is also removed.
      if (editing && p.slug !== 'home') { var gone = el('button', 's-nav-remove'); gone.type = 'button'; gone.dataset.pageRemove = '1'; gone.textContent = T('edit.removePage'); links.appendChild(gone); }
    });
    nav.append(logo, links);
    root.appendChild(nav);
    // Empty menu entries are explained once, under the menu on Home, until the owner closes it (kept on this phone).
    if (anyOff && !opts.plain && !(state.marks || {})['tip:empty'] && state.pageSlug === 'home') root.appendChild(tipNote(T('edit.emptyTip'), 'empty'));
    // Example boxes are explained once at the top of a page that has them; each box only carries an "example" tag.
    var exampleTip = !opts.plain && !(state.marks || {})['tip:examples'] ? tipNote(T('edit.examplesTip'), 'examples') : null;
    if (exampleTip) { exampleTip.hidden = true; root.appendChild(exampleTip); }

    var hero = el('header', 's-hero');
    var heroCopy=el('div','s-hero-copy');
    if (page.parent) {
      var back = el('button', 'collection-back');
      back.type = 'button'; back.dataset.nav = page.parent;
      back.textContent = '‹ ' + (((draft.pages||[]).find(function(p){return p.slug===page.parent;}) || {}).nav || T('edit.collection'));
      heroCopy.appendChild(back);
      if (!opts.plain) {
        var remove = el('button', 'entry-remove');
        remove.type = 'button'; remove.dataset.removeContent = page.slug;
        remove.textContent = T('edit.deleteEntry');
        heroCopy.appendChild(remove);
      }
    }
    // The site's one line is on Home only, as on the published site.
    var home = (draft.pages || [])[0];
    if (!home || home.slug === page.slug) {
      var eye = el('div', 's-eye'), noLine = !String(draft.tagline || '').trim() || isInstruction(draft.tagline);
      eye.textContent = draft.tagline || NO_TAGLINE;
      if (!opts.plain) { editable(eye, page.slug, 'site-tagline'); if (noLine) eye.classList.add('s-note'); }
      if (!opts.plain || !noLine) heroCopy.appendChild(eye);
    }
    var title = el('h1', 's-h');
    fillInline(title, page.title);
    if(!opts.plain){editable(title, page.slug, 'title');if(KIT_HEADS[page.title])title.classList.add('s-pick');}
    if (selected(page.slug, 'title') && !opts.plain) {
      var sel = el('div', 'sel lead');
      sel.append(handles(), title, toolbar());
      heroCopy.appendChild(sel);
    } else heroCopy.appendChild(title);
    // Home's first call button is at the very top, as on the published page; a tap edits its buttons.
    var heroCall = page.slug === 'home' && Stock.heroCall(judged);
    if (heroCall) {
      var call = el(opts.plain ? 'span' : 'button', 's-hero-call');
      call.textContent = heroCall.row[2] || T('act.call', { number: heroCall.row[1] }, siteLang());
      if (!opts.plain && !state.preview) { call.type = 'button'; call.dataset.editRows = String(heroCall.index); }
      heroCopy.appendChild(call);
    }
    var sections = el('section', 's-sections');
    var judgedPage = judged.pages.find(function (x) { return x.slug === page.slug; });
    var insertable = !opts.plain && !state.preview;
    page.paragraphs.forEach(function (text, index) {
      var parent = heroCopy;
      var slot = null;
      var section = null;
      if (index > 0) {
        parent = el('article', 's-feature');
        var heading = el('h2', 's-section-title');
        section = (page.sections || [])[index - 1] || {};
        if(section.kind==='prose')parent.className+=' s-prose';
        // A section heading that only repeats the page heading is left out on the site, so here too.
        var repeats = section.title && sameText(section.title, page.title) && !selected(page.slug, 'section-title', index - 1);
        fillInline(heading, repeats ? '' : section.title || '');
        if ((!section.title || repeats) && !opts.plain) heading.classList.add('s-no-title');
        if (!opts.plain) { editable(heading, page.slug, 'section-title', index - 1); if (Stock.title(section.title)) heading.classList.add('s-starter'); else if (KIT_HEADS[section.title]) heading.classList.add('s-pick'); }
        if (selected(page.slug,'section-title',index-1) && !opts.plain) {
          var titleWrap=el('div','sel'); titleWrap.append(handles(),heading,toolbar());parent.appendChild(titleWrap);
        } else if(section.title&&!repeats||!opts.plain&&section.kind!=='prose')parent.appendChild(heading);
        if(layout==='terminal'||layout==='index'){
          var number=el('small','s-entry-number');number.textContent=String(index).padStart(2,'0');
          parent.setAttribute('aria-label',T('edit.section',{n:index}));parent.appendChild(number);
        }
        parent.dataset.sectionIndex = String(index - 1);
        // Nothing in it is the owner's yet: visitors do not see it. The small preview leaves it out, the editor says so.
        if (judgedPage && !Stock.sectionShown(judged, judgedPage, judgedPage.sections[index - 1], index - 1)) {
          if (opts.plain) return;
          parent.classList.add('s-unseen');
          var unseen = el('small', 's-unseen-note s-tag'); unseen.textContent = T('edit.exampleTag'); unseen.title = T('edit.unseen');
          if (parent.prepend) parent.prepend(unseen); else parent.appendChild(unseen);
          if (exampleTip) exampleTip.hidden = false;
        }
        Design.apply(parent, Design.sectionColors(section.styles || {}, rawStyles, {ink: scoped['page.color'] || palette.ink}, readableInk));
        slot = el('div', 's-section-slot'+(section.kind==='collection'?' s-collection-slot':''));
        // As on the page: opening hours, prices and a request form take a whole row of a grid of cards.
        if(/^(hours|prices|callback|timetable)$/.test(section.kind)||TOYS[section.kind]&&!(rawStyles['page.world']&&rawStyles['page.world']!=='none')){slot.classList.add('s-wide');parent.classList.add('s-wide');}
        var cardLayout=(section.styles||{})['card.layout']||rawStyles['card.layout'];
        if(['stack','media-left','media-right','media-top'].indexOf(cardLayout)>=0)parent.dataset.cardLayout=cardLayout;
        var span=(section.styles||{})['section.span'];
        if(span)Design.apply(slot,{'section.span':span});
        slot.appendChild(parent);
        sections.appendChild(slot);
      }
      var para = el('p', 's-p');
      // What visitors will not see (an untouched instruction) is left out of the small preview, and marked as a note in the editor.
      fillLongText(para, opts.plain && isInstruction(text) ? '' : text);
      if(!opts.plain){editable(para, page.slug, 'p', index);if(isInstruction(text))para.classList.add('s-note');else if(isStarter(text))para.classList.add('s-starter');}
      if (selected(page.slug, 'p', index) && !opts.plain) {
        var wrap = el('div', 'sel');
        wrap.append(handles(), para, toolbar(true));
        parent.appendChild(wrap);
      } else parent.appendChild(para);
      if (section) {
        if (section.kind === 'collection') {
          renderCollection(parent,page,section,opts,draft);
          if (insertable) parent.appendChild(sectionTools(index - 1, page.sections.length, section));
          if (insertable) slot.appendChild(insertHandle(index + 1));
          return;
        }
        // Keep media inside the same section instead of flattening it into a
        // gallery at the bottom of the page.
        var photos = [];
        if (section.image) photos.push(section.image);
        (section.images || []).forEach(function (src) {
          if (photos.indexOf(src) < 0) photos.push(src);
        });
        if (photos.length) {
          var many = photos.length > 1 || section.kind === 'gallery';
          var gal = el('div', many ? 's-gallery' : 's-photo');
          if (many) { parent.classList.add('s-photos'); slot.classList.add('s-photos'); }
          var grid = (section.styles || {})['gallery.grid'];
          if (many && (grid === 'two' || grid === 'three')) parent.dataset.gallery = grid;
          if (many && (section.styles || {})['gallery.shape'] === 'original') parent.dataset.shape = 'original';
          photos.forEach(function (src, n) {
            var img = el('img');
            img.alt = '';
            img.src = '/' + String(src).replace(/^\//, '');
            // In a gallery each photo can be moved or taken out on its own.
            if (!many || !insertable) { gal.appendChild(img); return; }
            var cell = el('figure', 's-gallery-cell'), tools = el('figcaption', 's-photo-tools');
            [['left', '◂', 'photo.earlier', n === 0], ['right', '▸', 'photo.later', n === photos.length - 1], ['caption', T('photo.captionBtn'), 'photo.caption', false], ['remove', '✕', 'photo.out', false]].forEach(function (t) {
              var b = el('button'); b.type = 'button'; b.textContent = t[1]; b.setAttribute('aria-label', T(t[2])); b.disabled = t[3];
              b.dataset.photo = t[0]; b.dataset.index = String(index - 1); b.dataset.n = String(n); tools.appendChild(b);
            });
            var said = state.plan && state.plan.alt && state.plan.alt[src];
            if (said) { var cap = el('span', 's-caption'); cap.textContent = said; cell.append(img, cap, tools); } else cell.append(img, tools);
            gal.appendChild(cell);
          });
          parent.appendChild(gal);
        }
        if (section.video) {
          var video = el('video', 's-video');
          video.controls = true;
          video.playsInline = true;
          video.preload = 'metadata';
          video.src = '/' + String(section.video).replace(/^\//, '');
          parent.appendChild(video);
        }
        if (KIT[section.kind]) parent.appendChild(kitSummary(section, index - 1, opts));
        if (insertable) parent.appendChild(sectionTools(index - 1, page.sections.length, section));
        if (insertable) slot.appendChild(insertHandle(index + 1));
      }
    });
    hero.appendChild(heroCopy);
    // As on the published page: the photo or drawing comes after the words in the same header, and the layout's
    // own rules (layout-editor.css, generated from the page's) say where it shows.
    var showArt=rawStyles['hero.art']==='show'||(rawStyles['hero.art']!=='hide'&&page.slug==='home'&&(legacy||['showcase','magazine','scrapbook'].indexOf(layout)>=0));
    var cover = page.slug === 'home' && state.plan && draft === state.draft ? state.plan.cover : '';
    if (cover) {
      var art = el('div', 's-art s-cover');
      var coverImg = el('img'); coverImg.alt = ''; coverImg.src = '/' + cover; art.appendChild(coverImg);
      hero.appendChild(art);
    } else if(!isArticle&&showArt){
      var drawn=el('div','s-art');
      drawn.setAttribute('aria-hidden','true');
      drawn.innerHTML='<span class="c1"></span><span class="c2"></span>';
      hero.appendChild(drawn);
    }
    // The owner's own photo at the top of Home, in place of the drawing.
    var coverTools = null;
    if (insertable && page.slug === 'home') {
      coverTools = el('div', 's-cover-tools');
      var pick = el('button'); pick.type = 'button'; pick.dataset.cover = 'pick'; pick.textContent = cover ? T('cover.change') : T('cover.use');
      coverTools.appendChild(pick);
      if (cover) { var drop = el('button'); drop.type = 'button'; drop.dataset.cover = 'remove'; drop.textContent = T('cover.remove'); coverTools.appendChild(drop); }
      // Its description, as for every photo: read out to people who cannot see it; nothing is written on the photo unless the owner says so.
      if (cover) { var say = el('button'); say.type = 'button'; say.dataset.cover = 'describe'; say.textContent = (state.plan.alt || {})[cover] ? T('cover.changeAlt') : T('cover.describe'); coverTools.appendChild(say); }
    }
    var stuck = Retro.stickers[scoped['hero.stickers']];
    if (stuck) {
      // The set's own five, begun where the page begins them (retro.rs stickers_html).
      var row5 = el('div', 'stickers'), first5 = utf8Length(draft.site_title) + utf8Length(page.slug); row5.setAttribute('aria-hidden', 'true');
      stuck.forEach(function (_, i) { row5.appendChild(sticker(stuck[(i + first5) % stuck.length])); });
      heroCopy.appendChild(row5);
    }
    root.appendChild(hero);
    var ruled = scoped['page.divider'] && scoped['page.divider'] !== 'none';
    if (ruled) root.appendChild(ruleLine());
    if (coverTools) root.appendChild(coverTools);
    if (insertable) root.appendChild(insertHandle(1));
    if (page.paragraphs.length > 1) root.appendChild(sections);
    var notes = rootPages(draft).filter(function (p) { return p.slug.indexOf('note-') === 0; });
    if (!isArticle && notes.length && page.slug.indexOf('note-') !== 0) {
      var sec = el('section', 's-sec');
      var h = el('h3');
      h.textContent = T('site.latestNotes', null, siteLang());
      var row = el('div', 's-posts');
      notes.slice(0, 2).forEach(function (note) {
        var card = el('button', 's-post');
        card.type = 'button';
        card.dataset.nav = note.slug;
        var im = el('div', 'im');
        var t = el('b');
        t.textContent = note.title;
        var small = el('small');
        small.textContent = (note.paragraphs[0] || '').slice(0, 42);
        card.append(im, t, small);
        row.appendChild(card);
      });
      sec.append(h, row);
      root.appendChild(sec);
    }
    // Page links use the same component role as the published site's More pages.
    // Shown as visitors get it: a "More pages" heading and only the pages that are in the published menu.
    var judgedMore = draftPlan(draft), morePages = rootPages(draft).filter(function (p) { return p.slug !== 'home' && p.slug.indexOf('note-') !== 0 && Stock.pageShown(judgedMore, judgedMore.pages.find(function (x) { return x.slug === p.slug; })); });
    if (page.slug === 'home' && morePages.length) {
      var more = el('section', 's-page-links'), moreHead = el('h3', 's-more-head');
      moreHead.textContent = T('site.morePages', null, siteLang()); more.appendChild(moreHead);
      morePages.forEach(function (p) {
        var link = el('button', 's-page-link');
        link.type = 'button';
        link.dataset.nav = p.slug;
        link.textContent = p.nav || p.title;
        more.appendChild(link);
      });
      root.appendChild(more);
    }
    if (ruled) root.appendChild(ruleLine());
    var footer = el('footer', 's-footer');
    // The preview shows what visitors read: the engine's words in the site's language.
    footer.textContent = '© ' + draft.site_title + ' · ' + T('site.feed', null, siteLang());
    root.appendChild(footer);
    paintSite(root, draft, scoped);
    var world = scoped['page.world'] && scoped['page.world'] !== 'none';
    root.dataset.layout=world?'world':layout;
    [['page.world', 'world'], ['page.effect', 'fx'], ['page.divider', 'divider'], ['page.pattern', 'pattern'], ['heading.effect', 'heading']].forEach(function (k) { var v = scoped[k[0]]; if (v && v !== 'none') root.dataset[k[1]] = v; });
    var moving = effectLayer(scoped['page.effect']);
    if (moving) { if (root.prepend) root.prepend(moving); else root.appendChild(moving); }
    Design.apply(root, scoped);
    return root;
  }
  function renderCollection(parent,page,section,opts,draft) {
    var children = draft.pages.filter(function(p){return p.parent===page.slug;}).slice().reverse();
    var count=Math.max(1,Math.ceil(children.length/6));
    var at=Math.max(0,Math.min(count-1,state.collectionPages[page.slug]||0));
    var list=el('div','collection-list');
    children.slice(at*6,at*6+6).forEach(function(child){
      var entry=el('button','collection-entry');
      entry.type='button'; entry.dataset.nav=child.slug;
      var title=el('b'); title.textContent=child.nav||child.title;
      var summary=el('span'); summary.textContent=clipWords(String(child.paragraphs[0]||'').replace(/\s+/g,' '),160);
      // As on the page: the post's first photo small beside its title and first lines.
      var words=el('div','collection-words'); words.append(title,summary);
      var first=(child.media||[])[0];
      if(first){var thumb=el('img','collection-thumb');thumb.alt='';thumb.src='/'+String(first).replace(/^\//,'');entry.append(thumb,words);}else entry.append(words);
      list.appendChild(entry);
    });
    if(!children.length){var empty=el('p');empty.textContent=T('site.noEntries',null,siteLang());list.appendChild(empty);}
    if(count>1){
      var pager=el('div','collection-pager');
      var previous=el('button');previous.type='button';previous.textContent=T('site.previous',null,siteLang());previous.disabled=at===0;previous.dataset.collectionPage=String(at-1);
      var label=el('span');label.textContent=T('site.pageOf',{n:at+1,count:count},siteLang());
      var next=el('button');next.type='button';next.textContent=T('site.next',null,siteLang());next.disabled=at+1===count;next.dataset.collectionPage=String(at+1);
      pager.append(previous,label,next);list.appendChild(pager);
    }
    if(!opts.plain){
      var add=el('button','collection-add');add.type='button';add.dataset.contentAdd=page.slug;add.textContent='+ '+T('edit.newEntry');list.appendChild(add);
    }
    parent.appendChild(list);
  }
  // Move, photo and remove for one section, by hand.
  function sectionTools(index, total, section) {
    var row = el('div', 's-tools');
    [['up', '↑', 'tools.up', index === 0], ['down', '↓', 'tools.down', index >= total - 1],
     ['photo', 'tools.photo', 'tools.photoLabel', section.kind === 'collection'], ['remove', 'tools.remove', 'tools.removeLabel', section.kind === 'collection']].forEach(function (t) {
      if (t[3] && (t[0] === 'photo' || t[0] === 'remove')) return;
      var b = el('button'); b.type = 'button'; b.dataset.sec = t[0]; b.dataset.index = String(index);
      b.textContent = /\./.test(t[1]) ? T(t[1]) : t[1]; b.setAttribute('aria-label', T(t[2])); b.disabled = !!t[3];
      row.appendChild(b);
    });
    // A gallery's photos: the first one big, or all the same size two or three across. Each tap takes the next.
    if ((section.images || []).length + (section.image && (section.images || []).indexOf(section.image) < 0 ? 1 : 0) > 1 || section.kind === 'gallery') {
      var g = el('button'); g.type = 'button'; g.dataset.sec = 'grid'; g.dataset.index = String(index);
      var mode = (section.styles || {})['gallery.grid'] || 'feature';
      g.textContent = T(GRID_WORDS[mode] || GRID_WORDS.feature);
      g.setAttribute('aria-label', T('tools.gridLabel', { now: g.textContent }));
      var gridWords = g.textContent; g.textContent = ''; g.appendChild(gridPicture(mode)); g.appendChild(document.createTextNode(gridWords));
      row.appendChild(g);
      var sh = el('button'); sh.type = 'button'; sh.dataset.sec = 'shape'; sh.dataset.index = String(index);
      var original = (section.styles || {})['gallery.shape'] === 'original';
      sh.textContent = T(original ? 'tools.shapeOriginal' : 'tools.shapeSquare');
      sh.setAttribute('aria-label', T('tools.shapeLabel', { now: sh.textContent }));
      row.appendChild(sh);
    }
    return row;
  }
  // A small picture of each way to show a gallery: the first one big, 2 across, 3 across.
  function gridPicture(mode) {
    var pic = el('span', 'grid-pic grid-pic-' + mode);
    pic.setAttribute('aria-hidden', 'true');
    for (var n = 0; n < (mode === 'two' ? 4 : mode === 'three' ? 6 : 3); n++) pic.appendChild(el('i'));
    return pic;
  }
  var GRID_WORDS = { feature: 'tools.gridFeature', two: 'tools.gridTwo', three: 'tools.gridThree' };
  function insertHandle(index) {
    var row = el('div', 'ins');
    var btn = el('button');
    btn.type = 'button';
    btn.dataset.insert = String(index);
    btn.innerHTML = svgPlus(13);
    btn.setAttribute('aria-label', T('edit.addHere'));
    row.appendChild(btn);
    return row;
  }

  function renderEditor() {
    flushTyping();
    if (!state.draft) { show('home'); return; }
    var page = currentPage();
    state.pageSlug = page.slug;
    $('edit-name').textContent = state.draft.site_title;
    $('model-hint').hidden = !state.modelHint;
    $('edit-status').textContent = savedLabel(state.saved ? 'saved' : 'editing');
    paintSiteStatus();
    var root = !page.parent && page.slug !== 'home', roots = rootPages().filter(function (p) { return p.slug.indexOf('note-') !== 0; }), at = roots.indexOf(page);
    $('page-tools').hidden = !root || state.preview;
    $('page-left').disabled = at <= 1;
    $('page-right').disabled = at < 0 || at >= roots.length - 1;
    $('chip-shorter').hidden = !state.modelReady;
    $('preview-btn').setAttribute('aria-pressed', state.preview ? 'true' : 'false');
    var mount = $('site-mount');
    var scroll = mount.dataset.page === page.slug ? (mount.scrollTop || 0) : 0;
    mount.dataset.page = page.slug;
    state.renderVersion += 1;
    mount.textContent = '';
    var canvasColors=siteColors(state.draft,Design.merged((state.draft.design||{}).styles,page.styles));
    mount.style.background = canvasColors.bg;
    mount.style.setProperty('--canvas', canvasColors.bg);
    if (state.preview) {
      var frame = el('iframe');
      frame.title = T('edit.sitePreview');
      var home = state.draft.pages.find(function (p) { return p.slug === 'home'; }) || state.draft.pages[0];
      frame.src = (page.slug === home.slug ? '/' : '/pages/' + encodeURIComponent(page.slug) + '.html') + '?v=' + Date.now();
      // The page itself, as visitors get it once it is published (the editor's tools are not on it). The eye again goes back.
      var said = el('p', 'preview-note'); said.textContent = online() && state.changed ? T('preview.changed') : online() ? T('preview.online') : T('preview.notOnline');
      mount.append(said, frame);
      return;
    }
    mount.appendChild(buildSite());
    mount.scrollTop = scroll;
    paintHistory();
    paintRewrite();
    paintAssistantHistory();
  }

  // Published once and not taken down: the site is (or comes back) online, and edits show after the next Publish.
  // The site being edited is the one visitors see (a new site is not, until it is published).
  function online() { return !!state.sequence && !state.down && !state.newSite; }
  // Saving is said on its own; whether visitors have it is the site's status (siteStatus), in one vocabulary everywhere.
  function savedLabel(stage) {
    return T({ saved: 'saved.saved', editing: 'saved.editing', saving: 'saved.saving', failed: 'saved.failed' }[stage]);
  }
  // Visitors always get the last published copy: an edit is only on this phone until Publish changes.
  function siteStatus() {
    if (state.down && !state.newSite) return T('dash.down');
    if (!online()) return T('dash.notOnline');
    return state.changed ? T('status.changed') : T('h.live-chip');
  }
  function paintSiteStatus() {
    var words = siteStatus(), address = state.publicAddress || state.liveUrl || '';
    $('edit-url').textContent = online() && !state.changed && !(state.down && !state.newSite) && address ? T('h.live-chip') + ' · ' + address.replace(/^https?:\/\//, '').replace(/\/$/, '') : words;
    $('open-publish-word').textContent = online() && state.changed ? T('state.publishChanges') : T('h.open-publish-word');
    // With changes not online yet, the copy visitors have is one tap away.
    $('edit-live').hidden = !(online() && state.changed && address);
  }
  // After an edit: whether the working copy now differs from what visitors get (asked of the phone, never guessed).
  var servedAsk = 0;
  function refreshServed() {
    if (!online()) return;
    clearTimeout(servedAsk);
    servedAsk = setTimeout(function () {
      native('served', {}).then(function (r) {
        if (!r || r.error || typeof r.changed !== 'boolean') return;
        state.changed = r.changed;
        if (state.screen === 'editor') paintSiteStatus();
        if (state.screen === 'home') renderHome();
      });
    }, 300);
  }
  function previewDocument(html) {
    var css = 'body{margin:0;background:#FBFAF6;color:#1C2A2C;font:16px/1.55 Georgia,serif}nav{display:flex;flex-wrap:wrap;gap:12px;padding:16px 18px;border-bottom:1px solid rgba(28,42,44,.08)}nav a{color:#55666A;text-decoration:none;font:600 14px system-ui}main{padding:22px 18px}.eyebrow{font:600 11px system-ui;letter-spacing:.16em;text-transform:uppercase;color:#2E5E63}h1{font:500 32px/1.05 Georgia,serif}p{color:#55666A}.art{height:120px;border-radius:16px;margin-top:16px;background:linear-gradient(135deg,#DCE8E5,#EADFCB)}';
    if (html.indexOf('</head>') !== -1) return html.replace('</head>', '<style>' + css + '</style></head>');
    return '<!doctype html><html><head><meta charset="utf-8"><style>' + css + '</style></head><body>' + html + '</body></html>';
  }

  function renderPublish() {
    var draft = state.draft;
    if (!draft) { show('home'); return; }
    // The site's own language: each language by its own name. A site from before languages is English.
    var langs = $('site-lang'); langs.textContent = '';
    I18N.supported().forEach(function (l) { var o = el('option'); o.value = l; o.lang = l; o.textContent = T('lang.name', null, l); langs.appendChild(o); });
    langs.value = siteLang();
    if (!state.address) state.address = claimedName() || D.addressFromTitle(draft.site_title);
    $('pub-name').textContent = draft.site_title;
    // What visitors get: pages in the published menu, the parts shown on them and the posts; examples left out are not counted.
    var judged = draftPlan(draft), shownPages = judged.pages.filter(function (p) { return !p.parent && p.slug.indexOf('note-') !== 0 && Stock.pageShown(judged, p); });
    var sections = shownPages.reduce(function (n, p) { return n + (p.sections || []).filter(function (x, i) { return x.kind !== 'collection' && Stock.sectionShown(judged, p, x, i); }).length; }, 0);
    var posts = judged.pages.filter(function (p) { return p.parent; }).length;
    $('pub-meta').textContent = T('pub.pages', { n: shownPages.length }) + ' · ' + T('pub.sections', { n: sections }) + (posts ? ' · ' + T('pub.posts', { n: posts }) : '') + ' · ' + formatKb(state.bytes);
    var thumb = $('pub-thumb');
    thumb.textContent = '';
    var mini = el('div', 'mini');
    mini.appendChild(buildSite({ plain: true }));
    thumb.appendChild(mini);
    paintAddress();
    document.querySelectorAll('[data-vis]').forEach(function (btn) {
      btn.classList.toggle('on', btn.dataset.vis === state.visibility);
    });
    // The switch says its state in words too: a coloured pill alone was read both ways.
    $('keep-awake').setAttribute('aria-checked', state.keepAwake ? 'true' : 'false');
    $('keep-sw').classList.toggle('on', state.keepAwake);
    $('keep-word').textContent = state.keepAwake ? T('pub.on') : T('pub.off');
    var again = online(), local = state.visibility === 'link';
    $('pub-head').innerHTML = again ? T('pub.headAgain') : T('h.pub-head');
    $('take-down').hidden = !again;
    // What visitors have after the tap, under the button: the pages as the editor shows them now.
    $('pub-after').textContent = T(again ? 'pub.afterChanges' : state.down && !state.newSite ? 'pub.afterDown' : 'h.screen-publish.free-no-account-needed');
    $('keep-note').textContent = state.keepAwake
      ? T('pub.keepOn')
      : T('pub.keepOff');
    // Each thing the kit put there that is still unchanged, with a tap that opens it in the editor. Visitors do not see these.
    var leftover = leftovers(draft), list = $('publish-example-list');
    list.textContent = '';
    $('publish-example-head').textContent = leftover.length ? T('pub.leftover', { n: leftover.length }) : '';
    // One line per page, named as the owner sees it ("Get a quote page"), each thing on it a tap of its own; never the page name twice.
    var byPage = [];
    leftover.forEach(function (item) { var g = byPage.find(function (x) { return x.slug === item.slug; }); if (!g) byPage.push(g = { slug: item.slug, page: item.page || T('dash.home'), items: [] }); g.items.push(item); });
    byPage.forEach(function (g) {
      var li = el('li'), where = el('b');
      where.textContent = T('left.pageName', { page: g.page }); li.append(where, document.createTextNode(': '));
      g.items.forEach(function (item, n) {
        var b = el('button'); b.type = 'button'; b.dataset.leftover = JSON.stringify({ slug: item.slug, field: item.field, index: item.index });
        var named = item.section && !sameText(item.section, g.page) ? item.section : '';
        b.textContent = item.what ? T('left.' + item.what + (named ? '' : 'Plain'), { section: named }) : item.label;
        if (n) li.append(document.createTextNode(', '));
        li.appendChild(b);
      });
      list.appendChild(li);
    });
    $('publish-example').hidden = !leftover.length;
    var asks = [];
    if (state.askBattery && state.keepAwake) asks.push(T('pub.askBattery'));
    if (state.askNotify) asks.push(T('pub.askNotify'));
    $('publish-asks').textContent = asks.length ? T('pub.asks', { list: asks.join(T('pub.asksAnd')) }) : '';
    $('publish-asks').hidden = !asks.length;
  }
  // "Remove the examples I did not change", in one tap (Undo brings them back): example words and rows go, a section with nothing
  // of the owner's goes, a page with nothing of the owner's goes. What the owner changed stays as it is.
  function dropExamples() {
    if (!state.plan || !state.draft) return;
    var plan = D.mergeDraft(state.plan, state.draft);
    if (Stock.text(plan.tagline)) plan.tagline = '';
    plan.pages = plan.pages.filter(function (p) { return p.slug === 'home' || p.parent || p.slug === 'guestbook' || Stock.pageShown(plan, p); });
    plan.pages.forEach(function (p) {
      if (Stock.text(p.intro)) p.intro = '';
      p.sections = (p.sections || []).filter(function (x, i) { return x.kind === 'collection' || Stock.sectionShown(plan, p, x, i); }).map(function (x) {
        if (Stock.text(x.text)) x.text = '';
        if (x.rows && x.kind !== 'hours' && x.kind !== 'callback') x.rows = Stock.live(x);
        return x;
      });
    });
    saveQueue.then(function () { return native('save', { plan: plan }); }).then(function (res) {
      if (!res || res.error) { errorToast((res && res.error) || T('err.save')); return; }
      adopt(res.plan || plan, res.bytes);
      if (state.screen === 'publish') renderPublish();
      toast(T('pub.examplesGone'));
    });
  }
  // From Publish to the thing still unchanged: its page, with the words selected or its rows open.
  function openLeftover(item) {
    state.pageSlug = item.slug; state.preview = false;
    state.selected = item.field === 'tagline' ? { slug: item.slug, field: 'site-tagline' } : item.field === 'intro' ? { slug: item.slug, field: 'p', index: 0 } : item.field === 'text' ? { slug: item.slug, field: 'p', index: item.index + 1 } : null;
    show('editor');
    if (item.field === 'rows') openRows(item.slug, item.index);
    var node = state.selected && document.querySelector('#site-mount [contenteditable="true"]');
    if (node && node.focus) node.focus();
  }
  // The short name this phone already holds: publishing defaults to it, so a new title never gives up the old address.
  function claimedName() { return state.host ? state.host.name || '' : shortName(state.publicAddress); }
  function paintAddress() {
    var local=state.visibility==='link';
    $('address-label').textContent=local?T('pub.wifiLink'):T('pub.publicAddress');
    $('address').textContent=local?T('pub.wifiAssigned'):state.publicAddress||T('h.address');
    $('avail-text').textContent=local?T('pub.wifiOnly'):T('pub.addressSame');
    $('do-publish').textContent=online()?T('state.publishChanges'):local?T('pub.shareWifi'):T('pub.publishMy');
    $('name-part').hidden=local||!state.names;
    $('name-suffix').textContent='.'+homeHost();
    if($('site-name').value!==state.address)$('site-name').value=state.address||'';
    if(local||!state.names)return;
    // The site's own published name is never "free" or "taken": it is theirs.
    if(state.address&&state.address===claimedName())paintName(T('name.yours',{name:state.address}));
    else if(nameChecked.name===state.address)paintName(nameChecked.text);else checkName();
  }
  // The short name is optional and first come, first served. The long link always works.
  var NAME_HINT='name.hint';
  var nameChecked={},nameTimer=0;
  // The same shape the directory accepts, checked before publishing so a name is never refused after "You're live".
  var NAME_SHAPE='name.shape';
  function nameShapeOk(name){return name.length>=3&&name.length<=32&&D.checkAddress(name).available&&name.indexOf('--')<0;}
  function paintName(text){
    $('name-text').textContent=text||T(NAME_HINT);
  }
  // Asks the directory whether the name is free, so a taken name shows before publishing.
  function checkName(){
    var name=state.address;
    clearTimeout(nameTimer);
    if(!name){paintName();return;}
    if(!nameShapeOk(name)){paintName(T(NAME_SHAPE));return;}
    paintName();
    native('nameFree',{name:name}).then(function(res){
      if(state.address!==name)return;
      var own=name===claimedName();
      var text=res.offline?'':T(own?'name.yours':res.free&&res.limited?'name.limited':res.free?'name.free':res.kept?'name.kept':'name.taken',{name:name});
      if(!res.offline)nameChecked={name:name,text:text};
      paintName(text);
    });
  }
  // Characters taken out while typing this name: one at a time they would each be named alone, so all of them are kept.
  var nameDropped=[];
  $('site-name').addEventListener('focus',function(){nameDropped=[];});
  $('site-name').addEventListener('input',function(){
    var typed=$('site-name').value,name=typed.toLowerCase().replace(/[^a-z0-9-]/g,'');
    if(!name)nameDropped=[];
    // Characters a web address cannot hold are taken out, and that is said at once, with every one that was taken.
    Array.from(typed.toLowerCase().replace(/[a-z0-9-]/g,'')).forEach(function(c){if(nameDropped.indexOf(c)<0)nameDropped.push(c);});
    var dropped=name!==typed?nameDropped.map(function(c){return /\s/.test(c)?T('name.space'):T('q',{text:c});}).join(T('list.sep')):'';
    if(name!==typed)$('site-name').value=name;
    state.address=name;
    saveLocal();
    paintName(dropped?T('name.dropped',{chars:dropped,n:nameDropped.length,example:typed.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||name}):'');
    if(dropped){clearTimeout(nameTimer);return;}
    clearTimeout(nameTimer);
    nameTimer=setTimeout(checkName,500);
  });
  $('site-name').addEventListener('change',checkName);
  // The country of the owner's numbers, asked once on a WhatsApp button: kept on the site as plan.phone_country (a calling code).
  document.addEventListener('change',function(event){
    var pick=event.target.closest&&event.target.closest('[data-phone-country]');
    if(!pick||!pick.value||!state.plan)return;
    state.plan.phone_country=window.PocketSeed.calling[pick.value];
    quietSave().then(function(){renderEditor();toast(T('wa.saved'));});
  });
  // Once, after the first publish: the recovery words, unless they were shown or a backup was saved already.
  function offerBackup() {
    if (state.backupOffered) return;
    native('status', {}).then(function (st) {
      if (!st || st.error || st.backedUp || state.backupOffered) return;
      state.backupOffered = true; saveLocal();
      $('backup-offer').hidden = false;
    });
  }
  function renderPublished() {
    var name = (state.draft && state.draft.site_title) || T('live.yourSite'), local = state.visibility === 'link';
    $('live-head').innerHTML = local ? T('live.headWifi') : T('h.live-head');
    $('live-chip').textContent = local ? T('dash.wifi') : T('h.live-chip');
    $('live-lead').textContent = T(local ? 'live.wifi'
      : state.keepAwake ? 'live.keep' : 'live.open', { site: name });
    var shown = state.liveUrl ? state.liveUrl.replace(/^https?:\/\//, '') : homeHost();
    var url = $('live-url');
    url.textContent = shown;
    var box = $('qr');
    box.innerHTML = qrSvg(publicUrl());
    // Back online with edits made while it was off: they are not online yet, said once with the way to publish them.
    $('live-pending').hidden = !(state.restored && state.changed);
    // Nothing to back up again once the recovery words or a backup file are saved.
    if (backedUp()) $('backup-offer').hidden = true;
    paintHostStats();
  }
  function paintHostStats() {
    var node = $('stat-visitors');
    if (!node) return;
    // Visitors since the site went online (the directory's count), not this session's; a session that just began has served
    // nothing yet, so its two numbers wait until there is something to say.
    var all = Number((((state.stats || {}).total) || {}).visitors) || 0;
    node.textContent = String(Math.max(all, state.visitors || 0));
    // No row of zeros just after coming online: it shows once there is something to count.
    var row = node.closest('.stats'); if (row) row.hidden = !all && !state.visitors && !state.bytesServed;
    $('stat-served').textContent = formatServed(state.bytesServed);
    $('stat-uptime').textContent = formatUptime(state.uptimeSecs);
    $('stat-served-box').hidden = !state.bytesServed;
    $('stat-uptime-box').hidden = (state.uptimeSecs || 0) < 60;
    if (state.liveUrl && $('live-url')) $('live-url').textContent = state.liveUrl.replace(/^https?:\/\//, '');
  }
  var hostTimer = 0;
  function refreshHost() {
    native('status', {}).then(function (st) {
      applyHost(st);
      if (state.screen === 'published') paintHostStats();
      if (state.screen === 'home') renderDash();
    });
  }
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    var qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount();
    var d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    var size = n + 4;
    return '<svg viewBox="-2 -2 ' + size + ' ' + size + '" width="112" height="112" shape-rendering="crispEdges"><rect x="-2" y="-2" width="' + size + '" height="' + size + '" fill="#FFFDF8"/><path d="' + d + '" fill="#123326"/></svg>';
  }

  function paintLoadingPreview(plan,slug,staged){
    var mount=$('loading-preview');
    if(plan){
      state.loadingDraft=D.draftFromPlan(plan);
      state.loadingSlug=slug||state.pageSlug||'home';
    }
    var draft=state.loadingDraft;
    mount.textContent='';
    if(!draft||!draft.pages.length){
      $('loading-preview-label').textContent=T('h.loading-preview-label');
      var empty=el('p','preview-empty');empty.textContent=T('load.previewEmpty');
      mount.appendChild(empty);return;
    }
    var page=draft.pages.find(function(p){return p.slug===state.loadingSlug;})||draft.pages[0];
    $('loading-preview-label').textContent=staged?T('load.previewChanges'):T('load.current');
    mount.appendChild(buildSite({plain:true,draft:draft,page:page}));
  }
  function paintProgress() {
    var p = state.p;
    var s = P.stepIndex(p);
    $('pct').textContent = String(Math.floor(p));
    $('bar').style.strokeDashoffset = String(P.CIRC * (1 - p / 100));
    var lis = document.querySelectorAll('#steps li');
    lis.forEach(function (li, i) { li.className = i < s ? 'done' : i === s ? 'active' : ''; });
    $('k').textContent = T('load.step', { n: s + 1 });
    $('h').textContent = lis[s].children[1].textContent;
    if (!state.editError) {
      $('sub').textContent = state.phaseMessage || T('h.eta');
      $('eta').textContent = state.cancelRequested ? T('load.cancelling') : T('h.eta');
    }
    document.querySelectorAll('.sk[data-at]').forEach(function (node) {
      var at = Number(node.dataset.at);
      node.classList.toggle('on', p >= at);
      node.classList.toggle('shim', p < at && p >= at - 14);
    });
  }

  function clearFailure() {
    var screen = $('screen-loading');
    if (screen) screen.classList.remove('failed');
    var fail = $('load-fail');
    if (fail) fail.hidden = true;
  }
  function showFailure(message) {
    $('screen-loading').classList.add('failed');
    $('fail-text').textContent = message;
    $('load-fail').hidden = false;
    document.querySelectorAll('#steps li.active').forEach(function (li) { li.classList.add('failed'); });
    $('eta').textContent = T('load.checkDraft');
    // The card says it, so no notice lies over it; an older notice goes, and the card comes into view.
    $('error-toast').hidden = true;
    if ($('load-fail').scrollIntoView) $('load-fail').scrollIntoView({ block: 'nearest' });
  }
  // Where the words are written. A connected model gets the request and the site's words: never "on your phone, private" then.
  function paintEngine(engine) {
    var away = { cloud: 'Gemini Cloud', claude: 'Claude', openai: 'OpenAI', openrouter: 'OpenRouter', ollama: 'Ollama' }[engine];
    $('engine-name').textContent = away || (engine === 'nano' ? 'Gemini Nano' : engine === 'open' ? 'Gemma 4' : T('engine.basic'));
    $('engine-where').textContent = T(away ? 'engine.sent' : 'h.screen-loading.on-your-phone');
    $('engine-private').hidden = !!away;
  }
  function beginJob(label, words, work, kind) {
    if (state.historyBusy || state.screen === 'loading' && !state.editError) return;
    flushEditable();
    state.buildToken += 1;
    var token = state.buildToken;
    state.prompt = words;
    state.jobKind = kind || 'build';
    state.p = 5;
    state.editDone = false;
    state.editError = null;
    state.hold = false;
    state.activeRequest = null;
    state.cancelRequested = false;
    state.phaseMessage = T('load.checking');
    $('cancel-build').disabled = false;
    clearFailure();
    $('load-title').textContent = label;
    if (state.engine) paintEngine(state.engine);
    $('load-prompt').textContent = '“' + words + '”';
    state.loadingDraft=null;state.loadingSlug='';
    show('loading');
    paintLoadingPreview(kind==='build'?null:state.plan,state.pageSlug,false);
    paintProgress();
    Promise.resolve().then(function () {
      return saveQueue;
    }).then(function () {
      if (state.cancelRequested) return { cancelled: true };
      if(kind!=='build')paintLoadingPreview(state.plan,state.pageSlug,false);
      return work();
    }).then(function (res) {
      if (token !== state.buildToken) return;
      state.activeRequest = null;
      state.editDone = true;
      state.cancelRequested = false;
      if (res && res.cancelled) {
        if (res.plan && (res.changed || !state.draft)) adopt(res.plan, res.bytes);
        show(state.draft ? 'editor' : 'home');
        if (kind === 'content' && res.changed) state.interview=null;
        if (kind === 'content' && state.interview) paintInterview();
        if (res.warning) toast(res.warning);
        return;
      }
      if(res&&res.contentHandoff){
        var handoff=res.contentHandoff;
        show('editor');
        if(handoff.type==='fill'){startInterview({type:EDIT_TYPE,mode:'fill',seed:handoff.request||words});return;}
        var type=Content.types.find(function(t){return t.id===handoff.type;});
        if(type)startInterview({type:type,seed:handoff.request||words,sourcePage:handoff.source_page,photos:handoff.photos||[]});
        else errorToast(T('err.contentType'));
        return;
      }
      // Completion is driven by the saved result, never by animation timing.
      state.p = 100;
      if (kind === 'build' && !state.selected && state.draft) state.selected = { slug: state.pageSlug, field: 'title' };
      show('editor');
      // A new site from a kit starts with the look: colours and layout first, the words after.
      // The look is offered once, right after the first build of a site; never again by itself.
      if (kind === 'update') {
        $('editor-input').value = '';
        clearRewrite();
        // A visible updated draft and the existing saved indicator are enough.
        if (res && res.changed === false && res.message && !res.assistantReply) toast(res.message);
        if(res&&res.assistantReply){state.assistantOpen=true;paintAssistantHistory();}
      }
      if (res && res.warning) errorToast(res.warning);
    }).catch(function (err) {
      if (token !== state.buildToken) return;
      state.activeRequest = null;
      state.cancelRequested = false;
      $('cancel-build').disabled = false;
      if (err && err.noModel) {
        // Without a writing helper the request is not an error to retry: back to the editor, with what can be done by hand.
        state.editError = null;
        clearFailure();
        show('editor');
        errorToast(err.message);
        return;
      }
      state.editError = I18N.say((err && err.message) || T('err.generic'));
      if(kind==='update')rememberTurn(words,(state.jobContext||{}).pageSlug,'failed',state.editError);
      // Failed transactions must not display uncommitted changes as saved.
      state.loadingDraft=null;state.loadingSlug='';
      paintLoadingPreview(state.plan,state.pageSlug,false);
      showFailure(state.editError);
      $('fail-chat').hidden = kind !== 'update' || !!(state.jobContext || {}).rewriteField;
    });
  }

  function cancelJob() {
    if (state.editError) {
      state.buildToken += 1;
      clearFailure();
      show(state.draft ? 'editor' : 'home');
      return;
    }
    if (state.cancelRequested) return;
    state.cancelRequested = true;
    $('cancel-build').disabled = true;
    paintProgress();
    if (state.activeRequest) {
      native('cancel', { requestId: state.activeRequest }).then(function (res) {
        if (res.error && state.screen === 'loading' && state.cancelRequested) {
          state.cancelRequested = false;
          $('cancel-build').disabled = false;
          errorToast(res.error);
          paintProgress();
        }
      });
    }
  }

  function adopt(plan, bytes) {
    if (!plan || !Array.isArray(plan.pages) || !plan.pages.length) throw new Error(T('err.noSaved'));
    state.plan = plan;
    pruneRecentMedia(plan);
    state.draft = D.draftFromPlan(plan);
    state.pageSlug = (pageBySlug(state.pageSlug) && state.pageSlug) || state.draft.pages[0].slug;
    if (!state.address) state.address = claimedName() || D.addressFromTitle(state.draft.site_title);
    state.published = false;
    state.hosting = false;
    state.bytes = bytes || JSON.stringify(plan).length;
    state.saved = true;
    state.preview = false;
    saveLocal();
  }

  function persistDraft() {
    var plan = D.mergeDraft(state.plan, state.draft);
    if (!plan.phone_country && listingCalling()) plan.phone_country = listingCalling();
    var version = ++saveVersion;
    state.saved = false;
    saveQueue = saveQueue.catch(function () {}).then(async function () {
      var res = await native('save', { plan: plan });
      if (res.error) throw new Error(res.error);
      if (version === saveVersion) adopt(res.plan || plan, res.bytes);
      return res;
    });
    return saveQueue;
  }

  function runBuild(words) {
    clearRewrite();
    // A new site starts with a short interview, so the site carries the person's own words with or without a model.
    // Over an existing site this is "Start a new site": the current one is kept (see startNew), never replaced in place.
    if (state.draft) { startNew(function () { startSiteInterview(words, false); }); return; }
    startSiteInterview(words, false);
  }
  function startKit(id) {
    function go() { startSiteInterview('', false); chooseKit(id); }
    if (state.draft) startNew(go); else go();
  }
  // Start new never loses a site: the current one is kept on this phone as an earlier site (Bring it back in the menu and on
  // the first screen), and an online one stays online as it is until the new site is published. Undo stays with each site.
  function startNew(then) {
    var live = online() && !state.newSite, title = state.draft ? state.draft.site_title : '';
    if (state.draft && !window.confirm(T(live ? 'new.confirmLive' : state.earlierOnline ? 'new.confirmEarlier' : 'new.confirm', { site: title }))) return;
    (state.draft ? native('clear', {}) : Promise.resolve({ ok: true, earlier: state.earlier })).then(function (res) {
      if (res && res.error) { toast(res.error); return; }
      if (Array.isArray(res.earlier)) state.earlier = res.earlier;
      if (state.draft) { state.newSite = true; state.earlierOnline = !!res.kept_online; }
      state.plan = null; state.draft = null; state.interview = null; state.canUndo = state.canRedo = false;
      resetAgentContext();
      state.published = false;
      // The short name stays: it belongs to this phone, not to the old pages.
      state.pageSlug = null; state.selected = null; state.preview = false; state.address = claimedName();
      state.views = [];
      $('home-input').value = '';
      saveLocal();
      show('home');
      // Only the site that was online stays online; one that never was is only kept.
      if (title) toast(live ? T('new.staysOnline', { site: title }) : T('new.kept', { site: title }) + (state.earlierOnline ? ' ' + T('new.earlierSeen') : ''));
      if (then) then();
    });
  }
  // An earlier site becomes the one being edited again; the one being edited is kept in its place.
  function bringBack(id) {
    var e = (state.earlier || []).find(function (x) { return x.id === id; });
    if (!e) return;
    flushEditable();
    saveQueue.catch(function () {}).then(function () { return native('bringBack', { id: id }); }).then(function (res) {
      if (!res || res.error || !res.plan || !res.plan.pages) { errorToast((res && res.error) || T('err.bringBack')); return; }
      state.interview = null; hideInterview();
      state.earlier = res.earlier || []; state.earlierOnline = !!res.kept_online;
      state.newSite = !e.online && (state.earlierOnline || !!state.sequence);
      state.pageSlug = null; state.selected = null;
      adopt(res.plan);
      // The site visitors see came back exactly as it is served.
      state.published = !!e.online;
      state.canUndo = !!res.can_undo; state.canRedo = !!res.can_redo; paintHistory();
      // Whether it differs from what visitors get is asked, never assumed.
      state.changed = false; refreshServed();
      resetAgentContext();
      show('editor');
      // Its edits that were not published are back too; the status line says whether visitors have them.
      toast(T(e.online ? 'back.online' : 'back.done', { site: res.plan.title || '' }));
    }).catch(function (err) { errorToast(err.message || T('err.bringBack')); });
  }
  function earlierDate(x) { try { return I18N.date(Number(x.saved), { day: 'numeric', month: 'short' }); } catch (e) { return ''; } }
  // The earlier sites: in the menu, and on the first screen after starting anew.
  function paintEarlier() {
    var list = state.earlier || [], box = $('earlier-box'), menu = $('earlier-menu');
    menu.textContent = '';
    list.forEach(function (x) {
      var b = el('button'); b.type = 'button'; b.dataset.bringBack = x.id;
      b.textContent = T(x.online ? 'back.menuOnline' : 'back.menu', { site: x.title, date: earlierDate(x) });
      menu.append(b);
    });
    box.hidden = !list.length || (!!state.draft && !state.newSite);
    if (box.hidden) return;
    // The one visitors still see comes first: it is the one the first screen talks about.
    var first = list.filter(function (x) { return x.online; })[0] || list[0];
    $('earlier-name').textContent = T('back.earlier', { site: first.title });
    $('earlier-note').textContent = first.online ? T('back.stillOnline') : T('back.keptSince', { date: earlierDate(first) });
    $('earlier-back').dataset.bringBack = first.id;
  }
  function takeDown() {
    var title = state.draft ? state.draft.site_title : T('sign.yourSite');
    var listed = state.listing && state.listing.category ? state.listing : null;
    // A site with a request form is told what happens to requests while it is off (and whether the phone still hears of them).
    var forms = formKinds().length ? ' ' + T(state.push ? 'down.requestsPush' : 'down.requests') : '';
    if (!window.confirm(T(listed ? 'down.confirmListed' : 'down.confirm', { site: title }) + forms)) return;
    native('unpublish', {}).then(function (res) {
      if (res.error) return;
      // A site that is off is not listed; the listing is kept here and sent again when the site is published.
      if (listed) { state.heldListing = listed; state.listing = {}; fillListing(); }
      state.down = true; state.hosting = false; state.published = false; state.liveUrl = '';
      saveLocal();
      show('home');
      toast(T('down.done'));
    });
  }
  // Plain template for a first site when no model is set up: built from the interview answers, never filler.
  function sitePurpose(text) {
    var t = String(text || '').toLowerCase();
    return /\b(shop|store|sell|selling|products?|boutique)\b|laden|geschäft|verkauf|produkt|boutique/.test(t) ? 'shop' : /\b(club|group|team|society|association|community|choir|band)\b|verein|gruppe|chor|gemeinschaft|mannschaft/.test(t) ? 'club'
      : /\b(work|portfolio|projects?|business|studio|services?|freelanc\w*)\b|arbeit|projekt|firma|betrieb|dienstleist|selbstständig|selbständig/.test(t) ? 'work' : /\b(me|myself|personal|family)\b|\b(ich|mich|mir|persönlich|familie)\b/.test(t) ? 'me' : 'else';
  }
  // A first site's starter words are in the language the site is made in (the app's): they are the site's own words.
  function siteTemplate(site, preset) {
    var L = I18N.lang, W = function (k) { return T(k, null, L); };
    var HINT = W('starter.hint'), kind = sitePurpose(site.purpose);
    function clip(t, n) { t = String(t || '').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; }
    function page(slug, title, heading) { return { slug: slug, title: W(title), heading: /^starter\./.test(heading) && I18N.has(heading, 'en') ? W(heading) : heading, intro: HINT, sections: [] }; }
    var home = page('home', 'starter.home', clip(site.name, 90));
    home.intro = clip(site.about, 480) || HINT;
    if (site.can_do) home.sections.push({ title: W('starter.canDo'), text: clip(site.can_do, 900), kind: 'text' });
    var about = page('about', 'starter.about', kind === 'me' ? 'starter.aboutMe' : kind === 'club' ? 'starter.aboutUs' : kind === 'shop' ? 'starter.aboutShop' : 'starter.about'), contact = page('contact', 'starter.contact', 'starter.touch');
    var more = { me: [about, contact], work: [page('work', 'starter.work', 'starter.myWork'), about, contact], club: [about, page('events', 'starter.events', 'starter.coming'), contact],
      shop: [page('products', 'starter.products', 'starter.sell'), about, contact], 'else': [] }[kind];
    // The line under the name is never the first sentence of the words below it: a sentence is said once.
    var plan = { schema: 'pocketweb.site.v2', lang: L, title: clip(site.name, 90), tagline: clip(site.tagline, 160) || HINT, theme: (preset && preset.theme) || { me: 'warm', work: 'minimal', club: 'editorial', shop: 'warm' }[kind] || 'editorial', pages: [home].concat(more) };
    if (preset && preset.layout) plan.design = { layout: preset.layout };
    return plan;
  }

  // Without a writing helper the bar still does what can be done by hand: "remove the photos page" opens that page and asks to remove it.
  function pageByWords(words) {
    var m = /^(?:please\s+)?(?:remove|delete|take away|get rid of)\s+(?:the\s+|my\s+)?(?:page\s+)?["“']?(.+?)["”']?(?:\s+page)?[.!]?$/i.exec(String(words || '').trim())
      || /^(?:bitte\s+)?(?:entferne|lösche)\s+(?:die\s+|meine\s+)?(?:seite\s+)?["„“']?(.+?)["“”']?(?:\s+seite)?[.!]?$/i.exec(String(words || '').trim());
    if (!m) return null;
    var name = m[1].trim().toLowerCase();
    return rootPages().find(function (p) { return p.slug !== 'home' && [p.nav, p.title, p.slug].some(function (t) { return String(t || '').trim().toLowerCase() === name; }); }) || null;
  }
  // "rename Gallery to Squad": done by hand, without a writing helper.
  function renameByWords(words) {
    var m = /^(?:please\s+)?(?:rename|call)\s+(?:the\s+|my\s+)?(?:page\s+|menu item\s+)?["“']?(.+?)["”']?(?:\s+page)?\s+(?:to|as|into)\s+["“']?(.+?)["”']?[.!]?$/i.exec(String(words || '').trim())
      || /^(?:bitte\s+)?(?:benenne)\s+(?:die\s+|meine\s+)?(?:seite\s+)?["„“']?(.+?)["“”']?(?:\s+seite)?\s+(?:in|zu)\s+["„“']?(.+?)["“”']?\s+um[.!]?$/i.exec(String(words || '').trim());
    if (!m) return false;
    var name = m[1].trim().toLowerCase(), to = m[2].trim();
    var page = rootPages().find(function (p) { return [p.nav, p.title, p.slug].some(function (t) { return String(t || '').trim().toLowerCase() === name; }); });
    if (!page || !to || to.length > 70) return false;
    if (rootPages().some(function (p) { return p !== page && String(p.nav || p.title).trim().toLowerCase() === to.toLowerCase(); })) { errorToast(T('err.pageNameTaken')); return true; }
    var old = page.nav || page.title;
    if (String(page.title).trim() === String(old).trim() || KIT_HEADS[String(page.title).trim()]) retitle(page, to);
    page.nav = to; state.pageSlug = page.slug; state.selected = null;
    $('editor-input').value = '';
    quietSave().then(function () { toast(T('toast.renamed', { old: old, new: to })); });
    return true;
  }
  function runUpdate(words, rewriteField) {
    dismissErrors();
    if (!state.draft) return runBuild(words);
    if (!rewriteField && !state.modelReady && renameByWords(words)) return;
    var doomed = !rewriteField && !state.modelReady && pageByWords(words);
    if (doomed) { flushEditable(); state.pageSlug = doomed.slug; state.selected = null; renderEditor(); $('editor-input').value = ''; pageTool('delete-page'); return; }
    if (!rewriteField) {
      var interview = Content.match(words);
      if (interview) {
        // Explicit creation shortcuts still retain the original request and
        // a photo reference when the owner refers to an image/selected subject.
        var photo=selectedPhotoContext();
        if(photo&&(/\b(photo|photos|image|picture|painting|this|that|it|bild|bilder|foto|dazu|darüber|dieses|das)\b/i.test(interview.seed||'')||state.selected)){
          interview.sourcePage=photo.page;interview.photos=photo.photos.slice(0,3);
        }else interview.sourcePage=state.pageSlug;
        interview.seed=words;
        startInterview(interview);return;
      }
    }
    var selectedSection = state.selected && state.selected.slug === state.pageSlug ? (state.selected.field === 'section-title' ? Number(state.selected.index) : state.selected.field === 'p' && Number(state.selected.index)>0 ? Number(state.selected.index)-1 : -1) : -1;
    return runGeneration(words, 'update', false, { pageSlug: state.pageSlug, rewriteField: rewriteField || '', selectedSection: selectedSection });
  }

  function runGeneration(words, kind, replacing, context) {
    if (state.historyBusy || state.screen === 'loading' && !state.editError) return;
    context = context || {};
    state.jobContext = { pageSlug: context.pageSlug || '', rewriteField: context.rewriteField || '', replacing: !!replacing, selectedSection: Number.isInteger(context.selectedSection) ? context.selectedSection : -1, preset: context.preset || {}, fill: !!context.fill, chat: !!context.chat, siteName: context.siteName || '' };
    return beginJob(context.rewriteField ? T('load.rewriting') : kind === 'build' ? T('h.load-title') : T('load.updating'), words, async function () {
      var request = native(kind, { prompt: words, replaceExisting: replacing, fill: !!context.fill, pageSlug: context.pageSlug || '', rewriteField: context.rewriteField || '', selectedSection: Number.isInteger(context.selectedSection) ? context.selectedSection : -1, preset:context.preset||{}, editorContext:kind==='update'?editorContext():{}, siteName: context.siteName || '', template:context.template||undefined });
      state.activeRequest = request.requestId;
      var res = await request;
      if (res.cancelled) return res;
      if (res.error && res.no_model) { var none = new Error(res.error); none.noModel = true; throw none; }
      if (res.error || !res.plan) throw new Error(res.error || T('err.saveSite'));
      if (res.engine && res.engine !== 'local') paintEngine(res.engine);
      if(res.contentHandoff){
        rememberTurn(words,context.pageSlug,'writing',T('agent.handoff'));
        return res;
      }
      if(res.assistantReply){
        rememberTurn(words,context.pageSlug,'reply',res.assistantReply);
        state.assistantOpen=true;
        return res;
      }
      if (context.chat) state.interview = null;
      if (kind === 'build') {state.selected = null;state.interview=null;state.modelHint=!!context.template;resetAgentContext();}
      adopt(res.plan, res.bytes);
      if (res.pageSlug && pageBySlug(res.pageSlug)) {
        state.pageSlug = res.pageSlug;
        state.selected = null;
      }
      if(kind==='update')rememberTurn(words,context.pageSlug,res.changed===false?'unchanged':'saved',res.warning||res.message||(res.changed===false?T('agent.noChange'):T('agent.updated')));
      if (kind === 'build') {
        state.pageSlug = state.draft.pages[0].slug;
        state.address = claimedName() || D.addressFromTitle(state.draft.site_title);
        state.selected = { slug: state.pageSlug, field: 'title' };
      }
      return res;
    }, kind);
  }

  function reloadFrom(res) {
    if (!res || res.error) { errorToast((res && res.error) || T('err.update')); return; }
    updateHistory(res);
    if (!res.plan) {
      state.plan = null;
      state.draft = null;
      state.published = false;
      state.hosting = false;
      state.pageSlug = null;
      state.selected = null;
      resetAgentContext();
      saveLocal();
      show('home');
      return;
    }
    adopt(res.plan, res.bytes);
    show('editor');
  }

  function domToMarkdown(node) {
    var out = '';
    node.childNodes.forEach(function (child) {
      if (child.nodeType === 3) out += child.textContent;
      else if (child.nodeType === 1) {
        var tag = child.tagName;
        var inner = domToMarkdown(child);
        // The words of bold, italic and links are plain: marks inside marks would show as asterisks on the page.
        var plain = String(child.textContent || '').replace(/\*/g, '').replace(/[^\S\n]+/g, ' ');
        if (/^(STRONG|B|EM|I|A)$/.test(tag) && !plain.trim()) return;
        if (tag === 'STRONG' || tag === 'B') out += '**' + plain + '**';
        else if (tag === 'EM' || tag === 'I') out += '*' + plain + '*';
        else if (tag === 'A') {
          inner = plain;
          var href = child.getAttribute('href') || '';
          out += D.safeHttpUrl(href) ? '[' + inner + '](' + href + ')' : inner;
        } else if (tag === 'BR') out += '\n';
        // A list (shown as one, typed with the List button, or pasted) is lines of items with a blank line around it.
        else if (tag === 'UL' || tag === 'OL') {
          var lines = [];
          child.childNodes.forEach(function (li) { var w = li.nodeType === 1 ? domToMarkdown(li).replace(/\s*\n\s*/g, ' ').trim() : String(li.textContent || '').trim(); if (w) lines.push((tag === 'OL' ? lines.length + 1 + '. ' : '- ') + w); });
          if (lines.length) out += '\n\n' + lines.join('\n') + '\n\n';
        }
        // Enter in an editable block makes a new <div> or <p>: a line break the owner typed, kept as one.
        else if (tag === 'DIV' || tag === 'P') out += (out ? '\n' : '') + inner;
        else out += inner;
      }
    });
    return out.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // A new site name; Home's heading follows it while it was the same as the old name.
  // A new page heading; a section heading that repeated the old one (and so was not shown) keeps repeating it.
  function retitle(page, title) {
    (page.sections || []).forEach(function (s) { if (sameText(s.title, page.title)) s.title = title; });
    page.title = title;
  }
  function sameText(a, b) { return String(a || '').replace(/\*/g, '').trim().toLowerCase() === String(b || '').replace(/\*/g, '').trim().toLowerCase(); }
  function renameSite(name) {
    var home = (state.draft.pages || []).find(function (p) { return p.slug === 'home'; });
    if (home && String(home.title).trim() === String(state.draft.site_title).trim()) home.title = name;
    state.draft.site_title = name;
  }
  function commitEditable(node) {
    if (pendingEdit === node) pendingEdit = null;
    // Programmatic rerenders and late focusout events must not restore old
    // text over a newly adopted AI result.
    if (state.screen !== 'editor' || node.dataset.renderVersion !== String(state.renderVersion)) return;
    var page = pageBySlug(node.dataset.slug);
    if (!page) return;
    var field=node.dataset.field;
    // Line breaks belong in paragraphs only; a name or heading stays one line.
    var value = field === 'p' ? domToMarkdown(node) : domToMarkdown(node).replace(/\s*\n\s*/g, ' ');
    if (field === 'site-title') {
      if (!value || state.draft.site_title === value) return;
      // A site name is at most 60 characters: the rest is not kept, and the owner is told so.
      if (Array.from(value).length > 60) { value = Array.from(value).slice(0, 60).join('').trim(); toast(T('toast.nameLong', { name: value })); }
      renameSite(value);
    } else if (field === 'site-tagline') {
      // The note shown where there is no line is not a line; emptied, the line is gone.
      if (value === NO_TAGLINE) value = '';
      if (state.draft.tagline === value || !value && !state.draft.tagline) return;
      state.draft.tagline=value;
    } else if (field === 'section-title') {
      var section=(page.sections||[])[Number(node.dataset.index)];
      if(!section||!value||section.title===value)return;
      section.title=value;
    } else if (field === 'nav') {
      var shown = page.nav || page.title;
      if (value === shown) return;
      var clash = rootPages().some(function (p) { return p !== page && String(p.nav || p.title).trim().toLowerCase() === value.toLowerCase(); });
      if (!value || value.length > 70 || clash) {
        errorToast(clash ? T('err.pageNameTaken') : T('err.menuNameLength'));
        node.textContent = shown;
        return;
      }
      // The page's own heading follows the menu name while it was the same as the old one, or still the kit's own heading.
      var followed = String(page.title).trim() === String(shown).trim() || KIT_HEADS[String(page.title).trim()];
      if (followed) retitle(page, value);
      page.nav = value;
    } else if (field === 'title') {
      if (!value || page.title === value) return;
      // Home's heading that is the site's name is where the name is changed (the header shows it only on the other pages).
      if (page.slug === 'home' && sameText(page.title, state.draft.site_title)) { if (Array.from(value).length > 60) { value = Array.from(value).slice(0, 60).join('').trim(); toast(T('toast.nameLong', { name: value })); } renameSite(value); }
      page.title = value;
      if(page.parent)page.nav=value.slice(0,70);
    } else {
      var index = Number(node.dataset.index);
      if (page.paragraphs[index] === value) return;
      page.paragraphs[index] = value;
    }
    state.saved = false;
    $('edit-status').textContent = savedLabel('saving');
    persistDraft().then(function () {
      if (state.saved) $('edit-status').textContent = savedLabel('saved');
      // The heading followed the new menu name: shown at once, as visitors see it.
      if (followed && state.screen === 'editor') renderEditor();
    }).catch(function (err) {
      state.saved = false;
      errorToast(err.message || T('err.save'));
      $('edit-status').textContent = savedLabel('failed');
    });
  }

  // The cursor goes where the finger tapped (else at the end), so typing never glues onto the start of the text.
  // How many characters into a block's words a point is, or -1 when it is not on them.
  function textOffsetAt(block, x, y) {
    if (typeof x !== 'number' || typeof y !== 'number' || !document.createRange) return -1;
    var r = null;
    if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
    else if (document.caretPositionFromPoint) { var pos = document.caretPositionFromPoint(x, y); if (pos) { r = document.createRange(); r.setStart(pos.offsetNode, pos.offset); } }
    if (!r || !block.contains || !block.contains(r.startContainer)) return -1;
    var before = document.createRange(); before.selectNodeContents(block); before.setEnd(r.startContainer, r.startOffset);
    return before.toString().length;
  }
  function placeCaret(node, offset) {
    if (node.classList && (node.classList.contains('s-starter') || node.classList.contains('s-note') || node.classList.contains('s-pick'))) return;
    var sel = window.getSelection && window.getSelection();
    if (!sel || !document.createRange) return;
    var r = document.createRange();
    r.selectNodeContents(node); r.collapse(false);
    if (offset >= 0 && document.createTreeWalker) {
      var walk = document.createTreeWalker(node, 4), left = offset, t;
      while ((t = walk.nextNode())) { if (left <= t.textContent.length) { r.setStart(t, left); r.collapse(true); break; } left -= t.textContent.length; }
    }
    sel.removeAllRanges(); sel.addRange(r);
  }
  function flushEditable() {
    if (state.screen !== 'editor') return;
    var node = document.querySelector('#site-mount [contenteditable="true"]');
    if (node) commitEditable(node);
  }

  // Sections made of rows (the business kit, links, dates, quotes ...). Each kind is described by its columns; one generic sheet edits them, no AI.
  // A column is {i: place in the row, label, type: text|time|date|url|select|long, max, opts, dflt}; {r} in a label is the row's name when the rows are fixed.
  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  // Values stay the engine's and relay's stable English words (DAYS, ENQUIRIES); what the owner reads is translated.
  var BUTTON_KINDS = [['call', 'kit.btnCall'], ['whatsapp', 'WhatsApp'], ['email', 'kit.btnEmail'], ['find', 'kit.btnFind']];
  var ENQUIRIES = ['Ask for a call back', 'Ask for an appointment', 'Work with me', 'Book us', 'Reserve a table', 'Ask about a commission', 'Send an enquiry', 'RSVP', 'Join us', 'Order', 'Ask for a visit'];
  // A weekday by its English name ("Monday"), in the app's language; `lang` for the site's.
  function dayLabel(d, lang) { var i = DAYS.indexOf(d); return i < 0 ? d : I18N.date(Date.UTC(2024, 0, 1 + i), { weekday: 'long', timeZone: 'UTC' }, lang); }
  function enquiryLabel(k) { return T('enq.' + ENQUIRIES.indexOf(k)); }
  var DAY_OPTS = DAYS.map(function (d) { return [d, d, 'day']; }), ENQUIRY_OPTS = ENQUIRIES.map(function (d) { return [d, d, 'enq']; });
  // Same order as ENQUIRIES: the request kinds as the owner reads them.
  var ENQUIRY_WORDS = ['enq.0', 'enq.1', 'enq.2', 'enq.3', 'enq.4', 'enq.5', 'enq.6', 'enq.7', 'enq.8', 'enq.9', 'enq.10'];
  function optLabel(o) { return o[2] === 'day' ? dayLabel(o[0]) : o[2] === 'enq' ? enquiryLabel(o[0]) : T(o[1]); }
  var CLOCK24 = (function () {
    try { return !/h1[12]/.test(new Intl.DateTimeFormat(navigator.language || undefined, { hour: 'numeric' }).resolvedOptions().hourCycle || 'h23'); } catch (e) { return true; }
  })();
  // "9" → "09:00", "930" → "09:30", "17.30" → "17:30"; anything else is kept as typed.
  function clock24(v) {
    var t = String(v || '').trim(), m = /^(\d{1,2})(?:[:.h ]?(\d{2}))?$/.exec(t);
    if (!m && /^\d{3}$/.test(t)) m = [t, t.slice(0, 1), t.slice(1)];
    if (!m || +m[1] > 24 || +(m[2] || 0) > 59) return t;
    return ('0' + m[1]).slice(-2) + ':' + (m[2] || '00');
  }
  function timeCol(i, label) { return { i: i, label: label, type: 'time' }; }
  var STICKER_OPTS = Object.keys(Retro.art).map(function (s) { return [s, 'sticker.' + s]; });
  var PET_OPTS = ['cat', 'dog', 'dragon', 'duck', 'fish', 'dolphin', 'bat', 'butterfly', 'ghost', 'alien', 'wizard'].map(function (s) { return [s, 'sticker.' + s]; });
  var KIT = {
    buttons: { title: 'kit.buttons.title', edit: 'kit.buttons.edit', help: 'kit.buttons.help', max: 8, need: 1,
      cols: [{ i: 0, label: 'kit.buttons.c1', type: 'select', opts: BUTTON_KINDS }, { i: 1, label: 'kit.buttons.c2', max: 120 }, { i: 2, label: 'kit.buttons.c3', max: 30 }] },
    hours: { title: 'kit.hours.title', edit: 'kit.hours.edit', help: 'kit.hours.help', fixed: 7,
      cols: [timeCol(0, 'kit.hours.c11'), timeCol(1, 'kit.hours.c12'), timeCol(2, 'kit.hours.c13'), timeCol(3, 'kit.hours.c14')] },
    prices: { title: 'kit.prices.title', edit: 'kit.prices.edit', help: 'kit.prices.help', max: 60,
      cols: [{ i: 0, label: 'kit.prices.c1', max: 60 }, { i: 2, label: 'kit.prices.c2', max: 24 }, { i: 1, label: 'kit.prices.c3', max: 80 }] },
    callback: { title: 'kit.callback.title', edit: 'kit.callback.edit', help: 'kit.callback.help', fixed: 1, rowless: true,
      cols: [{ i: 0, label: 'kit.callback.c1', type: 'select', opts: ENQUIRY_OPTS }, { i: 1, label: 'kit.callback.c2', type: 'text', max: 40 }, { i: 2, label: 'kit.callback.c3', type: 'text', max: 40 }] },
    links: { title: 'kit.links.title', edit: 'kit.links.edit', help: 'kit.links.help', max: 12, need: 1,
      cols: [{ i: 0, label: 'kit.links.c1', max: 40 }, { i: 1, label: 'kit.links.c2', type: 'url', max: 300 }] },
    numbers: { title: 'kit.numbers.title', edit: 'kit.numbers.edit', help: 'kit.numbers.help', max: 6,
      cols: [{ i: 0, label: 'kit.numbers.c1', max: 12 }, { i: 1, label: 'kit.numbers.c2', max: 40 }] },
    dates: { title: 'kit.dates.title', edit: 'kit.dates.edit', help: 'kit.dates.help', max: 30,
      cols: [{ i: 0, label: 'kit.dates.c1', type: 'date' }, timeCol(1, 'kit.dates.c15'), { i: 2, label: 'kit.dates.c2', max: 80 }, { i: 3, label: 'kit.dates.c3', max: 60 }, { i: 4, label: 'kit.dates.c4', type: 'url', max: 300 }] },
    quotes: { title: 'kit.quotes.title', edit: 'kit.quotes.edit', help: 'kit.quotes.help', max: 12,
      cols: [{ i: 0, label: 'kit.quotes.c1', type: 'long', max: 300 }, { i: 1, label: 'kit.quotes.c2', max: 60 }] },
    questions: { title: 'kit.questions.title', edit: 'kit.questions.edit', help: 'kit.questions.help', max: 20,
      cols: [{ i: 0, label: 'kit.questions.c1', max: 120 }, { i: 1, label: 'kit.questions.c2', type: 'long', max: 600 }] },
    timeline: { title: 'kit.timeline.title', edit: 'kit.timeline.edit', help: 'kit.timeline.help', max: 20,
      cols: [{ i: 0, label: 'kit.timeline.c1', max: 24 }, { i: 1, label: 'kit.timeline.c2', max: 80 }, { i: 2, label: 'kit.timeline.c3', max: 80 }] },
    timetable: { title: 'kit.timetable.title', edit: 'kit.timetable.edit', help: 'kit.timetable.help', max: 40,
      cols: [{ i: 0, label: 'kit.timetable.c1', type: 'select', opts: DAY_OPTS }, timeCol(1, 'kit.timetable.c13'), timeCol(2, 'kit.timetable.c14'), { i: 3, label: 'kit.timetable.c2', max: 60 }] },
    ticker: { title: 'kit.ticker.title', edit: 'kit.ticker.edit', help: 'kit.ticker.help', max: 8, need: 0,
      cols: [{ i: 0, label: 'kit.ticker.c1', max: 120 }] },
    badges: { title: 'kit.badges.title', edit: 'kit.badges.edit', help: 'kit.badges.help', max: 12, need: 0,
      cols: [{ i: 0, label: 'kit.badges.c1', max: 40 }, { i: 1, label: 'kit.badges.c2', type: 'select', opts: STICKER_OPTS }] },
    stickers: { title: 'kit.stickers.title', edit: 'kit.stickers.edit', help: 'kit.stickers.help', max: 12, need: 0,
      cols: [{ i: 0, label: 'kit.stickers.c1', type: 'select', opts: STICKER_OPTS }] },
    pet: { title: 'kit.pet.title', edit: 'kit.pet.edit', help: 'kit.pet.help', max: 1, need: 1,
      cols: [{ i: 0, label: 'kit.pet.c1', max: 40 }, { i: 1, label: 'kit.pet.c2', type: 'select', opts: PET_OPTS }] },
    tune: { title: 'kit.tune.title', edit: 'kit.tune.edit', help: 'kit.tune.help', max: 1, need: 0,
      cols: [{ i: 0, label: 'kit.tune.c1', type: 'select', opts: ['happy', 'dreamy', 'spooky', 'arcade', 'sad', 'boss'].map(function (t) { return [t, 'tune.' + t]; }) }] }
  };
  var rowsEdit = null;
  var FULL_PAGE = 'err.fullPage';
  function blankRow(kind) {
    var row = [];
    KIT[kind].cols.forEach(function (c) { row[c.i] = c.type === 'select' ? c.opts[0][0] : ''; });
    return row;
  }
  // A date as the published page writes it, in the site's language: "Sunday 17 January 2027", "Sonntag, 17. Januar 2027" (kit_rows.rs day_words).
  function longDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); if (!m) return String(iso || '');
    var L = siteLang();
    return I18N.date(Date.UTC(+m[1], +m[2] - 1, +m[3]), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }, L === 'en' ? 'en-GB' : L);
  }
  function kitSummary(section, index, opts) {
    var spec = KIT[section.kind], fun = TOYS[section.kind] && toy(section), box = el('div', fun ? 's-kit s-toy' : 's-kit');
    var rows = section.rows || [];
    if (fun) {
      box.appendChild(fun);
      if (!opts.plain && !state.preview) { var change = el('button'); change.type = 'button'; change.dataset.editRows = String(index); change.textContent = T(spec.edit); box.appendChild(change); }
      return box;
    }
    if (section.kind === 'callback') {
      // The form as visitors see it, drawn small, and a note for the owner that is not on the site.
      var kind = rows[0] && rows[0][0] || ENQUIRIES[0];
      // The form as visitors read it: in the site's language (lib.rs callback form).
      var fields = ['form.name', 'form.contact'].concat(kind === 'Reserve a table' ? ['form.day', 'form.time', 'form.people', 'form.else'] : kind === 'RSVP' ? ['form.message']
        : kind === 'Ask for a visit' ? ['form.preferred', 'form.urgent', 'form.message'] : kind === 'Ask for a call back' || kind === 'Ask for an appointment' ? ['form.preferred', 'form.message'] : kind === 'Join us' ? ['form.message'] : ['form.date', 'form.message']);
      // The owner's date question replaces the usual one (a table keeps its day and time).
      var dateWords = rows[0] && rows[0][2];
      if (dateWords && kind !== 'Reserve a table') { var at = fields.findIndex(function (f) { return f === 'form.preferred' || f === 'form.date'; }); if (at >= 0) fields[at] = dateWords; else fields.splice(2, 0, dateWords); }
      var mock = el('div', 's-form-mock');
      fields.forEach(function (f) { var l = el('span'); l.textContent = f === dateWords ? f : T(f, null, siteLang()); mock.appendChild(l); });
      var send = el('b'); send.textContent = requestLabel(rows[0]) || T('enq.' + ENQUIRIES.indexOf(kind), null, siteLang()); mock.appendChild(send);
      box.appendChild(mock);
      if (!opts.plain) { var note = el('p', 's-note'); note.textContent = T('kit.formNote'); box.appendChild(note); }
    }
    var list = el('ul', section.kind === 'prices' ? 's-prices' : ''), call = !opts.plain && state.pageSlug === 'home' && Stock.heroCall(draftPlan()), empty = section.kind === 'hours' && !Stock.live(section).length;
    if (empty && !opts.plain) { var none = el('p', 's-note'); none.textContent = T('kit.noHours'); box.appendChild(none); }
    if (section.kind !== 'callback' && !empty) rows.forEach(function (r, i) {
      var li = el('li');
      // Rows the kit put there as examples are not on the published page until they are changed.
      var example = section.kind !== 'hours' && Stock.row(section.kind, r) && !(section.kind === 'prices' && !r[1] && !r[2]);
      if (example && opts.plain) return;
      if (example) li.className = 's-example';
      li.textContent = section.kind === 'hours' ? dayLabel(DAYS[i], siteLang()) + ' ' + (r[0] ? r[0] + '–' + r[1] + (r[2] ? ', ' + r[2] + '–' + r[3] : '') : T('site.closed', null, siteLang()))
        : section.kind === 'prices' ? r[0]
        : section.kind === 'links' ? (r[1] ? (playerService(r[1]) ? '\u25b6 ' + (r[0] ? r[0] + ' \u00b7 ' : '') + playerService(r[1]) : linkLabel(r[0], r[1])) : r[0])
        : section.kind === 'buttons' ? (r[2] || r[1])
        : section.kind === 'dates' ? [longDate(r[0]) + (r[1] ? ', ' + r[1] : ''), r[2], r[3]].filter(Boolean).join(' · ').slice(0, 110)
        : r.filter(Boolean).join(' · ').slice(0, 90);
      if (example) li.textContent += ' · ' + T('kit.example');
      else if (call && call.index === index && call.row[0] === r[0] && call.row[1] === r[1]) li.textContent += ' · ' + T('kit.topOfHome');
      // A price is in its own column at the right, as in the published table (item, then price), its note under the item.
      if (section.kind === 'prices' && r[2]) { var pr = el('span', 's-price'); pr.textContent = r[2]; li.appendChild(pr); }
      // A price's note is on its own line under the item, as on the page ("Event · €120", then "per hour").
      if (section.kind === 'prices' && r[1] && (r[0] || r[2])) { var note = el('small'); note.textContent = r[1]; li.appendChild(note); }
      list.appendChild(li);
    });
    if (rows.length && section.kind !== 'callback') box.appendChild(list);
    // A WhatsApp number written the national way ("0664 …") needs its country for the link to work: asked once, kept on the site.
    if (!opts.plain && section.kind === 'buttons' && !(state.plan && state.plan.phone_country) && rows.some(function (r) { return r[0] === 'whatsapp' && !Stock.row('buttons', r) && /^0(?!0)/.test(String(r[1]).trim()); })) {
      var ask = el('label', 's-note s-country'), pick = el('select');
      ask.append(document.createTextNode(T('kit.waCountry') + ' '), pick);
      pick.dataset.phoneCountry = '1';
      // The phone's own region first, then the others in alphabetical order.
      var here = phoneRegion();
      [['', T('kit.choose')]].concat(Object.keys(window.PocketSeed.calling).map(function (c) { return [c, (countryName(c) || c) + ' (+' + window.PocketSeed.calling[c] + ')']; }).sort(function (a, b) { return (b[0] === here) - (a[0] === here) || a[1].localeCompare(b[1], I18N.locale); })).forEach(function (o) { option(pick, o[0], o[1]); });
      box.appendChild(ask);
    }
    if (!opts.plain && !state.preview) {
      var edit = el('button'); edit.type = 'button'; edit.dataset.editRows = String(index);
      edit.textContent = T(spec.edit);
      box.appendChild(edit);
    }
    return box;
  }
  function rowsField(label, input) {
    var wrap = el('label'); var text = el('span');
    text.textContent = label; wrap.append(text, input);
    return wrap;
  }
  function paintRows() {
    var box = $('rows-fields'), edit = rowsEdit, spec = KIT[edit.kind];
    box.textContent = '';
    edit.fields = [];
    edit.rows.forEach(function (r, i) {
      var row = el('div', 'rrow'), f = { cols: [] }, name = spec.fixed === 7 ? dayLabel(DAYS[i]) : '';
      if (name) { var day = el('b'); day.textContent = name; row.appendChild(day); }
      spec.cols.forEach(function (c) {
        var label = T(c.label, { r: name }), n;
        if (c.type === 'select') {
          n = el('select');
          c.opts.forEach(function (o) { var op = el('option'); op.value = o[0]; op.textContent = optLabel(o); n.appendChild(op); });
          n.value = r[c.i] || c.opts[0][0];
        } else {
          n = el(c.type === 'long' ? 'textarea' : 'input'); n.value = r[c.i] || '';
          if (c.type === 'long') n.rows = 3;
          // Where the clock runs to 24 hours, times are typed as 24-hour times: the browser's time box would show AM and PM.
          else if (c.type === 'time' && CLOCK24) { n.type = 'text'; n.inputMode = 'numeric'; n.placeholder = '09:00'; n.maxLength = 5; n.dataset.clock = '24'; }
          // A web address is checked here, not by the browser ("Please enter a URL."): "tiktok.com/@name" and "@name" are fine.
          else if (c.type === 'url') { n.type = 'text'; n.inputMode = 'url'; n.autocapitalize = 'off'; n.dataset.url = String(r[c.i] || ''); n.placeholder = rowsEdit.kind === 'dates' ? 'example.com/tickets' : 'tiktok.com/@yourname'; }
          else if (c.type) n.type = c.type;
          if (c.max) n.maxLength = c.max;
        }
        n.setAttribute('aria-label', spec.fixed ? label : T('rows.rowLabel', { label: label, n: i + 1 }));
        f.cols.push({ c: c, n: n });
        row.appendChild(rowsField(label, n));
      });
      if (!spec.fixed) {
        var drop = el('button', 'btn ghost'); drop.type = 'button'; drop.dataset.rowsRemove = String(i); drop.textContent = T('rows.remove');
        row.appendChild(drop);
      }
      // Opening hours are often the same each day: copy the day above, or Monday to every day.
      if (edit.kind === 'hours') {
        var copy = el('button', 'btn ghost'); copy.type = 'button';
        if (i) { copy.dataset.rowsCopy = String(i); copy.textContent = T('rows.sameAs', { day: dayLabel(DAYS[i - 1]) }); }
        else { copy.dataset.rowsCopyAll = '1'; copy.textContent = T('rows.everyDay'); }
        row.appendChild(copy);
      }
      f.node = row; edit.fields.push(f); box.appendChild(row);
    });
    $('rows-add').hidden = !!spec.fixed || edit.rows.length >= spec.max;
  }
  // What people type for a link: "https://…" as it is, "tiktok.com/@name" with https:// added, and "@name" on the network the row is
  // for (its name, or the example address it replaces).
  var NETWORKS = [[/instagram/i, 'https://www.instagram.com/'], [/tiktok/i, 'https://www.tiktok.com/@'], [/youtube/i, 'https://www.youtube.com/@'], [/threads/i, 'https://www.threads.net/@'],
    [/bluesky|bsky/i, 'https://bsky.app/profile/'], [/facebook/i, 'https://www.facebook.com/'], [/twitter|(^|\W)x\.com|^x$/i, 'https://x.com/'], [/twitch/i, 'https://www.twitch.tv/'], [/soundcloud/i, 'https://soundcloud.com/'], [/pinterest/i, 'https://www.pinterest.com/']];
  // The words on a link with no name of its own, as on the page (kit_rows.rs link_label): "Instagram · @ayo.draws".
  var PLATFORM_NAMES = { 'instagram.com': 'Instagram', 'tiktok.com': 'TikTok', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'x.com': 'X', 'twitter.com': 'X', 'facebook.com': 'Facebook', 'linkedin.com': 'LinkedIn', 'spotify.com': 'Spotify', 'soundcloud.com': 'SoundCloud', 'bandcamp.com': 'Bandcamp', 'podcasts.apple.com': 'Apple Podcasts', 'substack.com': 'Substack', 'github.com': 'GitHub', 'twitch.tv': 'Twitch' };
  var HANDLE_HOSTS = ['instagram.com', 'tiktok.com', 'youtube.com', 'x.com', 'twitter.com', 'twitch.tv', 'github.com', 'threads.net', 'pinterest.com'];
  // Music and video links are players on the page that start when a visitor taps them (kit_rows.rs player).
  function playerService(url) {
    var host = String(url).replace(/^https:\/\//i, '').split(/[\/?#:]/)[0].toLowerCase().replace(/^www\./, '');
    var path = String(url).replace(/^https:\/\/[^\/]+\/?/i, '');
    return /(^|\.)youtube\.com$/.test(host) ? (/^(watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)/.test(path) ? 'YouTube' : '') : host === 'youtu.be' ? (path ? 'YouTube' : '') : /(^|\.)vimeo\.com$/.test(host) ? (/(^|\/)\d+/.test(path) ? 'Vimeo' : '') : /(^|\.)soundcloud\.com$/.test(host) ? (/^[^\/]+\/[^\/?#]+/.test(path) ? 'SoundCloud' : '') : host === 'open.spotify.com' ? (/^(track|album|playlist|episode|show)\/[\w-]+/.test(path) ? 'Spotify' : '') : /(^|\.)bandcamp\.com$/.test(host) ? (/^(album|track)\//.test(path) ? 'Bandcamp' : '') : '';
  }
  function linkLabel(name, url) {
    if (name) return name;
    var host = String(url).replace(/^https:\/\//i, '').split(/[\/?#:]/)[0].toLowerCase().replace(/^www\./, '');
    var known = Object.keys(PLATFORM_NAMES).find(function (d) { return host === d || host.slice(-d.length - 1) === '.' + d; });
    if (!known) return host;
    var first = (String(url).replace(/^https:\/\/[^\/]+\/?/i, '').split(/[\/?#]/)[0] || '').replace(/^@/, '');
    var handle = HANDLE_HOSTS.indexOf(host) >= 0 && /^[\w.-]{1,40}$/.test(first) && ['p', 'reel', 'reels', 'watch', 'channel', 'user', 'c', 'explore', 'video', 'shorts', 'playlist', 'results', 'hashtag', 'i', 'videos'].indexOf(first) < 0;
    return PLATFORM_NAMES[known] + (handle ? ' · @' + first : '');
  }
  function webAddress(value, name, was) {
    var v = String(value || '').trim();
    if (!v || /^https?:\/\//i.test(v)) return v;
    var handle = /^@?([\w.]{1,40})$/.exec(v);
    if (handle && (v.charAt(0) === '@' || !/\./.test(v))) {
      var net = NETWORKS.find(function (n) { return n[0].test(name || '') || n[0].test(was || ''); });
      if (net) return net[1] + handle[1];
    }
    return /^[^\s\/]+\.[a-z]{2,}(?:[\/?#]\S*)?$/i.test(v) ? 'https://' + v : v;
  }
  function rowsRead() {
    return rowsEdit.fields.map(function (f) {
      var out = [];
      f.cols.forEach(function (x) { out[x.c.i] = x.n.dataset && x.n.dataset.clock ? clock24(x.n.value) : String(x.n.value || '').trim(); });
      f.cols.forEach(function (x) { if (x.c.type === 'url') out[x.c.i] = webAddress(out[x.c.i], out[0], x.n.dataset.url); });
      return out;
    });
  }
  function openRows(slug, index) {
    var page = pageBySlug(slug), section = page && (page.sections || [])[index], spec = section && KIT[section.kind];
    if (!spec) return;
    var rows = (section.rows || []).map(function (r) { return r.slice(); });
    if (!spec.fixed && !rows.length || spec.rowless && !rows.length) rows.push(blankRow(section.kind));
    rowsEdit = { slug: slug, index: index, kind: section.kind, rows: rows, fields: [], fresh: !(section.rows || []).length };
    $('rows-title').textContent = T(spec.title);
    $('rows-help').textContent = T(spec.help);
    $('rows-error').hidden = true;
    paintRows();
    $('rows-sheet').hidden = false;
  }
  function saveRows() {
    var edit = rowsEdit; if (!edit) return;
    var spec = KIT[edit.kind], rows = rowsRead();
    // Rows nobody filled in are not sent; a select alone is not a filled in row.
    if (!spec.fixed) rows = rows.filter(function (r) { return spec.need !== undefined ? r[spec.need] : spec.cols.some(function (c) { return c.type !== 'select' && r[c.i]; }); });
    // A date field left half filled reads as empty: say which row and what is missing, before anything is sent.
    // A link list: words that are no web address ("discord: ayo#1234") are kept as a line of text; a web address that
    // cannot work is marked on its own row, and the other rows stay as typed.
    if (edit.kind === 'links') {
      var wrong = -1;
      rows = rows.map(function (r, n) {
        var v = String(r[1] || '');
        if (!v || /^https:\/\/[^\s"<>]+\.[^\s"<>]+$/i.test(v)) return r;
        if (!/^https?:\/\/|^[^\s\/]+\.[a-z]{2,}(?:[\/?#]|$)/i.test(v)) return [(r[0] && r[0].toLowerCase().indexOf(v.toLowerCase()) >= 0 ? r[0] : [r[0], v].filter(Boolean).join(': ')).slice(0, 60), ''];
        if (wrong < 0) wrong = n;
        return r;
      });
      edit.fields.forEach(function (f, n) { f.cols.forEach(function (x) { if (x.c.type === 'url') x.n.classList[n === wrong ? 'add' : 'remove']('bad'); }); });
      if (wrong >= 0) { $('rows-error').textContent = T('rows.badLink', { n: wrong + 1 }); $('rows-error').hidden = false; return; }
    }
    if (edit.kind === 'dates') {
      var bad = edit.fields.findIndex(function (f) { var d = f.cols[0].n, filled = f.cols.some(function (x) { return x.c.i && String(x.n.value || '').trim(); }); return d.validity && d.validity.badInput || filled && !String(d.value || '').trim(); });
      if (bad >= 0) { $('rows-error').textContent = T('rows.badDate', { n: bad + 1 }); $('rows-error').hidden = false; return; }
    }
    saveQueue.then(function () { return native('structure', { action: 'set-rows', slug: edit.slug, index: edit.index, rows: rows }); }).then(function (res) {
      if (!res || res.error) { $('rows-error').textContent = (res && res.error) || T('err.save'); $('rows-error').hidden = false; return; }
      if (res.plan) adopt(res.plan);
      $('rows-sheet').hidden = true; rowsEdit = null;
      renderEditor();
    }).catch(function (e) { $('rows-error').textContent = e.message || T('err.save'); $('rows-error').hidden = false; });
  }
  function addKit(kind) {
    var page = state.insertAt && pageBySlug(state.insertAt.slug) || currentPage();
    if (!page || !KIT[kind]) return;
    // A link list from "Add to your site" goes on Home, where visitors look for it; a + between sections puts it there.
    var home = pageBySlug('home'), toHome = kind === 'links' && (!state.insertAt || state.insertAt.general) && home && page.slug !== 'home' && contentSectionCount(home) < 5;
    if (toHome) { page = home; state.insertAt = null; state.pageSlug = 'home'; }
    // One toy of each sort to a page: tapping it again changes the one that is there.
    if (TOYS[kind]) { var there = (page.sections || []).findIndex(function (x) { return x.kind === kind; }); if (there >= 0) { closeSheet(); openRows(page.slug, there); return; } }
    else if (contentSectionCount(page) >= 5) { errorToast(T(FULL_PAGE)); return; }
    // One request form to a page: a second one would ask visitors the same thing twice (the first can be changed to another kind).
    if (kind === 'callback' && (page.sections || []).some(function (x) { return x.kind === 'callback'; })) { errorToast(T('err.oneForm')); return; }
    var index = state.insertAt ? Math.max(0, state.insertAt.index - 1) : page.paragraphs.length - 1;
    saveQueue.then(function () { return native('structure', { action: 'add-section', slug: page.slug, insert_at: index, kind: kind }); }).then(function (res) {
      if (!res || res.error) return;
      if (res.plan) adopt(res.plan);
      closeSheet();
      renderEditor();
      if (toHome) toast(T('rows.linksHome'));
      if (kind !== 'callback') openRows(page.slug, index);
    }).catch(function (e) { errorToast(e.message || T('err.addSection')); });
  }

  function openSheet(label, sectionOnly) {
    flushTyping();
    flushEditable();
    clearRewrite();
    state.addKind = 'section';
    var page = currentPage();
    if (!page) return;
    if (!sectionOnly) state.insertAt = { slug: page.slug, index: page.paragraphs.length, general: true };
    $('sheet-title').textContent = sectionOnly ? T('sheet.addSection') : T('h.sheet-title');
    $('sheet-where').textContent = label || T('sheet.addTo', { page: page.title });
    $('add-page-tile').hidden = !!sectionOnly;
    $('content-add-tile').hidden = !!sectionOnly;
    $('guestbook-add-tile').hidden = !!sectionOnly || hasGuestbook();
    $('blog-template').hidden = !!sectionOnly;
    $('sheet-input').value = '';
    $('sheet-input').placeholder = T('sheet.writeText');
    $('sheet-note').hidden = true;
    $('scrim').hidden = false;
    $('sheet').hidden = false;
    $('sheet-dock').hidden = false;
    $('editor-dock').hidden = true;
  }
  function closeSheet(silent) {
    if ($('sheet').hidden && silent) return;
    $('scrim').hidden = true;
    $('sheet').hidden = true;
    $('sheet-dock').hidden = true;
    $('editor-dock').hidden = false;
    state.insertAt = null;
  }
  function sheetMessage(text) {
    var note = $('sheet-note');
    note.hidden = false;
    note.textContent = text;
  }

  // The page's gallery, if it has one: "Add photos" adds to it instead of making another.
  function pageGallery(page) {
    var saved = page && state.plan && (state.plan.pages || []).find(function (p) { return p.slug === page.slug; });
    var sections = saved && saved.sections || [];
    for (var i = 0; i < sections.length; i++) if (sections[i].kind === 'gallery' || (sections[i].images || []).length > 1) return { index: i, count: Math.max((sections[i].images || []).length, sections[i].image ? 1 : 0) };
    // A kit's empty photo place ("Add your pictures here with this section's photo button") is the gallery to fill.
    for (var j = 0; j < sections.length; j++) if (!sections[j].image && !(sections[j].images || []).length && isInstruction(sections[j].text) && /photo button/.test(sections[j].text)) return { index: j, count: 0 };
    return null;
  }
  async function addMedia(kind) {
    var page = state.insertAt ? pageBySlug(state.insertAt.slug) : currentPage();
    if (!page) { errorToast(T('err.pageGone')); return; }
    var gallery = kind === 'gallery' && !state.insertAt && pageGallery(page);
    // "Add photos" from a page without photos fills the kit's photo page (Photos, Gallery, Portfolio) while that is still empty.
    if (kind === 'gallery' && !state.insertAt && !gallery) rootPages().some(function (p) { var g = pageGallery(p); if (g && !g.count) { page = p; gallery = g; state.pageSlug = p.slug; } return !!gallery; });
    if (gallery) {
      if (gallery.count >= 12) { errorToast(T('err.galleryFull')); return; }
      flushEditable(); closeSheet(); state.selected = null;
      await saveQueue;
      var added = await native('addMedia', { kind: 'gallery', field: page.slug + ':section:' + gallery.index + ':images' });
      if (added && added.message) toast(added.message);
      return;
    }
    var slot = state.insertAt ? state.insertAt.index - 1 : page.paragraphs.length - 1;
    if (contentSectionCount(page) >= 5) { errorToast(T(FULL_PAGE)); return; }
    var target = { kind: kind, slug: page.slug, insertAt: Math.max(0, Math.min(slot, page.paragraphs.length - 1)), multiple: kind === 'gallery' };
    flushEditable();
    closeSheet();
    state.selected = null;
    try {
      await saveQueue;
      var res = await native('addMedia', target);
      if (res.error) return;
      if (res.message) toast(res.message);
    } catch (e) { errorToast(e.message || T('err.picker')); }
  }

  async function quietSave() {
    try {
      await persistDraft();
      state.saved = true;
      renderEditor();
    } catch (err) {
      errorToast(err.message || T('err.save'));
    }
  }

  function paintRewrite() {
    var active = !!state.rewriteField;
    // Change the layout BEFORE trying to focus the composer; while a text
    // block has focus the keyboard mode otherwise sets the dock to display:none.
    document.documentElement.classList.toggle('rewriting', active);
    $('rewrite-context').hidden = !active;
    $('editor-input').placeholder = active ? T('edit.rewriteHow') : T('edit.askChanges');
    $('update-label').textContent = active ? T('sel.rewrite') : T('h.update-label');
  }
  function clearRewrite() {
    state.rewriteField = '';
    $('rewrite-text').textContent = '';
    paintRewrite();
  }
  function startRewrite() {
    var node = document.querySelector('#site-mount [contenteditable="true"]');
    var selection = state.selected;
    var text = node ? domToMarkdown(node) : '';
    if (!text || !selection) { errorToast(T('err.selectRewrite')); return; }
    flushEditable();
    state.rewriteField = selection.field==='site-title'?'site:title':selection.field==='site-tagline'?'site:tagline':selection.slug+(selection.field==='section-title'?':section:'+selection.index+':title':selection.field === 'title' ? ':heading' : selection.field === 'nav' ? ':title' : Number(selection.index) === 0 ? ':intro' : ':section:' + (Number(selection.index) - 1) + ':text');
    $('rewrite-text').textContent = text;
    $('editor-input').value = '';
    paintRewrite();
    document.documentElement.classList.remove('editing-text');
    if (node && node.blur) node.blur();
    $('editor-input').focus({ preventScroll: true });
    applyKeyboard();
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    // A note from an earlier step goes with the next tap elsewhere (not one tapped right after it came).
    if (!$('toast').hidden && !target.closest('#toast') && Date.now() - toastAt > 1500) $('toast').hidden = true;
    if (!$('menu-pop').hidden && !target.closest('#menu-pop') && !target.closest('#menu-btn')) { $('menu-pop').hidden = true; $('menu-btn').setAttribute('aria-expanded', 'false'); }
    if (target.closest('#error-dismiss')) { dismissErrors(); return; }
    var bannerTap = target.closest('#banner');
    if (bannerTap) { bannerTap.hidden = true; openItem(bannerTap.dataset.open); return; }
    // Loop: a friend on the site, items put aside, a request answered, the week read, the backup.
    var friendPut = target.closest('[data-friend-put]');
    if (friendPut) { addFriend(friendPut.dataset.friendId, friendPut.dataset.friendPut, friendPut.dataset.friendName); return; }
    var broughtDone = target.closest('[data-brought-done]');
    if (broughtDone) { setMark('brought:' + broughtDone.dataset.broughtDone); renderDash(); return; }
    var postSeen = target.closest('[data-post-seen]');
    if (postSeen) {
      setMark('post:' + postSeen.dataset.postSeen);
      // Its notification goes once no new post is left unopened.
      if (!freshPosts().length) native('noticesSeen', { kinds: ['post'] });
      if (state.screen === 'home') renderDash(); if (state.screen === 'following') renderFollowing(); if (!postSeen.dataset.followOpen) return;
    }
    // Back online brings back the copy visitors last saw; edits made since stay to publish.
    if (target.closest('#state-do')) { if (state.down && !state.newSite) { show('publish'); doPublish({ restore: true }); } else show('publish'); return; }
    if (target.closest('#live-publish-changes')) { show('publish'); doPublish(); return; }
    if (target.closest('#holiday-go')) {
      var line = Array.from($('holiday-line').value.trim()).slice(0, 160).join('');
      // The note first (the offline page shows it), then the existing take-down.
      native('awaySet', { line: line, open: false, hours: '' }).then(function (res) { if (!res.error) { state.away = res.away || { line: line }; fillAway(); } takeDown(); });
      return;
    }
    var answeredReq = target.closest('[data-reply]');
    // The link opens the phone's app for it, with the quick answer in it; the mark is drawn a moment later, so the tap is not lost under a new list.
    if (answeredReq) { withAnswer(answeredReq); setMark('reply:' + answeredReq.dataset.reply); setTimeout(function () { if (state.screen === 'home') renderDash(); }, 600); return; }
    var quick = target.closest('[data-answer]');
    if (quick) {
      state.answers = state.answers || {};
      state.answers[quick.dataset.answerFor] = quick.dataset.answer;
      renderDash();
      var box = $('news-list').querySelector && $('news-list').querySelector('[data-answer-box="' + quick.dataset.answerFor + '"]');
      // The place for the owner's own words ("…") is selected, so typing fills it in; otherwise the cursor goes to the end.
      if (box) { box.focus(); var gap = box.value.indexOf('\u2026'); if (box.setSelectionRange) box.setSelectionRange(gap < 0 ? box.value.length : gap, gap < 0 ? box.value.length : gap + 1); }
      return;
    }
    var weekDone = target.closest('#week-done');
    if (weekDone) { setMark('week:' + weekDone.dataset.weekDone); state.weekOpen = false; native('noticesSeen', { kinds: ['week'] }); renderDash(); return; }
    var weekScroll = target.closest('[data-week-scroll]');
    if (weekScroll) { var to = $(weekScroll.dataset.weekScroll); if (to) { to.hidden = false; if (to.tagName === 'DETAILS') to.open = true; if (to.scrollIntoView) to.scrollIntoView({ block: 'start' }); } return; }
    var likersTap = target.closest('[data-likers]');
    if (likersTap) { openLikers = openLikers === likersTap.dataset.likers ? '' : likersTap.dataset.likers; if (state.screen === 'home') renderDash(); if (!$('post-sheet').hidden) openPost(); return; }
    if (target.closest('#follow-near')) { native('open', { url: target.closest('#follow-near').dataset.near }); return; }
    var restoreReq = target.closest('[data-req-restore]');
    if (restoreReq) {
      // Not done after all: back with the waiting requests, its answer mark kept.
      var r = (state.handled || []).filter(function (x) { return x.id === restoreReq.dataset.reqRestore; })[0];
      if (!r) return;
      native('callbackRestore', { name: r.name, contact: r.contact, message: r.text, kind: r.kind_of || '', at: r.at }).then(function (res) {
        if (!res || !Array.isArray(res.callbacks)) return;
        state.handled = (state.handled || []).filter(function (x) { return x.id !== r.id; });
        if (res.id) { state.marks = state.marks || {}; if (state.marks['reply:' + r.id]) state.marks['reply:' + res.id] = state.marks['reply:' + r.id]; if ((state.answered || {})[r.id]) state.answered[res.id] = state.answered[r.id]; }
        state.callbacks = res.callbacks; saveLocal();
        if (state.screen === 'home') renderHome();
        toast(T('req.restored'));
      });
      return;
    }
    if (target.closest('#backup-open')) { showIdentity(); return; }
    if (target.closest('#requests-copy')) { copyText(allRequests().map(function (r) { return requestLine(r) + ' \u00b7 ' + dated(r.message).replace(/\n/g, ' '); }).join('\n'), T('toast.copiedRequests', { n: allRequests().length })); return; }
    var leftoverTap = target.closest('[data-leftover]');
    if (leftoverTap) { openLeftover(JSON.parse(leftoverTap.dataset.leftover)); return; }
    if (target.closest('#drop-examples')) { dropExamples(); return; }
    var startKitTile = target.closest('[data-start-kit]');
    if (startKitTile) { startKit(startKitTile.dataset.startKit); return; }
    if (target.closest('#all-kits')) { runBuild($('home-input').value.trim()); return; }
    if (target.closest('#take-down')) { takeDown(); return; }
    if (target.closest('#edit-name')) { openRename(); return; }
    var tip = target.closest('[data-dismiss-tip]');
    if (tip) { setMark('tip:' + tip.dataset.dismissTip); renderEditor(); return; }
    var postOut = target.closest('[data-post-remove]');
    if (postOut) { var gone = postOut.dataset.postRemove; postImages = postImages.filter(function (x) { return x !== gone; }); native('dropPost', { images: [gone] }); syncPost(); return; }
    if (target.closest('[data-open-rename]')) { openRename(); return; }
    if (target.closest('#rename-cancel')) { $('rename-sheet').hidden = true; return; }
    if (target.closest('#caption-cancel')) { $('caption-sheet').hidden = true; return; }
    if (target.closest('#look-close')) { $('look-sheet').hidden = true; return; }
    var lookWorld = target.closest('[data-look-world]');
    if (lookWorld) { if (!lookWorld.classList.contains('on')) dress({ world: lookWorld.dataset.lookWorld, seed: 0 }); return; }
    if (target.closest('#look-again') && state.plan) { state.lookSeed = (state.lookSeed || 0) + 1; dress({ world: state.plan.design.styles['page.world'], seed: state.lookSeed }); return; }
    var lookTheme = target.closest('[data-look-theme]');
    if (lookTheme) { setLook({ theme: lookTheme.dataset.lookTheme }); return; }
    var lookLayout = target.closest('[data-look-layout]');
    if (lookLayout) { setLook({ layout: lookLayout.dataset.lookLayout }); return; }
    var photoTool = target.closest('[data-photo]');
    if (photoTool) { if (!photoTool.disabled) movePhoto(photoTool.dataset.photo, Number(photoTool.dataset.index), Number(photoTool.dataset.n)); return; }
    var coverTool = target.closest('[data-cover]');
    if (coverTool && coverTool.dataset.cover === 'describe') { captionFor = state.plan && state.plan.cover || ''; if (!captionFor) return; $('caption-input').value = (state.plan.alt || {})[captionFor] || ''; $('caption-sheet').hidden = false; $('caption-input').focus(); return; }
    if (coverTool) { setCover(coverTool.dataset.cover); return; }
    var secTool = target.closest('[data-sec]');
    if (secTool) { if (!secTool.disabled) sectionTool(secTool.dataset.sec, Number(secTool.dataset.index)); return; }
    if (target.closest('#page-left')) { pageTool('page-up'); return; }
    if (target.closest('#page-right')) { pageTool('page-down'); return; }
    if (target.closest('#page-remove') || target.closest('[data-page-remove]')) { pageTool('delete-page'); return; }
    var recovery = target.closest('[data-recovery]');
    // The words shown or a file saved: the phone notes it, and "backed up" shows from the next status on.
    if (recovery) { if (recovery.closest('#backup-offer')) $('backup-offer').hidden = true; native('recovery', { action: recovery.dataset.recovery }); setTimeout(refreshHost, 1500); return; }
    if (target.closest('#backup-later')) { $('backup-offer').hidden = true; return; }
    if (target.closest('#error-copy')) { copyText(state.errors.join('\n\n'), T('toast.errorCopied')); return; }
    if (target.closest('#rewrite-cancel')) { clearRewrite(); $('editor-input').value = ''; return; }
    if (target.closest('#content-close')) { if (state.interview && state.interview.type === 'site') closeSiteInterview(); else { rememberInterview(); hideInterview(); } return; }
    var kitTile = target.closest('[data-kit]');
    if (kitTile) { chooseKit(kitTile.dataset.kit); return; }
    if (target.closest('#content-back')) { if(state.interview&&state.interview.type==='site'){siteBack();return;}
      if(state.interview&&!state.interviewWaiting&&state.interview.step>0){state.interview.step--;state.interview.pending=state.interview.answers[state.interview.step]||'';paintInterview();}return; }
    if (target.closest('#content-skip')) { advanceInterview('');return; }
    if (target.closest('#content-ai')) { finishInterview();return; }
    if (target.closest('#content-settings')) { $('content-options').hidden=!$('content-options').hidden;return; }
    var addEntry=target.closest('[data-content-add]');
    if(addEntry){
      var container=pageBySlug(addEntry.dataset.contentAdd);
      if(!container)return;
      var type=Content.types.find(function(t){return t.collection.toLowerCase()===String(container.nav||container.title).toLowerCase();})||Content.types[0];
      startInterview({type:type,seed:''},container.slug);return;
    }
    var collectionPage=target.closest('[data-collection-page]');
    if(collectionPage){if(!collectionPage.disabled){state.collectionPages[state.pageSlug]=Number(collectionPage.dataset.collectionPage);renderEditor();}return;}
    var removeEntry=target.closest('[data-remove-content]');
    if(removeEntry){
      var child=pageBySlug(removeEntry.dataset.removeContent);
      if(!child||!child.parent||!window.confirm('Delete “'+child.title+'”?'))return;
      flushEditable();
      saveQueue.then(function(){return native('structure',{action:'delete-page',slug:child.slug});}).then(function(res){
        if(!res.error&&res.plan){adopt(res.plan);state.pageSlug=child.parent;state.selected=null;renderEditor();}
      }).catch(function(e){errorToast(e.message||T('err.deleteEntry'));});return;
    }
    var command = target.closest('[data-cmd]');
    if (command) { event.preventDefault(); applyCommand(command.dataset.cmd); return; }
    if (target.closest('#undo-btn') || target.closest('#editor-undo')) {
      $('menu-pop').hidden = true;
      travelHistory('undo');
      return;
    }
    if (target.closest('#redo-btn') || target.closest('#editor-redo')) {
      $('menu-pop').hidden = true;
      travelHistory('redo');
      return;
    }
    // The rules, what is kept and who runs it: the PocketWeb page, opened in the browser.
    var terms = target.closest('[data-terms]');
    if (terms) { $('menu-pop').hidden = true; native('open', { url: 'https://' + homeHost() + '/terms' + (I18N.choice ? '?lang=' + I18N.lang : '') + terms.dataset.terms }); return; }
    if (target.closest('#settings-btn')) {
      $('menu-pop').hidden = true;
      $('helper-sheet').hidden = false;
      return;
    }
    if (target.closest('#host-btn')) { $('menu-pop').hidden = true; openHost(); return; }
    if (target.closest('#host-cancel')) { $('host-sheet').hidden = true; return; }
    if (target.closest('#host-go')) { moveHost(); return; }
    if (target.closest('#domain-drop')) { setDomain(''); return; }
    if (target.closest('#domain-records .rec')) { copyText(target.closest('.rec').dataset.copy); return; }
    if (target.closest('#lang-btn')) {
      $('menu-pop').hidden = true;
      Array.prototype.forEach.call(document.querySelectorAll('[data-lang-choice]'), function (b) { b.setAttribute('aria-checked', b.dataset.langChoice === I18N.choice ? 'true' : 'false'); });
      $('lang-sheet').hidden = false;
      return;
    }
    if (target.closest('#lang-cancel')) { $('lang-sheet').hidden = true; return; }
    var langChoice = target.closest('[data-lang-choice]');
    if (langChoice) { setLanguage(langChoice.dataset.langChoice); return; }
    if (target.closest('#helper-open')) { $('helper-sheet').hidden = true; native('settings', {}); return; }
    if (target.closest('#helper-cancel')) { $('helper-sheet').hidden = true; return; }
    var back = target.closest('[data-bring-back]');
    if (back) { $('menu-pop').hidden = true; bringBack(back.dataset.bringBack); return; }
    if (target.closest('#start-new')) {
      $('menu-pop').hidden = true;
      startNew(null);
      return;
    }
    if (target.closest('#menu-btn')) {
      var pop = $('menu-pop');
      pop.hidden = !pop.hidden;
      // Undo and Redo belong to editing; on the other screens they would change the site out of sight.
      $('undo-btn').hidden = $('redo-btn').hidden = state.screen !== 'editor';
      $('menu-btn').setAttribute('aria-expanded', pop.hidden ? 'false' : 'true');
      return;
    }
    if (target.closest('#new-site')) { runBuild(state.draft ? '' : $('home-input').value.trim()); return; }
    if (target.closest('#dash-edit')) { show('editor'); return; }
    if (target.closest('#dash-qr')) { var pa = posterAddresses(); $('poster').hidden = false; drawPoster(pa.web ? 'web' : 'wifi'); return; }
    if (target.closest('#poster-web')) { drawPoster('web'); return; }
    if (target.closest('#poster-wifi')) { drawPoster('wifi'); return; }
    if (target.closest('#poster-close')) { $('poster').hidden = true; return; }
    if (target.closest('#poster-share')) { native('shareImage', { png: $('poster-canvas').toDataURL('image/png').split(',')[1], text: posterAddresses()[posterShown] }); return; }
    if (target.closest('#brought-share')) { native('share', { text: target.dataset.link }); return; }
    if (target.closest('#brought-send')) {
      // A long link, or a short name with or without the rest of its address.
      var by = /[0-9a-f]{64}/.exec($('brought-by').value.toLowerCase()) || /^(?:https?:\/\/)?([a-z0-9-]{1,40})\/?$/.exec($('brought-by').value.trim().toLowerCase().replace('.' + homeHost(), ''));
      if (!by) { errorToast(T('err.broughtBy')); return; }
      by = [by[1] || by[0]];
      sendBrought(by[0]);
      return;
    }
    if (target.closest('#dash-share')) { native('share', { text: target.dataset.link }); return; }
    if (target.closest('#dash-post')) { openPost(); return; }
    if (target.closest('#dash-follow')) { openFollowing(); return; }
    if (target.closest('#following-back')) { show('home'); return; }
    if (target.closest('#following-refresh')) { refreshFollowing(true); return; }
    var followThis = target.closest('[data-follow-site]');
    if (followThis) { openFollow(followThis.dataset.followSite); return; }
    var next = target.closest('#next-do');
    if (next) {
      var act = next.dataset.next;
      if (act === 'post') openPost();
      else if (act === 'look') openFeedPost(next.dataset.arg);
      else if (act === 'sharepost') native('share', { text: next.dataset.arg });
      else if (act === 'list') { $('list-more').hidden = false; $('list-more').open = true; if ($('list-more').scrollIntoView) $('list-more').scrollIntoView({ block: 'start' }); }
      else if (act === 'backup') showIdentity();
      else if (act === 'guestbook') guestbook('guestbookSet', { on: true }, T('guest.turnedOn'));
      else if (act === 'follow') openFollowing();
      else if (act === 'share') native('share', { text: $('dash-share').dataset.link });
      else if (act === 'edit') show('editor');
      return;
    }
    if (target.closest('#follow-empty-add')) { $('follow-address').focus(); return; }
    if (target.closest('#follow-cancel')) { if (!followBusy) $('follow-sheet').hidden = true; return; }
    if (target.closest('#follow-send')) { addFollow(followSiteId || followAddress, canTell()); return; }
    if (target.closest('#follow-quiet')) { addFollow(followSiteId || followAddress, false); return; }
    var openFeed = target.closest('[data-post-open]');
    if (openFeed) { openFeedPost(openFeed.dataset.postOpen); return; }
    var likeIt = target.closest('[data-post-like]');
    if (likeIt) { likePost(likeIt.dataset.postLike, likeIt.dataset.likeSite); return; }
    if (target.closest('#fpost-close')) { $('fpost-sheet').hidden = true; return; }
    if (target.closest('#fpost-site')) { $('fpost-sheet').hidden = true; openLink(target.closest('#fpost-site').dataset.followOpen); return; }
    var openPostLink = target.closest('[data-follow-open]');
    if (openPostLink) { openLink(openPostLink.dataset.followOpen); return; }
    var knockFollowed = target.closest('[data-follow-knock]');
    if (knockFollowed) { openKnock(knockFollowed.dataset.followKnock); return; }
    var signFollowed = target.closest('[data-follow-sign]');
    if (signFollowed) { openSign(signFollowed.dataset.followSign, signFollowed.dataset.signNote); return; }
    var unfollow = target.closest('[data-follow-remove]');
    if (unfollow) {
      var gone = ((state.following && state.following.sites) || []).filter(function (x) { return x.id === unfollow.dataset.followRemove; })[0];
      if (!window.confirm(T('follow.stop', { site: gone ? siteTitle(gone.title) : T('follow.thisSite') }))) return;
      var dropId = unfollow.dataset.followRemove;
      native('followingRemove', { id: dropId }).then(takeFollowing);
      // A site that was told it is you is told you stopped, so your name goes from their list.
      if ((state.marks || {})['told:' + dropId]) native('knockSign', { site: dropId, kind: 'unfollow' }).then(function (res) { if (!res.error) { delete state.marks['told:' + dropId]; saveLocal(); } });
      return;
    }
    if (target.closest('#guest-toggle')) { var on = !hasGuestbook(); guestbook('guestbookSet', { on: on }, on ? T('guest.turnedOn') : T('guest.turnedOff')); return; }
    if (target.closest('#knock-cancel')) { if (!knockBusy) $('knock-sheet').hidden = true; return; }
    if (target.closest('#knock-send')) {
      if (knockBusy) return;
      knockBusy = true;
      var site = knockSite, who = knockerName(site) || nameOf(site, '', T('like.they'));
      native('knockSign', { site: site }).then(function (res) {
        knockBusy = false;
        $('knock-sheet').hidden = true;
        if (res.error) { if (/already knocked/.test(res.error)) { setMark('knock:' + site); toast(T('knock.already', { name: who })); } else errorToast(res.error); }
        else { setMark('knock:' + site); toast(T('knock.sent', { name: who })); }
        if (state.screen === 'home') renderDash();
        if (state.screen === 'following') renderFollowing();
      });
      return;
    }
    var dismissKnock = target.closest('[data-knock-dismiss]');
    if (dismissKnock) {
      if (dismissKnock.dataset.friendSeen) setMark('brought:' + dismissKnock.dataset.friendSeen);
      native('knockDismiss', { id: dismissKnock.dataset.knockDismiss }).then(function (res) {
        if (Array.isArray(res.knocks)) state.knocks = res.knocks;
        if (state.screen === 'home') renderHome();
      });
      return;
    }
    var suggest = target.closest('[data-away-suggest]');
    // The note is for the site's visitors: the suggestion goes in in the site's language.
    if (suggest) { $('away-line').value = suggest.dataset.t ? T(suggest.dataset.t, null, siteLang()) : suggest.dataset.awaySuggest; awayDirty = true; awayCount(); return; }
    if (target.closest('#away-open')) { $('away-hours').hidden = !$('away-open').checked; awayDirty = true; return; }
    if (target.closest('#away-save')) { var open = !!$('away-open').checked; saveAway({ line: Array.from($('away-line').value.trim()).slice(0, 160).join(''), open: open, hours: open ? $('away-hours').value.trim().slice(0, 40) : '' }); return; }
    if (target.closest('#list-save')) {
      var cc = $('list-country').value.trim().toUpperCase(), tw = $('list-town').value.trim(), ln = $('list-line').value.trim();
      if (!/^[A-Z]{2}$/.test(cc)) { errorToast(T('list.badCountry')); return; }
      if (tw.split(',').length > 3 || tw.split(',').some(function (x) { var n = Array.from(x.trim()).length; return n < 2 || n > 40; })) { errorToast(T('list.badTown')); return; }
      if (!ln || ln.length > 80) { errorToast(T('list.badLine')); return; }
      saveListing({ category: $('list-cat').value, country: cc, town: tw, line: ln }, T('list.listed'));
      return;
    }
    if (target.closest('#list-remove')) { saveListing({ category: '', country: '', town: '', line: '' }, T('list.removed')); return; }
    if (target.closest('#away-clear')) { saveAway({ line: '', open: false, hours: '' }); return; }
    var approve = target.closest('[data-guest-approve]');
    if (approve) {
      // The note stays under Handled, so it can still be answered.
      var g = (state.guests || []).filter(function (x) { return x.id === approve.dataset.guestApprove; })[0], back = approve.dataset.signBack;
      guestbook('guestbookApprove', { id: approve.dataset.guestApprove }, back ? T('guest.approvedBack') : T('guest.approved'), function () {
        if (g) keepHandled({ kind: 'guest', id: g.id, name: g.name, text: g.text, from: g.from, link: g.link, gb: g.gb, at: g.at, done: Math.floor(Date.now() / 1000) });
        // Approve and write back: the answer sheet opens on the note just approved.
        if (g && back) openSign(back, g.id);
      });
      return;
    }
    var dropReq = target.closest('[data-req-delete]');
    if (dropReq) {
      var q = (state.callbacks || []).filter(function (x) { return x.id === dropReq.dataset.reqDelete; })[0];
      native('callbackDelete', { id: dropReq.dataset.reqDelete }).then(function (res) {
        if (!res || !Array.isArray(res.callbacks)) return;
        if (q) keepHandled({ kind: 'callback', kind_of: q.kind, id: q.id, name: q.name, contact: q.contact, text: q.message, at: q.at, done: Math.floor(Date.now() / 1000) });
        state.callbacks = res.callbacks;
        if (state.screen === 'home') renderHome();
        toast(T('req.doneToast'));
      });
      return;
    }
    var dropNote = target.closest('[data-guest-delete]');
    if (dropNote) { guestbook('guestbookDelete', { id: dropNote.dataset.guestDelete }, T('guest.deleted')); return; }
    if (target.closest('#post-add')) { native('pickPost', {}); return; }
    if (target.closest('#model-hint-close')) { state.modelHint = false; $('model-hint').hidden = true; return; }
    var siteChip = target.closest('[data-site-chip]');
    if (siteChip) { advanceInterview(siteChip.dataset.siteChip); return; }
    var rep = target.closest('[data-report]');
    if (rep) { openReport({ site: rep.dataset.report, name: rep.dataset.reportName }); return; }
    if (target.closest('[data-report-request]')) { openReport({ site: '', kind: 'request' }); return; }
    if (target.closest('#ai-report-btn')) { $('menu-pop').hidden = true; openReport({ site: '', kind: 'ai' }); return; }
    if (target.closest('#report-send')) { sendReport(); return; }
    if (target.closest('#report-only-block')) { if (!reportBusy) blockSite(reporting); return; }
    if (target.closest('#report-cancel')) { if (!reportBusy) $('report-sheet').hidden = true; return; }
    var free = target.closest('[data-unblock]');
    if (free) { native('unblock', { site: free.dataset.unblock }).then(function (r) { if (takeBlocked(r)) toast(T('report.unblocked')); }); return; }
    if (target.closest('#terms-ok')) { setMark(RULES); $('terms-sheet').hidden = true; if (afterTerms) afterTerms(); afterTerms = null; return; }
    if (target.closest('#terms-cancel')) { $('terms-sheet').hidden = true; afterTerms = null; return; }
    if (target.closest('#privacy-btn') || target.closest('#terms-privacy')) { $('menu-pop').hidden = true; openPrivacy(); return; }
    if (target.closest('#sign-cancel')) { if (!signBusy) $('sign-sheet').hidden = true; return; }
    if (target.closest('#post-cancel')) { if (!postBusy) closePost(true); return; }
    if (target.closest('[data-day]')) { $('dash-week-note').textContent = target.closest('[data-day]').dataset.day; return; }
    if (target.closest('#my-sites')) {
      if (state.draft) show('editor');
      else $('home-input').focus();
      return;
    }
    if (target.closest('#cancel-build')) {
      cancelJob();
      return;
    }
    if (target.closest('#back-home') && pageUp()) return;
    if (target.closest('#back-home') || target.closest('#publish-close')) { flushEditable(); clearRewrite(); show('home'); return; }
    if (target.closest('#open-publish')) { flushEditable(); clearRewrite(); show('publish'); return; }
    if (target.closest('#published-close')) { state.preview = false; show('home'); return; }
    if (target.closest('#publish-back') || target.closest('#publish-edit') || target.closest('#keep-editing')) {
      state.preview = false;
      show('editor');
      return;
    }
    if (target.closest('#preview-btn')) {
      flushEditable();
      clearRewrite();
      var previewToken=++state.previewToken;
      state.preview = !state.preview;
      if (!state.preview) { renderEditor(); return; }
      // Preview is the actual saved static page, not an editor-decorated copy.
      state.selected = null;
      saveQueue.then(function () {
        if(previewToken!==state.previewToken||state.screen!=='editor')return;
        state.preview=true;state.selected=null;renderEditor();
      }).catch(function (e) { state.preview=false;errorToast(e.message || T('err.preview')); });
      return;
    }
    if (target.closest('#open-add')) {
      var page = currentPage();
      openSheet(page ? T('sheet.addTo', { page: page.title.replace(/\*/g, '') }) : T('h.sheet-title'), false);
      return;
    }
    if (target.closest('#close-sheet') || target.closest('#scrim')) { closeSheet(); return; }
    if (target.closest('#see-templates')) { $('tpls').scrollTo({ left: $('tpls').scrollWidth, behavior: 'smooth' }); return; }
    var biz = target.closest('[data-biz]');
    if (biz) { addKit(biz.dataset.biz); return; }
    var editRows = target.closest('[data-edit-rows]');
    if (editRows) { flushEditable(); openRows(state.pageSlug, Number(editRows.dataset.editRows)); return; }
    var dropRow = target.closest('[data-rows-remove]');
    if (dropRow && rowsEdit) { var keep = rowsRead(); keep.splice(Number(dropRow.dataset.rowsRemove), 1); rowsEdit.rows = keep; paintRows(); return; }
    if (target.closest('#rows-add') && rowsEdit) { var more = rowsRead(); more.push(blankRow(rowsEdit.kind)); rowsEdit.rows = more; paintRows(); return; }
    if (target.closest('[data-rows-copy]') && rowsEdit) { var same = rowsRead(), at = Number(target.closest('[data-rows-copy]').dataset.rowsCopy); same[at] = same[at - 1].slice(); rowsEdit.rows = same; paintRows(); return; }
    if (target.closest('[data-rows-copy-all]') && rowsEdit) { var all = rowsRead(); all = all.map(function () { return all[0].slice(); }); rowsEdit.rows = all; paintRows(); return; }
    if (target.closest('#rows-cancel')) {
      // Cancelling a section that was just added and never filled leaves no empty section behind.
      var left = rowsEdit; $('rows-sheet').hidden = true; rowsEdit = null;
      var leftPage = left && left.fresh && pageBySlug(left.slug), leftSection = leftPage && (leftPage.sections || [])[left.index];
      if (leftSection && !(leftSection.rows || []).length && !KIT[left.kind].rowless) {
        saveQueue.then(function () { return native('structure', { action: 'delete-section', slug: left.slug, index: left.index }); }).then(function (res) { if (res && res.plan) { adopt(res.plan); renderEditor(); } });
      }
      return;
    }
    var add = target.closest('[data-add]');
    if (add) {
      var kind = add.dataset.add;
      if (kind === 'photo' || kind === 'video' || kind === 'gallery') { addMedia(kind); return; }
      if (kind === 'content') { if(!$('content-add-tile').hidden) startInterview(null); return; }
      if (kind === 'friends') { closeSheet(); openFollowing(); return; }
      if (kind === 'guestbook') { closeSheet(); guestbook('guestbookSet', { on: true }, T('guest.turnedOn')); return; }
      if (kind === 'section') {
        state.addKind = 'section';
        document.querySelectorAll('#sheet [data-add]').forEach(function (t) { t.classList.toggle('on', t === add); });
        var page = state.insertAt && pageBySlug(state.insertAt.slug);
        $('sheet-where').textContent = T('sheet.sectionOn', { page: page ? page.title : T('sheet.thisPage') });
        $('sheet-input').placeholder = T('sheet.writeText');
        $('sheet-input').focus();
        return;
      }
      if (kind === 'page' && $('add-page-tile').hidden) return;
      state.addKind = kind;
      // The chosen tile stays marked and the line above the box says what to type next.
      document.querySelectorAll('#sheet [data-add]').forEach(function (t) { t.classList.toggle('on', t === add); });
      if (kind === 'page') $('sheet-where').textContent = T('sheet.newPage');
      $('sheet-input').placeholder = kind === 'page' ? T('sheet.pageName') : T('sheet.writeWords');
      $('sheet-input').focus();
      return;
    }
    var tpl = target.closest('[data-template]');
    if (tpl) {
      var which = tpl.dataset.template;
      if (which === 'gallery') { addMedia('gallery'); return; }
      if (which === 'contact') {
        var contactPage = state.insertAt && pageBySlug(state.insertAt.slug) || currentPage();
        if (!contactPage) return;
        var index = state.insertAt ? Math.max(0, state.insertAt.index - 1) : contactPage.paragraphs.length - 1;
        saveQueue.then(function () { return native('structure', { action: 'add-section', slug: contactPage.slug, insert_at: index, kind: 'contact', title: T('starter.contact', null, siteLang()) }); }).then(function (res) {
          if (!res || res.error) { errorToast((res && res.error) || T('err.contact')); return; }
          if (res.plan) adopt(res.plan);
          closeSheet();
          renderEditor();
        }).catch(function (e) { errorToast(e.message || T('err.contact')); });
        return;
      }
      if (which === 'text') {
        state.addKind = 'section';
        var page = state.insertAt && pageBySlug(state.insertAt.slug);
        $('sheet-where').textContent = T('sheet.textOn', { page: page ? page.title : T('sheet.thisPage') });
        $('sheet-input').placeholder = T('sheet.writeText');
        $('sheet-input').focus();
        return;
      }
      if (which === 'blog') {
        if ($('blog-template').hidden) return;
        startInterview({type:Content.types[0],seed:''});
        return;
      }
      var current = state.insertAt && pageBySlug(state.insertAt.slug) || currentPage();
      if (contentSectionCount(current) >= 5) { errorToast(T(FULL_PAGE)); return; }
      current.paragraphs.push(T('site.newSection', null, siteLang()));
      state.selected = { slug: current.slug, field: 'p', index: current.paragraphs.length - 1 };
      closeSheet();
      quietSave();
      return;
    }
    var chip = target.closest('[data-chip]');
    if (chip) {
      var prompts = { shorter: T('chip.shorter') };
      clearRewrite();
      if (chip.dataset.chip === 'photos') { addMedia('gallery'); return; }
      if (chip.dataset.chip === 'look') { openLook(); return; }
      if (chip.dataset.chip === 'post') { openPost(); return; }
      var prompt = prompts[chip.dataset.chip];
      if (prompt) runUpdate(prompt);
      return;
    }
    if (target.closest('#fail-chat')) {
      var again = (state.jobContext || {}).chat && state.interview && state.interview.type === 'edit', asked = state.prompt;
      cancelJob();
      if (again) paintInterview(); else startInterview({ type: EDIT_TYPE, mode: 'clear', seed: asked });
      return;
    }
    if (target.closest('#fail-retry')) {
      var again = state.prompt;
      if (!again) { show(state.draft ? 'editor' : 'home'); return; }
      var context = state.jobContext || {};
      if(context.contentDraft) runContent(context.contentDraft,context.polish,context.brief,context.sourcePage,context.sourcePhotos);
      else runGeneration(again, state.jobKind || 'build', !!context.replacing, context);
      return;
    }
    if (target.closest('#fail-back')) {
      state.buildToken += 1;
      clearFailure();
      native('status', {}).then(function (st) {
        if (!st.error) applyStatus(st);
        show(state.draft ? 'editor' : 'home');
        if(state.jobContext&&state.jobContext.contentDraft&&state.interview)paintInterview();
      });
      return;
    }
    var nav = target.closest('[data-nav]');
    if (nav && state.screen === 'editor' && !state.preview && nav.dataset.nav === state.pageSlug && currentPage() && !currentPage().parent) {
      flushEditable();
      clearRewrite();
      state.selected = { slug: state.pageSlug, field: 'nav' };
      renderEditor();
      var menu = document.querySelector('#site-mount [contenteditable="true"]');
      if (menu) { menu.focus({ preventScroll: true }); revealEditable(menu); toast(T('toast.menuName')); }
      return;
    }
    if (nav && state.screen === 'editor') {
      flushEditable();
      clearRewrite();
      state.pageSlug = nav.dataset.nav;
      state.selected = null;
      saveLocal();
      state.preview = false;
      renderEditor();
      return;
    }
    var ins = target.closest('[data-insert]');
    if (ins) {
      state.insertAt = { slug: state.pageSlug, index: Number(ins.dataset.insert) };
      var heading = currentPage();
      var position = Math.max(0, state.insertAt.index - 1);
      openSheet(heading ? T('sheet.insertIn', { section: String(heading.title).replace(/\*/g, ''), n: position + 1 }) : T('sheet.insertHere'), true);
      return;
    }
    var block = target.closest('#site-mount [data-field]');
    if (block && !state.preview) {
      if (target.closest('a')) event.preventDefault();
      var next = { slug: block.dataset.slug, field: block.dataset.field, index: block.dataset.index != null ? Number(block.dataset.index) : undefined };
      if (state.selected && state.selected.slug === next.slug && state.selected.field === next.field && state.selected.index === next.index) {
        revealEditable(block);
        return;
      }
      // Where in the words the finger landed, read before the block is redrawn as editable (that moves it a little).
      var tapped = textOffsetAt(block, event.clientX, event.clientY);
      flushEditable();
      clearRewrite();
      state.selected = next;
      renderEditor();
      var focus = document.querySelector('#site-mount [contenteditable="true"]');
      if (focus) { focus.focus({ preventScroll: true }); placeCaret(focus, tapped); revealEditable(focus); }
      return;
    }
    if (target.closest('[data-vis]')) {
      state.visibility = target.closest('[data-vis]').dataset.vis;
      renderPublish();
      return;
    }
    if (target.closest('#keep-awake')) {
      state.keepAwake = !state.keepAwake;
      native('setKeepAwake', { on: state.keepAwake }).then(function (res) {
        if (state.keepAwake && res && res.background === false && res.message) toast(res.message);
      });
      saveLocal();
      renderPublish();
      return;
    }
    if (target.closest('#do-publish')) { doPublish(); return; }
    if (target.closest('#copy-url')) {
      if (!publicUrl()) { toast(T('toast.publishForLink')); return; }
      copyText(publicUrl(), T('toast.copied'));
      return;
    }
    if (target.closest('#share-url')) { native('share', { text: publicUrl() }); return; }
    if (target.closest('#save-qr')) { var qa = posterAddresses(); if (!qa.web && !qa.wifi) { toast(T('toast.publishForQr')); return; } $('poster').hidden = false; drawPoster(qa.web ? 'web' : 'wifi'); return; }
    if (target.closest('#edit-live')) { var live = state.publicAddress || state.liveUrl; if (live) native('open', { url: live }); return; }
    if (target.closest('#view-site')) {
      if (state.liveUrl) native('open', { url: state.liveUrl });
      else { state.preview = true; show('editor'); }
      return;
    }
    if (target.closest('#identity-btn')) { showIdentity(); return; }
    if (target.closest('#identity-close')) { $('identity').hidden = true; return; }
    if (target.closest('#identity-copy')) { copyText($('identity-key').textContent, T('toast.copied')); return; }
    var mic = target.closest('[data-dictate]');
    if (mic) { dictate($(mic.dataset.dictate)); }
  });

  function applyCommand(name) {
    if (name === 'bold') document.execCommand('bold');
    else if (name === 'italic') document.execCommand('italic');
    else if (name === 'list') { document.execCommand('insertUnorderedList'); var at = document.activeElement; if (at && at.isContentEditable) { pendingEdit = at; flushTyping(); } }
    else if (name === 'link') showLinkBox();
    else if (name === 'apply-link') applyLink();
    else if (name === 'rewrite') {
      startRewrite();
    }
  }
  document.addEventListener('mousedown', function (event) {
    var cmd = event.target.closest('[data-cmd]');
    if (cmd) {
      event.preventDefault();
      return;
    }
    if (event.target.closest('.tb') && !event.target.closest('.linkbox input')) event.preventDefault();
  });
  document.addEventListener('keydown', function (event) {
    var node = event.target;
    if (event.key !== 'Enter' || !node || !node.isContentEditable || !node.closest || !node.closest('#site-mount')) return;
    event.preventDefault();
    // A name or a heading is one line: Enter finishes it.
    if (node.dataset.field !== 'p') { node.blur(); return; }
    // In a list Enter starts the next item, as in any writing app.
    var inItem = window.getSelection && window.getSelection().anchorNode, li = inItem && (inItem.nodeType === 1 ? inItem : inItem.parentNode);
    li = li && li.closest ? li.closest('li') : null;
    if (li && node.contains(li)) { document.execCommand('insertParagraph'); return; }
    // In a paragraph Enter is a line break, always outside a link, so the link is not split or stretched.
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    r.deleteContents();
    var at = r.startContainer, link = at && (at.nodeType === 1 ? at : at.parentNode);
    link = link && link.closest ? link.closest('a') : null;
    if (link && node.contains(link)) { r.setStartAfter(link); r.collapse(true); }
    sel.removeAllRanges(); sel.addRange(r);
    // The browser's own line break keeps the empty lines it needs (a blank line, a line after a list item); a hand-made <br> was
    // swallowed as a placeholder when typing went on after it, so "- one" and "- two" ran together.
    if (document.execCommand && document.execCommand('insertLineBreak')) return;
    var br = document.createElement('br');
    r.insertNode(br);
    if (!br.nextSibling) br.parentNode.appendChild(document.createElement('br'));
    r.setStartAfter(br); r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
  });
  // The country of local customer numbers, chosen on a request card.
  document.addEventListener('change', function (event) {
    var t = event.target;
    if (!t || !t.dataset || !t.dataset.waCountry || !t.value) return;
    setPhoneCountry(t.value);
  });
  // Typing is saved in small steps (after a short pause), so Undo takes back the last few words, not a whole visit.
  var typingTimer = 0, pendingEdit = null;
  // Words typed and not saved yet are saved before anything else happens: a sheet opening, another screen, the page drawn again
  // (focus may have gone to the text tools, so no focusout saved them).
  function flushTyping() { var node = pendingEdit; pendingEdit = null; clearTimeout(typingTimer); if (node && node.isConnected !== false) commitEditable(node); }
  document.addEventListener('input', function (event) {
    var node = event.target;
    // A quick answer being changed on a request card.
    var box = node && node.dataset && node.dataset.answerBox;
    if (box) { state.answers = state.answers || {}; state.answers[box] = node.value; return; }
    if (!node || !node.isContentEditable || !node.closest || !node.closest('#site-mount')) return;
    // Words of the owner's own in a section that only had the kit's: "Only you see this…" goes as they type.
    var unseen = node.closest('.s-unseen');
    if (unseen && node.dataset.field === 'p' && node.textContent.trim() && !Stock.text(node.textContent)) { unseen.classList.remove('s-unseen'); var note = unseen.querySelector('.s-unseen-note'); if (note) note.remove(); }
    clearTimeout(typingTimer); pendingEdit = node;
    typingTimer = setTimeout(function () { if (pendingEdit === node && node.isConnected !== false) commitEditable(node); }, 1500);
  });
  document.addEventListener('focusout', function (event) {
    setTimeout(applyKeyboard, 0);
    var node = event.target;
    if (node && node.isContentEditable && node.closest('#site-mount')) {
      // Capture changes before a prompt can start or the editable node is replaced.
      if (event.relatedTarget && event.relatedTarget.closest && event.relatedTarget.closest('.tb')) return;
      commitEditable(node);
    }
  });

  // A name says how much room is left: a site name is at most 60 characters.
  function countName() { var n = Array.from($('rename-input').value).length; $('rename-count').textContent = T('rename.count', { n: n }); }
  $('rename-input').addEventListener('input', countName);
  // A pasted name longer than the field holds is cut by the field: say so, and what is kept.
  $('rename-input').addEventListener('paste', function (event) {
    var field = $('rename-input'), pasted = (event.clipboardData && event.clipboardData.getData('text')) || '', before = String(field.value || '');
    var room = 60 - Array.from(before).length + Array.from(before.slice(field.selectionStart || 0, field.selectionEnd || 0)).length;
    if (Array.from(pasted).length > room) setTimeout(function () { toast(T('toast.nameLong', { name: field.value })); }, 0);
  });
  $('rename-form').addEventListener('submit', function (event) {
    event.preventDefault();
    // Kept exactly as typed (outer spaces aside): dots, capitals and all.
    var name = $('rename-input').value.trim();
    if (!name) { errorToast(T('err.needName')); return; }
    var mark = $('rename-mark').value.trim();
    // A sign the site cannot hold would make every later save fail.
    if (/[\s<>]/.test(mark) || Array.from(mark).length > 12) { errorToast('The sign before the name is one letter, sign or emoji.'); return; }
    $('rename-sheet').hidden = true;
    if (!state.draft) return;
    var markChanged = mark !== (typeof state.draft.mark === 'string' ? state.draft.mark : '✳');
    if (name === state.draft.site_title && !markChanged) return;
    if (markChanged) state.draft.mark = mark;
    if (name !== state.draft.site_title) renameSite(name);
    quietSave();
  });
  $('home-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var words = $('home-input').value.trim();
    if (!words) return;
    runBuild(words);
  });
  // One question at a time; the checklist is chosen by content type.
  function hideInterview(){
    $('content-interview').hidden=true;
    document.documentElement.classList.remove('interview-open');
  }
  // The first-site interview runs on the same chat with its own fixed four questions.
  var SITE_TYPE={id:'site',label:T('live.yourSite'),collection:'',summary:'',slots:[]};
  var SITE_Q=[{title:T('siteq.name'),question:T('siteq.nameQ')},{title:T('siteq.purpose'),question:T('siteq.purposeQ')},{title:T('siteq.about'),question:T('siteq.aboutQ')},{title:T('siteq.features'),question:T('siteq.featuresQ')}];
  // A change that needs more than one sentence is talked through on the same chat, then made in one go. 'fill': the texts of the
  // site, from what only its owner knows; 'clear': a change that could not be made as it was said.
  var EDIT_TYPE={id:'edit',label:T('editchat.label'),collection:'',summary:'',slots:[]};
  var EDIT_Q={fill:['about','facts','tone'],clear:['after','where']};
  function editQuestions(){return (EDIT_Q[state.interview.mode]||EDIT_Q.clear).map(function(k){return {title:T('editchat.'+k),question:T('editchat.'+k+'Q')};});}
  function finishEdit(i){
    var said=[],q=editQuestions(),pending=$('content-answer').value.trim();
    if(pending&&i.step<q.length)i.answers[i.step]=pending;else if(pending)i.extra=[i.extra,pending].filter(Boolean).join('\n');
    q.forEach(function(x,n){if(i.answers[n])said.push(x.title+': '+i.answers[n]);});
    if(i.extra)said.push(i.extra);
    i.pending='';i.step=q.length;
    if(!said.length){errorToast(T('err.writeAbout'));return;}
    hideInterview();
    runGeneration([i.seed].concat(said).join('\n').slice(0,1500),'update',false,{pageSlug:state.pageSlug,selectedSection:-1,fill:i.mode==='fill',chat:true});
  }
  var SITE_PURPOSES=['purpose.me','purpose.work','purpose.club','purpose.shop','purpose.else'];
  // "What is this site for?": a kit (kits.js) builds a complete starter site from the name alone, no model; "Something else" asks the usual questions.
  // The person's description, when they typed one, goes on the first page in their own words: into its first text
  // section, else as its introduction. The name is exactly as typed.
  // The kit in the language the site is made in (the app's language): kits.<lang>.js, else the English one in kits.js.
  function kitFor(id,lang){var list=((window.PocketKitsByLang||{})[lang])||window.PocketKits||[];return list.find(function(x){return x.id===id;})||(window.PocketKits||[]).find(function(x){return x.id===id;});}
  function kitPlan(id,name,seed){
    var L=I18N.lang,k=kitFor(id,L),W=function(key){return T(key,null,L);};
    if(!k)return null;
    var title=Array.from(String(name||'').trim()).slice(0,60).join('').trim(),pages=JSON.parse(JSON.stringify(k.pages)),tagline=k.tagline;
    pages[0].heading=title;
    seed=String(seed||'').trim();
    if(seed){
      var home=pages[0],said=window.PocketSeed?window.PocketSeed.read(seed,title,L):{rest:null};
      var all=function(kind){var out=[];pages.forEach(function(p){(p.sections||[]).forEach(function(x){if(x.kind===kind)out.push(x);});});return out;};
      var room=function(){return (home.sections||[]).filter(function(x){return x.kind!=='collection';}).length<5;};
      // What they are and where ("Plumber in Leeds") is the line under the name.
      if(said.tagline)tagline=said.tagline;
      // Opening hours and a phone number read from the description go where the kit keeps them, or onto the first page.
      // A note asking for what was just filled in ("Replace this number with yours") is done.
      var done=function(x){if(window.PocketStock.text(x.text))x.text='';};
      if(said.hours){var h=all('hours')[0];if(h){h.rows=said.hours;done(h);}else if(room())home.sections.push({title:W('kit.hours.title'),text:'',kind:'hours',rows:said.hours});}
      if(said.phone){
        // Home's first call button is shown at the very top of the page; "call or whatsapp <number>" fills the WhatsApp button too.
        var b=(home.sections||[]).find(function(x){return x.kind==='buttons';})||all('buttons')[0];
        if(b){
          var call=b.rows.find(function(r){return r[0]==='call';});if(call)call[1]=said.phone;else b.rows.unshift(['call',said.phone,'']);
          if(said.whatsapp){var wa=b.rows.find(function(r){return r[0]==='whatsapp';});if(wa)wa[1]=said.phone;else b.rows.push(['whatsapp',said.phone,W('seedkit.wa')]);}
          done(b);
        }
        else if(room())home.sections.unshift({title:W('kit.btnCall'),text:'',kind:'buttons',rows:[['call',said.phone,'']].concat(said.whatsapp?[['whatsapp',said.phone,W('seedkit.wa')]]:[])});
      }
      // Someone who comes to their customers has no address for people to find.
      if(said.mobile)all('buttons').forEach(function(x){x.rows=x.rows.filter(function(r){return r[0]!=='find';});});
      // Prices said in the sentence make the price list (the kit's example rows go). One price ("Call-out from £60") is its first
      // row, in place of the kit's example of the same name; the other examples stay to be filled in.
      if(said.prices&&said.onePrice){var p1=all('prices')[0],nm=said.prices[0][0].toLowerCase();if(p1)p1.rows=said.prices.concat(p1.rows.filter(function(r){return String(r[0]).toLowerCase()!==nm;}));else if(room())home.sections.push({title:W('seedkit.prices'),text:'',kind:'prices',rows:said.prices});}
      else if(said.prices){var pl=all('prices')[0];if(pl){pl.rows=said.prices;done(pl);}else if(room())home.sections.push({title:W('seedkit.prices'),text:'',kind:'prices',rows:said.prices});}
      // A starting price on its own ("ab 40 €") is what the kit's first "from" row costs.
      else if(said.from){var fl=all('prices')[0],fr=fl&&fl.rows.find(function(r){return /^(from|ab)$/i.test(String(r[1]).trim());});if(fr){fr[2]=said.from;fr[1]=W('seedkit.from');}}
      // Parts the description asked for ("a gallery, market dates, a commission form and my links") are there, with examples to fill in.
      (said.parts||[]).forEach(function(kind){
        var has=all(kind).length||kind==='gallery'&&pages.some(function(p){return /^(gallery|photos|work)$/.test(p.slug);});
        if(has)return;
        var from=null;(((window.PocketKitsByLang||{})[L])||window.PocketKits||[]).some(function(k){return k.pages.some(function(p){return (p.sections||[]).some(function(x){if(x.kind===kind||kind==='gallery'&&/photo button|Foto-Knopf/.test(x.text)){from=x;return true;}return false;});});});
        if(!from)return;
        var copy=JSON.parse(JSON.stringify(from)),names={gallery:W('seedkit.gallery'),dates:W('kit.dates.title'),callback:W('seedkit.askMe'),links:W('kit.links.title'),prices:W('seedkit.prices'),hours:W('kit.hours.title')};
        copy.title=names[kind]||copy.title;
        if(kind==='dates'||kind==='gallery'){if(pages.filter(function(p){return !p.parent;}).length<6){pages.push({slug:kind,title:names[kind],heading:names[kind],intro:'',sections:[copy]});return;}}
        if(room())home.sections.push(copy);
      });
      // Where they work ("Electrician in Leeds and Bradford") answers the kit's "Where I work".
      if(said.place){var area=all('text').find(function(x){return x.title===W('seedkit.where')&&window.PocketStock.text(x.text);});if(area)area.text=said.place+'.';}
      // Named networks ("my Instagram") are the links; the kit's other examples go.
      if(said.networks&&said.networks.length)all('links').forEach(function(x){var kept=x.rows.filter(function(r){return said.networks.some(function(n){return String(r[1]).toLowerCase().indexOf(n)>=0;});});if(kept.length)x.rows=kept;});
      // The rest of the words, said once, under the name; nothing that was used is pasted again.
      var words=said.rest===null?seed:said.rest;
      if(words)home.intro=clipWords(words,480);
      if(id==='restaurant'&&/caf[eé]|coffee|cakes?\b|bakery|baker\b|b[äa]ckerei|konditorei|kuchen/i.test(seed))(all('prices')[0]||{}).rows=(((window.PocketCafeMenu||{})[L])||CAFE_MENU).map(function(r){return r.slice();});
    }
    // Example prices are in the currency the owner typed, else the one of the phone's region ("£00" in Leeds, not "€00").
    var sign=(said&&said.currency)||CURRENCY[phoneRegion()]||'€';
    if(sign!=='€')pages.forEach(function(p){(p.sections||[]).forEach(function(x){if(x.kind==='prices')x.rows.forEach(function(r){if(!window.PocketStock.row('prices',r))return;var m=/^(.*?)(?:€\s?)?(\d[\d.,]*)(?:\s?€)?$/.exec(String(r[2]||''));if(m&&/€/.test(r[2]))r[2]=m[1]+(L==='de'?m[2]+'\u00a0'+sign.trim():sign+m[2]);});});});
    // A number written with its country code says the country; else the directory listing; else the phone's region when the number
    // fits it; else the currency typed with it ("£60" and "07700 …" is the UK).
    var intl=said&&said.phone&&/^\s*(?:\+|00)(\d+)/.exec(said.phone),region=said&&said.phone?regionFor(said.phone)||regionFor(said.phone,CURRENCY_LAND[said.currency]):'';
    var made={schema:'pocketweb.site.v2',lang:L,title:title,tagline:tagline,theme:k.theme,design:{layout:k.layout},pages:pages},cc=listingCalling()||(intl?'':region?CALLING[region]:'');
    if(cc)made.phone_country=cc;
    return made;
  }
  // The country calling code from the directory listing, when there is one (a WhatsApp link needs it for "0664 …").
  function listingCalling(){var c=String(((state.listing&&state.listing.country)||(state.heldListing&&state.heldListing.country)||'')).toUpperCase();return (window.PocketSeed&&window.PocketSeed.calling[c])||'';}
  // A café's menu, not a restaurant's.
  var CAFE_MENU=[['Breakfast','',''],['Your breakfast','short description','€9'],['Cakes','',''],['Your cake','by the slice','€4'],['Drinks','',''],['Coffee','','€3'],['Tea','','€3']];
  function clipWords(t,n){t=String(t||'').trim();if(Array.from(t).length<=n)return t;var cut=Array.from(t).slice(0,n-1).join(''),sp=cut.lastIndexOf(' ');return (sp>n/2?cut.slice(0,sp):cut).replace(/[\s,;:-]+$/,'')+'…';}
  // Which kit plain words point to, without a model. The first match wins; nothing is chosen for the person, it is only shown first.
  var KIT_WORDS=[['trade',{test:function(t){return window.PocketSeed.trade(t);}}],['salon',/\b(hair|hairdresser|salon|barber|beauty|nails?|manicure|pedicure|lashes|brows|friseur\w*|kosmetik\w*|massage)\b/i],
    // German words too, whatever the app's language (accents are taken out before the test: "Bäckerei" is "Backerei").
    ['photographer',/\b(photograph\w*|photo ?shoots?|fotograf\w*|fotoshooting\w*)\b/i],['restaurant',/\b(caf[eé]|coffee|restaurant|bakery|baker|bistro|pub|bar|food|menu|pizza|kitchen|b[äa]ckerei|kneipe|gaststatte|imbiss|speisekarte|konditorei)\b/i],
    ['musician',/\b(band|music|musician|singer|gigs?|dj|songs?|album|musik\w*|sanger\w*|konzert\w*)\b/i],['podcast',/\b(podcast|newsletter|episodes?|folgen)\b/i],
    ['artist',/\b(art|artist|painting|paintings|illustrat\w*|drawings?|portfolio|kunst|kunstler\w*|malerei|gemalde|zeichnung\w*)\b/i],['tutor',/\b(tutor\w*|teacher|teach\w*|lessons?|classes for kids|homework|nachhilfe|lehrer\w*|unterricht\w*|hausaufgaben)\b/i],
    ['fitness',/\b(yoga|fitness|coach\w*|personal trainer|pilates|gym|workout|trainer\w*|kurse)\b/i],['event',/\b(wedding|party|birthday|celebration|festival|hochzeit|feier|geburtstag|fest)\b/i],
    ['club',/\b(club|team|community|choir|society|association|verein|chor|mannschaft|gruppe)\b/i],['holiday',/\b(holiday|rental|apartment|guest ?house|cabin|b&b|room to rent|ferienwohnung|ferienhaus|pension|unterkunft|zimmer)\b/i],
    ['cv',/\b(cv|resume|résumé|career|job hunting|lebenslauf|bewerbung)\b/i],['freelancer',/\b(freelanc\w*|consult\w*|agency|my services|freiberuf\w*|beratung|berater\w*|agentur)\b/i],
    ['maker',/\b(handmade|crafts?|maker|ceramics|pottery|jewell?ery|etsy|market stall|shop|sell|handgemacht|keramik|topferei|schmuck|marktstand|laden)\b/i],['personal',/\b(blog|hobby|hobbies|personal|garden\w*|family|diary|myself|hobbys|garten|familie|tagebuch|personlich)\b/i]];
  // Accents are left out for the test ("Café" is "Cafe"), so a word ending in one still matches.
  // A number to call with prices or opening hours is someone people book, a trade, even when the work is not a known trade word.
  function guessKit(text){text=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');var hit=KIT_WORDS.find(function(k){return k[1].test(text);});if(hit)return hit[0];
    var said=window.PocketSeed?window.PocketSeed.read(text):{};return said.phone&&(said.prices||said.hours)?'trade':'';}
  // "… called X", or the capitalised name at the start ("Dana's Chair, a hair salon", "Goran Ilić plumber in Leeds" is "Goran Ilić").
  function guessName(text){return window.PocketSeed?window.PocketSeed.name(text).name:'';}
  function kitChooser(suggested){
    var grid=el('div','kit-grid');grid.setAttribute('role','group');grid.setAttribute('aria-label',T('kits.question'));
    var kits=(window.PocketKits||[]).map(kitWords).sort(function(a,b){return (b.id===suggested)-(a.id===suggested);});
    kits.concat([{id:'',label:T('kits.else'),hint:T('kits.elseAsk'),ic:'…'}]).forEach(function(k){
      var b=el('button','kit-tile'+(k.id&&k.id===suggested?' suggested':''));b.type='button';b.dataset.kit=k.id;
      var ic=el('span','ic');ic.setAttribute('aria-hidden','true');ic.textContent=k.ic;
      var name=el('b');name.textContent=k.label;var hint=el('small');hint.textContent=k.id&&k.id===suggested?T('kits.fits'):k.hint;
      b.append(ic,name,hint);grid.appendChild(b);
    });
    return grid;
  }
  function seedSays(words,name){return window.PocketSeed?window.PocketSeed.read(words,name):{rest:null,business:false};}
  function chooseKit(id){
    var i=state.interview;if(!i||i.type!=='site'||i.step!==0)return;
    // A name already typed stays when the kind is changed.
    var typed=i.pending;
    i.kit=id;i.pending=typed||'';
    // With a description, the name comes from it when it can, and the question says where the description goes.
    if(i.seed){
      var name=guessName(i.seed);
      i.pending=typed||name;
      var biz=!id&&seedSays(i.seed).business;
      // Says only what it really found to place (a number, opening hours, prices); otherwise that the words go under the name.
      var found=seedSays(i.seed),things=[found.phone?T('siteq.pCall'):'',found.hours?T('siteq.pHours'):'',found.prices?T('siteq.pPrices'):''].filter(Boolean);
      i.prompts[0]=(name?T('siteq.named',{name:name}):T('siteq.nameQ'))+' '+(things.length?T('siteq.placed',{list:I18N.list(things)}):T('siteq.under'))+(biz?' '+T('siteq.business'):'');
    }
    paintInterview();
  }
  function startSiteInterview(words,replacing){
    if(state.interview&&state.interview.answers.some(function(a){return !!a;})&&!window.confirm(T('interview.discard')))return;
    state.interview={type:'site',parent:'',step:0,seed:String(words||'').trim().slice(0,950),answers:[],prompts:[],pending:'',sourcePage:'',photos:[],replacing:replacing,kit:null};
    state.interviewWaiting=false;
    $('content-options').hidden=true;
    // When what they wrote clearly names the kind of site, it is not asked again; Back offers the other kinds.
    var guess=guessKit(state.interview.seed);
    if(guess){state.interview.auto=true;chooseKit(guess);return;}
    paintInterview();
  }
  // Back inside the first-site questions: one step back, the kind of site last; what was typed is kept.
  function siteBack(){
    var i=state.interview;if(!i||state.interviewWaiting)return;
    if(i.step===0&&i.kit!=null){i.pending=$('content-answer').value.trim();i.kit=null;i.auto=false;paintInterview();return;}
    if(i.step>0){i.step--;i.pending=i.answers[i.step]||'';paintInterview();return;}
    closeSiteInterview();
  }
  // Closing the questions keeps the description in the box on the first screen.
  function closeSiteInterview(){
    var i=state.interview;
    if(i&&i.seed&&!$('home-input').value.trim())$('home-input').value=i.seed;
    state.interview=null;saveLocal();hideInterview();
  }
  function finishSite(i){
    var a=i.answers.slice(),pending=$('content-answer').value.trim();
    if(pending&&i.step<SITE_Q.length&&!i.kit)a[i.step]=pending;
    if(i.kit&&!a[0]&&pending)a[0]=pending;
    var site={name:a[0]||'',purpose:a[1]||'',about:a[2]||'',can_do:a[3]||''};
    if(!site.name){errorToast(T('err.tellName'));return;}
    // "Something else" after a description that reads as a business (a phone number, hours, a trade, prices): the trades and
    // local services site, which has a call button, hours and a request form, rather than an empty About page.
    var said=i.seed?seedSays(i.seed,site.name):null;
    if(!i.kit&&said&&said.business)i.kit='trade';
    if(said&&!i.kit){site.purpose=site.purpose||i.seed;site.about=site.about||(said.rest===null?i.seed:said.rest);site.tagline=said.tagline;}
    var words=[i.seed,'It is called: '+site.name,site.purpose&&site.purpose!==i.seed&&'It is for: '+site.purpose,site.about&&site.about!==i.seed&&'About it: '+site.about,site.can_do&&'People should be able to: '+site.can_do].filter(Boolean).join('\n').slice(0,1600);
    state.interview=null;saveLocal();hideInterview();
    // The description is used: the first screen's box is empty again.
    $('home-input').value='';
    if(i.kit){runGeneration(words,'build',i.replacing,{preset:{},siteName:site.name,template:kitPlan(i.kit,site.name,i.seed)});return;}
    native('models',{}).then(function(res){
      var preset=chosenPreset();
      // Without a model the site is built from a template that uses the answers; no question about it.
      runGeneration(words,'build',i.replacing,{preset:preset,siteName:site.name,template:!res||res.error||res.ready?undefined:siteTemplate(site,preset)});
    });
  }
  function interviewType(){
    if(state.interview.type==='site')return SITE_TYPE;
    if(state.interview.type==='edit')return EDIT_TYPE;
    return Content.types.find(function(t){return t.id===state.interview.type;})||Content.types[0];
  }
  function startInterview(match,parent){
    flushEditable();clearRewrite();closeSheet();state.previewToken++;state.preview=false;state.selected=null;
    var type=match&&match.type||Content.types[0];
    if(!state.interview || (match&&state.interview.type!==type.id) || (parent&&state.interview.parent!==parent) || (match&&match.seed&&match.seed!==state.interview.seed) || (match&&match.mode&&match.mode!==state.interview.mode)){
      if(state.interview&&state.interview.answers.some(function(a){return !!a;})&&!window.confirm(T('interview.discard')))return;
      var roots=rootPages();
      var matching=roots.find(function(p){return String(p.nav||p.title).toLowerCase()===type.collection.toLowerCase();});
      state.interview={type:type.id,mode:match&&match.mode||'',parent:parent||(matching&&matching.slug)|| (ownPages()>=6?(currentPage().parent||currentPage().slug):''),step:0,seed:match&&match.seed||'',answers:[],prompts:[],pending:'',sourcePage:match&&match.sourcePage||'',photos:(match&&match.photos||[]).filter(function(p){return pagePhotos(state.plan).indexOf(p)>=0;}).slice(0,3)};
      state.interviewWaiting=false;
    }
    $('editor-input').value='';
    $('content-options').hidden=true;
    paintInterview();
  }
  function option(select,value,label){
    var o=el('option');o.value=value;o.textContent=label;select.appendChild(o);
  }
  function questions(type){
    if(type.id==='site')return SITE_Q;
    if(type.id==='edit')return editQuestions();
    return [{title:T('interview.title'),question:T('interview.titleQ')},
      {title:T('interview.intro'),question:type.summary}].concat(type.slots.map(function(slot){return {title:slot.title,question:slot.question};}));
  }
  function actualQuestion(i,n){
    return (i.prompts||[])[n]||questions(interviewType())[n].question;
  }
  function conversation(){
    var i=state.interview;
    if(!i)return [];
    var q=questions(interviewType()),out=[];
    if(i.seed)out.push({question:T('interview.initial'),answer:i.seed});
    for(var n=0;n<Math.min(i.step,q.length);n++){
      if(i.answers[n])out.push({question:actualQuestion(i,n),answer:i.answers[n]});
    }
    if(i.step>=q.length&&i.extra)out.push({question:T('interview.additional'),answer:i.extra});
    return out;
  }
  function rememberInterview(){
    var i=state.interview;
    if(i&&!state.interviewWaiting)i.pending=$('content-answer').value.trim();
    saveLocal();
  }
  function bubble(mount,role,value){
    var node=el('div','chat-bubble '+role);
    node.textContent=value;mount.appendChild(node);
  }
  function paintInterview(){
    var i=state.interview;if(!i)return;
    var type=interviewType(),q=questions(type),review=i.step>=q.length,site=type.id==='site',edit=type.id==='edit';
    i.prompts=i.prompts||[];
    $('content-interview').hidden=false;
    document.documentElement.classList.add('interview-open');
    saveLocal();
    $('content-title').textContent=type.label;
    $('content-progress').textContent=site?T('interview.few'):review?T('interview.ready'):T('h.content-progress');
    $('content-settings').hidden=site||edit;
    if(!site&&!edit){
    var select=$('content-type');select.textContent='';
    Content.types.forEach(function(t){option(select,t.id,t.label);});select.value=i.type;
    var parents=$('content-parent');parents.textContent='';
    var roots=rootPages(),matching=roots.find(function(p){return String(p.nav||p.title).toLowerCase()===type.collection.toLowerCase();});
    if(!matching&&ownPages()<6)option(parents,'',T('interview.newCollection',{name:type.collection}));
    roots.forEach(function(p){option(parents,p.slug,p.nav||p.title);});
    if(!i.parent&&(matching||ownPages()>=6))i.parent=matching?matching.slug:roots[0].slug;
    parents.value=i.parent;
    }
    paintInterviewSource(i);
    var chat=$('content-chat');chat.textContent='';
    var choosing=site&&i.kit==null&&i.step===0&&!state.interviewWaiting;
    $('content-dock').hidden=choosing;
    if(site&&i.seed)bubble(chat,'user',i.seed);
    if(choosing){
      $('content-chips').hidden=true;
      var guess=guessKit(i.seed);
      bubble(chat,'assistant',T('kits.question')+(guess?' '+T('kits.firstFits'):''));
      chat.appendChild(kitChooser(guess));
      return;
    }
    if(site&&i.kit!=null){
      var kitLabel=i.kit?(window.PocketKits||[]).filter(function(k){return k.id===i.kit;}).map(function(k){return kitWords(k).label;})[0]||i.kit:T('kits.else');
      if(i.auto)bubble(chat,'assistant',T('kits.auto',{kit:kitLabel}));
      else{bubble(chat,'assistant',T('kits.question'));bubble(chat,'user',kitLabel);}
    }
    if(i.seed&&!site)bubble(chat,'user',i.seed);
    for(var n=0;n<Math.min(i.step,q.length);n++){
      bubble(chat,'assistant',actualQuestion(i,n));
      bubble(chat,'user',i.answers[n]||T('interview.skipped'));
    }
    if(review){
      bubble(chat,'assistant',T(edit?'editchat.enough':'interview.enough'));
      if(i.extra)bubble(chat,'user',i.extra);
    }else if(!state.interviewWaiting)bubble(chat,'assistant',actualQuestion(i,i.step));
    if(state.interviewWaiting)bubble(chat,'assistant typing',T('interview.thinking'));
    chat.scrollTop=chat.scrollHeight||99999;
    $('content-answer').value=i.pending||'';
    $('content-answer').disabled=state.interviewWaiting;
    $('content-next').disabled=state.interviewWaiting;
    $('content-skip').hidden=review||site&&i.step===0;
    var chips=$('content-chips');chips.textContent='';
    chips.hidden=!(site&&i.step===1&&!state.interviewWaiting);
    if(!chips.hidden)SITE_PURPOSES.forEach(function(key){var label=T(key);var b=el('button');b.type='button';b.textContent=label[0].toUpperCase()+label.slice(1);b.dataset.siteChip=b.textContent;chips.appendChild(b);});
    $('content-skip').disabled=state.interviewWaiting;
    $('content-back').disabled=i.step===0&&!(site&&i.kit!=null)||state.interviewWaiting;
    $('content-ai').disabled=state.interviewWaiting||(site?i.step<1&&!i.kit:!conversation().some(function(m){return !!m.answer;}));
    $('content-ai').textContent=site?T('interview.make'):edit?T('editchat.make'):T(state.modelReady?'interview.write':'interview.save',{what:type.id==='blog-post'?T('interview.article'):inSentence(type.label)});
  }
  function paintInterviewSource(i){
    var mount=$('content-source'),photos=$('content-source-photos');
    var attached=(i.photos||[]).filter(function(p){return pagePhotos(state.plan).indexOf(p)>=0;});
    mount.hidden=!(i.sourcePage||attached.length);
    photos.textContent='';
    var source=pageBySlug(i.sourcePage);
    $('content-source-label').textContent=(source?T('interview.source',{page:source.nav||source.title}):T('interview.sourceMaterial'))+(attached.length?' · '+T('interview.photos',{n:attached.length}):'');
    attached.forEach(function(path){var img=el('img');img.src='/'+path;img.alt=T('interview.photoAlt');photos.appendChild(img);});
    $('content-source-clear').hidden=!(attached.length||i.sourcePage);
  }
  $('content-source-clear').addEventListener('click',function(){
    if(!state.interview)return;
    state.interview.photos=[];state.interview.sourcePage='';paintInterview();
  });
  $('assistant-history').addEventListener('toggle',function(){state.assistantOpen=$('assistant-history').open;});
  function advanceInterview(answer){
    var i=state.interview;if(!i||state.interviewWaiting)return;
    var q=questions(interviewType()),site=i.type==='site',edit=i.type==='edit';
    if(site&&i.step===0&&!answer)return;
    if(i.step>=q.length){
      if(answer)i.extra=[i.extra,answer].filter(Boolean).join('\n').slice(0,1600);
      i.pending='';paintInterview();return;
    }
    // Asked for the name, people often say more ("Leeds Chess Club, we meet Tuesdays at the Red Lion"): the name is the name and
    // the rest is read like a description, so it is not the heading, and nothing it says is asked again.
    if(site&&i.step===0&&!i.seed&&window.PocketSeed&&!window.PocketSeed.onlyName(answer)){var told=window.PocketSeed.name(answer);if(told.name&&answer.replace(/[.!\s]+$/,'')!==told.name&&answer.length>told.name.length+3){i.seed=answer;answer=told.name;}}
    i.answers[i.step]=answer;
    // The title is optional; the author can ask the model to suggest one.
    if(!site&&!edit&&i.step===0&&/^(?:not sure|no|i don['’]?t know|you decide|suggest (?:one|a title)|skip|nein|weiß nicht|weiss nicht|keine ahnung|egal|du entscheidest|schlag (?:einen|was|einen titel) vor|überspringen)[.!?]*$/i.test(answer))i.answers[0]='';
    i.step++;i.pending='';
    if(site&&i.kit){finishSite(i);return;}
    // After a description nothing it already says is asked again: a business is built at once (call button, hours, a request
    // form), anything else asks only what people should be able to do there.
    if(site&&i.step===1&&i.seed){if(seedSays(i.seed).business){finishSite(i);return;}i.step=3;}
    if(i.step>=q.length){if(site)finishSite(i);else paintInterview();return;}
    // Adapt the next checklist question with the chosen local/cloud model.
    // The fallback question remains available even when AI cannot respond.
    var step=i.step, fallback=q[step].question;
    if(edit||i.prompts[step]||!conversation().length){paintInterview();return;}
    state.interviewWaiting=true;
    paintInterview();
    native('interviewQuestion',{type:i.type,next:fallback,brief:conversation()}).then(function(res){
      if(state.interview!==i||i.step!==step)return;
      i.prompts[step]=res.question||fallback;
      state.interviewWaiting=false;saveLocal();
      if(!$('content-interview').hidden)paintInterview();
    }).catch(function(){
      if(state.interview!==i)return;
      state.interviewWaiting=false;
      if(!$('content-interview').hidden)paintInterview();
    });
  }
  function finishInterview(){
    var i=state.interview;if(!i||state.interviewWaiting)return;
    if(i.type==='site')return finishSite(i);
    if(i.type==='edit')return finishEdit(i);
    var type=interviewType(),brief=conversation(),pending=$('content-answer').value.trim();
    if(pending)brief.push({question:i.step<questions(type).length?actualQuestion(i,i.step):T('interview.additional'),answer:pending});
    if(!brief.length){errorToast(T('err.writeAbout'));return;}
    // Preserve the full brief in the local conversation, even if writing fails.
    i.pending=pending;saveLocal();
    var title=i.answers[0]|| (i.step===0?pending:'');
    if(title.length>70)title=state.modelReady?'':clipWords(title,70);
    var draft={collection:type.collection,content_type:type.id,title:title,intro:'',sections:[]};
    if(!state.modelReady){
      // No writing helper: the entry is exactly what the person answered, nothing is invented or thrown away.
      var answers=i.answers.slice();if(pending&&i.step<questions(type).length)answers[i.step]=pending;
      var slots=type.slots||[],said=answers.slice(1).filter(Boolean);
      if(pending&&i.step>=questions(type).length)said.push(pending);
      if(i.extra)said.push(i.extra);
      draft.title=title||clipWords(String(said[0]||i.seed||'').split('\n')[0],70);
      draft.intro=clipWords(answers[1]||i.seed||said[0]||draft.title,480);
      slots.forEach(function(slot,n){var a=answers[n+2];if(a&&draft.sections.length<5)draft.sections.push({title:slot.title,text:clipWords(a,950)});});
      if(pending&&i.step>=questions(type).length&&draft.sections.length<5)draft.sections.push({title:T('interview.more',null,siteLang()),text:clipWords(pending,950)});
      if(!draft.title){errorToast(T('err.writeAbout'));return;}
      if(i.parent)draft.parent=i.parent;
      i.pending=pending;saveLocal();
      runContent(draft,false,brief,i.sourcePage||'',i.photos||[]);
      return;
    }
    if(i.parent)draft.parent=i.parent;
    runContent(draft,true,brief,i.sourcePage||'',i.photos||[]);
  }
  function runContent(draft,polish,brief,sourcePage,sourcePhotos){
    if(state.historyBusy||state.screen==='loading'&&!state.editError)return;
    hideInterview();
    sourcePage=sourcePage||'';sourcePhotos=Array.isArray(sourcePhotos)?sourcePhotos.slice(0,3):[];
    state.jobContext={contentDraft:draft,polish:!!polish,brief:brief||[],sourcePage:sourcePage,sourcePhotos:sourcePhotos};
    return beginJob(draft.content_type==='blog-post'?T('load.writingArticle'):T('load.writingEntry'),draft.title||T('load.newEntry',{type:draft.content_type.replace(/-/g,' ')}),async function(){
      var request=native('createContent',{draft:draft,polish:!!polish,brief:brief||[],pageSlug:state.pageSlug,sourcePage:sourcePage,sourcePhotos:sourcePhotos});
      state.activeRequest=request.requestId;
      var res=await request;
      if(res.cancelled)return res;
      if(res.error||!res.plan)throw new Error(res.error||T('err.createEntry'));
      adopt(res.plan,res.bytes);
      if(res.pageSlug&&pageBySlug(res.pageSlug))state.pageSlug=res.pageSlug;
      state.selected=null;state.interview=null;
      rememberTurn(draft.title||T('agent.write',{type:draft.content_type}),sourcePage||state.pageSlug,'saved',T('agent.created'));
      saveLocal();
      return res;
    },'content');
  }
  $('content-type').addEventListener('change',function(){
    if(!state.interview||state.interviewWaiting)return;
    var id=$('content-type').value;
    if(id===state.interview.type)return;
    state.interview.type=id;state.interview.parent='';state.interview.step=0;state.interview.answers=[];state.interview.prompts=[];state.interview.pending='';paintInterview();
  });
  $('content-parent').addEventListener('change',function(){if(state.interview){state.interview.parent=$('content-parent').value;saveLocal();}});
  $('content-form').addEventListener('submit',function(event){
    event.preventDefault();var i=state.interview;if(!i||state.interviewWaiting)return;
    var answer=$('content-answer').value.trim();
    if(!answer)return;
    if(/^(?:please )?(?:write|draft|create) (?:it|the article|the post|the page|now)(?: now)?[.!]?$/i.test(answer)){ $('content-answer').value='';finishInterview();return;}
    if(answer.length>1600){errorToast(T('err.longMessage'));return;}
    advanceInterview(answer);
  });

  $('editor-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var words = $('editor-input').value.trim();
    if (!words) return;
    runUpdate(words, state.rewriteField);
  });
  $('sheet-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var words = $('sheet-input').value.trim();
    if (!words) { errorToast(T('err.writeWhat')); return; }
    // "guestbook" typed here is the guestbook (the switch the dashboard also has), not a text section called so.
    if (/^(?:a |the |my |ein |das |mein )?(?:guest ?book|gästebuch)[.!]?$/i.test(words)) { $('sheet-input').value = ''; closeSheet(); if (hasGuestbook()) toast(T('guest.already')); else guestbook('guestbookSet', { on: true }, T('guest.turnedOn')); return; }
    // The name of something the app has, typed here, is that thing (never a text section called so): friends, a gallery, prices, hours...
    var thing = state.addKind === 'page' ? '' : addByName(words);
    if (thing) { $('sheet-input').value = ''; if (thing === 'friends') { closeSheet(); openFollowing(); } else if (thing === 'gallery' || thing === 'video') addMedia(thing); else addKit(thing); return; }
    if (state.addKind === 'page' && !$('add-page-tile').hidden) {
      if (ownPages() >= 6) { errorToast(T('err.sixPages')); return; }
      // A name alone ("Prices") is the page's name, not also words on it (visitors saw "Prices" twice); words after it go on it.
      var named = textSection(words);
      addPage((named.title || words).slice(0, 70), named.title ? named.text : '');
    } else {
      var page = state.insertAt && pageBySlug(state.insertAt.slug) || currentPage();
      if (!page) { errorToast(T('err.pageGone')); return; }
      if (contentSectionCount(page) >= 5) { errorToast(T(FULL_PAGE)); return; }
      if (Array.from(words).length > 950) { errorToast(T('err.sectionLong')); return; }
      var at = Math.max(1, Math.min(page.paragraphs.length, state.insertAt ? state.insertAt.index : page.paragraphs.length));
      // Typed words go where expected: a short first line is the heading and the rest the words under it; otherwise all of it is the words.
      var split = textSection(words);
      page.paragraphs.splice(at, 0, split.text);
      if (page.sections) page.sections.splice(at - 1, 0, { title: split.title, kind: 'text' });
      state.pageSlug = page.slug;
      state.selected = { slug: page.slug, field: 'p', index: at };
      // Said once, so a name the app did not know is not mistaken for something it made.
      toast(T('add.asText'));
    }
    $('sheet-input').value = '';
    closeSheet();
    quietSave();
  });
  $('preset-build').addEventListener('click',function(){
    var preset=chosenPreset(),type=Presets.archetypes.find(function(t){return t.id===preset.archetype;});
    var words=$('home-input').value.trim()||(type?T('preset.create',{type:inSentence(type.label)}):T('preset.createPersonal'));
    runBuild(words);
  });

  // What a short line typed into the add bar means when it is the name of something the app has (English and German names).
  var ADD_NAMES = [
    ['friends', /^(?:friends|friend'?s sites|friends'? sites|freunde|freunde und freundinnen|meine freunde)$/],
    ['gallery', /^(?:gallery|galerie|photos|pictures|photo gallery|fotos|bilder|fotogalerie)$/],
    ['video', /^(?:video|videos)$/],
    ['prices', /^(?:prices|price list|pricing|preise|preisliste|preisübersicht)$/],
    ['hours', /^(?:opening hours|hours|öffnungszeiten|zeiten)$/],
    ['buttons', /^(?:buttons|call buttons|call and message buttons|anruf-?buttons|kontakt-?buttons)$/],
    ['callback', /^(?:request form|callback|call back|contact form|anfrageformular|kontaktformular|rückruf)$/],
    ['links', /^(?:links|link list|linkliste|meine links)$/],
    ['numbers', /^(?:numbers|zahlen)$/],
    ['dates', /^(?:dates|events|upcoming dates|termine|veranstaltungen)$/],
    ['timetable', /^(?:timetable|schedule|stundenplan|wochenplan)$/],
    ['timeline', /^(?:timeline|zeitleiste|lebenslauf)$/],
    ['quotes', /^(?:quotes|reviews|testimonials|stimmen|zitate|bewertungen)$/],
    ['questions', /^(?:faq|faqs|questions|questions and answers|fragen|fragen und antworten|häufige fragen)$/]
  ];
  function addByName(words) {
    var w = String(words).trim().toLowerCase().replace(/^(?:a|the|my|ein|eine|einen|mein|meine|meinen)\s+/, '').replace(/[.!]+$/, '');
    if (w.length > 40) return '';
    var hit = ADD_NAMES.find(function (n) { return n[1].test(w); });
    return hit ? hit[0] : '';
  }
  function textSection(words) {
    var lines = String(words).split(/\n+/), first = lines[0].trim(), rest = lines.slice(1).join('\n').trim();
    if (rest && first.length <= 80) return { title: first.replace(/[.:]$/, ''), text: rest };
    var m = /^([^.!?]{2,60}[.!?])\s+(\S[^]*)$/.exec(first);
    if (!rest && m) return { title: m[1].replace(/\.$/, ''), text: m[2] };
    if (!rest && first.length <= 60 && !/[.!?]$/.test(first)) return { title: first, text: '' };
    return { title: '', text: String(words).trim() };
  }
  function addPage(title, paragraph) {
    var slug = D.uniqueSlug(state.draft, D.slugify(title));
    state.draft.pages.push({ slug: slug, title: title, paragraphs: [paragraph.slice(0, 3500)] });
    state.pageSlug = slug;
    state.selected = { slug: slug, field: 'title' };
  }

  // The words chosen last in the block being edited: tapping the toolbar or the link field must not lose them.
  var lastRange = null;
  document.addEventListener('selectionchange', function () {
    var sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return;
    var r = sel.getRangeAt(0), host = r.commonAncestorContainer;
    host = host && (host.nodeType === 1 ? host : host.parentNode);
    if (host && host.closest && host.closest('#site-mount [contenteditable="true"]')) lastRange = r.cloneRange();
  });
  function showLinkBox() {
    var tb = document.querySelector('#site-mount .tb');
    if (!tb || tb.querySelector('.linkbox')) return;
    var sel = window.getSelection();
    var now = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0).cloneRange() : null;
    var editing = document.querySelector('#site-mount [contenteditable="true"]');
    state.linkRange = now || (lastRange && editing && editing.contains(lastRange.commonAncestorContainer) ? lastRange : null);
    if (!state.linkRange || state.linkRange.collapsed) { toast(T('link.choose')); return; }
    var box = el('div', 'linkbox');
    var input = el('input');
    input.type = 'url';
    input.placeholder = 'https://';
    input.setAttribute('aria-label', T('link.address'));
    var ok = el('button');
    ok.type = 'button';
    ok.dataset.cmd = 'apply-link';
    ok.textContent = 'OK';
    box.append(input, ok);
    tb.appendChild(box);
    input.addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); applyLink(); } });
    input.focus();
  }
  function applyLink() {
    var input = document.querySelector('#site-mount .linkbox input');
    var url = input ? input.value.trim() : '';
    if (!D.safeHttpUrl(url)) { toast(T('link.bad')); return; }
    // Only the chosen words become the link: they are wrapped by hand, not by the browser's command (which could take the whole block).
    var range = state.linkRange, host = document.querySelector('#site-mount [contenteditable="true"]');
    if (range && host && host.contains(range.commonAncestorContainer) && !range.collapsed) {
      var a = document.createElement('a');
      a.href = url; a.rel = 'noopener noreferrer';
      a.appendChild(range.extractContents());
      Array.prototype.slice.call(a.querySelectorAll ? a.querySelectorAll('a') : []).forEach(function (inner) { while (inner.firstChild) inner.parentNode.insertBefore(inner.firstChild, inner); inner.parentNode.removeChild(inner); });
      range.insertNode(a);
    }
    state.linkRange = null; lastRange = null;
    var box = document.querySelector('#site-mount .linkbox');
    if (box) box.remove();
    flushEditable();
  }

  function copyText(text, okMessage) {
    native('copy', { text: text }).then(function () { toast(okMessage || T('toast.copied')); });
  }
  async function dictate(input) {
    if (!input) return;
    var previous = input.placeholder;
    input.placeholder = T('dictate.listening');
    var res = await native('dictate', {});
    input.placeholder = previous;
    if (res.error) toast(res.error);
    else if (res.text) input.value = res.text;
  }
  // "If you lose your phone": the recovery words and backup file in plain words; the buttons open the phone's own dialogs.
  // The app's language: kept here and told to the phone side, which words notifications with it even when the app is closed.
  // The page is loaded again so every word, date and number is in the new language at once.
  function setLanguage(choice) {
    try { localStorage.setItem('pocketweb.lang', choice); } catch (e) {}
    $('lang-sheet').hidden = true;
    Promise.resolve(native('language', { lang: choice })).catch(function () {}).then(function () { flushEditable(); return saveQueue; }).then(function () { location.reload(); });
  }
  // Where this site is hosted. The phone knows (Hosts.kt); every {host} in the app's words follows it.
  function takeHost(view) {
    state.host = view;
    if (!/^[a-z0-9.-]+$/.test(view.host || '') || I18N.host === view.host) return;
    I18N.host = view.host;
    // The two static words that name it.
    document.querySelectorAll('[data-t="h.address"],[data-t="h.list-more.for-shops-and-local"]').forEach(function (n) { n.textContent = T(n.dataset.t); });
  }
  var hostBusy = false, hostTo = '', hostCan = {};
  function openHost() {
    $('host-sheet').hidden = false;
    $('host-input').value = ''; $('host-note').textContent = ''; $('domain-note').textContent = ''; $('host-who').textContent = '';
    $('domain-input').value = (state.host && state.host.domain) || '';
    hostTo = ''; hostCan = {};
    paintHost();
    // What the host says about itself: who runs it, and whether it takes domains.
    native('hostAsk', {}).then(function (res) {
      if (!res || res.error) return;
      hostCan = res; if (res.view) takeHost(res.view);
      $('host-who').textContent = hostWords(res);
      paintHost();
    });
  }
  function hostWords(res) { return [res.operator ? T('host.runBy', { host: res.host, who: res.operator }) : '', res.contact ? T('host.contact', { contact: res.contact.replace(/^https:\/\//, '') }) : ''].filter(Boolean).join(' '); }
  function paintHost() {
    var h = state.host || {};
    $('host-now').textContent = T('host.now');
    $('host-offer').hidden = !hostTo;
    $('host-look').disabled = $('host-go').disabled = $('domain-check').disabled = hostBusy;
    if (h.waiting && h.waiting.length && !$('host-note').textContent) $('host-note').textContent = T('host.waiting', { old: I18N.list(h.waiting) });
    // Shown when this host takes domains, or one is set already (so it can be taken off again).
    $('domain-form').hidden = !hostCan.domains && !h.domain;
    $('domain-drop').hidden = !h.domain;
    $('domain-check').textContent = T(h.domain ? 'host.checkAgain' : 'h.domain-check');
    var box = $('domain-records'), para = function (cls, text) { var p = el('p', cls); p.textContent = text; return p; };
    box.hidden = !h.domain; box.textContent = '';
    if (!h.domain) return;
    box.append(para('id-state', T(h.domain_live ? 'host.domainLive' : 'host.domainSet', { domain: h.domain })));
    var record = function (text, value) { var b = el('button', 'rec'); b.textContent = text; b.type = 'button'; b.dataset.copy = value; b.setAttribute('aria-label', T('host.copy', { text: text })); box.append(b); };
    record('TXT  _pocketweb.' + h.domain + '  →  pocketweb-site=' + h.id, 'pocketweb-site=' + h.id);
    var points = hostCan.points || [];
    // A bare domain cannot have a CNAME at most providers: with addresses to point at, those are named too.
    record('CNAME  ' + h.domain + '  →  ' + homeHost(), homeHost());
    if (points.length) { box.append(para('', T('host.orAddress'))); points.forEach(function (ip) { record((ip.indexOf(':') < 0 ? 'A  ' : 'AAAA  ') + h.domain + '  →  ' + ip, ip); }); }
    else if (h.domain.split('.').length === 2) box.append(para('', T('host.bareDomain')));
  }
  $('host-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var typed = $('host-input').value.trim();
    if (hostBusy || !typed) return;
    hostBusy = true; hostTo = ''; $('host-note').textContent = T('host.looking'); paintHost();
    native('hostAsk', { host: typed }).then(function (res) {
      hostBusy = false;
      if (!res || res.error || res.host === homeHost()) { $('host-note').textContent = res && res.error ? res.error : T('host.already'); paintHost(); return; }
      hostTo = res.host;
      $('host-note').textContent = '';
      // Said before the move, not after: what comes along, what starts anew, and who runs the place.
      var name = claimedName();
      $('host-said').textContent = [hostWords(res), T('host.keeps', { host: homeHost() }), name ? T(res.names === false ? 'host.noNames' : 'host.nameToo', { name: name, to: res.host }) : '', T('host.anew')].filter(Boolean).join(' ');
      $('host-go').textContent = T('host.go', { to: res.host });
      paintHost();
    });
  });
  function moveHost() {
    if (hostBusy || !hostTo) return;
    var from = homeHost(), to = hostTo;
    hostBusy = true; $('host-note').textContent = T('host.moving', { to: to }); paintHost();
    native('hostMove', { host: to }).then(function (res) {
      hostBusy = false;
      if (!res || res.error) { $('host-note').textContent = res ? res.error : ''; paintHost(); return; }
      hostTo = ''; $('host-input').value = '';
      takeHost(res.view);
      if (res.public_address) state.publicAddress = res.public_address;
      if (state.hosting && state.visibility !== 'link') state.liveUrl = res.public_address || state.liveUrl;
      state.address = claimedName() || state.address; nameChecked = {};
      if (res.listed) { state.listing = {}; fillListing(); }
      saveLocal();
      $('host-note').textContent = [T('host.moved', { address: plainLink(state.publicAddress) }), res.told ? T('host.leads', { old: from }) : T('host.waiting', { old: from }), res.name_lost ? T('host.nameLost', { name: res.name_lost, to: to }) : '', res.listed ? T('host.listAgain') : '', state.host.domain ? T('host.domainNext', { domain: state.host.domain }) : ''].filter(Boolean).join(' ');
      hostCan = {}; $('host-who').textContent = '';
      paintHost();
      native('hostAsk', {}).then(function (said) { if (said && !said.error) { hostCan = said; $('host-who').textContent = hostWords(said); } paintHost(); });
      if (state.screen === 'home') renderDash(); else if (state.screen === 'publish') paintAddress(); else if (state.screen === 'published') renderPublished();
    });
  }
  $('domain-form').addEventListener('submit', function (event) { event.preventDefault(); var typed = $('domain-input').value.trim(); if (typed) setDomain(typed); });
  function setDomain(domain) {
    if (hostBusy) return;
    hostBusy = true; $('domain-note').textContent = T('host.looking'); paintHost();
    native('domainSet', { domain: domain }).then(function (res) {
      hostBusy = false;
      if (!res || res.error) { $('domain-note').textContent = res ? res.error : ''; paintHost(); return; }
      takeHost(res.view);
      if (res.public_address) { state.publicAddress = res.public_address; if (onWeb(state.liveUrl)) state.liveUrl = res.public_address; }
      $('domain-input').value = state.host.domain || '';
      $('domain-note').textContent = res.why || '';
      saveLocal(); paintHost();
      if (state.screen === 'home') renderDash();
    });
  }
  async function showIdentity() {
    $('menu-pop').hidden = true;
    $('identity').hidden = false;
    var res = await native('identity', {});
    $('identity-key').textContent = (res && res.public_key) || '';
  }
  function openRename() {
    if (!state.draft || state.preview) return;
    flushEditable();
    $('rename-input').value = state.draft.site_title || '';
    $('rename-mark').value = typeof state.draft.mark === 'string' ? state.draft.mark : '✳';
    countName();
    $('rename-sheet').hidden = false;
    $('rename-input').focus();
  }
  $('look-extras').addEventListener('change', function (event) { var s = event.target.closest('[data-look-extra]'); if (s) { var one = {}; one[s.dataset.lookExtra] = s.value; dress(one); } });
  // The look by hand: one of the app's palettes and layouts, no AI. Colours set by hand earlier give way to the palette.
  function openLook() {
    if (!state.draft) return;
    flushEditable();
    var colors = $('look-colors'), layouts = $('look-layouts'), now = state.plan || {};
    colors.textContent = ''; layouts.textContent = '';
    var styles = (now.design || {}).styles || {}, world = styles['page.world'] && styles['page.world'] !== 'none' ? styles['page.world'] : 'none';
    // The whole style first, plain and modern before all others: the retro worlds are a choice, never the default.
    var worlds = $('look-worlds'); worlds.textContent = '';
    [{ id: 'none', themes: ['minimal'] }].concat(Retro.worlds).forEach(function (w) {
      var t = Presets.themes.find(function (x) { return x.id === w.themes[0]; }) || Presets.themes[0], on = world === w.id;
      var b = el('button', 'look-swatch' + (on ? ' on' : '')); b.type = 'button'; b.dataset.lookWorld = w.id; b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.style.setProperty('--sw-bg', t.bg); b.style.setProperty('--sw-ink', t.ink); b.style.setProperty('--sw-accent', t.accent);
      var name = el('span'); name.textContent = T('look.world.' + w.id);
      if (w.id === 'none') { var plain = el('i'); plain.setAttribute('aria-hidden', 'true'); b.append(plain, name); }
      else { var pic = el('div', 'look-pic'); pic.setAttribute('aria-hidden', 'true'); pic.innerHTML = (Retro.art[(Retro.stickers[w.mixes[0].stickers] || ['star'])[0]] || Retro.art.star).svg; b.append(pic, name); }
      worlds.appendChild(b);
    });
    $('look-again').hidden = world === 'none';
    var extras = $('look-extras'); extras.textContent = '';
    [['effect', 'page.effect'], ['heading', 'heading.effect'], ['stickers', 'hero.stickers'], ['divider', 'page.divider'], ['trail', 'page.trail'], ['pattern', 'page.pattern']].forEach(function (x) {
      var row = el('label', 'look-extra'), name = el('span'), select = el('select'); name.textContent = T('look.' + x[0]); select.dataset.lookExtra = x[0];
      Design.registry.find(function (r) { return r.key === x[1]; }).type.slice(5).split(',').forEach(function (v) { option(select, v, T(v === 'none' ? 'look.none' : 'look.' + x[0] + '.' + v)); });
      select.value = styles[x[1]] || 'none'; row.append(name, select); extras.appendChild(row);
    });
    // A world brings its own colours along; the everyday palettes stay on offer in it, and the other way round they are not needed.
    Presets.themes.filter(function (t) { return !t.retro || world !== 'none' || now.theme === t.id; }).sort(function (a, b) { return world === 'none' ? 0 : (b.retro ? 1 : 0) - (a.retro ? 1 : 0); }).forEach(function (t) {
      var b = el('button', 'look-swatch' + (now.theme === t.id ? ' on' : '')); b.type = 'button'; b.dataset.lookTheme = t.id;
      b.setAttribute('aria-pressed', now.theme === t.id ? 'true' : 'false');
      b.style.setProperty('--sw-bg', t.bg); b.style.setProperty('--sw-ink', t.ink); b.style.setProperty('--sw-accent', t.accent);
      var dot = el('i'); dot.setAttribute('aria-hidden', 'true'); var name = el('span'); name.textContent = presetLabel('themes', t);
      b.append(dot, name); colors.appendChild(b);
    });
    var layout = (now.design || {}).layout || 'grid';
    Presets.layouts.forEach(function (l) {
      var b = el('button', 'look-layout' + (layout === l.id ? ' on' : '')); b.type = 'button'; b.dataset.lookLayout = l.id;
      if (world !== 'none') b.classList.remove('on');
      b.setAttribute('aria-pressed', world === 'none' && layout === l.id ? 'true' : 'false');
      var name = el('b'); name.textContent = presetLabel('layouts', l); var about = el('small'); about.textContent = localized('preset.layouts.' + l.id + '.about', l.description);
      b.append(name, about); layouts.appendChild(b);
    });
    $('look-title').textContent = T('h.editor-dock.change-the-look');
    $('look-sheet').hidden = false;
  }
  // A style or one playful part: the engine puts the look together, as it does for the AI (retro.rs apply).
  function dress(look) {
    if (!state.plan) return;
    saveQueue.then(function () { return native('structure', { action: 'look', look: look }); }).then(function (res) {
      if (!res || res.error) { errorToast((res && res.error) || T('err.save')); return; }
      if (res.plan) adopt(res.plan);
      renderEditor();
      if (state.screen === 'editor' && !$('look-sheet').hidden) openLook();
    });
  }
  function setLook(change) {
    if (!state.plan) return;
    var plan = JSON.parse(JSON.stringify(state.plan));
    plan.design = plan.design || {};
    if (change.theme) {
      plan.theme = change.theme;
      ['background', 'foreground', 'accent', 'card', 'soft'].forEach(function (k) { delete plan.design[k]; });
      if (plan.design.styles) ['page.background', 'page.color', 'accent.color', 'card.background', 'secondary.background'].forEach(function (k) { delete plan.design.styles[k]; });
    }
    // A layout is a choice for the plain, modern look: it ends the world that would hide it.
    if (change.layout) { plan.design.layout = change.layout; if (plan.design.styles) delete plan.design.styles['page.world']; }
    saveQueue.then(function () { return native('save', { plan: plan }); }).then(function (res) {
      if (!res || res.error) return;
      adopt(res.plan || plan, res.bytes);
      renderEditor();
      // The sheet is refreshed only while it is still open on the editor: closed, or Publish tapped meanwhile, it stays closed.
      if (state.screen === 'editor' && !$('look-sheet').hidden) openLook();
    });
  }
  // The site's language, chosen where it is published: visitors get its menus, forms and dates in it (plan.lang).
  $('site-lang').addEventListener('change', function () {
    if (!state.plan) return;
    var plan = JSON.parse(JSON.stringify(state.plan)); plan.lang = $('site-lang').value;
    saveQueue.then(function () { return native('save', { plan: plan }); }).then(function (res) {
      if (!res || res.error) { toast(T('lang.siteFailed')); renderPublish(); return; }
      adopt(res.plan || plan, res.bytes);
      if (state.screen === 'publish') renderPublish();
    });
  });
  // One photo of a gallery: earlier, later, or out of the gallery (Undo brings it back).
  // The caption of one photo is its description (plan.alt): shown under it on the site and read out to people who cannot see it.
  var captionFor = '';
  $('caption-form').addEventListener('submit', function (event) {
    event.preventDefault();
    $('caption-sheet').hidden = true;
    if (!state.plan || !captionFor) return;
    var plan = JSON.parse(JSON.stringify(state.plan)), text = $('caption-input').value.trim();
    plan.alt = {}; plan.alt[captionFor] = text;
    saveQueue.then(function () { return native('save', { plan: plan }); }).then(function (res) {
      if (!res || res.error) return;
      adopt(res.plan || plan, res.bytes); renderEditor();
    });
  });
  function movePhoto(action, index, n) {
    var page = currentPage();
    if (!page || !state.plan) return;
    if (action === 'caption') {
      var sec = ((pageBySlug(page.slug) || {}).sections || [])[index] || {}, all = [];
      [sec.image].concat(sec.images || []).forEach(function (p) { if (p && all.indexOf(p) < 0) all.push(p); });
      captionFor = all[n] || ''; if (!captionFor) return;
      $('caption-input').value = (state.plan.alt || {})[captionFor] || '';
      $('caption-sheet').hidden = false; $('caption-input').focus();
      return;
    }
    flushEditable();
    var plan = JSON.parse(JSON.stringify(state.plan)), saved = (plan.pages || []).find(function (p) { return p.slug === page.slug; });
    var section = saved && (saved.sections || [])[index];
    if (!section) return;
    var photos = [];
    [section.image].concat(section.images || []).forEach(function (p) { if (p && photos.indexOf(p) < 0) photos.push(p); });
    if (n < 0 || n >= photos.length) return;
    if (action === 'remove') photos.splice(n, 1);
    else { var to = action === 'left' ? n - 1 : n + 1; if (to < 0 || to >= photos.length) return; photos.splice(to, 0, photos.splice(n, 1)[0]); }
    section.images = photos; if (photos.length) section.image = photos[0]; else delete section.image;
    saveQueue.then(function () { return native('save', { plan: plan }); }).then(function (res) {
      if (!res || res.error) return;
      adopt(res.plan || plan, res.bytes); state.selected = null; renderEditor();
      if (action === 'remove') toast(T('photo.removed'));
    });
  }
  // The top photo of Home: chosen on the phone, or removed (the drawing comes back).
  function setCover(action) {
    if (!state.plan) return;
    flushEditable();
    if (action === 'pick') { saveQueue.then(function () { return native('addMedia', { kind: 'photo', field: 'site:cover' }); }).then(function (res) { if (res && res.message) toast(res.message); }); return; }
    var plan = JSON.parse(JSON.stringify(state.plan)); plan.cover = '';
    saveQueue.then(function () { return native('save', { plan: plan }); }).then(function (res) {
      if (!res || res.error) return;
      adopt(res.plan || plan, res.bytes); renderEditor(); toast(T('cover.removed'));
    });
  }
  // Sections by hand: up, down, a photo into it, remove. Nothing here needs a writing helper.
  function sectionTool(action, index) {
    var page = currentPage();
    if (!page) return;
    flushEditable();
    var section = (page.sections || [])[index] || {};
    // A gallery (or the kit's "add your pictures here" section) takes the photos into its gallery, several at once.
    var many = section.kind === 'gallery' || (section.images || []).length > 0 || /photo button/.test(String(section.text || ''));
    if (action === 'photo' && many && ((section.images || []).length + (section.image ? 1 : 0)) >= 12) { errorToast(T('err.galleryFull12')); return; }
    if (action === 'photo') { saveQueue.then(function () { return native('addMedia', many ? { kind: 'gallery', field: page.slug + ':section:' + index + ':images' } : { kind: 'photo', field: page.slug + ':section:' + index + ':image' }); }).then(function (res) { if (res && res.message) toast(res.message); }); return; }
    if (action === 'shape') {
      section.styles = Object.assign({}, section.styles || {});
      if (section.styles['gallery.shape'] === 'original') delete section.styles['gallery.shape']; else section.styles['gallery.shape'] = 'original';
      page.sections[index] = section;
      renderEditor(); quietSave();
      return;
    }
    if (action === 'grid') {
      var next = { feature: 'two', two: 'three', three: 'feature' }[(section.styles || {})['gallery.grid'] || 'feature'];
      section.styles = Object.assign({}, section.styles || {});
      if (next === 'feature') delete section.styles['gallery.grid']; else section.styles['gallery.grid'] = next;
      page.sections[index] = section;
      renderEditor(); quietSave();
      return;
    }
    // Removing a section asks nothing: it goes at once and the toast offers Undo.
    var verb = { up: 'up', down: 'down', remove: 'delete-section' }[action];
    if (!verb) return;
    saveQueue.then(function () { return native('structure', { action: verb, slug: page.slug, index: index }); }).then(function (res) {
      if (!res || res.error || !res.plan) return;
      adopt(res.plan); state.selected = null; renderEditor();
      if (action === 'remove') toast(T('section.removed', { name: String(section.title || '').replace(/\*/g, '') || T('h.sheet.text') }), { label: T('h.editor-undo.undo'), run: function () { travelHistory('undo'); } });
    });
  }
  function pageTool(action) {
    var page = currentPage();
    if (!page || page.slug === 'home' || page.parent) return;
    flushEditable();
    if (action === 'delete-page' && !window.confirm(T('page.removeConfirm', { page: String(page.nav || page.title).replace(/\*/g, '') }))) return;
    saveQueue.then(function () { return native('structure', { action: action, slug: page.slug }); }).then(function (res) {
      if (!res || res.error || !res.plan) return;
      adopt(res.plan);
      if (action === 'delete-page') state.pageSlug = 'home';
      state.selected = null; renderEditor();
    });
  }
  // Back in the editor goes up one page first: an entry to its list, a page to Home; only Home leaves the editor.
  function pageUp() {
    var page = currentPage(), home = state.draft && (pageBySlug('home') || state.draft.pages[0]);
    if (state.screen !== 'editor' || state.preview || !page || !home || page.slug === home.slug) return false;
    flushEditable(); clearRewrite();
    state.pageSlug = page.parent && pageBySlug(page.parent) ? page.parent : home.slug;
    state.selected = null; renderEditor();
    return true;
  }
  // The phone's Back button (MainActivity.onBackPressed): close what is open on top, else one screen back. False only on home: the app leaves.
  function goBack() {
    if (!$('poster').hidden) { $('poster').hidden = true; return true; }
    if (!$('menu-pop').hidden) { $('menu-pop').hidden = true; $('menu-btn').setAttribute('aria-expanded', 'false'); return true; }
    if (!$('post-sheet').hidden) { if (!postBusy) closePost(true); return true; }
    if (!$('rows-sheet').hidden) { $('rows-sheet').hidden = true; rowsEdit = null; return true; }
    var sheets = ['terms-sheet', 'report-sheet', 'look-sheet', 'rename-sheet', 'caption-sheet', 'helper-sheet', 'host-sheet', 'lang-sheet', 'identity', 'sign-sheet', 'knock-sheet', 'follow-sheet', 'fpost-sheet'];
    for (var n = 0; n < sheets.length; n++) if (!$(sheets[n]).hidden) { $(sheets[n]).hidden = true; return true; }
    var link = document.querySelector('#site-mount .linkbox');
    if (link) { link.remove(); return true; }
    if (!$('content-interview').hidden) { if (state.interview && state.interview.type === 'site') siteBack(); else { rememberInterview(); hideInterview(); } return true; }
    if (!$('sheet').hidden) { closeSheet(); return true; }
    if (state.screen === 'loading') { if (state.editError) cancelJob(); else toast(T('load.still')); return true; }
    if (state.screen === 'editor' && state.preview) { state.preview = false; renderEditor(); return true; }
    if (state.screen === 'editor' && pageUp()) return true;
    if (state.screen === 'editor') { flushEditable(); clearRewrite(); show('home'); return true; }
    if (state.screen === 'publish') { show('editor'); return true; }
    if (state.screen === 'published' || state.screen === 'following') { show('home'); return true; }
    return false;
  }
  async function doPublish(opts) {
    var restore = !!(opts && opts.restore);
    if (state.names && state.visibility !== 'link' && state.address && !nameShapeOk(state.address)) {
      paintName(T(NAME_SHAPE));
      toast(T('name.first'));
      $('site-name').focus();
      return;
    }
    if (!agreed(function () { doPublish(opts); })) return;
    var res = await native('publish', {
      address: state.address || D.addressFromTitle(state.draft.site_title),
      visibility: state.visibility,
      keep_awake: state.keepAwake,
      restore: restore
    });
    if (res.error) { errorToast(res.error); return; }
    state.published = true;
    state.newSite = false; state.down = false; state.changed = false; state.restored = restore;
    $('toast').hidden = true;
    // Brought back as it was: whether edits made since are still to publish is the phone's answer.
    if (restore) native('served', {}).then(function (r) { if (r && typeof r.changed === 'boolean') { state.changed = r.changed; if (state.screen === 'published') renderPublished(); } });
    state.sequence = res.sequence || state.sequence;
    if (res.bytes) state.bytes = res.bytes;
    applyHost(res);
    saveLocal();
    show('published');
    offerBackup();
    // A listing held while the site was off goes back to the directory.
    if (state.heldListing) { var held = state.heldListing; native('listingSet', held).then(function (r) { if (r && !r.error) { state.heldListing = null; state.listing = r.listing || held; fillListing(); saveLocal(); } }); }
    // The site is up at its long link; now ask for the short name.
    if (state.names && state.visibility !== 'link') native('claimName', { name: state.address || '' }).then(function (named) {
      if (named && named.ok) refreshHost();
    });
  }

  function applyStatus(st) {
    if (!st || st.error) return;
    applyAbilities(st);
    if(st.public_address)state.publicAddress=st.public_address;
    updateHistory(st);
    // What visitors get belongs to the phone, not to the pages being made: also between two sites, when an earlier one is online.
    state.sequence = st.sequence || 0;
    if (!st.draft || !st.draft.pages || !st.draft.pages.length) {
      state.plan = null;
      state.draft = null;
      state.pageSlug = null;
      state.selected = null;
      state.published = false;
      state.hosting = false;
      return;
    }
    rememberNewMedia(state.plan,st.draft);
    state.plan = st.draft;
    pruneRecentMedia(st.draft);
    state.draft = D.draftFromPlan(st.draft);
    state.pageSlug = (pageBySlug(state.pageSlug)&&state.pageSlug) || (state.draft.pages[0] && state.draft.pages[0].slug);
    state.published = !!st.published;
    state.bytes = st.bytes || 0;
    if (st.prefs) {
      if (st.prefs.address) state.address = st.prefs.address;
      if (st.prefs.visibility) state.visibility = st.prefs.visibility;
      if (typeof st.prefs.keep_awake === 'boolean') state.keepAwake = st.prefs.keep_awake;
    }
    if (!state.address && state.draft) state.address = claimedName() || D.addressFromTitle(state.draft.site_title);
    applyHost(st);
  }

  var nativeKb = 0;
  var measuredKb = 0;
  var viewportBase = Number(window.innerHeight) || 0;
  function revealEditable(node) {
    var mount = $('site-mount');
    if (!node || !node.getBoundingClientRect || !mount.getBoundingClientRect) return;
    var rect = node.getBoundingClientRect(), canvas = mount.getBoundingClientRect();
    var margin = 16;
    if (rect.top < canvas.top + margin) mount.scrollTop += rect.top - canvas.top - margin;
    else if (rect.bottom > canvas.bottom - margin) mount.scrollTop += Math.min(rect.top - canvas.top - margin, rect.bottom - canvas.bottom + margin);
  }
  // Android's own Cut/Copy/Paste bar floats above a text selection, right where the app bar sits; drop the app bar below the block while a range is selected.
  function placeToolbar() {
    var tb = document.querySelector('#site-mount .tb'), node = document.querySelector('#site-mount [contenteditable="true"]');
    if (!tb || !node || tb.querySelector('.linkbox')) return;
    var sel = window.getSelection && window.getSelection();
    var below = !!(sel && sel.rangeCount && !sel.isCollapsed && node.contains(sel.anchorNode));
    tb.classList.toggle('below', below);
    if (!below) return;
    var mount = $('site-mount'), rect = node.getBoundingClientRect(), canvas = mount.getBoundingClientRect();
    var over = rect.bottom + 84 - canvas.bottom;
    if (over > 0) mount.scrollTop += Math.max(0, Math.min(over, rect.top - canvas.top - 16));
  }
  document.addEventListener('selectionchange', placeToolbar);
  // The system's bar at the bottom of the screen; the keyboard lies over it.
  var edge = 0;
  function applyKeyboard() {
    var vv = window.visualViewport;
    var height = Number(window.innerHeight) || 0;
    var overlap = vv ? Math.max(0, Math.round(height - vv.height - vv.offsetTop)) : 0;
    // adjustResize may already have shrunk the viewport. Only compensate
    // for the part of the native IME inset not accounted for by that resize.
    if (!nativeKb && overlap === 0 && !document.documentElement.classList.contains('keyboard-open')) viewportBase = height;
    var shrunk = Math.max(0, viewportBase - height);
    var next = Math.max(overlap, nativeKb - shrunk, measuredKb, 0);
    var open = nativeKb > 0 || overlap > 0 || measuredKb > 0 || shrunk > 100 && document.activeElement && (document.activeElement.isContentEditable || /INPUT|TEXTAREA/.test(document.activeElement.tagName || ''));
    if (!open) viewportBase = height;
    document.documentElement.style.setProperty('--kb', next + 'px');
    document.documentElement.style.setProperty('--sab', (open ? 14 : Math.max(14, edge)) + 'px');
    var node = document.activeElement;
    document.documentElement.classList.toggle('keyboard-open', !!open);
    document.documentElement.classList.toggle('editing-text', !!(open && node && node.isContentEditable && state.screen === 'editor' && !state.rewriteField));
    if (node && node.isContentEditable && open) setTimeout(function () {
      if (document.activeElement === node) revealEditable(node);
    }, 60);
  }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', applyKeyboard);
  if (window.addEventListener) window.addEventListener('resize', applyKeyboard);
  document.addEventListener('focusin', function (event) {
    applyKeyboard();
    var node = event.target;
    if (node && node.isContentEditable && node.classList && (node.classList.contains('s-starter') || node.classList.contains('s-note') || node.classList.contains('s-pick')) && window.getSelection && document.createRange) {
      var range = document.createRange(); range.selectNodeContents(node);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    }
  });
  // One sheet at a time, and messages never over a sheet: while a sheet is up the notices stack sits at the top, and every sheet
  // stops below it (--notices-h). Whatever opens a sheet, this holds.
  (function sheets() {
    if (typeof MutationObserver !== 'function' || !document.querySelectorAll) return;
    var all = Array.prototype.slice.call(document.querySelectorAll('.id-sheet')), notices = $('notices'), root = document.documentElement;
    var fit = function () { root.style.setProperty('--notices-h', (notices.offsetHeight || 0) + 'px'); };
    var watch = new MutationObserver(function (changes) {
      changes.forEach(function (m) { if (!m.target.hidden) all.forEach(function (o) { if (o !== m.target) o.hidden = true; }); });
      root.classList.toggle('sheet-up', all.some(function (x) { return !x.hidden; }));
      fit();
    });
    all.forEach(function (x) { watch.observe(x, { attributes: true, attributeFilter: ['hidden'] }); });
    new MutationObserver(fit).observe(notices, { attributes: true, childList: true, subtree: true, characterData: true });
    if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(notices);
  })();
  window.__pocket = {
    // After the owner confirmed in a native dialog (the recovery words written down): read the phone's status again.
    refreshHost: function () { refreshHost(); },
    state: state,
    clock24: clock24,
    show: show,
    setEdge: function (bottom, top) { edge = Number(bottom) || 0; top = Number(top) || 0; document.documentElement.style.setProperty('--edge-top', top + 'px'); document.documentElement.style.setProperty('--sat', (top ? top + 8 : 6) + 'px'); applyKeyboard(); },
    setKeyboard: function (px, measured) {
      nativeKb = Math.max(0, Number(px) || 0);
      measuredKb = Math.max(0, Number(measured) || 0);
      applyKeyboard();
    },
    compose: compose,
    news: function (payload) { try { news(typeof payload === 'string' ? JSON.parse(payload) : payload); } catch (e) {} },
    models: function () { state.modelHint = false; if (state.screen === 'editor') $('model-hint').hidden = true; checkModels(); },
    back: goBack,
    note: function (message, isError) {
      if (isError) errorToast(String(message || ''));
      else toast(String(message || ''));
    },
    onProgress: function (payload) {
      var data;
      try { data = typeof payload === 'string' ? JSON.parse(payload) : payload; } catch (e) { return; }
      if (!data || state.screen !== 'loading' || state.editError || data.id !== state.activeRequest) return;
      var marks = [5, 25, 50, 75, 90];
      state.p = Math.max(state.p, marks[data.phase] || 5);
      state.phaseMessage = data.message || '';
      if(data.preview&&Array.isArray(data.preview.pages))paintLoadingPreview(data.preview,data.pageSlug,true);
      paintProgress();
    },
    onPlan: function (payload) {
      var data = payload;
      if (typeof payload === 'string') {
        try { data = JSON.parse(payload); } catch (e) { return; }
      }
      if (!data || !data.draft || !data.draft.pages || state.screen === 'loading') return;
      updateHistory(data);
      rememberNewMedia(state.plan,data.draft);
      state.plan = data.draft;
      state.draft = D.draftFromPlan(data.draft);
      saveLocal();
      if (!state.pageSlug) state.pageSlug = state.draft.pages[0].slug;
      if (state.screen === 'editor' || state.screen === 'publish') show(state.screen);
      else if (state.screen === 'home') renderHome();
    },
    reload: function () {
      native('status', {}).then(function (st) {
        applyStatus(st);
        if (state.screen === 'editor') renderEditor();
      });
    },
    loadDraft: function (draft, address) {
      state.draft = draft;
      state.pageSlug = draft.pages[0].slug;
      state.address = address || D.addressFromTitle(draft.site_title);
      state.saved = true;
      state.preview = false;
      state.selected = { slug: state.pageSlug, field: 'title' };
      state.bytes = JSON.stringify(draft).length;
      saveLocal();
      show('editor');
    },
    freeze: function (percent, prompt) {
      state.prompt = prompt || 'Build a website for a father of two teenagers.';
      state.p = percent;
      state.hold = true;
      state.editError = null;
      state.subIndex = 1;
      show('loading');
      $('load-prompt').textContent = '“' + state.prompt + '”';
      $('load-title').textContent = T('h.load-title');
      paintProgress();
    },
    openSheet: function () {
      show('editor');
      openSheet(T('sheet.addTo', { page: String(currentPage().title).replace(/\*/g, '') }), false);
    }
  };

  applyStatus(loadLocal() && {
    draft: loadLocal().plan || (loadLocal().draft && D.mergeDraft(null, loadLocal().draft)),
    published: loadLocal().published,
    bytes: loadLocal().bytes,
    sequence: loadLocal().sequence,
    prefs: { address: loadLocal().address, visibility: loadLocal().visibility, keep_awake: loadLocal().keepAwake }
  });
  var stored=loadLocal()||{};
  state.heldListing=stored.heldListing||null;
  // What counts as new on the dashboard this time: what came after the app was last opened, fixed for the session. On a first
  // start nothing came before, so nothing is "since you last looked".
  state.since = Number(stored.lookedAt) || Math.floor(Date.now() / 1000);
  state.lookedAt = Math.floor(Date.now() / 1000);
  state.broughtSeen = Array.isArray(stored.broughtKnown) ? stored.broughtKnown : null;
  state.marks = stored.marks && typeof stored.marks === 'object' ? stored.marks : {};
  state.handled = Array.isArray(stored.handled) ? stored.handled : [];
  state.titles = stored.titles && typeof stored.titles === 'object' ? stored.titles : {};
  state.backupOffered = !!stored.backupOffered;
  // The owner's own quick answers to requests, the country of local customer numbers (asked once), a site started new and not published yet.
  state.replies = Array.isArray(stored.replies) ? stored.replies.filter(function (x) { return typeof x === 'string' && x; }).slice(0, 3) : [];
  state.phoneCountry = typeof stored.phoneCountry === 'string' ? stored.phoneCountry : '';
  state.newSite = !!stored.newSite;
  state.broughtKnown = state.broughtSeen;
  if(state.draft){
    if(Array.isArray(stored.agentHistory))state.agentHistory=stored.agentHistory.filter(function(t){return t&&typeof t.request==='string';}).slice(-12);
    if(stored.recentMedia&&Array.isArray(stored.recentMedia.photos)){state.recentMedia=stored.recentMedia;pruneRecentMedia(state.plan);}
    if(stored.pageSlug&&pageBySlug(stored.pageSlug))state.pageSlug=stored.pageSlug;
  }
  var storedInterview=stored.interview;
  if(state.draft&&storedInterview&&Content.types.some(function(t){return t.id===storedInterview.type;})&&Array.isArray(storedInterview.answers)&&Number.isInteger(storedInterview.step)){
    state.interview=storedInterview;state.interview.prompts=state.interview.prompts||[];
  }
  function checkModels() {
    native('models', {}).then(function (res) {
      state.modelReady = !!(res && res.ready);
      state.engine = (res && res.engine) || '';
      // Without a writing helper the editor shows only what works by hand: no "Ask for a change" box, no "What you asked for".
      document.documentElement.classList.toggle('no-helper', !state.modelReady);
      if (state.screen === 'editor') renderEditor();
    });
  }
  populatePresets();
  renderHome();
  compose();
  checkModels();
  native('status', {}).then(function (st) {
    if (state.screen !== 'home') return;
    if (st.error) { toast(st.error); return; }
    applyStatus(st);
    saveLocal();
    // The dashboard keeps asking while it is open (as show('home') does); what waited for this phone (knocks, notes, requests) is
    // handed over once the phone has reconnected, a few seconds after opening.
    renderHome();
    if (!hostTimer) hostTimer = setInterval(refreshHost, 15000);
    setTimeout(function () { if (state.screen === 'home') refreshHost(); }, 4000);
  });
})();
