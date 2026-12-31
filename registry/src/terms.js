// /terms in plain words. Everything here must stay true of src/index.js and schema.sql: the numbers come in from there.
// What only the owner of the service can say (who runs it, how to reach them, prices) is left out, not made up.
// This is the English page (src/i18n/en.js); the German one is in src/i18n/de.js and is the binding one. Both say the same and
// take the provider's details from PROVIDER.
export const PROVIDER={company:'Matthias Kainer Holding UG (haftungsbeschränkt)',street:'Dürrenbüchiger Str. 5',town:'75015 Bretten',country:{en:'Germany',de:'Deutschland'},director:'Matthias Kainer',email:'hello@psheets.fyi',court:'Amtsgericht Mannheim',register:'HRB 755273'};
const P=PROVIDER;
export const terms=({day,video,bonusDay,bonusMaxDay,bonusVideo,bonusMaxVideo,edge})=>'<h1>How PocketWeb works, and the rules</h1>'+
'<p><small>This page is also in German. <a href="?lang=de" hreflang="de">The German version</a> is the binding one.</small></p>'+
// A short summary first, then the detail. "Relay" and "Cloudflare" are explained where they first appear.
'<div class="card"><h2 id="short">In short</h2><ul>'+
'<li><b>What it is:</b> an app that makes a website on your phone and serves it from there. Visitors open it at <b>pocketweb.party</b>, a small service in between that passes each visit to your phone and the page back. We call that service <b>the relay</b>. No account is needed.</li>'+
'<li><b>What stays on your phone:</b> your pages, photos and posts, and the notes and requests people send you. Nothing of it is uploaded for keeping.</li>'+
'<li><b>What we keep:</b> how to reach your site, its short name, 30 days of visit counts, and your directory listing if you turn it on. Messages wait here only while your phone is off.</li>'+
'<li><b>When your phone is off:</b> visitors see a short page saying so, with your note if you left one. If your site has a request form, they can still send it; it waits for your phone. They can also tap <b>Knock</b>: that sends your phone a notification that someone came by, with no message and nothing about them.</li>'+
'<li><b>What it costs:</b> nothing for now. PocketWeb is free while it is new. If that ever changes, you will be told in the app beforehand, and a site that is already online is not switched off over it without warning.</li>'+
'<li><b>Who runs it:</b> '+P.company+', a small company in Bretten, Germany. <a href="#who">Address and contact</a>.</li>'+
'<li><b>How to leave:</b> take your site offline in the app, turn off your directory listing, leave the waiting list. Each works at once.</li>'+
'</ul></div>'+
'<p>The details follow. They describe the service as it is built today.</p>'+
'<p class="links"><a href="#rules">The rules</a><a href="#names">Short names</a><a href="#phone">What stays on your phone</a><a href="#relay">What the relay keeps</a><a href="#away">When your phone is off</a><a href="#limits">Daily limits</a><a href="#leave">How to leave</a><a href="#who">Who runs PocketWeb</a></p>'+

'<h2 id="rules">The rules</h2>'+
'<p>Websites on PocketWeb must not be used for scams or phishing, pretending to be another person or company, illegal content, harassment, hate, sexual content, glorified violence, or malware.</p>'+
'<p>Anyone can report a site with the “Report abuse” link at the bottom of its pages. The people who run PocketWeb read the reports. A site that breaks these rules can be removed: the relay stops passing visits to it, its short name is held back, and its directory listing is deleted.</p>'+

'<h2 id="names">Short names</h2>'+
'<p>A short name, like <b>anna.pocketweb.party</b>, is first come, first served, one per site. It is 3 to 32 small letters, digits or hyphens. Names of well-known brands, banks, payment and government services, and words such as “login” or “support”, cannot be claimed.</p>'+
'<p><b>A short name stays yours.</b> It does not run out, and it is not taken away because your phone is off or you have not posted for a while. You give it up only by choosing another name in the app.</p>'+
'<p>The people who run PocketWeb can take a name back by hand in two cases: the site was removed for breaking the rules above, or the name is another person’s or company’s name or trademark. Your long link (pocketweb.party/s/ and your site’s number) keeps working when a name moves, unless the site was removed.</p>'+

