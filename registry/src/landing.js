import {words,supported} from './words.js';
import {SITE,HOME,OPERATOR,PARTY} from './host.js';
import {shelf,shelfStyle} from './examples.js';
// The front page of pocketweb.party, in the colours and type of the app, with the waiting list.
// One document, no script, no outside files: a view of it costs one request, and one more for each picture of an example
// scrolled to (kept by the browser for a day).
const CSS=`:root{--bg:#F7F2E8;--bg-2:#EFE7D6;--surface:#FFFDF8;--ink:#123326;--ink-2:#4B6358;--line:rgba(18,51,38,.12);--forest:#163D2E;--accent:#9C4719;--accent-soft:#F6DCCB;--live:#2FA36B;--on-primary:#FBF6EC;--shadow:0 2px 6px rgba(18,51,38,.06),0 18px 40px -12px rgba(18,51,38,.28);--serif:"Fraunces","Iowan Old Style","Palatino Linotype",Georgia,serif;--sans:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
@media(prefers-color-scheme:dark){:root{--bg:#0D1A15;--bg-2:#13241D;--surface:#16281F;--ink:#F1EADB;--ink-2:#AEBBB2;--line:rgba(241,234,219,.14);--forest:#E9DFC9;--accent:#F0976A;--accent-soft:rgba(240,151,106,.16);--live:#4CD38E;--on-primary:#0F241B;--shadow:0 2px 10px rgba(0,0,0,.3),0 18px 40px -12px rgba(0,0,0,.6)}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 var(--sans);overflow-wrap:anywhere}
a{color:inherit}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:var(--surface);padding:8px 12px;border-radius:8px;z-index:2}
.wrap{max-width:1040px;margin:0 auto;padding:0 24px}
header{display:flex;justify-content:space-between;align-items:center;padding-top:22px;padding-bottom:22px}
.mark{font:600 22px/1 var(--serif);text-decoration:none;letter-spacing:-.01em}.mark em{font-style:italic;color:var(--accent)}
header nav a{margin-left:18px;font-size:15px;color:var(--ink-2)}header nav{margin-left:auto}.langs{margin:0 0 0 18px;font-size:15px}.langs a{color:var(--ink-2)}
.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:48px;align-items:center;padding-top:36px;padding-bottom:72px}
.eyebrow{font:600 12.5px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--accent);margin:0 0 18px}
h1{font:600 clamp(40px,6.4vw,68px)/1.02 var(--serif);letter-spacing:-.025em;margin:0 0 20px}h1 em{font-weight:500;color:var(--accent)}
h2{font:600 clamp(28px,3.6vw,40px)/1.1 var(--serif);letter-spacing:-.02em;margin:0 0 14px}
h3{font:600 20px/1.2 var(--serif);margin:0 0 8px}
.lead{font-size:20px;color:var(--ink-2);max-width:30em;margin:0 0 28px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:22px;box-shadow:var(--shadow);padding:24px}
form label{display:block;font:600 14px/1.3 var(--sans);margin:14px 0 6px}form label:first-of-type{margin-top:0}
input[type=email],input[type=tel]{width:100%;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
input[type=radio]{accent-color:var(--forest)}fieldset{border:0;padding:0;margin:14px 0 0}legend{font:600 14px/1.3 var(--sans);padding:0;margin-bottom:6px}
.pick{display:inline-flex;align-items:center;gap:6px;margin-right:16px;font-weight:400}
button{font:600 17px/1 var(--sans);width:100%;margin-top:18px;padding:15px 18px;border:0;border-radius:999px;background:var(--forest);color:var(--on-primary);cursor:pointer}
.h-form{font-size:26px}.lead.center{margin:0 auto 8px}.fine{font-size:13.5px;color:var(--ink-2);margin:12px 0 0}.hp{position:absolute;left:-9999px}
.came{margin:0 0 22px;font-size:17px}.came a{font-weight:600}
.get{margin:0 0 26px}
.said{border-left:3px solid var(--accent);padding:2px 0 2px 14px;margin:0 0 22px;color:var(--ink-2)}
.phone{justify-self:center;width:min(300px,100%);aspect-ratio:9/18;border-radius:38px;background:var(--forest);padding:12px;box-shadow:var(--shadow)}
.screen{height:100%;border-radius:28px;background:var(--bg);padding:22px 18px;display:flex;flex-direction:column;gap:12px;overflow:hidden}
.pill{align-self:flex-start;display:inline-flex;align-items:center;gap:7px;font:600 12px/1 var(--sans);background:var(--surface);border:1px solid var(--line);border-radius:999px;padding:7px 11px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--live)}
.screen b{font:600 26px/1.05 var(--serif);letter-spacing:-.02em}.screen span{font-size:13.5px;color:var(--ink-2)}
.tile{border-radius:14px;background:var(--accent-soft);flex:1;min-height:60px}.row{display:flex;gap:10px;flex:1}.tile.g{background:var(--bg-2)}
.addr{font:500 12px/1 var(--sans);color:var(--ink-2);text-align:center}
section{padding:72px 0}.alt{background:var(--bg-2)}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin-top:28px}.three p,.two p{margin:0;color:var(--ink-2)}
.num{font:500 italic 15px/1 var(--serif);color:var(--accent);display:block;margin-bottom:10px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:28px}
.cta{text-align:center}.cta a.btn{display:inline-block;margin-top:10px;padding:15px 26px;border-radius:999px;background:var(--forest);color:var(--on-primary);font-weight:600;text-decoration:none}
footer{padding-top:28px;padding-bottom:40px;font-size:14px;color:var(--ink-2);display:flex;gap:18px;flex-wrap:wrap;justify-content:space-between}
.doc{max-width:40em;padding-top:12px;padding-bottom:72px}.doc h1{font-size:clamp(32px,6vw,46px);margin-bottom:16px}.doc h2{font-size:clamp(22px,3vw,28px);margin:36px 0 10px}.doc p,.doc li{color:var(--ink-2)}.doc p b,.doc li b,.doc strong{color:var(--ink)}.doc ul{padding-left:1.2em}.doc li{margin:.35em 0}.doc .card{margin:22px 0}.doc .card h2{margin-top:0}
select,textarea,.doc input[type=text]{width:100%;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px 14px}select:focus-visible,textarea:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
a.btn{display:inline-block;padding:14px 22px;border-radius:999px;background:var(--forest);color:var(--on-primary);font-weight:600;text-decoration:none;margin:6px 8px 6px 0}a.btn.soft{background:var(--surface);color:var(--ink);border:1px solid var(--line)}
button.small{width:auto;font-size:14px;padding:9px 16px;margin-top:8px;background:var(--surface);color:var(--ink);border:1px solid var(--line)}
.links{display:flex;flex-wrap:wrap;gap:6px 18px;margin:18px 0 0;font-size:15px}.links a{color:var(--ink-2)}
.tag,.doc .tag{display:inline-block;font:600 12.5px/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--accent);margin:0 0 12px}
.entry{padding:14px 0;border-top:1px solid var(--line)}.entry:first-child{border-top:0}.entry a.t{display:inline-block;font:600 19px/1.3 var(--serif);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}.entry .addr{display:block;font:14px/1.4 var(--sans);color:var(--ink-2);margin-top:2px}.entry p{margin:4px 0 0}.entry small{font-size:13px}
.chips,.doc .chips{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}.chips a,.chips b{display:inline-block;padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:var(--surface);font-size:14px;text-decoration:none}.chips b{background:var(--forest);color:var(--on-primary);border-color:var(--forest)}
small{font-size:14px;color:var(--ink-2)}code{font-size:.9em;background:var(--bg-2);padding:1px 5px;border-radius:6px}
@media(max-width:820px){.hero{grid-template-columns:1fr;gap:36px;padding-bottom:48px}.phone{order:2}.three,.two{grid-template-columns:1fr}section{padding:52px 0}header nav a:not(:last-child){display:none}}`;

