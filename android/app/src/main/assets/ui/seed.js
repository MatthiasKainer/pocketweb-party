/* What a typed description says that a starter site can use, without a model: the name ("Goran Ilić" of "Goran Ilić plumber in
   Leeds"), a short line about what and where ("Plumber in Leeds"), opening hours ("Mon to Sat 7 to 7", "Di bis Sa 8 bis 18 Uhr"),
   a phone number, whether it reads as a business, and a trade. Only what is read with confidence is taken; what is left stays the
   person's own words, said once. */
(function (g) {
  var DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
  // English day names, German ones (Montag, Di, …) after them.
  var DAY = '(mon|tue|wed|thu|fri|sat|sun|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so)[a-z]*\\.?';
  var GERMAN = { mo: 0, di: 1, mi: 2, do: 3, fr: 4, sa: 5, so: 6 };
  var TIME = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?';
  var TO = '\\s*(?:to|until|till|through|bis|-|–|—)\\s*';
  var HOURS = new RegExp('(?:\\b(?:open(?:ing)?|ge(?:ö|oe)ffnet)\\s+(?:hours\\s*:?\\s*)?)?\\b(?:' + DAY + TO + DAY + '|(daily|every day|weekdays|t(?:ä|ae)glich|werktags))\\s*,?\\s*(?:from\\s+|von\\s+)?' + TIME + TO + TIME + '(?:\\s*(?:h\\b|uhr\\b|o\'?clock))?', 'i');
  var CALLWORD = /\b(?:phone|tel(?:ephone|efon)?\.?|call(?:\s+us|\s+me)?(?:\s+on)?|ring(?:\s+us|\s+me)?(?:\s+on)?|mobile|handy|ruf(?:\s+an)?|anrufen|whatsapp)\s*:?\s*$/i;
  var NUMBER = /\+?\d[\d .()\/-]{4,20}\d/g;
  // Trades and local services: the work is done at the customer's place and people call first.
  var TRADES = 'plumb\\w*|electrician|electrical work|electrics|builders?|building work|painter|decorat(?:or|ors|ing)|gardener|gardening services|landscap\\w*|tree surgeon|cleaners?|cleaning services?|window cleaner|mechanic|car repairs?|locksmith|handy ?man|odd jobs|roofer|roofing|carpenter|joiner|joinery|tiler|tiling|plasterer|plastering|glazier|heating engineer|gas engineer|boiler|removals?|man with a van|klempner\\w*|installateur\\w*|sanit(?:ä|ae|a)r\\w*|elektriker\\w*|maler\\w*|g(?:ä|ae|a)rtner\\w*|gartenbau|schreiner\\w*|tischler\\w*|fliesenleger\\w*|dachdecker\\w*|schl(?:ü|ue|u)sseldienst|reinigung\\w*|hausmeister\\w*|handwerker\\w*|werkstatt|umz(?:ü|u)ge?|fensterputz\\w*|glasreinig\\w*|geb(?:ä|ae)udereinig\\w*|putzhilfe|haushaltshilfe|zimmerer|zimmermann|trockenbau\\w*|bodenleger\\w*|parkettleger\\w*|heizungsbau\\w*|kfz-?\\w*|hundesitter\\w*|gassi-?service';
  // Services people book to come to them, also read as a trade; not words that end a name ("Piotr's Mobile Valeting").
  var SERVICES = 'valet(?:ing|er|ers)?|car (?:wash|detailing|cleaning)|mobile detailing|dog walk(?:er|ers|ing)|pet sitt(?:er|ing)';
  var TRADE = new RegExp('(?:^|[^\\p{L}])(' + TRADES + '|' + SERVICES + ')(?![\\p{L}])', 'iu');
  var BUSINESS = /€|£|\$|\b(euro|eur|price|prices|quote|quotes|book|booking|bookings|appointment|customers?|clients?|services?|business|company|shop|store|open|ltd|gmbh|kunden|firma|termin\w*|preise?)\b/i;
  var EMERGENCY = /\b(emergenc\w*|24\s*\/\s*7|24\s*h(?:ours?|rs)?\b|round the clock|notdienst|notf(?:ä|ae|a)lle?)/i;
  // Words that say what someone is rather than what they are called ("Anna Berg piano teacher", "Max Huber Elektriker").
  var ROLE = new RegExp('^(?:' + TRADES + '|teacher|tutor|florist|walker|lehrer\\w*|nachhilfe|photographer|fotograf\\w*|artist|illustrator|designer|coach|trainer|singer|band|dj|musician|baker|bakery|caf[eé]|restaurant|salon|hairdresser|barber|friseur\\w*|consultant|freelancer|yoga|piano|guitar|maths?|english|german)$', 'i');
  // What a person is, said before their name in German ("Fensterputzer Tom", "Fotografin Mia"); not a business's own name ("Café Marta").
  var LEADROLE = new RegExp('^(?:' + TRADES + '|' + SERVICES + '|lehrer\\w*|fotograf\\w*|friseur\\w*|trainer\\w*|musiker\\w*|k(?:ü|ue)nstler\\w*|grafiker\\w*|illustrator\\w*|designer\\w*|beraterin|berater|coach)$', 'iu');
  var DAYWORD = /^(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\.?$|^(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so)\.?$/i;
  var CONNECT = /^(?:&|and|und|von|van|de|der|den|la|le|di|da|dos|y|of)$/i;
  // Prices said in the sentence: "cut 35 euro", "colour from 60", "Bouquets from £25", "Hundespaziergang 15 €".
  var CUR = '(?:€|£|\\$|eur(?:o|os)?\\b|pounds?\\b|chf\\b)';
  var PRICE = new RegExp('^(\\p{L}[\\p{L}\\s\'’&/+-]{0,40}?)\\s*[:–-]?\\s*(from|ab|von)?\\s*(' + CUR + ')?\\s*(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*(' + CUR + ')?$', 'iu');
  // Words that only lead up to a phone number: "call or whatsapp 0664 …" says nothing else.
  var CONTACT = /^(?:call|ring|phone|tel\.?|telephone|text|sms|whats ?app|or|and|me|us|on|at|anytime|ruf|ruf an|anrufen|oder|und|mich|uns|unter|mobile|handy|number|nummer|termin\w*|erreichbar|:)$/i;
  // Closed days already said by the opening hours: "sunday off", "closed on Mondays", "Sonntag geschlossen".
  var CLOSED = new RegExp('\\b(?:closed\\s+(?:on\\s+)?' + DAY + 's?(?:\\s+and\\s+' + DAY + 's?)?|' + DAY + 's?(?:\\s+(?:and|und)\\s+' + DAY + 's?)?\\s+(?:off|closed|geschlossen|frei|zu|ruhetag))\\b', 'gi');
  // "I come to you", "mobile", "home visits": there is no address for people to come to.
  var MOBILE = /\b(?:(?:i|we)\s+come\s+to\s+(?:you|your)|mobile\s+(?!phone|number)\p{L}+|at\s+your\s+(?:home|place|door)|home\s+visits?|(?:ich\s+)?komme?n?\s+zu\s+(?:dir|ihnen|euch)|hausbesuch\w*)/iu;
  // Parts a description can ask for ("with a gallery, market dates, a commission form and my links"), as section kinds.
  var PARTS = [['gallery', /\b(?:galler(?:y|ies)|photos|pictures|fotos|bilder|portfolio|best work)\b/i], ['dates', /\b(?:dates|events|gigs|concerts|termine)\b/i], ['callback', /\b(?:form|booking|bookings|commissions?|enquir(?:y|ies)|inquir(?:y|ies)|request|anfrage\w*|formular)\b/i],
    ['links', /\b(?:links?|instagram|tiktok|youtube|facebook|socials?)\b/i], ['prices', /\b(?:prices?|price list|packages|preise|preisliste|pakete)\b/i], ['hours', /\b(?:opening hours|öffnungszeiten)\b/i]];
  // Networks a person names: a starter list of links keeps only those (no TikTok when they said Instagram).
  var NETWORKS = ['instagram', 'tiktok', 'youtube', 'facebook', 'spotify', 'bandcamp', 'soundcloud', 'linkedin', 'etsy', 'pinterest', 'behance', 'twitch'];
  function clock(h, m, half) {
    h = Number(h); m = Number(m || 0);
    if (m > 59 || h > 24) return null;
    half = String(half || '').toLowerCase().replace(/\./g, '');
    if (half === 'pm' && h < 12) h += 12;
    if (half === 'am' && h === 12) h = 0;
    return { h: h, m: m, half: !!half };
  }
  function text(t) { return String(t.h).padStart(2, '0') + ':' + String(t.m).padStart(2, '0'); }
  function day(word) {
    var w = String(word || '').toLowerCase().replace(/\.$/, '');
    if (/^(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)$/.test(w) || w.length <= 3 && /^(di|mi|do|so)/.test(w)) return GERMAN[w.slice(0, 2)];
    return DAYS.indexOf(w.slice(0, 2));
  }
  // Seven rows Monday to Sunday of [open, close, '', ''], closed days empty.
  function hours(words) {
    var m = HOURS.exec(words || '');
    if (!m) return null;
    var every = (m[3] || '').toLowerCase(), from = m[1] ? day(m[1]) : 0, to = m[2] ? day(m[2]) : /week|werk/.test(every) ? 4 : 6;
    var a = clock(m[4], m[5], m[6]), b = clock(m[7], m[8], m[9]);
    if (from < 0 || to < 0 || !a || !b) return null;
    // "8 to 6" is eight in the morning to six in the evening.
    if (!b.half && b.h * 60 + b.m <= a.h * 60 + a.m && b.h + 12 <= 24) b.h += 12;
    if (b.h * 60 + b.m <= a.h * 60 + a.m || b.h * 60 + b.m > 24 * 60) return null;
    var rows = [];
    for (var d = 0; d < 7; d++) {
      var open = from <= to ? d >= from && d <= to : d >= from || d <= to;
      rows.push(open ? [text(a), b.h === 24 ? '24:00' : text(b), '', ''] : ['', '', '', '']);
    }
    return { rows: rows, said: m[0] };
  }
  // A phone number: after a word like "call" or "Tel", or on its own when it has eight or more digits and is not a date or a time.
  function phone(words) {
    words = String(words || '');
    var m;
    NUMBER.lastIndex = 0;
    while ((m = NUMBER.exec(words))) {
      var raw = m[0].replace(/[ .\/-]+$/, ''), cut = raw.search(/[.!?]\s/), amount = (/^\d+(?:[.,]\d{1,2})?/.exec(raw) || [''])[0];
      // A number never crosses the end of a sentence ("from £60. 07700 900123"): the next one may start after it.
      if (cut >= 0) { NUMBER.lastIndex = m.index + cut + 1; continue; }
      // Nor starts inside a money amount ("£60 07700 …", "CHF 80 …", "60 € …"): look again after the amount.
      var before = words.slice(Math.max(0, m.index - 12), m.index);
      if (amount && (new RegExp(CUR + '\\s*$', 'i').test(before) && !new RegExp('\\d\\s*' + CUR + '\\s*$', 'i').test(before) || new RegExp('^\\s*' + CUR, 'i').test(words.slice(m.index + amount.length)))) { NUMBER.lastIndex = m.index + amount.length; continue; }
      var digits = raw.replace(/\D/g, ''), word = CALLWORD.exec(words.slice(0, m.index));
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw) || /^\d{1,2}[.:]\d{2}\s*[-–]/.test(raw)) continue;
      if (digits.length < 6 || digits.length > 15 || !word && digits.length < 8) continue;
      // The whole clause goes when its other words only lead up to the number ("call or whatsapp 0664 …"), so no "call or" is left.
      var start = Math.max(words.lastIndexOf(',', m.index), words.lastIndexOf(';', m.index), words.lastIndexOf('\n', m.index), words.slice(0, m.index).search(/[.!?]\s[^.!?]*$/)) + 1;
      var tail = /[,;\n!?]|\.(?=\s|$)/.exec(words.slice(m.index + raw.length)), end = m.index + raw.length + (tail ? tail.index : words.length);
      var clause = words.slice(start, end), lead = words.slice(start, m.index).trim().split(/\s+/).filter(Boolean);
      var said = lead.every(function (w) { return CONTACT.test(w.replace(/[:,]$/, '')) || w === ':'; }) && !words.slice(m.index + raw.length, end).trim() ? clause.trim() : (word ? word[0] : '') + raw;
      // "07700 900123, WhatsApp fine": WhatsApp said in the same sentence as the number.
      var stop = /[!?\n]|\.(?=\s|$)/.exec(words.slice(end)), sentence = words.slice(start, stop ? end + stop.index : words.length);
      return { number: raw.trim(), said: said, whatsapp: /whats\s?app/i.test(sentence) };
    }
    return null;
  }
  function cap(t) { t = String(t || '').trim(); return t.charAt(0).toUpperCase() + t.slice(1); }
  // The name and, when the same opening says what they are, that line: "Goran Ilić plumber in Leeds" is "Goran Ilić" and
  // "Plumber in Leeds"; "I'm Ana, an illustrator in Porto" is "Ana" and "Illustrator in Porto"; "… called Green Corner" is the name.
  function name(words) {
    var none = { name: '', tagline: '', said: [] };
    var t = String(words || '').trim(), m = /\b(?:called|named|name is|hei(?:ß|ss)t)\s+["“'‘]?([^,.;!?\n"”'’]{2,60})/i.exec(t);
    // A few words with a sign or emoji in them ("Ayo ✦ draws", "Bloom 🌸 Studio") are a name, all of it.
    if (t.split(/\s+/).length <= 6 && t.length <= 60 && !/[,.;:!?\n]/.test(t) && /[\p{So}\p{Sm}\p{Extended_Pictographic}]/u.test(t)) return { name: t, tagline: '', said: [t] };
    if (m) return { name: m[1].trim(), tagline: '', said: [m[0]] };
    // "Mobile bike repair by Ines Duarte, …": the name comes after "by".
    m = /\b(?:by|von)\s+((?:\p{Lu}[\p{L}'’.-]*)(?:\s+(?:(?:de|da|dos|van|von|der|di|la|le)\s+)*\p{Lu}[\p{L}'’.-]*)*)/u.exec(t);
    if (m && m[1].trim().length >= 2 && m[1].trim().length <= 40) { var before = t.slice(0, m.index).trim(); return before.length <= 80 ? { name: m[1].trim(), tagline: cap(before), said: [t.slice(0, m.index + m[0].length)] } : { name: m[1].trim(), tagline: '', said: [m[0]] }; }
    var clauses = t.split(/\s*(?:[,;:\n!?]|\.(?=\s|$)|\s[-–—]\s)\s*/).filter(Boolean);
    var lead = clauses[0] || '', next = clauses[1] || '';
    var me = /^(?:(?:hi|hello|hallo),?\s+)?(?:i['’]?m|i am|my name is|ich bin|ich hei(?:ß|ss)e|we are|we['’]re|wir sind)\s+(.+)$/i.exec(lead);
    // "Hi im Yasmin, mobile hairdresser, Yasmin Cuts, …": after a person says who they are, a clause that is only a capitalised
    // name is the business's name. Only then: "…, Leeds UK, …" elsewhere is a place.
    var biz = me && clauses.slice(1, 4).find(function (c) {
      var w = c.split(/\s+/);
      return w.length >= 2 && w.length <= 5 && /^\p{Lu}/u.test(w[0]) && /^\p{Lu}/u.test(w[w.length - 1]) && w.every(function (x) { return /^[\p{Lu}\d&]/u.test(x) || CONNECT.test(x); }) && !DAYWORD.test(w[0]) && !w.every(function (x) { return ROLE.test(x.replace(/[^\p{L}]/gu, '')); });
    });
    if (biz) {
      var role = clauses.slice(1, 4).find(function (c) { return c !== biz && c.split(/\s+/).length <= 6 && c.split(/\s+/).some(function (x) { return ROLE.test(x.replace(/[^\p{L}]/gu, '')); }); });
      if (role && role.length > 80) role = null;
      return { name: biz, tagline: role ? cap(role.replace(/^(?:a|an|ein|eine)\s+/i, '')) : '', said: [clauses[0], biz].concat(role ? [role] : []) };
    }
    if (me) lead = me[1];
    // "The Rusty Nails" is a name; "The best plumber" and "A small website" are not.
    else if (/^(?:A|An|My|Our|I|We|This|It|Ein|Eine|Mein|Meine|Unser|Unsere|Wir|Ich)\b/.test(lead) || /^(?:The|Die|Der|Das)\s+\P{Lu}/u.test(lead)) return none;
    var parts = lead.split(/\s+/), run = [], role0 = '';
    // German puts what someone is first, capitalised like a name: "Fensterputzer Tom in Bretten" is Tom, a window cleaner.
    if (!me && parts.length > 1 && LEADROLE.test(parts[0].replace(/[^\p{L}]/gu, '')) && /^\p{Lu}/u.test(parts[1]) && !ROLE.test(parts[1].replace(/[^\p{L}]/gu, '')) && !DAYWORD.test(parts[1])) role0 = parts.shift();
    for (var i = 0; i < parts.length; i++) {
      var w = parts[i];
      // "Bäckerei & Restaurant Huber": after "&" the name goes on, whatever the word is.
      if (run.length && !CONNECT.test(run[run.length - 1]) && ROLE.test(w.replace(/[^\p{L}]/gu, ''))) break;
      if (/^[\p{Lu}\d]/u.test(w) || run.length && CONNECT.test(w) && /^[\p{Lu}\d]/u.test(parts[i + 1] || '')) { run.push(w); continue; }
      break;
    }
    var nm = run.join(' ');
    if (nm.length < 2 || nm.length > 40) return none;
    // "Hair salon in Linz", "Mobile hairdresser": the first word is capital only because it starts the sentence; this says what, not who.
    // "Maria teaches piano in Graz" stays a name: the next word reads as what she does, not as what the thing is.
    var does = /^\p{Ll}+s$/u.test(parts[1] || '') && !BUSINESS.test(parts[1]) && !ROLE.test((parts[1] || '').replace(/s$/, '')) && !/^(?:in|at|for|near|around|and|from|to)$/i.test(parts[2] || 'in');
    if (run.length === 1 && !me && !role0 && /^\p{Ll}/u.test(parts[1] || '') && !does) return none;
    var rest = (role0 ? role0 + ' ' : '') + parts.slice(run.length).join(' '), line = '', said = [me ? clauses[0] : nm];
    // The line under the name is a short one; a longer sentence stays the person's words, whole.
    if (rest.trim() && rest.length <= 80) { line = rest.trim(); said = [clauses[0]]; }
    else if (rest.trim()) said = [nm];
    // Or the clause after it, when it says what they are: "…, a hair salon in Linz", "…, window cleaner covering Hull".
    else if (next.length <= 80 && next.split(/\s+/).length <= 9 && (/^(?:a|an|ein|eine)\s+\S/i.test(next) || next.split(/\s+/).slice(0, 3).some(function (w) { return ROLE.test(w.replace(/[^\p{L}]/gu, '')); }) || TRADE.test(next.split(/\s+/).slice(0, 4).join(' ')))) { line = next.replace(/^(?:a|an|ein|eine)\s+/i, ''); said.push(next); }
    return { name: nm, tagline: line ? cap(line) : '', said: said };
  }
  // Only a name and nothing else, for an answer to "What is it called?": a few words, each written like one ("Studio Yoga", "Fahrradwerkstatt & Café").
  function onlyName(words) {
    var t = String(words || '').trim(), parts = t.split(/\s+/);
    return t.length <= 60 && parts.length <= 6 && !/[,;:!?\n]|\.\s/.test(t) && parts.every(function (w) { return /^[\p{Lu}\d&+"„“'’]/u.test(w) || CONNECT.test(w); });
  }
  // What is left once the parts used are taken out: the person's own words, said once, or ''.
  function rest(words, used) {
    var t = String(words || '');
    used.filter(Boolean).sort(function (a, b) { return b.length - a.length; }).forEach(function (u) { t = t.split(u).join(' , '); });
    var parts = t.split(/\s*[,;]\s*/).map(function (p) { return p.replace(/^[\s.:–-]+|[\s:–-]+$/g, '').replace(/\s{2,}/g, ' '); })
      .filter(function (p) { return /\p{L}/u.test(p) && !/^(and|und|or|oder|call|ring|phone|text|tel\.?)$/i.test(p); });
    t = parts.map(function (p) { return p.replace(/,?\s+(?:call|ring|phone|text)$/i, ''); }).join(', ').replace(/\s+([,.])/g, '$1').replace(/\.,/g, '.');
    if (t.split(/\s+/).filter(Boolean).length < 2) return '';
    t = cap(t);
    return /[.!?]$/.test(t) ? t : t + '.';
  }
  // Everything at once. `chosen` is the name as the person confirmed it (it may differ from the one read here).
  // Prices: two or more clauses like "cut 35 euro" when the sentence names a currency somewhere. Rows of [item, note, price].
  // `lang` is the site's language: German writes "35 €", English "€35".
  function money(sign, amount, lang) { return lang === 'de' ? amount.replace('.', ',') + '\u00a0' + sign.trim() : sign + amount; }
  function prices(words, lang) {
    words = String(words || '');
    var cur = new RegExp(CUR, 'i').exec(words);
    if (!cur) return null;
    var sign = /£|pound/i.test(cur[0]) ? '£' : /\$/.test(cur[0]) ? '$' : /chf/i.test(cur[0]) ? 'CHF ' : '€';
    var rows = [], said = [];
    words.split(/\s*(?:[,;\n]|\.(?=\s|$))\s*/).forEach(function (c) {
      var m = PRICE.exec(c.trim());
      if (!m || DAYWORD.test(m[1].split(/\s+/)[0]) || /\b(?:call|phone|ring|tel|whats\s?app|open|from|ab)\s*$/i.test(m[1].trim())) return;
      rows.push([cap(m[1].trim()), m[2] ? m[2].toLowerCase() : '', money(sign, m[4], lang), !!(m[3] || m[5])]);
      said.push(c.trim());
    });
    if (rows.length >= 2) return { rows: rows.map(function (r) { return r.slice(0, 3); }), said: said, sign: sign };
    // One price with what it is for and its currency ("Call-out from £60"): the first row of the list.
    if (rows.length === 1 && rows[0][3]) return { rows: [rows[0].slice(0, 3)], one: true, from: rows[0][1] ? rows[0][2] : '', said: said, sign: sign };
    // One starting price on its own ("ab 40 €", "from £40"): what the first job costs at least.
    var from = new RegExp('(?:^|[\\s,;])((?:from|ab)\\s*(' + CUR + ')?\\s*(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*(' + CUR + ')?)(?=$|[\\s,;.])', 'iu').exec(words);
    return from && (from[2] || from[4]) ? { rows: [], from: money(sign, from[3], lang), said: [from[1]], sign: sign } : { rows: [], from: '', said: [], sign: sign };
  }
  // A list of wanted parts after "with": the kinds of sections, and what the site is ("Ceramic studio portfolio").
  function wants(words) {
    var m = /^(.*?)\b(?:with|featuring|including|mit)\s+((?:a|an|my|the|some|ein|eine|meine?)\s+.*|\p{Ll}.*)$/iu.exec(String(words || '').trim());
    if (!m) return null;
    var list = m[2].replace(/[.!]+$/, ''), parts = PARTS.filter(function (x) { return x[1].test(list); }).map(function (x) { return x[0]; });
    return parts.length >= 2 ? { parts: parts, what: m[1].replace(/[\s,:-]+$/, ''), said: m[0] } : null;
  }
  function read(words, chosen, lang) {
    var h = hours(words), p = phone(words), n = name(words), trade = TRADE.exec(words || ''), pr = prices(words, lang), wish = wants(words);
    var out = { hours: h && h.rows, phone: p && p.number, whatsapp: !!(p && p.whatsapp), name: n.name, tagline: n.tagline, trade: trade ? trade[1] : '', emergency: EMERGENCY.test(words || '') };
    out.networks = NETWORKS.filter(function (n) { return new RegExp('\\b' + n + '\\b', 'i').test(words || ''); });
    out.prices = pr && pr.rows.length ? pr.rows : null; out.from = pr && pr.from || ''; out.onePrice = !!(pr && pr.one); out.currency = pr ? pr.sign : ''; out.mobile = MOBILE.test(words || ''); out.parts = wish ? wish.parts : [];
    // A description of wishes is not the site's line: what it is goes there ("Ceramic studio portfolio"), the wishes become parts.
    // Only when it says what the site is ("Ceramic studio portfolio"), not a wish ("…, I want a site").
    if (wish && !out.tagline && wish.what && wish.what.split(/\s+/).length <= 8 && !/[,;:]|\b(?:i|we|ich|wir|want|need|would|like)\b/i.test(wish.what)) out.tagline = cap(wish.what);
    // Where they work, from the line under the name ("Electrician in Leeds and Bradford", "Gärtner rund um Graz").
    var at = /\b(?:in|covering|around|across|near|im|rund um|bei)\s+(\p{Lu}[^.;!?]{1,60})$/u.exec(out.tagline || '');
    out.place = at ? at[1].trim() : '';
    out.business = !!(p || h || trade || pr || BUSINESS.test(words || ''));
    var used = [h && h.said, p && p.said].concat(n.said, pr ? pr.said : [], h ? String(words || '').match(CLOSED) || [] : [], wish ? [wish.said] : []);
    if (chosen && String(words || '').indexOf(chosen) >= 0) used.push(chosen);
    // "WhatsApp fine", "WhatsApp too": said by the WhatsApp button.
    if (p && p.whatsapp) String(words || '').split(/[,;.!?\n]/).forEach(function (c) { if (/^\s*(?:also\s+|auch\s+)?whats\s?app(?:\s+\p{L}+)?\s*$/iu.test(c)) used.push(c.trim()); });
    out.rest = h || p || n.name || chosen || pr && pr.said.length || wish ? rest(words, used) : null;
    return out;
  }
  // Country calling codes for the directory's countries: a WhatsApp link needs one for a number written "0664 …".
  var CALLING = { AT: '43', DE: '49', CH: '41', GB: '44', IE: '353', FR: '33', ES: '34', IT: '39', NL: '31', BE: '32', DK: '45', SE: '46', NO: '47', FI: '358', PL: '48', PT: '351', US: '1', CA: '1', AU: '61', NZ: '64', CZ: '420', SK: '421', HU: '36', SI: '386', HR: '385', LU: '352', GR: '30' };
  g.PocketSeed = { read: read, hours: hours, phone: phone, name: name, onlyName: onlyName, prices: prices, calling: CALLING, trade: function (w) { return TRADE.test(w || ''); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