'<h2 id="phone">What stays on your phone</h2>'+
'<ul><li>Your pages, words, photos, videos and posts, and your drafts. What you change is seen by visitors only once you tap Publish; a post, a guestbook note you approve and a friend’s site you put on yours go online by themselves, and only that one change.</li><li>Guestbook notes and call-back requests once they reached your phone, and who knocked.</li><li>The sites you follow.</li><li>The key that proves the site is yours. The app shows its 24 recovery words and saves a backup file: open the menu (the three dots at the top) and tap “If you lose your phone”. Without them, a lost phone means a lost site.</li></ul>'+
'<p>None of this is uploaded for keeping. A page passes through the relay when someone visits; copies are kept for at most '+edge+' on Cloudflare’s servers near the visitor (Cloudflare is the company whose computers run the relay; many websites use it), so that a busy page does not ask your phone for every view.</p>'+

'<h2 id="relay">What the relay keeps, exactly</h2>'+
'<div class="card"><h3>About each site</h3><ul>'+
'<li>Its public key and a signed note of how to reach it: its address, a version number, and from when to when the note is valid. A note is valid for at most six hours and deleted a day after it runs out.</li>'+
'<li>When the site was first seen. Kept.</li>'+
'<li>Its short name, if it has one, and when it was claimed.</li>'+
 '<li>If you move your site to another host: your signed note with the new address, so old links and followers get there. It stays until you come back.</li>'+
'<li>Its directory listing, only if you turn that on: category, country, up to three towns, one line, the site’s title, when it changed and when the site was last online. Deleted when you turn it off, when the site was not online for 90 days, or when the site is removed.</li>'+
'<li>Whether you took it offline, and since when, so the directory leaves your listing out until the site is back. Deleted when it is back.</li>'+
'<li>Which site showed you PocketWeb, if you said so. A new site’s owner who found PocketWeb through a friend’s site can name that site in the app (“Did a friend’s site show you PocketWeb?”); the friend’s site is then noted as having brought the new one and gets room for more visitors and a smaller PocketWeb note in return. Kept.</li>'+
'<li>For the link to your phone: when it was last online, the code that lets the relay send your phone a notification when someone knocks, your away line and opening hours if you set them, and the version number of your site, so visitors get the newest page. Also what the away, offline and thank-you pages show of your site: its title and the sign before it, its colours, the style of its fonts (such as serif or handwritten), up to three call, WhatsApp or email buttons your site shows with their words, which page has its request form, what kind of request it is, the name you gave the form and your words for its date question, and whether it asks for a day, where its top photo is (for the preview when your link is shared), and the site’s language.</li>'+
'<li>Visit counts for the last 30 days: visits, visitors, visits while you were away, knocks, reads of your news feed, visits and readers per page, and how many visitors came to your site through another site’s Friends block and how many yours sent to each friend’s site. A visitor is counted with a scrambled form of their internet address and browser that changes every day, so each is counted once a day; a day’s list is cleared on a later day, and who it was is never kept. While your phone is online, it is also told which page is being read as it happens (not by whom), for “right now” and the day’s notices; the relay keeps none of that.</li>'+
'<li>How much of today’s limit the site has used, how many sites it brought, and the links of the latest ten.</li>'+
'<li>While your phone is off, and only until it is back: up to 20 knocks, follows, hearts and friend notes from other sites (their name and link, and for a heart which post), up to 20 call-back requests (the name, phone number or email and message the visitor typed) and up to 20 guestbook notes. They are handed to your phone when it connects and then deleted from the relay.</li>'+
'</ul></div>'+
'<div class="card"><h3>About everyone else</h3><ul>'+
'<li>Reports: the site, the reason, the note, when, and a scrambled form of the reporter’s internet address, to spot repeated reports.</li>'+
'<li>Counters for the daily limits below, kept under a scrambled form of an internet address or under a site, and deleted after a day.</li>'+
'<li>The waiting list: email, mobile number if you gave one, kind of phone, the site that sent you, and when you joined. Deleted when you leave the list.</li>'+
'<li>Removed sites: which, why and when.</li>'+
'<li>Two small cookies in your browser, read only by the relay: <code>pw_lang</code> remembers the language you chose on the relay’s own pages, and <code>pw_own</code> marks the browser a site’s owner opened their site with from the app, so their own visits are not counted. Each lasts a year; delete them in your browser any time.</li>'+
'</ul></div>'+
'<p>The relay runs on Cloudflare. Like any web host, Cloudflare handles visitors’ internet addresses to carry the traffic; the relay’s own code writes no log of who visited.</p>'+
'<p>A site can show a player for music or video from SoundCloud, Spotify, YouTube, Bandcamp or Vimeo. Nothing from those services loads until a visitor taps play; from then on, that service sees the visit.</p>'+