// Every page the relay makes itself (this one, the away page, the guestbook, report, directory and terms pages) is this
// shell, so they read as one family. Links are absolute: the shell is also served at a site's own name.
// The open source code.
const REPO='https://github.com/MatthiasKainer/pocketweb-party';
// `css` and `head` add to the page, `end` goes after the footer (a page's script).
// `list` (the landing page and the waiting-list pages only) adds the waiting list to header and footer. `back` is the address of
// the owner's site a visitor came from: those pages lead back there first and say nothing about the waiting list.
// `plain` is for pages that stand in for the owner's site (the thank-you after a request, the away page): neutral colours and
// type, no PocketWeb mark at the top, the way back to the site first (named `backName` when the relay knows a name), and one
// small line about PocketWeb at the end.
const PLAIN=`:root{--bg:#fff;--bg-2:#f2f2f2;--surface:#fff;--ink:#161616;--ink-2:#4a4a4a;--line:rgba(0,0,0,.14);--forest:#161616;--accent:#4a4a4a;--accent-soft:#eee;--on-primary:#fff;--shadow:none;--serif:var(--sans)}
@media(prefers-color-scheme:dark){:root{--bg:#121212;--bg-2:#1e1e1e;--surface:#1a1a1a;--ink:#f2f2f2;--ink-2:#bdbdbd;--line:rgba(255,255,255,.16);--forest:#f2f2f2;--accent:#bdbdbd;--accent-soft:#262626;--on-primary:#121212}}
header nav a.back{margin:0;font-size:16px;color:var(--ink)}footer.plain{font-size:13px;justify-content:flex-start}`;
// `w` is the page's words (words.js): its language is the page's <html lang>. A page of the relay's own (w.url set) also links the
// same page in the other languages (?lang=, remembered in a cookie when chosen), names them as hreflang alternates, and says it
// differs by the browser's languages; a page that stands in for a site keeps the site's language and offers no other.
const others=w=>w.url?supported.filter(l=>l!==w.lang).map(l=>{const to=new URL(w.url);to.searchParams.set('lang',l);return {l,href:to.pathname+to.search+to.hash}}):[];
const alternates=w=>{if(!w.url)return '';const at=l=>{const to=new URL(w.url);to.searchParams.set('lang',l);return SITE.slice(0,-1)+to.pathname+to.search};const plain=new URL(w.url);plain.searchParams.delete('lang');return supported.map(l=>'<link rel="alternate" hreflang="'+l+'" href="'+at(l)+'">').join('')+'<link rel="alternate" hreflang="x-default" href="'+SITE.slice(0,-1)+plain.pathname+plain.search+'">'};
const switcher=w=>others(w).map(o=>'<a href="'+o.href+'" hreflang="'+o.l+'" lang="'+o.l+'">'+words(o.l)('lang.name')+'</a>').join('');
export const shell=(title,main,{status=200,headers={},css='',head='',end='',list=false,back='',backName='',plain=false,w=words('en')}={})=>new Response('<!doctype html><html lang="'+w.lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="description" content="'+w('shell.description')+'">'+alternates(w)+head+'<title>'+title+'</title><style>'+CSS+(plain?PLAIN:'')+css+'</style></head><body><a class="skip" href="#main">'+w('shell.skip')+'</a>'+(plain
 ?(back?'<header class="wrap"><nav aria-label="'+w('shell.main')+'"><a class="back" href="'+back+'">← '+(backName?w('back.to',{name:backName}):w('back.site'))+'</a></nav></header>':'<header class="wrap"></header>')+'<main id="main">'+main+'</main><footer class="wrap plain"><span><a href="'+SITE+'terms">'+w('shell.madeWithRules')+'</a> · <a href="'+SITE+'terms#who">'+w('shell.whoRuns')+'</a></span></footer>'
 :'<header class="wrap"><a class="mark" href="'+SITE+'">Pocket<em>Web</em></a><nav aria-label="'+w('shell.main')+'">'+(back?'<a href="'+back+'">'+w('back.site')+'</a>':(HOME===PARTY?'<a href="'+SITE+'examples">'+w('ex.title')+'</a>':'')+'<a href="'+SITE+'near">'+w('near.title')+'</a>')+(list?'<a href="'+SITE+'#list">'+w('shell.joinList')+'</a>':'')+'</nav>'+(others(w).length?'<p class="langs">'+switcher(w)+'</p>':'')+'</header><main id="main">'+main+'</main><footer class="wrap"><span>'+w('shell.footer')+'</span><span>'+(HOME===PARTY?'<a href="'+SITE+'examples">'+w('ex.title')+'</a> · ':'')+'<a href="'+SITE+'near">'+w('shell.findLocal')+'</a> · <a href="'+SITE+'terms">'+w('shell.howRules')+'</a> · <a href="'+SITE+'terms#who">'+w('shell.whoRuns')+'</a> · <a href="'+REPO+'">'+w('shell.code')+'</a>'+(list?' · <a href="'+SITE+'waitlist/leave">'+w('shell.leaveList')+'</a>':'')+'</span></footer>')+end+'</body></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store',...(w.url?{vary:'accept-language, cookie'}:{}),...(w.remember?{'set-cookie':w.remember}:{}),...headers}});