'<h2 id="away">When your phone is off</h2>'+
'<p>Your site is open while your phone is online and PocketWeb is running. With “Keep online when screen is off” switched on, it stays open when you close the app; switched off, it is open only while the app is open.</p>'+
'<p>Otherwise visitors see a page saying the site is away, when the phone was last online, and your away line and opening hours if you set them. If you took the site offline yourself, the page says it is offline for now, with your away line, and offers no knock. Otherwise they can knock: you get a notification, at most one every ten minutes however many people knock. On both pages, a site with a request form offers it again, with the same fields, and the request waits for your phone. Knocks, call-back requests and guestbook notes wait for your phone as described above; the oldest go once there are more than 20.</p>'+

'<h2 id="limits">Daily limits</h2>'+
'<p>Days are counted in UTC.</p><ul>'+
'<li>A site’s phone answers up to '+day.toLocaleString('en')+' requests a day (a page with its pictures is a few requests) and '+video.toLocaleString('en')+' pieces of video (a video view is about fifty). Each site it brought adds '+bonusDay.toLocaleString('en')+' and '+bonusVideo.toLocaleString('en')+', up to '+bonusMaxDay.toLocaleString('en')+' and '+bonusMaxVideo.toLocaleString('en')+' more. After that the site rests until midnight. Copies kept near the visitor do not count.</li>'+
'<li>New short names: 3 a day from one internet connection.</li>'+
'<li>Guestbook notes: 20 a day from one site.</li>'+
'<li>Knocks as your site: one a day to the same site, 30 a day in all.</li>'+
'<li>Call-back requests: 30 a day to one site.</li>'+
'<li>Directory changes: 5 a day for one site.</li>'+
'<li>Saying who showed you PocketWeb: once per site, within 14 days of its first day, and for 3 sites a day from one internet connection.</li>'+
'</ul>'+

'<h2 id="leave">How to leave</h2><ul>'+
'<li><b>Take your site offline:</b> in the app, tap “Take my site offline”, under “Going away?” on the first screen (you can leave a note for visitors there) or at the bottom of the Publish page. Visitors to your link then see that the site is offline for now. Publishing again brings it back. If you uninstall the app instead, visitors see the away page with when the phone was last online.</li>'+
'<li><b>Give back your short name:</b> there is no button for that yet. Choosing another name gives the old one back at once.</li>'+
'<li><b>Leave the directory:</b> turn the listing off in the app. It is deleted at once.</li>'+
'<li><b>Leave the waiting list:</b> <a href="https://pocketweb.party/waitlist/leave">on this page</a>. Your email and number are deleted at once.</li>'+
'</ul><p>After you leave, the relay still has when your site was first seen, which site showed you PocketWeb, reports about it, and the last 30 days of visit counts. There is no button to delete these yet: <a href="#who">write to us</a> and we delete them by hand.</p>'+
'<p>To report a site, use the “Report abuse” link at the bottom of its pages, or open <code>https://pocketweb.party/report?site=</code> followed by its 64-character number from its long link.</p>'+
// The provider's legal notice (Impressum, § 5 DDG). The same company and details as its other services.
'<h2 id="who">Who runs PocketWeb</h2>'+
'<p>PocketWeb is made and run by:</p>'+
'<p>'+P.company+'<br>'+P.street+'<br>'+P.town+'<br>'+P.country.en+'</p>'+
'<p>Represented by its managing director: '+P.director+'<br>Email: <a href="mailto:'+P.email+'">'+P.email+'</a><br>Commercial register: '+P.court+', '+P.register+'</p>'+
'<p>Write to that address for anything about PocketWeb, including a request to delete what the relay keeps about your site.</p>'+
'<p lang="de"><b>Impressum.</b> Angaben gemäß § 5 DDG: '+P.company+', '+P.street+', '+P.town+', '+P.country.de+'. Vertreten durch den Geschäftsführer '+P.director+'. Registergericht: '+P.court+', '+P.register+'. Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV: '+P.director+', Anschrift wie oben. Für die Inhalte der einzelnen Websites sind deren Inhaberinnen und Inhaber verantwortlich.</p>';

// The page of a relay someone else runs. It must be true of any relay with this code, so it says what the code does and nothing
// about the company, the prices or the servers; who runs it is what that operator wrote (escaped by the caller), or that they
// did not say. An operator with rules and a legal notice of their own links them with RELAY_RULES and this page is not shown.
export const hostTerms=({host,operator,contact,day,edge})=>'<h1>How this host works, and the rules</h1>'+
'<div class="card"><h2 id="short">In short</h2><ul>'+
'<li><b>What it is:</b> '+host+' passes visits on to websites that live on their owners’ phones, made with the PocketWeb app. It is one of several such hosts; each is run by someone else.</li>'+
'<li><b>What stays on the phone:</b> pages, photos, posts, and the notes and requests people send.</li>'+
'<li><b>What this host keeps:</b> how to reach a site, its short name or own domain, 30 days of visit counts, and a directory listing if the owner turns it on. Messages wait here only while a phone is off.</li>'+
'<li><b>How to leave:</b> the app can move a site to another host. This host then sends visitors on to the new address.</li></ul></div>'+
'<h2 id="rules">The rules</h2>'+
'<p>Websites here must not be used for scams or phishing, pretending to be another person or company, illegal content, harassment, hate, sexual content, glorified violence, or malware. Anyone can report a site with the “Report abuse” link at the bottom of its pages. The people who run this host read the reports and can remove a site.</p>'+
'<h2 id="relay">What this host keeps, exactly</h2><ul>'+
'<li>About each site: its public key and a signed note of how to reach it (valid for at most six hours), when it was first seen, its short name and own domain, its directory listing if it has one, whether it was taken offline, which site brought it, and for the pages that stand in for it while its phone is off: its title, colours, fonts and contact buttons.</li>'+
'<li>If a site moved away: its new address, signed by its owner, so that old links keep working.</li>'+
'<li>Visit counts for 30 days. A visitor is counted with a scrambled form of their internet address and browser that changes every day; who it was is not kept.</li>'+
'<li>While a phone is off: up to 20 each of knocks, requests and guestbook notes, deleted once the phone has them.</li>'+
'<li>Copies of pages for at most '+edge+', so a busy page does not ask the phone for every view. At most '+day.toLocaleString('en')+' requests a day go to one phone.</li>'+
'<li>Reports, with a scrambled form of the reporter’s internet address, and removed sites with the reason.</li>'+
'<li>Two small cookies: <code>pw_lang</code> for the language you chose here, and <code>pw_own</code> for an owner’s own browser, so their visits are not counted.</li></ul>'+
'<h2 id="who">Who runs this host</h2><p>'+(operator||'The operator has not said who they are. Think twice before you trust this host with your site.')+(contact?'<br>'+contact:'')+'</p>'+
'<p><small>PocketWeb’s makers do not run '+host+' and cannot see or change what happens here.</small></p>';