const page=(title,main,w)=>shell(title,main,{list:true,w,css:shelfStyle});
// A small page of the relay: a narrow column in the same look.
export const doc=(title,body,opts)=>shell(title,'<section class="wrap doc">'+body+'</section>',opts);

// The newest signed app, made by the workflow "Release app". The first address always answers with the latest one.
const RELEASES=REPO+'/releases/latest';
const install=w=>'<a class="btn" href="'+RELEASES+'/download/pocketweb.apk">'+w('land.install')+'</a>';
const form=(from,w)=>'<form class="card" id="list" method="post" action="/waitlist"><h2 class="h-form">'+w('wl.first')+'</h2><p>'+w('land.listFor')+'</p><label for="w-email">'+w('wl.email')+'</label><input id="w-email" name="email" type="email" required maxlength="120" autocomplete="email" placeholder="'+w('wl.emailExample')+'"><label for="w-phone">'+w('wl.mobile')+'</label><input id="w-phone" name="phone" type="tel" maxlength="24" autocomplete="tel" placeholder="+49 151 2345678" aria-describedby="w-phone-why"><p class="fine" id="w-phone-why">'+w('wl.optional')+'</p><fieldset><legend>'+w('wl.yourPhone')+'</legend><label class="pick"><input type="radio" name="device" value="android" checked> Android</label><label class="pick"><input type="radio" name="device" value="iphone"> iPhone</label></fieldset><p class="hp" aria-hidden="true"><label>'+w('form.trap')+' <input name="website" tabindex="-1" autocomplete="off"></label></p>'+(from?'<input type="hidden" name="from" value="'+from+'">':'')+'<button>'+w('wl.join')+'</button><p class="fine">'+w('wl.oneMessage')+'</p></form>';

// `from` is a checked 64-character site id or null. `came` is that site as the relay knows it ({name, href}, the name escaped), or null.
export const landing=(from,came=null,w=words('en'))=>page(w('land.title'),'<section class="hero wrap"><div>'+(from?'<p class="came">'+(came&&came.name?w('land.cameNamed',{link:'<a href="'+came.href+'">'+came.name+'</a>'}):w('land.came'))+'</p>':'')+'<p class="eyebrow">'+w('land.eyebrow')+'</p><h1>'+w('land.h1')+'</h1><p class="lead">'+w('land.lead')+'</p><p class="said">'+w('land.testers')+'</p><p id="get">'+install(w)+'</p><p class="fine get">'+w('land.installHow',{link:RELEASES})+'</p>'+(from?'<p class="said">'+w('land.thanks',{link:'pocketweb://brought?by='+from})+'</p>':'')+form(from,w)+'</div><div class="phone" aria-hidden="true"><div class="screen"><span class="pill"><i class="dot"></i>'+w('land.openNow')+'</span><b>'+w('land.maya')+'</b><span>'+w('land.mayaLine')+'</span><div class="tile"></div><div class="row"><div class="tile g"></div><div class="tile g"></div></div><span class="addr">maya.'+HOME+'</span></div></div></section><section class="alt"><div class="wrap"><p class="eyebrow">'+w('land.how')+'</p><h2>'+w('land.howH2')+'</h2><div class="three"><div><span class="num">01</span><h3>'+w('land.s1')+'</h3><p>'+w('land.s1p')+'</p></div><div><span class="num">02</span><h3>'+w('land.s2')+'</h3><p>'+w('land.s2p')+'</p></div><div><span class="num">03</span><h3>'+w('land.s3')+'</h3><p>'+w('land.s3p')+'</p></div></div></div></section><section><div class="wrap"><p class="eyebrow">'+w('ex.title')+'</p><h2>'+w('ex.landH2')+'</h2><p class="lead">'+w('ex.landLead')+'</p>'+shelf(w,['toast','cafe','floppies'])+'<p><a class="btn soft" href="/examples">'+w('ex.all')+'</a></p></div></section><section class="alt"><div class="wrap"><p class="eyebrow">'+w('land.why')+'</p><h2>'+w('land.whyH2')+'</h2><div class="two"><div class="card"><h3>'+w('land.c1')+'</h3><p>'+w('land.c1p')+'</p></div><div class="card"><h3>'+w('land.c2')+'</h3><p>'+w('land.c2p')+'</p></div><div class="card"><h3>'+w('land.c3')+'</h3><p>'+w('land.c3p')+'</p></div><div class="card"><h3>'+w('land.c4')+'</h3><p>'+w('land.c4p')+'</p></div></div></div></section><section class="cta"><div class="wrap"><h2>'+w('land.first')+'</h2><p class="lead center">'+w('land.testing')+'</p>'+install(w)+' <a class="btn soft" href="#list">'+w('wl.join')+'</a></div></section>',w);

// The front page of a relay someone else runs: what it is for, how to bring a site here, who runs it.
export const hostPage=w=>doc(HOME+' · PocketWeb','<h1>'+w('host.title')+'</h1><p>'+w('host.lead',{host:HOME})+'</p><div class="card"><h2>'+w('host.use')+'</h2><p>'+w('host.how')+'</p><p><code>'+HOME+'</code></p></div><p>'+(OPERATOR?w('host.run',{operator:OPERATOR.replace(/&/g,'&amp;')}):w('host.noone'))+' <a href="'+SITE+'terms">'+w('shell.howRules')+'</a></p><p><small><a href="https://pocketweb.party/">PocketWeb</a></small></p>',{w});

export const listed=(title,body,w)=>doc(title,'<h1>'+title+'</h1>'+body,{list:true,w});

export const leave=(w=words('en'))=>listed(w('shell.leaveList'),'<form class="card" method="post" action="/waitlist/leave"><label for="l-email">'+w('wl.joinedWith')+'</label><input id="l-email" name="email" type="email" required maxlength="120" autocomplete="email"><button>'+w('wl.takeOff')+'</button><p class="fine">'+w('wl.deletedAtOnce')+'</p></form>',w);
