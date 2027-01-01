import {BRANDS,PROTECTED} from './protected.js';
import {landing,hostPage,listed,leave,doc,shell} from './landing.js';
import {words,supported,chosen} from './words.js';
import {examples} from './examples.js';
import {PARTY,HOME,SITE,NAMES,OPERATOR,CONTACT,RULES,configure,signedFor} from './host.js';
import {wellKnown,move,movedOf,movedTo,claimDomain,domainOf,siteAt,hostKnown} from './hosting.js';
const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type','content-type':'application/json','cache-control':'no-store'};
const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers});
// /v1/register stores signed connection metadata only. A visit asks the phone
// over its open socket. Page bytes are not stored as a site.
const FIELDS=new Set(['public_key','sequence','issued','expires','direct','onion','signature']);
export const isMetadataOnly=r=>!!r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===7&&Object.keys(r).every(k=>FIELDS.has(k));
const isHex=(s,n)=>typeof s==='string'&&new RegExp('^[0-9a-f]{'+n+'}$').test(s);
const bytes=s=>new Uint8Array(s.match(/../g).map(v=>parseInt(v,16)));
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export const canonical=r=>'pocketweb-registry-v1\n'+[r.public_key,r.sequence,r.issued,r.expires,r.direct,r.onion].join('\n')+'\n';
// Root-absolute links in the phone's HTML must stay under /s/<id>/ or the
// browser asks pocketweb.party itself for /style.css.
export function scopeFeed(text, origin) {
 const base = String(origin || '').replace(/\/$/, '');
 return String(text).replace(/<link>([^<]*)<\/link>/g, (_, href) => {
  if (href.startsWith('http://') || href.startsWith('https://')) return '<link>' + href + '</link>';
  const path = href.startsWith('/') ? href : '/' + href;
  return '<link>' + base + path + '</link>';
 });
}
export function scopeRoot(text,prefix){
 return String(text)
  .replace(/(href|src|action)=("|')\/(?!\/)/gi,(_,attr,q)=>attr+'='+q+prefix+'/')
  .replace(/url\(\s*(["']?)\/(?!\/)/gi,(_,q)=>'url('+q+prefix+'/');
}
function ago(ms,w=words('en')){
 const m=Math.round(ms/60000);
 if(m<2)return w('ago.moment');
 if(m<90)return w('ago.minutes',{n:m});
 const h=Math.round(m/60);
 return h<36?w('ago.hours',{n:h}):w('ago.days',{n:Math.round(h/24)});
}
// A site is open while its phone is on. This is what a visitor sees otherwise.
const WAIT=600000,STEP=5000;
const esc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// What one site may ask of its phone each UTC day (the free plan allows about 100,000 Worker requests a day in all). Videos have their own, a view is about fifty slices.
const DAY_LIMIT=5000,VIDEO_LIMIT=1500;
// Each site brought (credited, not removed) adds this much to the bringer's day, up to the maximum.
const BONUS_DAY=1000,BONUS_VIDEO=300,BONUS_MAX_DAY=10000,BONUS_MAX_VIDEO=3000;
// The kinds of request a site's enquiry form can send, as one short field. Anything else is dropped here and again on the phone.
const KNOCK_KINDS=['follow','unfollow','friend','like'];
const ENQUIRIES=['Ask for a call back','Ask for an appointment','Work with me','Book us','Reserve a table','Ask about a commission','Send an enquiry','RSVP','Join us','Order','Ask for a visit'];
const ROBOTS='User-agent: *\nAllow: /\nAllow: /near\nCrawl-delay: 10\nDisallow: /v1/\nDisallow: /report\nDisallow: /knock\nDisallow: /sign\nDisallow: /s/*/knock\nDisallow: /s/*/sign\nDisallow: /callback\nDisallow: /follow\nDisallow: /waitlist\nDisallow: /s/*/callback\n';

// The link carries the site it was clicked on, so a new site can say who showed it.
// A link that opens the app. It names the relay, unless that is pocketweb.party: the app looks there when a link names none.
const app=(what,site)=>'pocketweb://'+what+'?site='+site+(HOME===PARTY?'':'&amp;host='+HOME);
const PITCH=(id,w=words('en'))=>'<a href="'+SITE+(id?'?from='+id:'')+'">'+w('pitch')+'</a>';
// A small page in the same look as the away page. `back` is the owner's site, for pages a visitor reaches from it.
const note=(title,body,status=200,back='',w)=>doc(title,body,{status,back,w});
// Not found, in PocketWeb's look and the visitor's language, with the way to the front page and the directory.
const lost=w=>note(w('nf.title'),'<h1>'+w('nf.title')+'</h1><p>'+w('nf.address')+'</p><p class="links"><a href="'+SITE+'">'+w('nf.home')+'</a><a href="'+SITE+'near">'+w('wl.near')+'</a></p>',404,'',w);
// The operator's email or web address as a link, else as they wrote it.
const contactLink=()=>/^[^\s@"'<>]+@[^\s@"'<>]+$/.test(CONTACT)?'<a href="mailto:'+esc(CONTACT)+'">'+esc(CONTACT)+'</a>':/^https:\/\/[^\s"'<>]+$/.test(CONTACT)?'<a href="'+esc(CONTACT)+'">'+esc(CONTACT)+'</a>':esc(CONTACT);
const REASONS=['scam','impersonation','illegal','harassment','other'];
// The bar under every page of a site, in the site's own colours (it inherits them, so it follows light and dark too) and small:
// the owner's brand comes first. Style attributes only: a site's pages allow those and no style sheet but their own.
// Default: two short lines, following (a page that explains it to people without the app) first and making your own after it, both
// big enough for a thumb and neither louder than the site, then where the site comes from (a link to how it works and the rules)
// and a small report link. `small`: one quiet line with the same links.
export function bar(id,small=false,w=words('en')){
 const link='display:inline-block;padding:10px 6px;color:inherit;text-underline-offset:3px';
 const report='<a href="'+SITE+'report?site='+id+'" style="display:inline-block;padding:6px;color:inherit;text-underline-offset:3px;font-size:12px">'+w('report.link')+'</a>';
 const box='clear:both;margin:2.5em 0 0;padding:'+(small?'2px':'4px')+' 12px 8px;border-top:1px solid rgba(127,127,127,.25);background:none;color:inherit;font:'+(small?'12px':'14px')+'/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center';
 const row='margin:0;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;column-gap:6px';
 const rules='<a href="'+SITE+'terms" style="'+link+';padding:6px">'+w(small?'bar.madeWith':'bar.madeOnPhone')+'</a>';
 return '<div id="pw-bar"'+(small?' data-quiet':'')+' role="region" aria-label="'+w('bar.about')+'" lang="'+w.lang+'" style="'+box+'">'+(small
  ?'<p style="'+row+';opacity:.8"><a href="'+SITE+'follow?site='+id+'" style="'+link+';padding:6px">'+w('bar.follow')+'</a><span aria-hidden="true">·</span>'+rules+'<span aria-hidden="true">·</span><a href="'+SITE+'?from='+id+'" style="'+link+';padding:6px">'+w('bar.makeOwn')+'</a><span aria-hidden="true">·</span>'+report+'</p>'
  :'<p style="'+row+'"><a href="'+SITE+'follow?site='+id+'" style="'+link+'">'+w('bar.followSite')+'</a><span aria-hidden="true">·</span><a href="'+SITE+'?from='+id+'" style="'+link+'">'+w('bar.makeOwn')+'</a></p><p style="'+row+';font-size:12px;opacity:.75">'+rules+'<span aria-hidden="true">·</span>'+report+'</p>')+'</div>';
}
// What a visitor of a site's HTML page also gets: the bar at the end, the page's own address as og:url, and a site-relative
// og:image made absolute. `base` is the address the visitor used for the site's root, `url` is this page. `small` picks the one-line bar.
// `cover` is the site's top photo (from its card): a page without a picture of its own shows that one when its link is pasted in a chat.
export function spread(res,id,base,url,small=false,cover=null,w=words('en')){
 let pictured=false;
 return new HTMLRewriter()
  .on('head',{element(e){e.append('<meta property="og:url" content="'+esc(url)+'">',{html:true});if(cover)e.onEndTag(end=>{if(!pictured)end.before('<meta property="og:image" content="'+esc(base+'/'+cover)+'">',{html:true})})}})
  .on('meta[property="og:image"]',{element(e){pictured=true;const c=e.getAttribute('content')||'';if(c.startsWith('/')&&!c.startsWith('//'))e.setAttribute('content',base+c)}})
  .on('meta[name="twitter:card"]',{element(e){if(cover)e.setAttribute('content','summary_large_image')}})
  .on('body',{element(e){e.append(bar(id,small,w),{html:true})}})
  .transform(res);
}
// The owner's short note, escaped, with a phone number in it made a link that calls it. Only a number that starts with +, 0 or (
// and has 9 to 15 digits, with spaces, hyphens, brackets and at most one slash between them, counts: times, dates and opening hours
// ("08-12 14-18", "12/12/2026", "2026-12-24") stay text.
export function callable(t){
 let out='',at=0;
 for(const m of String(t).matchAll(/(?<![\w+\/(-])[+(0][\d ()\/-]*\d/g)){
  const n=m[0],plus=n.startsWith('+'),digits=(plus?n.replace('(0)',''):n).replace(/\D/g,'');
  if(digits.length<9||digits.length>15||(n.match(/\//g)||[]).length>1)continue;
  out+=esc(t.slice(at,m.index))+'<a href="tel:'+(plus?'+':'')+digits+'">'+esc(n)+'</a>';at=m.index+n.length;
 }
 return out+esc(String(t).slice(at));
}
// What the owner's app says of the site (DirectoryLink.card), checked field by field; anything else is dropped. Plain values only:
// a title and the sign before it, three colours, the look's heading and text fonts (one of the engine's named font styles), up to three ways to reach the
// owner with the words of their button, the page of its request form with the kind of request, the owner's name for it and its date
// question, and whether it asks for a day, and its top photo's path.
const plainLine=(t,n)=>[...String(t).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,' ').replace(/ +/g,' ').trim()].slice(0,n).join('').trim();
// The font stacks of the engine's font styles (design-registry.json and design.rs). Only these names cross; a page never gets a font string from a phone.
export const FONTS={serif:'Georgia,serif',sans:'system-ui,sans-serif',mono:'ui-monospace,monospace',classic:'"Times New Roman",serif',display:'Impact,"Arial Black",sans-serif',handwritten:'"Comic Sans MS","Comic Sans",cursive',technical:'"Courier New",monospace'};
export function siteCard(c){
 if(!c||typeof c!=='object'||Array.isArray(c))return null;
 const out={},title=typeof c.title==='string'?plainLine(c.title,60):'';
 if(title)out.title=title;
 for(const k of ['bg','ink','accent'])if(typeof c[k]==='string'&&/^#[0-9a-f]{6}$/i.test(c[k]))out[k]=c[k].toLowerCase();
 for(const k of ['head','text'])if(Object.hasOwn(FONTS,c[k]))out[k]=c[k];
 const ways=(Array.isArray(c.contact)?c.contact:[]).filter(w=>w&&typeof w.to==='string'&&(w.kind==='call'?/^\+?\d{6,15}$/.test(w.to):w.kind==='whatsapp'?/^\d{6,15}$/.test(w.to):w.kind==='email'&&w.to.length<=120&&/^[^\s@<>"'&;:\/\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(w.to))).slice(0,3).map(w=>{const label=typeof w.label==='string'?plainLine(w.label,60):'';return label?{kind:w.kind,to:w.to,label}:{kind:w.kind,to:w.to}});
 if(ways.length)out.contact=ways;
 if(typeof c.form==='string'&&/^\/(pages\/[a-z0-9-]{1,60}\.html)?$/.test(c.form)){
  out.form=c.form;
  if(ENQUIRIES.includes(c.ask)){
   out.ask=c.ask;
   // The owner's own words for the request ("Get a quote") and its date question ("Needed by"): plain text, shown escaped. The kind
   // stays the fixed one the phone knows; these are only what visitors read.
   for(const k of ['ask_name','ask_date'])if(typeof c[k]==='string'){const t=plainLine(c[k],40);if(t)out[k]=t}
  }
  if(c.date===true)out.date=true;
 }
 // The sign before the site's name ("✳", "🛹", "Ⓜ"): a few characters, no spaces, as the engine allows (at most 12).
 if(typeof c.mark==='string'&&/^[^\s<>]+$/u.test(c.mark)&&[...c.mark].length<=12&&plainLine(c.mark,12)===c.mark)out.mark=c.mark;
 if(typeof c.cover==='string'&&c.cover.length<=80&&/^media\/[A-Za-z0-9-]+\.jpg$/.test(c.cover))out.cover=c.cover;
 // The site's language, one the relay has words for: its pages that stand in for the site speak it. Without one, English.
 if(supported.includes(c.lang))out.lang=c.lang;
 return Object.keys(out).length?out:null;
}
const lum=h=>{const [r,g,b]=[1,3,5].map(i=>{const v=parseInt(h.slice(i,i+2),16)/255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
// The site's own colours and fonts for a page that stands in for it, in light and dark alike (a site has one look). Text that would not be
// readable on its background is black or white instead; a button's words are whichever of the two reads best on the accent.
export function cardLook(card){
 if(!card)return '';
 const fonts=(card.head?'--serif:'+FONTS[card.head]+';':'')+(card.text?'--sans:'+FONTS[card.text]+';':'');
 const type=fonts?':root{'+fonts+'}':'';
 if(!card.bg)return type;
 const bg=card.bg,ink=card.ink&&contrast(card.ink,bg)>=4.5?card.ink:contrast('#161616',bg)>=contrast('#ffffff',bg)?'#161616':'#ffffff';
 const accent=card.accent||ink,on=contrast('#ffffff',accent)>=contrast('#161616',accent)?'#ffffff':'#161616';
 const vars='--bg:'+bg+';--bg-2:'+bg+';--surface:'+bg+';--ink:'+ink+';--ink-2:'+ink+';--accent:'+(contrast(accent,bg)>=4.5?accent:ink)+';--forest:'+accent+';--on-primary:'+on+';--line:rgba(127,127,127,.35)';
 return type+':root{'+vars+'}@media(prefers-color-scheme:dark){:root{'+vars+'}}a.btn.way{margin:4px 8px 4px 0}';
}
// The ways to reach the owner that the site itself shows, as buttons, with the words the owner gave them.
export function cardWays(card,soft=false,w=words(card?.lang)){
 const ways=card&&card.contact||[];
 return ways.length?'<p class="ways">'+ways.map(way=>'<a class="btn way'+(soft?' soft':'')+'" href="'+(way.kind==='call'?'tel:'+way.to:way.kind==='whatsapp'?'https://wa.me/'+way.to:'mailto:'+esc(way.to))+'">'+(way.label?esc(way.label):way.kind==='call'?w('way.call',{to:esc(way.to)}):way.kind==='whatsapp'?'WhatsApp':w('way.email',{to:esc(way.to)}))+'</a>').join(' ')+'</p>':'';
}
// A day a form sent ("2027-06-19") in words, as the thank-you page shows it: "Saturday 19 June 2027".
export const dayInWords=(d,w=words('en'))=>{const t=new Date(d+'T00:00:00Z');return isNaN(t)?d:w.lang==='en'?w.date(t,{weekday:'long',day:'numeric',month:'long',year:'numeric'}).replace(',',''):w.date(t,{weekday:'long',day:'numeric',month:'long',year:'numeric'})};
const PREFER=['Ask for a call back','Ask for an appointment','Ask for a visit','Reserve a table'];
// The site's request form again, on the away and offline pages of a site that has one (its card says so): the visitor can still ask,
// and the request waits here for the phone. The same fields the site's form sends; the honeypot as on the site.
// A request kind ("Book us") in the site's language; the value sent stays the English one the phone knows.
const kindWords=(kind,w)=>w('kind.'+ENQUIRIES.indexOf(kind));
// What visitors call the site's request: the owner's name for it when the card has one, else the kind in the site's language.
const askWords=(card,w)=>card?.ask_name||(card?.ask?kindWords(card.ask,w):w('form.send'));
export function requestForm(card,door,w=words(card?.lang)){
 if(!card||!card.form)return '';
 const who=card.title?esc(card.title):w('the.owner'),ask=askWords(card,w);
 return '<form class="card ask" method="post" action="'+door+'/callback"><h2>'+esc(ask)+'</h2><p>'+w('form.still',{who})+'</p>'+
  '<label for="r-name">'+w('form.name')+'</label><input type="text" id="r-name" name="name" maxlength="40" required autocomplete="name">'+
  '<label for="r-contact">'+w('form.contact')+'</label><input type="text" id="r-contact" name="contact" maxlength="80" required autocomplete="off">'+
  (card.date?'<label for="r-date">'+(card.ask_date?esc(card.ask_date):w(PREFER.includes(card.ask)||!card.ask?'form.preferredDay':'form.dateIf'))+'</label><input type="date" id="r-date" name="date">':'')+
  '<label for="r-message">'+w('form.message')+'</label><textarea id="r-message" name="message" rows="4" maxlength="'+(card.date?440:500)+'" required></textarea>'+
  '<p class="hp" aria-hidden="true"><label>'+w('form.trap')+' <input name="website" tabindex="-1" autocomplete="off"></label></p>'+
  (card.ask?'<input type="hidden" name="kind" value="'+esc(card.ask)+'">':'')+'<button>'+esc(ask)+'</button></form>';
}
// The site's front door as visitors know it: the sign before its name and the name, in its heading font, and in place of its menu
// (whose pages cannot open while it is away) one short line that they come back with it.
const front=(card,name,w)=>name?'<header class="front"><p class="brand">'+(card.mark?'<span aria-hidden="true">'+esc(card.mark)+'</span> ':'')+name+'</p><p class="soon">'+w('away.pagesBack',{name})+'</p></header>':'';
const FRONT_CSS='.front{display:block;border-bottom:1px solid var(--line);padding:0 0 12px;margin:0 0 24px}.front .brand{font:600 24px/1.2 var(--serif);color:var(--ink);margin:0}.front .brand span{color:var(--accent)}.front .soon{margin:6px 0 0;font-size:14px}';
const ASK_CSS='.ask input[type=text],.ask input[type=date]{width:100%;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px 14px}.ask h2{margin-top:0}form.ask button{width:auto;padding:15px 30px}';
export function awayPage({seen,knock,knocked,id,at,status,card},now=Date.now()){
 card=siteCard(card);
 // The page stands in for the site: in the site's language.
 const w=words(card?.lang);
 const name=card&&card.title?esc(card.title):'',look=cardLook(card),ways=cardWays(card,false,w);
 const door=at===undefined?'/s/'+id:at,ask=requestForm(card,door,w);
 // A link pasted in a chat while the phone is away still says whose site it is.
 const og=name?'<meta property="og:title" content="'+name+'"><meta property="og:site_name" content="'+name+'">':'';
 // The owner took the site off the internet on purpose: no "last here", no knock, only their own note if there is one.
 // Both stand in for the site, so they are plain: the owner's words first, PocketWeb's explanation after them and smaller.
 const quote=t=>w('quote',{text:callable(t)});
 if(status&&status.down)return shell(name?w('off.titleNamed',{name}):w('off.title'),'<section class="wrap doc away">'+front(card,name,w)+'<h1>'+(name?w('off.title'):w('off.h1'))+'</h1>'+(status.line?'<p class="said">'+quote(status.line)+'</p><p><small>'+w('away.ownWords')+'</small></p>':'')+ways+ask+'<p><small>'+w('off.why')+'</small></p><p class="links">'+PITCH(id,w)+(id?'<a href="'+SITE+'report?site='+id+'">'+w('report.link')+'</a>':'')+'</p></section>',
  {w,status:503,headers:{'retry-after':'3600'},plain:true,head:og,css:'.said{font:italic 500 22px/1.35 var(--serif);color:var(--ink);border:0;padding:0;margin:0 0 4px}'+FRONT_CSS+ASK_CSS+look});
 let line=seen?w('away.lastHere',{ago:ago(now-seen,w)}):w('away.never');
 let script='';
 // The owner's own short words, shown only while the phone is away. Everything is escaped.
 const said=status&&(status.line||status.open)?(status.line?'<p class="said">'+quote(status.line)+'</p><p><small>'+w('away.ownWords')+'</small></p>':'')+(status.open?'<p><b>'+w('away.openToday')+'</b>'+(status.hours?': '+esc(status.hours):'')+'</p>':''):'';
 if(knock){
  // `knocked` is when the Durable Object last sent a push. The bar is that wait, so it holds for every visitor and across reloads.
  const done=now-(knocked||0),waiting=knocked&&done<WAIT;
  if(waiting){
   const all=w('lines'),lines=Array.from({length:Math.ceil((WAIT-done)/STEP)},(_,i)=>all[(knocked+Math.floor(done/STEP)+i)%all.length]);
   line+='</p><p>'+w('away.knocked')+'</p><div class="bar" aria-hidden="true"><i style="animation-delay:-'+done+'ms"></i></div><p><button type="button" id="pause" aria-pressed="false" hidden>'+w('away.pause')+'</button></p><p id="say">'+lines[0];
   script='<script>var l='+JSON.stringify(lines)+',i=0,p=0,s=document.getElementById("say"),k=document.getElementById("pause"),b=document.querySelector(".bar");function t(v){p=v;b.className=v?"bar paused":"bar go";k.setAttribute("aria-pressed",v)}k.hidden=false;k.onclick=function(){t(!p)};t(matchMedia("(prefers-reduced-motion:reduce)").matches);setInterval(function(){if(!p&&++i<l.length)s.textContent=l[i]},'+STEP+');setTimeout(function(){document.getElementById("knock").hidden=false;document.getElementById("live").textContent='+JSON.stringify(w('away.again'))+'},'+(WAIT-done)+')</script>';
  }
  line+='</p><form id="knock"'+(waiting?' hidden':'')+' method="post" action="'+door+'/knock"><button>'+w('away.knock')+'</button></form><p><small>'+w('away.knockWhat')+'</small></p>'+(id?'<p><small>'+w('away.asSite',{link:app('knock',id)})+'</small>':'<p>');
 }
 const css='.away form button{width:auto;padding:15px 44px}.said{font:italic 500 22px/1.35 var(--serif);color:var(--ink);border:0;padding:0;margin:0 0 4px}form[hidden]{display:none}.bar{height:.7em;border-radius:1em;background:var(--bg-2);overflow:hidden;margin-top:14px}.bar i{display:block;height:100%;background:var(--forest);animation:fill '+WAIT+'ms linear forwards}@keyframes fill{from{width:0}to{width:100%}}#say{min-height:3em}.paused i{animation-play-state:paused}#live{margin:0}#pause{width:auto;font-size:14px;padding:9px 16px;margin-top:8px;background:var(--surface);color:var(--ink);border:1px solid var(--line)}@media(prefers-reduced-motion:reduce){.bar i{animation-play-state:paused}}.bar.go i{animation-play-state:running}';
 return shell(name?w('away.titleNamed',{name}):w('away.title'),'<section class="wrap doc away">'+front(card,name,w)+'<h1>'+w('away.title')+'</h1>'+said+ways+ask+'<p><small>'+w('away.lives')+'</small></p><p>'+line+'</p><p id="live" role="status"></p><p><small>'+w('away.looks')+' <a href="">'+w('away.lookNow')+'</a></small></p><p class="links">'+PITCH(id,w)+(id?'<a href="'+SITE+'report?site='+id+'">'+w('report.link')+'</a>':'')+'</p></section>',
  {w,status:503,headers:{'retry-after':'30'},plain:true,css:css+FRONT_CSS+ASK_CSS+look,head:og+'<noscript><meta http-equiv="refresh" content="30"></noscript>',end:'<script>setInterval(function(){fetch(location.href,{cache:"no-store"}).then(function(r){if(r.status!==503)location.reload()},function(){})},30000)</script>'+script});
}
// A news feed opened in a browser: a person, not a feed reader, so a small page says what the feed is for and lists its posts as
// links. The feed is the site's own (scopeFeed made its links absolute); only links into the site itself are kept.
const unxml=t=>String(t||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/&amp;/g,'&');
export function feedPage(xml,base,id,card=null){
 const w=words(card?.lang);
 const text=String(xml),tag=(t,x)=>(new RegExp('<'+x+'>([\\s\\S]*?)</'+x+'>').exec(t)||[])[1];
 const head=text.split('<item>')[0],title=plainLine(unxml(tag(head,'title'))||(card&&card.title)||'',60),name=title?esc(title):w('feed.thisSite');
 const posts=[...text.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0,20).map(m=>{
  const href=unxml(tag(m[1],'link')).trim(),t=plainLine(unxml(tag(m[1],'title')),120)||w('feed.aPost'),when=new Date(unxml(tag(m[1],'pubDate')));
  return '<li>'+(href.startsWith(base+'/')&&!/["<>\s]/.test(href)?'<a href="'+esc(href)+'">'+esc(t)+'</a>':esc(t))+(isNaN(when)?'':' <small>'+w.date(when,{day:'numeric',month:'long',year:'numeric'})+'</small>')+'</li>';
 });
 const r=doc((title?esc(title)+' · ':'')+w('feed.title'),'<p class="tag">'+w('feed.title')+'</p><h1>'+(title?esc(title):w('feed.title'))+'</h1><p>'+w('feed.what',{name})+'</p>'+
  (posts.length?'<h2>'+w('feed.latest')+'</h2><ul class="posts">'+posts.join('')+'</ul>':'<p>'+w('feed.none')+'</p>')+
  '<div class="card"><h2>'+w('feed.hear')+'</h2><p><a class="btn" href="'+SITE+'follow?site='+id+'">'+w('bar.followSite')+'</a></p><p><small>'+w('feed.reader',{address:'<code>'+esc(base)+'/feed.xml</code>'})+'</small></p></div>',
  {w,back:base+'/',backName:name,plain:true,css:cardLook(card)+'.posts li{margin:.5em 0}'});
 r.headers.set('vary','accept');
 return r;
}
// The site of a long address on this relay, or null. Another relay's address is nobody's here: a record signed for it is refused.
function relayId(s){s=String(s||'');const id=s.startsWith(SITE+'s/')&&s.endsWith('/')?s.slice(SITE.length+2,-1):'';return isHex(id,64)?id:null}
function origin(s,onion=false){
 if(s==='')return true;
 if(typeof s!=='string'||s.length>240)return false;
 if(!onion&&relayId(s))return true;
 try{
  const u=new URL(s);
  if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.port)return false;
  if(onion)return u.protocol==='http:'&&/^[a-z2-7]{56}\.onion$/.test(u.hostname);
  return u.protocol==='https:'&&/^[a-z0-9.-]+$/.test(u.hostname)&&u.hostname.includes('.')&&!u.hostname.endsWith('.local')&&!u.hostname.endsWith('.internal')&&!/^(localhost|\d+\.\d+\.\d+\.\d+)$/.test(u.hostname);
 }catch{return false}
}
export async function verify(r,now=Math.floor(Date.now()/1000)){
 if(!isMetadataOnly(r)||!isHex(r.public_key,64)||!isHex(r.signature,128)||!Number.isSafeInteger(r.sequence)||r.sequence<1||!Number.isSafeInteger(r.issued)||!Number.isSafeInteger(r.expires)||r.issued>now+300||r.issued<now-600||r.expires<=now||r.expires>r.issued+21600||!origin(r.direct)||!origin(r.onion,true)||(!r.direct&&!r.onion))return null;
 try{
  const k=await crypto.subtle.importKey('raw',bytes(r.public_key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',k,bytes(r.signature),new TextEncoder().encode(canonical(r))))return null;
  const id=hex(await crypto.subtle.digest('SHA-256',bytes(r.public_key)));
  const relay=relayId(r.direct);
  if(relay&&relay!==id)return null;
  return id;
 }catch{return null}
}
// A short name is a subdomain: anna.pocketweb.party. The site signs for the name it wants.
const RESERVED=new Set(['www','api','app','mail','smtp','imap','ftp','admin','root','support','help','status','blog','docs','sites','site','static','assets','cdn','pocketweb','party']);
export const nameOk=n=>typeof n==='string'&&/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(n)&&!n.includes('--')&&!RESERVED.has(n);
const BRAND=new Set(BRANDS),PROT=new Set(PROTECTED);
export const isProtected=n=>PROT.has(n)||n.split('-').some(p=>p.length>=5&&BRAND.has(p));
export const nameCanonical=c=>signedFor('name')+[c.public_key,c.name,c.issued].join('\n')+'\n';
// The id of the site that signed this claim, or null. An empty name gives the name back.
export async function verifyName(c,now=Math.floor(Date.now()/1000)){
 if(!c||typeof c!=='object'||!isHex(c.public_key,64)||!isHex(c.signature,128)||!Number.isSafeInteger(c.issued)||c.issued>now+300||c.issued<now-600||!(c.name===''||nameOk(c.name)))return null;
 try{
  const k=await crypto.subtle.importKey('raw',bytes(c.public_key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',k,bytes(c.signature),new TextEncoder().encode(nameCanonical(c))))return null;
  return hex(await crypto.subtle.digest('SHA-256',bytes(c.public_key)));
 }catch{return null}
}
export const guestCanonical=c=>signedFor('guest')+[c.public_key,c.site,c.issued,c.name,c.text].join('\n')+'\n';
const oneLine=(t,max)=>typeof t==='string'&&[...t].length>=1&&[...t].length<=max&&!/[\r\n]/.test(t);
// The id of the site that signed this guestbook note, or null.
export async function verifyGuest(c,now=Math.floor(Date.now()/1000)){
 if(!c||typeof c!=='object'||!isHex(c.public_key,64)||!isHex(c.site,64)||!isHex(c.signature,128)||!Number.isSafeInteger(c.issued)||c.issued>now+300||c.issued<now-600||!oneLine(c.name,40)||!oneLine(c.text,500))return null;
 try{
  const k=await crypto.subtle.importKey('raw',bytes(c.public_key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',k,bytes(c.signature),new TextEncoder().encode(guestCanonical(c))))return null;
  return hex(await crypto.subtle.digest('SHA-256',bytes(c.public_key)));
 }catch{return null}
}
export const broughtCanonical=c=>signedFor('brought')+[c.public_key,c.by,c.issued].join('\n')+'\n';
// The id of the site that signed this record of who brought it, or null.
export async function verifyBrought(c,now=Math.floor(Date.now()/1000)){
 if(!c||typeof c!=='object'||!isHex(c.public_key,64)||!isHex(c.by,64)||!isHex(c.signature,128)||!Number.isSafeInteger(c.issued)||c.issued>now+300||c.issued<now-600)return null;
 try{
  const k=await crypto.subtle.importKey('raw',bytes(c.public_key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',k,bytes(c.signature),new TextEncoder().encode(broughtCanonical(c))))return null;
  return hex(await crypto.subtle.digest('SHA-256',bytes(c.public_key)));
 }catch{return null}
}
// Tell a site's phone object how many sites it brought (not removed) and the latest ten. The object keeps it, so a visit never asks D1.
async function bonus(env,id){
 // Whether this site may still say who brought it: seen for the first time under 14 days ago, and nobody named yet.
 const young=await env.DB.prepare('SELECT 1 FROM first_seen f WHERE f.id=? AND f.first>=? AND NOT EXISTS (SELECT 1 FROM brought WHERE site=f.id)').bind(id,Math.floor(Date.now()/1000)-14*86400).first();
 const n=await env.DB.prepare('SELECT count(*) AS n FROM brought b WHERE b.bringer=? AND NOT EXISTS (SELECT 1 FROM blocked WHERE id=b.site)').bind(id).first();
 const rows=await env.DB.prepare('SELECT b.site,m.name FROM brought b LEFT JOIN names m ON m.id=b.site WHERE b.bringer=? AND NOT EXISTS (SELECT 1 FROM blocked WHERE id=b.site) ORDER BY b.created DESC LIMIT 10').bind(id).all();
 await env.PHONE.get(env.PHONE.idFromName(id)).fetch(new Request('https://phone-link/bonus',{method:'POST',body:JSON.stringify({n:n?n.n:0,ask:!!young,list:(rows.results||[]).map(r=>({id:r.site,link:r.name?'https://'+r.name+'.'+HOME+'/':SITE+'s/'+r.site+'/'}))})}));
}
export const knockCanonical=c=>signedFor('knock')+[c.public_key,c.site,c.issued,c.name].join('\n')+'\n';
// The id of the site that signed this knock, or null.
export async function verifyKnock(c,now=Math.floor(Date.now()/1000)){
 if(!c||typeof c!=='object'||!isHex(c.public_key,64)||!isHex(c.site,64)||!isHex(c.signature,128)||!Number.isSafeInteger(c.issued)||c.issued>now+300||c.issued<now-600||!oneLine(c.name,40))return null;
 try{
  const k=await crypto.subtle.importKey('raw',bytes(c.public_key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',k,bytes(c.signature),new TextEncoder().encode(knockCanonical(c))))return null;
  return hex(await crypto.subtle.digest('SHA-256',bytes(c.public_key)));
 }catch{return null}
}
export const listingCanonical=c=>signedFor('listing')+[c.public_key,c.issued,c.category,c.country,c.town,c.line,c.title].join('\n')+'\n';
export const CATEGORIES=['Food and drink','Café','Bakery','Market stall','Handyman','Plumber','Electrician','Gardener','Cleaning','Hairdresser','Beauty','Health','Fitness','Tutor','Music lessons','Photographer','Artist','Maker','Repair','Car care','Removals','Bike shop','Shop','Pet care','Childcare','Events','Holiday rental','Club or society','Other'];
// The town as it is looked up: lowercase, accents folded, punctuation and extra spaces gone, words joined by hyphens.
export const townKey=t=>String(t).toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/ß/g,'ss').replace(/æ/g,'ae').replace(/œ/g,'oe').replace(/ø/g,'o').replace(/ł/g,'l').replace(/đ/g,'d').replace(/ı/g,'i').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/ /g,'-');
// A listing's towns: up to three, written "Leeds, Bradford" (the app signs them so). The first is the listing's own; the site is found under each.
export const townsOf=t=>String(t).split(',').map(x=>x.trim());
const townsOk=t=>{const all=townsOf(t);return all.length<=3&&all.every(x=>textLine(x,2,40)&&townKey(x)!=='')};
const textLine=(t,min,max)=>typeof t==='string'&&[...t].length>=min&&[...t].length<=max&&!/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(t)&&t===t.trim();
// The id of the site that signed this listing, or null. An empty category takes the listing down, and then the other fields are empty too.
export async function verifyListing(c,now=Math.floor(Date.now()/1000)){
 if(!c||typeof c!=='object'||!isHex(c.public_key,64)||!isHex(c.signature,128)||!Number.isSafeInteger(c.issued)||c.issued>now+300||c.issued<now-600)return null;
 const gone=c.category==='';
 if(gone?!['country','town','line','title'].every(k=>c[k]===''):!(CATEGORIES.includes(c.category)&&typeof c.country==='string'&&/^[A-Z]{2}$/.test(c.country)&&textLine(c.town,2,124)&&townsOk(c.town)&&textLine(c.line,1,80)&&textLine(c.title,1,60)))return null;
 try{
  const k=await crypto.subtle.importKey('raw',bytes(c.public_key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',k,bytes(c.signature),new TextEncoder().encode(listingCanonical(c))))return null;
  return hex(await crypto.subtle.digest('SHA-256',bytes(c.public_key)));
 }catch{return null}
}
// A video crosses the relay in slices of at most this many bytes, one phone message each.
const SLICE=512*1024;
export default {async fetch(request,env,ctx){
 const u=new URL(request.url),now=Math.floor(Date.now()/1000);
 configure(env,u.hostname);
 // The relay's own pages speak the visitor's language (?lang=, the cookie, Accept-Language); the pages that stand in for a site
 // speak the site's (its card's lang). `url` and `remember` let the page offer the other languages and keep the choice.
 const asked=chosen(request,u),W=Object.assign(words(asked.lang),{url:u,remember:asked.remember});
 const siteWords=card=>words(card?.lang);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 const blocked=id=>env.DB.prepare('SELECT 1 FROM blocked WHERE id=?').bind(id).first();
 const gone=async id=>await blocked(id)?note(W('gone.title'),'<h1>'+W('gone.h1')+'</h1><p>'+W('gone.why',{rules:SITE+'terms'})+'</p>',410,'',W):null;
 // Where a visit to a site that moved goes on, or null. Its owner signed for that, and the new relay was asked before it was kept.
 const onward=async(id,path='/',status=301)=>{const m=env.DB&&await movedOf(env,id);if(!m)return null;return new Response(null,{status,headers:{location:movedTo(m,id)+path.replace(/^\//,'')+u.search,'cache-control':status===301?'public, max-age=3600':'no-store'}})};
 // What the relay can call a site: its directory title, else its short name, escaped ('' when it knows neither), the title alone, and its address.
 const known=async id=>{
  const r=env.DB&&await env.DB.prepare('SELECT (SELECT title FROM listings WHERE id=?) AS title,(SELECT name FROM names WHERE id=?) AS name').bind(id,id).first();
  return {name:r?.title?esc(r.title):r?.name?esc(r.name+'.'+HOME):'',title:r?.title?esc(r.title):'',href:r?.name?'https://'+r.name+'.'+HOME+'/':SITE+'s/'+id+'/'};
 };
 // What the site's app last said of it (title, colours, ways to reach the owner, its form page), or null.
 const cardOf=async id=>{if(!env.PHONE)return null;try{return siteCard((await (await env.PHONE.get(env.PHONE.idFromName(id)).fetch(new Request('https://phone-link/card'))).json()).card)}catch{return null}};
 // For a visitor without the app: what they can do right now. Keep the address, and on a site with a request form or a number, use those.
 const withoutApp=(card,href,label,extra='',w=siteWords(card))=>'<div class="card"><h2>'+w('without.title')+'</h2><p>'+w('without.bookmark',{link:'<a href="'+href+'">'+label+'</a>'})+'</p>'+(card?.form?'<p>'+w('without.ask',{who:card.title?esc(card.title):w('the.owner'),form:href+card.form.slice(1)})+'</p>':'')+(card?.contact?'<p>'+w('without.ways')+'</p>'+cardWays(card,true,w):'')+extra+'</div>';
 // Where a guestbook note starts: the app signs it with the visitor's own site.
 const signPage=async(id,back)=>{
  const removed=await gone(id)||await onward(id,'/sign',302);if(removed)return removed;
  const card=await cardOf(id),w=siteWords(card);
  // Most visitors have no app: what they can do comes first and says plainly that signing needs a PocketWeb site. The one button
  // that opens the app says so on its face, and that it does nothing in a browser without it.
  return note(w('sign.title'),'<h1>'+w('sign.title')+'</h1><p>'+w('sign.what')+'</p><p>'+w('sign.need')+'</p>'+withoutApp(card,back,card?.title?esc(card.title):w('the.site'),'',w)+'<div class="card"><h2>'+w('with.title')+'</h2><p>'+w('sign.withApp')+'</p><p><a class="btn" href="'+app('sign',id)+'">'+w('sign.button')+'</a></p><p><small>'+w('sign.onlyApp')+'</small></p></div><div class="card"><h2>'+w('noSite.title')+'</h2><p>'+w('noSite.text')+'</p><p><a class="btn soft" href="'+SITE+'?from='+id+'">'+w('bar.makeOwn')+'</a></p></div><p class="links"><a href="'+back+'">'+w('back.site')+'</a></p>',200,back,w);
 };
 const asker=async(what)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode([what,env.IP_SALT||'',request.headers.get('cf-connecting-ip')||''].join('|'))));
 // One visit to a site, at /s/<id>/ (`at` is that prefix) or at its own name (`at` is empty).
 const resting=async id=>{const t=new Date(),w=siteWords(await cardOf(id));const wait=Math.ceil((Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate()+1)-t.getTime())/1000);const r=note(w('rest.title'),'<h1>'+w('rest.h1')+'</h1><p>'+w('rest.why')+'</p><p class="links">'+PITCH(id,w)+'</p>',429,'',w);r.headers.set('retry-after',String(wait));return r};
 const visit=async(id,path,at)=>{
  const removed=await gone(id);if(removed)return removed;
  // At a domain of its owner's the browser must ask again each time: the domain itself may soon lead to the new relay.
  const on=await onward(id,path,at||host.endsWith('.'+HOME)?301:302);if(on)return on;
  if(!env.PHONE)return reply({error:'this phone is not connected'},503);
  // The owner opened their own site from the app (`?pw-own`): this browser is remembered for the site and its views are not
  // counted, nor shown on the phone as "right now". Anyone can mark themselves this way; it only leaves them out of the counts.
  if(u.searchParams.has('pw-own')){const to=new URL(u);to.searchParams.delete('pw-own');return new Response(null,{status:303,headers:{location:to.pathname+to.search,'set-cookie':'pw_own=1; Path='+(at?at+'/':'/')+'; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax','cache-control':'no-store'}})}
  const own=/(?:^|;\s*)pw_own=1(?:;|$)/.test(request.headers.get('cookie')||'');
  // A minute at the edge, so one visit does not ask the phone for every file again.
  const stub=env.PHONE.get(env.PHONE.idFromName(id));
  // Counts for the owner's dashboard. The visitor is a hash of address and browser that only
  // lasts the day, so two browsers behind one router are two visitors.
  const agent=request.headers.get('user-agent')||'',bot=/bot|crawler|spider/i.test(agent);
  const visitor=async()=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode([request.headers.get('cf-connecting-ip'),agent,new Date().toISOString().slice(0,10),id].join('|')))).slice(0,16);
  const count=async kind=>{
   if(own||bot)return;
   await stub.fetch(new Request('https://phone-link/count?kind='+kind+'&who='+await visitor()+'&path='+encodeURIComponent(path)));
  };
  // A visitor who came by a link in another site's Friends block (`?pw-from=<its short name or address>`, which the app put
  // there): counted once a day for both sites, "came from" here and "sent" there, and the marker is gone from the address
  // before anything is kept at the edge. Which visitor it was is not kept past the day, as for the other counts.
  if(u.searchParams.has('pw-from')){
   const from=String(u.searchParams.get('pw-from')||'').toLowerCase().slice(0,64),to=new URL(u);
   to.searchParams.delete('pw-from');
   if(!own&&!bot)ctx.waitUntil((async()=>{
    const src=isHex(from,64)?from:/^[a-z0-9-]{3,32}$/.test(from)?(await env.DB.prepare('SELECT id FROM names WHERE name=?').bind(from).first())?.id:null;
    if(!src||src===id||await blocked(src))return;
    const got=await (await stub.fetch(new Request('https://phone-link/count?kind=came&who='+await visitor()+'&path='+src))).json();
    if(got.fresh)await env.PHONE.get(env.PHONE.idFromName(src)).fetch(new Request('https://phone-link/count?kind=sent&path='+id));
   })().catch(()=>{}));
   return new Response(null,{status:303,headers:{location:to.pathname+to.search,'cache-control':'no-store'}});
  }
  const kindOf=res=>path.endsWith('.xml')?'feed':(res.headers.get('content-type')||'').startsWith('text/html')?'visit':null;
  // A browser that opens the news feed (a person tapping "News feed" on the site) gets a page; feed readers and the app (which
  // says "PocketWeb") get the feed. A reader that names a feed type in Accept is a reader whatever else it accepts.
  const accept=request.headers.get('accept')||'';
  const reading=path==='/feed.xml'&&accept.includes('text/html')&&!/rss|atom/i.test(accept)&&!/^PocketWeb/.test(request.headers.get('user-agent')||'');
  // The base is the one the phone link wrote the feed's links with (scopeFeed).
  const shown=async res=>reading&&res.status===200?feedPage(await res.text(),at?SITE+'s/'+id:'https://'+host,id,await cardOf(id)):res;
  // A page (not a file) is kept at the edge under the site's version, which the phone sends whenever the site changes, so a new
  // post or an approved guestbook note shows at once. While the phone is away no copy is used: the visitor gets the away page and
  // the knock. Browsers keep no copy of a page; files keep their minute.
  const page=path.endsWith('/')||path.endsWith('.html')||!/\.[a-z0-9]+$/i.test(path);
  let key=request,ttl=60,quiet=false,cover=null,lang='';
  if(page){
   const ph=await (await stub.fetch(new Request('https://phone-link/here'))).json();
   quiet=!!ph.quiet;cover=typeof ph.cover==='string'?ph.cover:null;lang=typeof ph.lang==='string'?ph.lang:'';
   key=ph.here?new Request('https://'+(at?HOME:host)+u.pathname+'?'+(u.search?u.search.slice(1)+'&':'')+'pw-v='+ph.v+(quiet?'&pw-q=1':'')):null;
   if(ph.v)ttl=600;
  }
  const hit=key&&await caches.default.match(key);
  if(hit){
   if(kindOf(hit))ctx.waitUntil(count(kindOf(hit)));
   const res=new Response(hit.body,hit);
   res.headers.set('cache-control',page?'no-cache':'public, max-age=60');
   return shown(res);
  }
  // A video is always answered as a byte range, one slice at a time. The browser asks again for the rest.
  let slice='';
  if(path.endsWith('.mp4')){
   const [,a,b]=/^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range')||'')||[,'0',''];
   slice='&start='+a+'&length='+Math.min(SLICE,b===''?SLICE:Math.max(0,Number(b)-Number(a)+1));
  }
  let res=await stub.fetch(new Request('https://phone-link/get?path='+encodeURIComponent(path)+'&id='+id+(at?'':'&host='+host)+'&base='+encodeURIComponent(at?SITE+'s/'+id:'https://'+host)+(own?'&own=1':'')+slice+(env.HOST_FROM&&request.headers.get('x-test-day')?'&day='+request.headers.get('x-test-day'):'')));
  if(res.status===429)return await resting(id);
  // The page is rewritten once, here, before it is kept at the edge. The key is the visitor's own address, so og:url fits.
  if(res.status===200&&(res.headers.get('content-type')||'').startsWith('text/html'))res=spread(res,id,at?u.origin+at:'https://'+host,(at?u.origin:'https://'+host)+u.pathname+u.search,quiet,cover,words(lang));
  if(res.status===200){
   res=new Response(res.body,res);
   if(key){const kept=res.clone();kept.headers.set('cache-control','public, max-age='+ttl);ctx.waitUntil(caches.default.put(key,kept))}
   if(page)res.headers.set('cache-control','no-cache');
   if(kindOf(res))ctx.waitUntil(count(kindOf(res)));
  }
  if(res.status===503&&(request.headers.get('accept')||'').includes('text/html')){
   ctx.waitUntil(count('away'));
   return awayPage({...await res.json(),id,at});
  }
  return shown(res);
 };

 // A visitor's "ask for a call back" from a site's form. It goes to the phone over its socket (or waits in the Durable Object, at most twenty, until the phone connects) and is stored nowhere else.
 // Its pages stand in for the owner's site: plain, and they lead back to it by name.
 const callback=async(id,back)=>{
  // A form still open in a browser when the site moved: 307 sends it on as it was filled in.
  const removed=await gone(id)||await onward(id,'/callback',307);if(removed)return removed;
  // In the site's colours and under its title when its app said them (DirectoryLink.card), else the directory's name for it.
  // In the site's language: its card says it (asked once per request; the error pages too).
  const card0=await cardOf(id),w=siteWords(card0);
  const page=async(title,body,status=200)=>{const card=status===200?card0:null,{name:known_}=await known(id),name=card?.title?esc(card.title):known_,to=name?w('back.to',{name}):w('back.site');return doc(title,(card?.title?'<p class="tag">'+name+'</p>':'')+body+'<p class="links"><a href="'+back+'">'+to+'</a></p>',{w,status,back,backName:name,plain:true,css:cardLook(card)})};
  const no=(text,status)=>page(w('no.title'),'<h1>'+w('no.title')+'</h1><p>'+text+'</p>',status);
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'callback:'+(request.headers.get('cf-connecting-ip')||'')})).success)return no(w('no.tooMany'),429);
  let r;try{if(!(request.headers.get('content-type')||'').includes('application/x-www-form-urlencoded'))throw Error();const body=await request.text();if(body.length>8192)throw Error();r=Object.fromEntries(new URLSearchParams(body))}catch{return no(w('no.unreadable'),400)}
  // `waiting`: the phone is away, so the request waits here; the page says so instead of "on its way".
  const thanks=async(sent='',waiting=false)=>{const card=card0,title=card?.title?esc(card.title):(await known(id)).title;return page(w('thanks.title'),'<h1>'+w('thanks.title')+'</h1>'+(waiting?'<p>'+(title?w('thanks.awayNamed',{name:title}):w('thanks.away'))+'</p>':'<p>'+w('thanks.onItsWay',{who:title||w('the.owner')})+'</p>')+sent+'<p><small>'+w(waiting?'thanks.keptThere':'thanks.waits')+'</small></p>')};
  // A field no person sees: whoever filled it is a script. It is told all is well.
  if(typeof r.website==='string'&&r.website!=='')return thanks();
  // Control characters go; only the message keeps its line breaks.
  const one=t=>String(t||'').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,' ').replace(/ +/g,' ').trim();
  const name=one(r.name),contact=one(r.contact),said=String(r.message||'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,' ').trim();
  // A reservation or booking form also asks for a day, a time and how many: they go into the message, so the record stays name, contact, message, kind.
  const date=/^\d{4}-\d{2}-\d{2}$/.test(r.date||'')?r.date:'',time=/^\d{2}:\d{2}$/.test(r.time||'')?r.time:'',guests=/^\d{1,2}$/.test(r.guests||'')&&+r.guests>0?String(+r.guests):'';
  // "It is urgent" on a visit form comes first, so it is the first word the owner reads.
  const asked=[r.urgent==='yes'&&'Urgent',date&&'Day: '+date,time&&'Time: '+time,guests&&'People: '+guests].filter(Boolean).join(' · ');
  const message=[asked,said].filter(Boolean).join('\n');
  if(!name||!contact||!message)return no(w('no.fill'),400);
  if([...name].length>40||[...contact].length>80||[...message].length>500)return no(w('no.long'),400);
  // A site this relay has seen: a request to a phone that is away, or a site its owner took offline for a while, waits for it (as guestbook notes do).
  if(!await env.DB.prepare('SELECT 1 FROM first_seen WHERE id=?').bind(id).first())return no(w('no.notHere'),503);
  // At most thirty requests a day to one site, a row in D1 like the guestbook cap.
  const day=new Date().toISOString().slice(0,10),who='callback:'+id,used=await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind(who,day).first();
  if(used&&used.n>=30)return no(w('no.thirty'),429);
  const sent=await env.PHONE.get(env.PHONE.idFromName(id)).fetch(new Request('https://phone-link/callback',{method:'POST',body:JSON.stringify({name,contact,message,kind:ENQUIRIES.includes(r.kind)?r.kind:undefined,at:now})}));
  if(sent.status!==200)return no(w('no.failed'),503);
  const waiting=!!(await sent.json().catch(()=>({}))).waiting;
  await env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(who,day).run();
  // The day in words here ("Saturday 19 June 2027"); the phone gets it as written and says it in its own language.
  // The visitor reads what they sent in the site's language; the message itself keeps the markers the phone reads ("Day: …").
  // The request's name and date question are the owner's words from the card, for the kind the card names; never taken from the post.
  const mine=!!card0?.ask&&r.kind===card0.ask;
  const shownAsked=[r.urgent==='yes'&&w('sent.urgent'),date&&(mine&&card0.ask_date?card0.ask_date+': '+dayInWords(date,w):w('sent.day',{day:dayInWords(date,w)})),time&&w('sent.time',{time}),guests&&w('sent.people',{n:+guests})].filter(Boolean).join(' · ');
  return thanks('<div class="card"><h2>'+w('sent.title')+'</h2><p>'+(ENQUIRIES.includes(r.kind)?'<b>'+esc(mine?askWords(card0,w):kindWords(r.kind,w))+'</b><br>':'')+esc(name)+' · '+esc(contact)+'</p><p>'+esc([shownAsked,said].filter(Boolean).join('\n')).replace(/\n/g,'<br>')+'</p></div>',waiting);
 };

 // The pages of the directory "near you" are made here from D1, never by a phone. Nothing is asked of any site's phone; a listing shows its title, line and a link.
 const instead=()=>HOME===PARTY?' '+W('ex.near',{link:SITE+'examples'}):'';
 const near=async()=>{
  const fresh=now-30*86400,PAGE=50;
  // A site its owner took off the internet is left out until it is back (`offline` is kept by its phone link).
  const live='FROM listings l WHERE l.seen>=? AND NOT EXISTS (SELECT 1 FROM blocked b WHERE b.id=l.id) AND NOT EXISTS (SELECT 1 FROM offline o WHERE o.id=l.id)';
  // Asked again on every visit (no-cache): a browser that kept a copy for minutes showed a listing whose owner had just taken the site down.
  const html=(title,body)=>{const r=note(title,body,200,'',W);r.headers.set('cache-control','no-cache');return r};
  const parts=u.pathname.split('/').filter(Boolean);
  const form='<form class="card" method="get" action="/near"><label for="country">'+W('near.country')+'</label><input type="text" id="country" name="country" maxlength="2" size="3" required pattern="[A-Za-z]{2}" autocomplete="country"><label for="town">'+W('near.town')+'</label><input type="text" id="town" name="town" maxlength="40" required autocomplete="address-level2"><button>'+W('near.find')+'</button></form>';
  if(parts.length===1){
   const country=(u.searchParams.get('country')||'').toUpperCase(),town=u.searchParams.get('town')||'';
   // A list of towns ("Leeds, Bradford", as an owner's listing link has it) looks up the first.
   const one=townsOf(town)[0]||'';
   if(/^[A-Z]{2}$/.test(country)&&townKey(one))return new Response(null,{status:303,headers:{location:'/near/'+country+'/'+encodeURIComponent(townKey(one)),'cache-control':'no-store'}});
   // A listing counts under each of its towns: its own and those in listing_towns.
   const top=(await env.DB.prepare('SELECT country,k,MIN(town) AS town,count(*) AS n FROM (SELECT l.country AS country,l.town_key AS k,l.town AS town '+live+' UNION ALL SELECT l.country,t.town_key,t.town FROM listing_towns t JOIN listings l ON l.id=t.id WHERE l.seen>=? AND NOT EXISTS (SELECT 1 FROM blocked b WHERE b.id=l.id) AND NOT EXISTS (SELECT 1 FROM offline o WHERE o.id=l.id)) GROUP BY country,k ORDER BY n DESC,k LIMIT 30').bind(fresh,fresh).all()).results;
   return html(W('near.title')+' · PocketWeb','<p class="tag">'+W('near.tag')+'</p><h1>'+W('near.title')+'</h1><p>'+W('near.lead')+'</p>'+form+(top.length?'<h2>'+W('near.towns')+'</h2><ul class="chips">'+top.map(t=>'<li><a href="/near/'+esc(t.country)+'/'+esc(encodeURIComponent(t.k))+'">'+esc(t.town)+', '+esc(t.country)+' ('+W.num(t.n)+')</a></li>').join('')+'</ul>':'<p>'+W('near.none')+instead()+'</p>')+'<p><small>'+W('near.owners')+' <a href="'+SITE+'terms#relay">'+W('kept.link')+'</a></small></p>');
  }
  let typed='';try{typed=decodeURIComponent(parts[2]||'')}catch{}
  const country=(parts[1]||'').toUpperCase(),key=townKey(typed),cat=u.searchParams.get('c')||'';
  if(parts.length!==3||!/^[A-Z]{2}$/.test(country)||!key||key.length>80)return note(W('nf.title'),'<h1>'+W('nf.title')+'</h1><p>'+W('nf.text')+'</p><p class="links"><a href="/near">'+W('near.lookTown')+'</a></p>',404,'',W);
  if(typed!==key||parts[1]!==country)return new Response(null,{status:301,headers:{location:'/near/'+country+'/'+encodeURIComponent(key)+u.search,'cache-control':'public, max-age=3600'}});
  const wanted=CATEGORIES.includes(cat)?cat:'',page=Math.max(1,Math.min(1000,Number.parseInt(u.searchParams.get('page')||'1',10)||1));
  const where=' AND l.country=? AND (l.town_key=? OR EXISTS (SELECT 1 FROM listing_towns t WHERE t.id=l.id AND t.town_key=?))',args=[fresh,country,key,key];
  const counts=(await env.DB.prepare('SELECT l.category AS category,count(*) AS n '+live+where+' GROUP BY l.category ORDER BY l.category').bind(...args).all()).results;
  const total=counts.reduce((a,r)=>a+r.n,0);
  const rows=(await env.DB.prepare('SELECT l.id AS id,l.category AS category,l.town AS town,l.line AS line,l.title AS title,(SELECT n.name FROM names n WHERE n.id=l.id) AS name '+live+where+(wanted?' AND l.category=?':'')+' ORDER BY l.category,l.title,l.id LIMIT ? OFFSET ?').bind(...args,...(wanted?[wanted]:[]),PAGE,(page-1)*PAGE).all()).results;
  // The town as its listings write it: a listing's own town, else one of its others.
  const town=rows.find(r=>townKey(r.town)===key)?.town||(await env.DB.prepare('SELECT town FROM listing_towns WHERE town_key=? LIMIT 1').bind(key).first())?.town||key.replace(/-/g,' ');
  const link=(p,text)=>'<a href="/near/'+country+'/'+esc(encodeURIComponent(key))+'?'+(wanted?'c='+encodeURIComponent(wanted)+'&amp;':'')+'page='+p+'">'+text+'</a>';
  const shown=wanted?(counts.find(r=>r.category===wanted)?.n||0):total;
  // A category is kept by its English value (the listing's); its label is in the reader's language.
  const catName=c=>W('cat.'+CATEGORIES.indexOf(c));
  let body='<p class="tag">'+W('near.title')+'</p><h1>'+esc(town)+', '+esc(country)+'</h1><p class="links"><a href="/near">'+W('near.another')+'</a></p>';
  if(!total)body+='<p>'+W('near.noneHere')+instead()+'</p>';
  else{
   body+='<ul class="chips">'+counts.map(r=>'<li>'+(r.category===wanted?'<b aria-current="true">':'<a href="?c='+encodeURIComponent(r.category)+'">')+esc(catName(r.category))+' ('+W.num(r.n)+')'+(r.category===wanted?'</b>':'</a>')+'</li>').join('')+(wanted?'<li><a href="?">'+W('near.all')+'</a></li>':'')+'</ul>';
   let last='';
   for(const r of rows){
    if(r.category!==last){body+=(last?'</div>':'')+'<h2>'+esc(catName(r.category))+'</h2><div class="card">';last=r.category}
    const href=r.name?'https://'+r.name+'.'+HOME+'/':'https://'+HOME+'/s/'+r.id+'/';
    // A number the owner wrote into their line can be called from here; the listing holds no phone field of its own.
    body+='<div class="entry"><a class="t" href="'+esc(href)+'">'+esc(r.title)+'<span class="addr">'+(r.name?esc(r.name+'.'+HOME):W('near.open'))+' →</span></a><p>'+callable(r.line)+'</p><small><a href="/report?site='+r.id+'">'+W('report.link')+'</a></small></div>';
   }
   body+='</div>';
   if(page>1||shown>page*PAGE)body+='<p class="links">'+(page>1?link(page-1,W('near.previous')):'')+(shown>page*PAGE?link(page+1,W('near.more')):'')+'</p>';
  }
  return html(esc(town)+' · '+W('near.title'),body+'<p><small>'+W('near.unchecked')+'</small></p>');
 };
 // HOST_FROM is only set by the local test, which cannot dial a subdomain.
 const host=((env.HOST_FROM&&request.headers.get(env.HOST_FROM))||u.hostname).toLowerCase();
 // The crawl rules come from here, never from the phone.
 if(request.method==='GET'&&(u.pathname==='/robots.txt'||/^\/s\/[0-9a-f]{64}\/robots\.txt$/.test(u.pathname)))return new Response(ROBOTS,{headers:{'content-type':'text/plain; charset=utf-8','cache-control':'public, max-age=86400'}});
 // What this relay is, and what site an address stands for: at the relay's own address (?site=<id>), at a short name and at a site's own domain.
 const known_=request.method==='GET'&&u.pathname==='/.well-known/pocketweb';
 // For the web server in front that makes certificates (docker/Caddyfile).
 if(request.method==='GET'&&u.pathname==='/v1/host-ok'){const ok=await hostKnown(env,String(u.searchParams.get('domain')||'').toLowerCase());return reply({ok},ok?200:404)}
 const named=NAMES&&host.endsWith('.'+HOME)&&host!=='www.'+HOME,ownSite=named||host===HOME||!env.DB?'':await siteAt(env,host);
 if(named||ownSite){
  const name=host.slice(0,-HOME.length-1);
  const row=ownSite?{id:ownSite}:nameOk(name)?await env.DB.prepare('SELECT id FROM names WHERE name=?').bind(name).first():null;
  // A name the operator holds back has no site behind it.
  if(!row||!isHex(row.id,64))return note(W('noSiteHere.title'),'<h1>'+W('noSiteHere.title')+'</h1><p>'+W('noSiteHere.text')+'</p><p class="links"><a href="'+SITE+'">'+W('nf.home')+'</a><a href="'+SITE+'near">'+W('wl.near')+'</a>'+PITCH('',W)+'</p>',404,'',W);
  if(known_)return reply(await wellKnown(env,now,row.id));
  if(request.method==='POST'&&u.pathname==='/knock'&&env.PHONE){
   const removed=await gone(row.id)||await onward(row.id,'/',303);if(removed)return removed;
   await env.PHONE.get(env.PHONE.idFromName(row.id)).fetch(new Request('https://phone-link/knock'));
   return new Response(null,{status:303,headers:{location:'/','cache-control':'no-store'}});
  }
  if(request.method==='POST'&&u.pathname==='/callback'&&env.PHONE)return callback(row.id,'/');
  if(request.method==='GET'&&u.pathname==='/sign')return signPage(row.id,'/');
  if(request.method==='GET')return visit(row.id,u.pathname,'');
  return reply({error:'not found'},404);
 }
 if(known_)return reply(await wellKnown(env,now,u.searchParams.get('site')||''));
 // The front page, the waiting list and the legal notice of pocketweb.party are that service's own. Another relay says what it is and who runs it.
 if(HOME!==PARTY&&request.method==='GET'&&u.pathname==='/')return hostPage(W);
 if(HOME!==PARTY&&u.pathname.startsWith('/waitlist'))return reply({error:'not found'},404);
 if(HOME!==PARTY&&request.method==='GET'&&u.pathname==='/terms')return RULES?Response.redirect(RULES,302):note(W('terms.title'),W('host.terms')({host:esc(HOME),operator:esc(OPERATOR),contact:contactLink(),day:DAY_LIMIT,edge:W('terms.edge')}),200,'',W);
 if(request.method==='GET'&&u.pathname==='/'){
  // A site sent this visitor: the page names it first, unless it was removed.
  const from=isHex(u.searchParams.get('from'),64)?u.searchParams.get('from'):null;
  return landing(from,from&&env.DB&&!await blocked(from)?await known(from):null,W);
 }
 // The waiting list: an email, a mobile number and the kind of phone, kept in D1 until the person leaves or is invited.
 if(u.pathname==='/waitlist'||u.pathname==='/waitlist/leave'){
  if(request.method==='GET')return u.pathname==='/waitlist'?Response.redirect(SITE+'#list',302):leave(W);
  if(request.method!=='POST')return reply({error:'not found'},404);
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'wait:'+(request.headers.get('cf-connecting-ip')||'')})).success)return listed(W('wl.tooMany'),'<p>'+W('wl.minute')+'</p>',W);
  let f;try{const body=await request.text();if(body.length>2048)throw Error();f=new URLSearchParams(body)}catch{return reply({error:'invalid input'},400)}
  const email=(f.get('email')||'').trim().toLowerCase();
  if(email.length>120||!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(email))return listed(W('wl.badEmail'),'<p>'+W('wl.again')+'</p>',W);
  if(u.pathname==='/waitlist/leave'){
   await env.DB.prepare('DELETE FROM waitlist WHERE email=?').bind(email).run();
   return listed(W('wl.off'),'<p>'+W('wl.deleted')+'</p><p><a href="/">'+W('wl.back')+'</a></p>',W);
  }
  const done=()=>listed(W('wl.on'),'<p>'+W('wl.write')+'</p><p><a href="/">'+W('wl.back')+'</a> · <a href="/near">'+W('wl.near')+'</a></p>',W);
  // A filled trap field is a bot: it gets the same page and nothing is kept.
  if(f.get('website'))return done();
  const digits=(f.get('phone')||'').replace(/[\s().\/-]/g,'');
  // The number is optional (kept as '' without one): the email is enough to tell someone the app is ready.
  if(digits&&!/^\+?[0-9]{6,15}$/.test(digits))return listed(W('wl.badNumber'),'<p>'+W('wl.digits')+' '+W('wl.again')+'</p>',W);
  const from=isHex(f.get('from'),64)?f.get('from'):null;
  await env.DB.prepare('INSERT INTO waitlist (email,phone,device,brought_by,created) VALUES (?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET phone=excluded.phone,device=excluded.device').bind(email,digits,f.get('device')==='iphone'?'iphone':'android',from,Math.floor(Date.now()/1000)).run();
  return done();
 }
 // The example sites are that service's own too: another relay only holds the sites of its people.
 if(HOME===PARTY&&(request.method==='GET'||request.method==='HEAD')&&/^\/examples(\/|$)/.test(u.pathname)){const shown=examples(u.pathname,W);if(shown)return request.method==='HEAD'?new Response(null,shown):shown}
 if(request.method==='GET'&&(u.pathname==='/near'||u.pathname.startsWith('/near/')))return near();
 // The rules in the reader's language; the German version is the binding one (both say so).
 if(request.method==='GET'&&u.pathname==='/terms')return note(W('terms.title'),W('terms.body')({day:DAY_LIMIT,video:VIDEO_LIMIT,bonusDay:BONUS_DAY,bonusMaxDay:BONUS_MAX_DAY,bonusVideo:BONUS_VIDEO,bonusMaxVideo:BONUS_MAX_VIDEO,edge:W('terms.edge')}),200,'',W);
 // The site's own address, for the links back to it.
 const homeOf=async site=>{const own=env.DB&&await domainOf(env,site);if(own)return {name:own,href:'https://'+own+'/'};const held=env.DB&&await env.DB.prepare('SELECT name FROM names WHERE id=?').bind(site).first();return held?{name:held.name+'.'+HOME,href:'https://'+held.name+'.'+HOME+'/'}:{name:'',href:SITE+'s/'+site+'/'}};
 // What "Follow this site" in the bar opens. Most visitors have no app, so what they can do comes first, in plain words.
 // The app asks before it follows (any page could open the link), and this page says so.
 if(request.method==='GET'&&u.pathname==='/follow'){
  const site=u.searchParams.get('site')||'';
  if(!isHex(site,64))return note(W('bar.follow'),'<h1>'+W('follow.h1')+'</h1><p>'+W('follow.which')+'</p>',400,'',W);
  const m=await movedOf(env,site),removed=await gone(site)||(m?new Response(null,{status:302,headers:{location:'https://'+m.to+'/follow?site='+site,'cache-control':'no-store'}}):null);if(removed)return removed;
  const home=await homeOf(site);
  // This page is about the site and reached from it: in the site's language.
  const card=await cardOf(site),w=siteWords(card),named=home.name?'<b>'+esc(home.name)+'</b>':w('feed.thisSite');
  // It stands in for the site, so it wears the site's colours and fonts (as the away page does); PocketWeb's explanation stays.
  // Without the app first (bookmark it, read its news page), then the app, then how to get the app.
  const named_=card?.title?esc(card.title):home.name?esc(home.name):'';
  return doc(w('bar.followSite'),'<h1>'+w('bar.followSite')+'</h1><p>'+w('follow.means',{site:named})+'</p>'+withoutApp(card,home.href,home.name?esc(home.name):w('the.site'),'<p>'+w('follow.news',{feed:home.href+'feed.xml'})+'</p><p><small>'+w('follow.feed',{address:'<code>'+esc(home.href)+'feed.xml</code>'})+'</small></p>',w)+'<div class="card"><h2>'+w('with.title')+'</h2><p><a class="btn" href="'+app('follow',site)+'">'+w('follow.inApp')+'</a></p><p><small>'+w('follow.asks')+'</small></p></div><div class="card"><h2>'+w('follow.getTitle')+'</h2><p>'+w('follow.getText')+'</p><p><a class="btn soft" href="'+SITE+'?from='+site+'#get">'+w('follow.get')+'</a></p></div><p class="links"><a href="'+home.href+'">'+(named_?w('back.to',{name:named_}):w('back.site'))+'</a></p>',{w,back:home.href,backName:named_,plain:true,css:cardLook(card)});
 }
 if(request.method==='GET'&&u.pathname==='/report'){
  const site=u.searchParams.get('site')||'';
  if(!isHex(site,64))return note(W('report.short'),'<h1>'+W('report.link')+'</h1><p>'+W('report.which')+'</p>',400,'',W);
  return note(W('report.link'),'<h1>'+W('report.link')+'</h1><p>'+W('report.lead',{rules:SITE+'terms#rules'})+'</p><form class="card" method="post" action="/v1/report"><input type="hidden" name="site" value="'+site+'"><label for="reason">'+W('report.what')+'</label><select id="reason" name="reason">'+REASONS.map(k=>'<option value="'+k+'">'+W('reason.'+k)+'</option>').join('')+'</select><label for="note">'+W('report.note')+'</label><textarea id="note" name="note" rows="4" cols="40" maxlength="500"></textarea><button>'+W('report.send')+'</button><p class="fine">'+W('report.kept')+' <a href="'+SITE+'terms#relay">'+W('kept.link')+'</a></p></form>',200,(await homeOf(site)).href,W);
 }
 if(request.method==='POST'&&u.pathname==='/v1/report'){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'report:'+(request.headers.get('cf-connecting-ip')||'')})).success)return reply({error:'too many requests; try again in a minute'},429);
  const json=(request.headers.get('content-type')||'').includes('json');
  let r;try{const body=await request.text();if(body.length>2048)throw Error();r=json?JSON.parse(body):Object.fromEntries(new URLSearchParams(body))}catch{return reply({error:'invalid input'},400)}
  const text=typeof r?.note==='string'?r.note:'';
  if(!r||!isHex(r.site,64)||!REASONS.includes(r.reason)||text.length>500)return reply({error:'invalid report'},400);
  await env.DB.prepare('INSERT INTO reports (site,reason,note,created,reporter) VALUES (?,?,?,?,?)').bind(r.site,r.reason,text,now,await asker('report')).run();
  return json?reply({ok:true},201):note(W('thanks.title'),'<p class="tag">'+W('report.sent')+'</p><h1>'+W('thanks.title')+'</h1><p>'+W('report.read')+'</p><p class="links"><a href="'+SITE+'">PocketWeb</a><a href="'+SITE+'terms#rules">'+W('report.rules')+'</a></p>',201,'',W);
 }
 if(request.method==='GET'&&u.pathname==='/health')return reply({ok:true,service:'discovery-only',stores_website_content:false});
 // Fail closed: this service will never become a website upload API.
 if(/^\/v1\/(?:upload|content|pages|media|files|publish)(?:\/|$)/.test(u.pathname))
   return reply({error:'website content uploads are forbidden; pages stay on the phone'},405);
 if(request.method==='POST'&&u.pathname==='/v1/register'){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||''})).success)return reply({error:'too many registrations; try again in a minute'},429);
  let record;try{const body=await request.text();if(body.length>2048)throw Error();record=JSON.parse(body);if(!isMetadataOnly(record))return reply({error:'signed metadata fields only; no website content accepted'},400)}catch{return reply({error:'invalid input'},400)}
  const id=await verify(record,now);if(!id)return reply({error:'invalid signature, origin or validity'},422);
  if(await blocked(id))return reply({error:'this site was removed'},403);
  const updated=await env.DB.prepare('INSERT INTO nodes (id,public_key,sequence,issued,expires,direct,onion) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET sequence=excluded.sequence,issued=excluded.issued,expires=excluded.expires,direct=excluded.direct,onion=excluded.onion WHERE excluded.sequence>nodes.sequence')
   .bind(id,record.public_key,record.sequence,record.issued,record.expires,record.direct,record.onion).run();
  // The first time this site was seen, set once and kept when its row expires (the nightly cleanup leaves this table alone).
  await env.DB.prepare('INSERT OR IGNORE INTO first_seen (id,first) VALUES (?,?)').bind(id,now).run();
  return updated.meta?.changes?reply({id,expires:record.expires},201):reply({error:'stale sequence'},409);
 }
 // A site moves to another relay (an empty `to`: it came back), or brings a domain of its own. Both are signed by the site.
 if(request.method==='POST'&&(u.pathname==='/v1/move'||u.pathname==='/v1/domain')){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'host:'+(request.headers.get('cf-connecting-ip')||'')})).success)return reply({error:'too many requests; try again in a minute'},429);
  let c;try{const body=await request.text();if(body.length>1024)throw Error();c=JSON.parse(body)}catch{return reply({error:'invalid input'},400)}
  return reply(...await (u.pathname==='/v1/move'?move:claimDomain)(env,c,now));
 }
 if(!NAMES&&request.method==='POST'&&u.pathname==='/v1/name')return reply({error:'this host has no short names'},404);
 if(request.method==='POST'&&u.pathname==='/v1/name'){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||''})).success)return reply({error:'too many requests; try again in a minute'},429);
  let claim;try{const body=await request.text();if(body.length>1024)throw Error();claim=JSON.parse(body)}catch{return reply({error:'invalid input'},400)}
  const id=await verifyName(claim,now);if(!id)return reply({error:'invalid signature or name'},422);
  const held=claim.name?await env.DB.prepare('SELECT id FROM names WHERE name=?').bind(claim.name).first():null;
  if(held&&held.id!==id)return reply({error:'this name is taken'},409);
  // A protected name is only handed out by the operator; the site it was given to may keep signing for it.
  if(claim.name&&!held&&isProtected(claim.name))return reply({error:'this name is not available'},422);
  if(claim.name){
   if(await blocked(id))return reply({error:'this site was removed'},403);
   if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(id).first())return reply({error:'publish the site first'},403);
  }
  if(!held){
   // One name per site: the old one is given back in the same step.
   const steps=[env.DB.prepare('DELETE FROM names WHERE id=?').bind(id)];
   if(claim.name){
    // At most three new names a day from one address. The rate limit binding only counts seconds, so this is a row in D1.
    const day=new Date().toISOString().slice(0,10),who=await asker('claim'),used=await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind(who,day).first();
    if(used&&used.n>=3)return reply({error:'too many names claimed today; try again tomorrow'},429);
    steps.push(env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(who,day));
   }
   if(claim.name)steps.push(env.DB.prepare('INSERT INTO names (name,id,claimed) VALUES (?,?,?)').bind(claim.name,id,now));
   try{await env.DB.batch(steps)}catch{return reply({error:'this name is taken'},409)}
  }
  return reply({id,name:claim.name,url:claim.name?'https://'+claim.name+'.'+HOME+'/':''});
 }
 // The name a site holds now. The phone asks at start, so a name moved by the operator
 // or brought along with a restored key shows up without publishing again.
 if(request.method==='GET'&&u.pathname==='/v1/name'){
  const id=u.searchParams.get('id')||'';if(!isHex(id,64))return reply({error:'invalid id'},400);
  const row=await env.DB.prepare('SELECT name FROM names WHERE id=?').bind(id).first(),moved=await movedOf(env,id);
  return reply({id,name:row?row.name:null,...(moved?{moved}:{})});
 }
 // Followers ask whether sites changed before they read a feed: the site's version comes from its phone object and costs that
 // site no request of its day. At most a hundred sites, the most one phone follows.
 if(request.method==='GET'&&u.pathname==='/v1/versions'&&env.PHONE){
  const ids=[...new Set((u.searchParams.get('ids')||'').split(',').filter(x=>isHex(x,64)))].slice(0,100);
  const versions={};
  await Promise.all(ids.map(async id=>{try{versions[id]=(await (await env.PHONE.get(env.PHONE.idFromName(id)).fetch(new Request('https://phone-link/here'))).json()).v||0}catch{}}));
  // A site that moved: the note its owner signed, which the follower's phone checks itself.
  const moved={};await Promise.all(ids.map(async id=>{const m=await movedOf(env,id);if(m)moved[id]=m}));
  return reply({versions,...(Object.keys(moved).length?{moved}:{})});
 }
 if(request.method==='GET'&&u.pathname.startsWith('/v1/name/')){
  const name=u.pathname.slice('/v1/name/'.length);
  // A name of the right shape that nobody may claim (reserved or protected) says so, so the app can say why.
  if(!nameOk(name))return RESERVED.has(name)?reply({name,free:false,id:null,kept:true}):reply({error:'invalid name'},400);
  const row=await env.DB.prepare('SELECT id FROM names WHERE name=?').bind(name).first(),moved=row&&await movedOf(env,row.id);
  // A free name the asker could not claim today (three new names a day from one address) says so now, not after publishing.
  const free=!row&&!isProtected(name),used=free?await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind(await asker('claim'),new Date().toISOString().slice(0,10)).first():null;
  return reply({name,free,id:row?row.id:null,...(moved?{moved}:{}),...(!row&&isProtected(name)?{kept:true}:{}),...(used&&used.n>=3?{limited:true}:{})});
 }
 if(request.method==='GET'&&u.pathname.startsWith('/v1/nodes/')){
  const id=u.pathname.slice('/v1/nodes/'.length);if(!isHex(id,64))return reply({error:'invalid id'},400);
  const r=await env.DB.prepare('SELECT * FROM nodes WHERE id=? AND expires>?').bind(id,now).first();
  return r?reply(r):reply({error:'not found'},404);
 }
 if(request.method==='GET'&&u.pathname==='/v1/nodes'){
  const limit=Math.min(50,Math.max(1,Number.parseInt(u.searchParams.get('limit')||'20',10)||20));
  const before=Number.parseInt(u.searchParams.get('before')||String(now+1),10);
  if(!Number.isSafeInteger(before)||before<0)return reply({error:'invalid cursor'},400);
  const rows=await env.DB.prepare('SELECT * FROM nodes WHERE expires>? AND issued<? ORDER BY issued DESC LIMIT ?').bind(now,before,limit).all();
  return reply({nodes:rows.results,next_before:rows.results.length===limit?rows.results.at(-1).issued:null});
 }
 const knock=u.pathname.match(/^\/s\/([0-9a-f]{64})\/knock$/);
 if(request.method==='POST'&&knock&&env.PHONE){
  const removed=await gone(knock[1])||await onward(knock[1],'/',303);if(removed)return removed;
  await env.PHONE.get(env.PHONE.idFromName(knock[1])).fetch(new Request('https://phone-link/knock'));
  return new Response(null,{status:303,headers:{location:'/s/'+knock[1]+'/','cache-control':'no-store'}});
 }
 const call=u.pathname.match(/^\/s\/([0-9a-f]{64})\/callback$/);
 if(request.method==='POST'&&call&&env.PHONE)return callback(call[1],'/s/'+call[1]+'/');
 const sign=u.pathname.match(/^\/s\/([0-9a-f]{64})\/sign$/);
 if(request.method==='GET'&&sign)return signPage(sign[1],'/s/'+sign[1]+'/');
 if(request.method==='POST'&&u.pathname==='/v1/guest'&&env.PHONE){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'guest:'+(request.headers.get('cf-connecting-ip')||'')})).success)return reply({error:'too many requests; try again in a minute'},429);
  let c;try{const body=await request.text();if(body.length>4096)throw Error();c=JSON.parse(body)}catch{return reply({error:'invalid input'},400)}
  const from=await verifyGuest(c,now);if(!from)return reply({error:'invalid signature or note'},422);
  if(from===c.site)return reply({error:'you cannot sign your own guestbook'},422);
  {const moved=await movedOf(env,c.site);if(moved)return reply({error:'that site moved to another host',moved},410)}
  // A site this relay has seen: a note to a phone that is away waits for it there.
  if(!await env.DB.prepare('SELECT 1 FROM first_seen WHERE id=?').bind(c.site).first())return reply({error:'that site is not here'},404);
  if(await blocked(from))return reply({error:'this site was removed'},403);
  if(await blocked(c.site))return reply({error:'that site was removed'},403);
  if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(from).first())return reply({error:'publish your site first'},403);
  // At most twenty notes a day from one site, a row in D1 like the name claims.
  const day=new Date().toISOString().slice(0,10),who='guest:'+from,used=await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind(who,day).first();
  if(used&&used.n>=20)return reply({error:'too many notes today; try again tomorrow'},429);
  // The backlink is worked out here, never taken from the request.
  const held=await env.DB.prepare('SELECT name FROM names WHERE id=?').bind(from).first();
  const link=held?'https://'+held.name+'.'+HOME+'/':'https://'+HOME+'/s/'+from+'/';
  // Whether the writer's own site takes notes, as its phone last said: the owner is offered "Write back" only if it does.
  const gb=(await (await env.PHONE.get(env.PHONE.idFromName(from)).fetch(new Request('https://phone-link/here'))).json()).gb!==false;
  const sent=await env.PHONE.get(env.PHONE.idFromName(c.site)).fetch(new Request('https://phone-link/guest',{method:'POST',body:JSON.stringify({type:'guest',name:c.name,text:c.text,at:now,from,link,gb,public_key:c.public_key,issued:c.issued,signature:c.signature})}));
  if(sent.status===409)return reply({error:'that site’s guestbook is turned off'},409);
  if(sent.status!==200)return reply({error:'the note could not be sent; try again later'},503);
  await env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(who,day).run();
  // `waiting`: that phone is away, and the note reaches it when it is back.
  return reply({ok:true,waiting:!!(await sent.json().catch(()=>({}))).waiting});
 }

 if(request.method==='POST'&&u.pathname==='/v1/listing'){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'listing:'+(request.headers.get('cf-connecting-ip')||'')})).success)return reply({error:'too many requests; try again in a minute'},429);
  let c;try{const body=await request.text();if(body.length>2048)throw Error();c=JSON.parse(body)}catch{return reply({error:'invalid input'},400)}
  const id=await verifyListing(c,now);if(!id)return reply({error:'invalid signature or listing'},422);
  if(await blocked(id))return reply({error:'this site was removed'},403);
  if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(id).first())return reply({error:'publish the site first'},403);
  // At most five changes a day per site, a row in D1 like the guestbook cap.
  const day=new Date().toISOString().slice(0,10),who='listing:'+id,used=await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind(who,day).first();
  if(used&&used.n>=5)return reply({error:'too many changes today; try again tomorrow'},429);
  // The first town is the listing's own; the others (each once) are rows of listing_towns, replaced with the listing.
  const [first,...more]=c.category===''?[]:townsOf(c.town),keys=first?[townKey(first)]:[],extra=more.filter(t=>!keys.includes(townKey(t))&&keys.push(townKey(t)));
  await env.DB.batch([
   c.category===''?env.DB.prepare('DELETE FROM listings WHERE id=?').bind(id):env.DB.prepare('INSERT OR REPLACE INTO listings (id,category,country,town,town_key,line,title,updated,seen) VALUES (?,?,?,?,?,?,?,?,?)').bind(id,c.category,c.country,first,keys[0],c.line,c.title,now,now),
   env.DB.prepare('DELETE FROM listing_towns WHERE id=?').bind(id),
   ...extra.map(t=>env.DB.prepare('INSERT OR IGNORE INTO listing_towns (id,town,town_key) VALUES (?,?,?)').bind(id,t,townKey(t))),
   env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(who,day)]);
  return reply({ok:true,listed:c.category!=='',town_key:c.category===''?null:keys[0],...(c.category===''?{}:{town_keys:keys})});
 }
 if(request.method==='POST'&&u.pathname==='/v1/knock'&&env.PHONE){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'knock:'+(request.headers.get('cf-connecting-ip')||'')})).success)return reply({error:'too many requests; try again in a minute'},429);
  let c;try{const body=await request.text();if(body.length>2048)throw Error();c=JSON.parse(body)}catch{return reply({error:'invalid input'},400)}
  const from=await verifyKnock(c,now);if(!from)return reply({error:'invalid signature or knock'},422);
  if(from===c.site)return reply({error:'you cannot knock on your own site'},422);
  {const moved=await movedOf(env,c.site);if(moved)return reply({error:'that site moved to another host',moved},410)}
  // `kind` is not part of the signed words. "follow": the knocking site follows this one now and chose to be named; "unfollow": it
  // stopped (its name goes from the list quietly); "friend": it put this site in the Friends block on its own; "like": a heart on
  // one post of this site, `post` its address there. Anything else is a knock.
  const kind=KNOCK_KINDS.includes(c.kind)?c.kind:'';
  const post=kind==='like'&&typeof c.post==='string'&&/^\/pages\/post-\d{1,12}x{0,5}\.html$/.test(c.post)?c.post:'';
  if(kind==='like'&&!post)return reply({error:'invalid post'},400);
  if(await blocked(from))return reply({error:'this site was removed'},403);
  if(await blocked(c.site))return reply({error:'that site was removed'},403);
  if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(from).first())return reply({error:'publish your site first'},403);
  if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(c.site).first())return reply({error:'that site is not here'},404);
  // One signed knock a day from one site to another, a row in D1 like the guestbook cap; each other kind is counted apart and said
  // once a day (a heart once a day per post), all of them within the thirty a day below.
  const day=new Date().toISOString().slice(0,10),who=(kind||'knock')+':'+from+':'+c.site+(post?':'+post:'');
  if(await env.DB.prepare('SELECT 1 FROM claim_log WHERE who=? AND day=?').bind(who,day).first())return kind?reply({ok:true,again:true}):reply({error:'you already knocked on this site today; try again tomorrow'},429);
  // And at most thirty signed knocks a day from one site in all.
  const sent=await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind('knocks:'+from,day).first();
  if(sent&&sent.n>=30)return reply({error:'too many knocks today; try again tomorrow'},429);
  await env.DB.batch([who,'knocks:'+from].map(w=>env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(w,day)));
  // The link is worked out here, never taken from the request.
  const held=await env.DB.prepare('SELECT name FROM names WHERE id=?').bind(from).first();
  const link=held?'https://'+held.name+'.'+HOME+'/':'https://'+HOME+'/s/'+from+'/';
  await env.PHONE.get(env.PHONE.idFromName(c.site)).fetch(new Request('https://phone-link/knock',{method:'POST',body:JSON.stringify({name:c.name,link,from,...(kind?{kind}:{}),...(post?{post}:{})})}));
  return reply({ok:true});
 }
 if(request.method==='POST'&&u.pathname==='/v1/brought'&&env.PHONE){
  if(env.REGISTER_LIMIT&&!(await env.REGISTER_LIMIT.limit({key:'brought:'+(request.headers.get('cf-connecting-ip')||'')})).success)return reply({error:'too many requests; try again in a minute'},429);
  let c;try{const body=await request.text();if(body.length>1024)throw Error();c=JSON.parse(body)}catch{return reply({error:'invalid input'},400)}
  const from=await verifyBrought(c,now);if(!from)return reply({error:'invalid signature or record'},422);
  if(from===c.by)return reply({error:'you cannot bring yourself'},422);
  if(await blocked(from))return reply({error:'this site was removed'},403);
  if(await blocked(c.by))return reply({error:'that site was removed'},403);
  if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(from).first())return reply({error:'publish your site first'},403);
  if(!await env.DB.prepare('SELECT 1 FROM nodes WHERE id=?').bind(c.by).first())return reply({error:'that site is not here'},404);
  // Only a new site can say who showed it: first seen less than 14 days ago.
  const seen=await env.DB.prepare('SELECT first FROM first_seen WHERE id=?').bind(from).first();
  if(!seen||seen.first<now-14*86400)return reply({error:'only a site less than 14 days old can say who brought it'},403);
  if(await env.DB.prepare('SELECT 1 FROM brought WHERE site=?').bind(from).first())return reply({error:'this site already named who brought it'},409);
  // At most three credited sites a day from one address, a row in D1 like the name claims.
  const day=new Date().toISOString().slice(0,10),who=await asker('brought'),used=await env.DB.prepare('SELECT n FROM claim_log WHERE who=? AND day=?').bind(who,day).first();
  if(used&&used.n>=3)return reply({error:'too many sites credited from this address today; try again tomorrow'},429);
  const done=await env.DB.prepare('INSERT OR IGNORE INTO brought (site,bringer,created) VALUES (?,?,?)').bind(from,c.by,now).run();
  if(!done.meta?.changes)return reply({error:'this site already named who brought it'},409);
  await env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(who,day).run();
  await bonus(env,c.by);
  try{await bonus(env,from)}catch{}
  const held=await env.DB.prepare('SELECT name FROM names WHERE id=?').bind(c.by).first();
  return reply({ok:true,by:c.by,link:held?'https://'+held.name+'.'+HOME+'/':'https://'+HOME+'/s/'+c.by+'/'});
 }
 const relay=u.pathname.match(/^\/s\/([0-9a-f]{64})(\/.*)?$/);
 if(request.method==='GET'&&relay)return visit(relay[1],relay[2]&&relay[2]!=='/'?relay[2]:'/','/s/'+relay[1]);
 if(u.pathname==='/v1/attach'&&request.headers.get('Upgrade')==='websocket'){
  const id=u.searchParams.get('id')||'';
  if(!isHex(id,64))return reply({error:'invalid id'},400);
  if(!env.PHONE)return reply({error:'this phone is not connected'},503);
  // The signed record comes with the dial, so no socket is held without proof.
  let record=null;try{record=JSON.parse(request.headers.get('x-pocket-record')||'')}catch{}
  // Signed for this relay: its long address is in the record, so a record given to another relay opens no socket here.
  if(await verify(record,now)!==id||relayId(record.direct)!==id)return reply({error:'invalid signature, origin or validity'},403);
  if(await blocked(id))return reply({error:'this site was removed'},403);
  // The bonus is worked out when the phone connects (this catches a block or unblock since), never per visit.
  try{await bonus(env,id)}catch{}
  const headers=new Headers(request.headers);
  headers.set('x-pocket-node',id);
  return env.PHONE.get(env.PHONE.idFromName(id)).fetch(new Request(request,{headers}));
 }
 // An address of the relay's own that is nothing (a mistyped link, a long link cut short): a page for a person, JSON for the API.
 if(request.method==='GET'&&!u.pathname.startsWith('/v1/')&&(request.headers.get('accept')||'').includes('text/html'))return lost(W);
 return reply({error:'not found'},404)
},
async scheduled(event,env){
 configure(env);
 // Sites brought by a site that was removed since stop counting for their bringers.
 if(env.PHONE)for(const r of (await env.DB.prepare('SELECT DISTINCT b.bringer FROM brought b JOIN blocked k ON k.id=b.site').all()).results||[])try{await bonus(env,r.bringer)}catch{}
 await env.DB.prepare('DELETE FROM nodes WHERE expires<?').bind(Math.floor(Date.now()/1000)-86400).run();
 // Listings: the site's last sighting comes from `nodes` while its row is still there; a listing not seen for 90 days, or of a removed site, goes.
 await env.DB.prepare('UPDATE listings SET seen=MAX(seen,(SELECT issued FROM nodes WHERE nodes.id=listings.id)) WHERE EXISTS (SELECT 1 FROM nodes WHERE nodes.id=listings.id)').run();
 await env.DB.prepare('DELETE FROM listings WHERE seen<? OR id IN (SELECT id FROM blocked)').bind(Math.floor(Date.now()/1000)-90*86400).run();
 await env.DB.prepare('DELETE FROM listing_towns WHERE id NOT IN (SELECT id FROM listings)').run();
 // A site down for 90 days has lost its listing by now, and with it the reason to remember that it is down.
 await env.DB.prepare('DELETE FROM offline WHERE since<? AND id NOT IN (SELECT id FROM listings)').bind(Math.floor(Date.now()/1000)-90*86400).run();
 await env.DB.prepare('DELETE FROM claim_log WHERE day<?').bind(new Date(Date.now()-86400000).toISOString().slice(0,10)).run();
}};

const b64u=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const b64uText=s=>b64u(new TextEncoder().encode(s));
// One empty push through Firebase. `account` is the service-account JSON.
// `name` is what a signed knock's site calls itself, so the notification can say who; an anonymous knock has none.
export async function sendKnock(account,token,fetcher=fetch,name=''){return sendPush(account,token,fetcher,name?{type:'knock',name}:{type:'knock'})}
// One push with a few short strings (`data`), for a phone whose site is away: who knocked, who signed, what kind of request, who was brought.
export async function sendPush(account,token,fetcher,data){
 const sa=JSON.parse(account),now=Math.floor(Date.now()/1000);
 const head=b64uText(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+b64uText(JSON.stringify({iss:sa.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+600}));
 const key=await crypto.subtle.importKey('pkcs8',decode64(sa.private_key.replace(/-----[^-]+-----|\s/g,'')),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const jwt=head+'.'+b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(head)));
 const auth=await (await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'grant_type='+encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')+'&assertion='+jwt})).json();
 const res=await fetcher('https://fcm.googleapis.com/v1/projects/'+sa.project_id+'/messages:send',{method:'POST',headers:{authorization:'Bearer '+auth.access_token,'content-type':'application/json'},body:JSON.stringify({message:{token,data,android:{priority:'HIGH'}}})});
 return res.status;
}

function decode64(text){
 try{return Uint8Array.from(atob(text),c=>c.charCodeAt(0))}catch{return null}
}

// One socket per phone. Pings are answered by the runtime and do not wake this
// object. A visitor's reply is written to storage because a hibernated wake
// does not share the in-memory map from the request that is waiting.
export class PhoneLink{
 constructor(ctx,env){
  this.ctx=ctx;
  this.env=env;
  this.wait=new Map();
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
 }
 async fetch(request){
  if(request.headers.get('Upgrade')==='websocket'){
   const id=request.headers.get('x-pocket-node');
   for(const other of this.ctx.getWebSockets()) try{other.close(1000,'replaced')}catch{}
   // Replies that came in after their visitor gave up.
   await this.ctx.storage.delete([...(await this.ctx.storage.list({prefix:'res:',limit:128})).keys()]);
   await this.ctx.storage.put('seen',Date.now());
   const stats=await this.ctx.storage.get('stats')||{total:{},days:{}};
   const pair=new WebSocketPair();
   const [client,server]=Object.values(pair);
   this.ctx.acceptWebSocket(server);
   server.serializeAttachment({node:id});
   server.send(JSON.stringify(await this.report(stats)));
   // Who knocked while the phone was away. They are handed over once and forgotten here.
   const knocks=await this.ctx.storage.get('knocks');
   if(knocks?.length){server.send(JSON.stringify({type:'knocks',list:knocks}));await this.ctx.storage.delete('knocks')}
   // Call back requests that came in the same way, handed over once and forgotten here.
   const calls=await this.ctx.storage.get('callbacks');
   if(calls?.length){server.send(JSON.stringify({type:'callbacks',list:calls}));await this.ctx.storage.delete('callbacks')}
   // Guestbook notes signed while the phone was away, the same way.
   const notes=await this.ctx.storage.get('guests');
   if(notes?.length){for(const n of notes)server.send(n);await this.ctx.storage.delete('guests')}
   return new Response(null,{status:101,webSocket:client});
  }
  const url=new URL(request.url);
  const push=this.env.FCM_SERVICE_ACCOUNT&&await this.ctx.storage.get('push');
  if(url.pathname==='/count')return reply({ok:true,fresh:await this.count(url.searchParams.get('kind'),url.searchParams.get('who'),url.searchParams.get('path'))});
  if(url.pathname==='/knock'){
   if(request.method==='POST'){
    // A signed knock from the Worker. A phone that is here gets it at once; otherwise the last twenty wait for it.
    const k=await request.json(),rec={name:k.name,link:k.link,from:k.from,at:Math.floor(Date.now()/1000),...(KNOCK_KINDS.includes(k.kind)?{kind:k.kind}:{}),...(k.kind==='like'&&k.post?{post:k.post}:{})};
    // Every signed knock is in the week's counts, whether the phone was here or not; a follow, a heart or a friend is not a knock.
    if(!rec.kind)await this.count('knocks');
    const socket=this.ctx.getWebSockets().filter(s=>s.deserializeAttachment()?.node).at(-1);
    try{if(socket){socket.send(JSON.stringify({type:'knocks',list:[rec]}));return reply({ok:true})}}catch{}
    await this.ctx.storage.put('knocks',[...(await this.ctx.storage.get('knocks')||[]),rec].slice(-20));
    // A signed knock names its site, so it gets its own push: a visitor's knock just before must not swallow it. An unfollow is
    // never pushed: it only takes a name off a list.
    if(rec.kind!=='unfollow')await this.notify(rec.kind||'knock',{type:'knock',name:String(k.name||'').slice(0,40),...(rec.kind?{kind:rec.kind}:{})});
    return reply({ok:true});
   }
   if(push)await this.count('knocks');
   // One notification per ten minutes, however many visitors knock.
   if(push&&Date.now()-(await this.ctx.storage.get('knocked')||0)>WAIT){
    await this.ctx.storage.put('knocked',Date.now());
    // A push that cannot be sent is the owner's to see in the logs, not the visitor's.
    try{
     const status=await this.send(push,{type:'knock'});
     if(status===404)await this.ctx.storage.delete('push');
     if(status!==200)console.error('knock refused: '+status);
    }
    catch(e){console.error('knock failed: '+e.message)}
   }
   return reply({ok:true});
  }
  if(url.pathname==='/bonus'){
   const was=(this.bonus||(this.bonus=await this.ctx.storage.get('bonus')||{n:0})).n||0;
   this.bonus=await request.json();
   // A phone that is away hears of a new friend by push; the newest site is named so the phone can read its title.
   if(this.bonus.n>was&&!this.ctx.getWebSockets().some(s=>s.deserializeAttachment()?.node))await this.notify('brought',{type:'brought',site:String(this.bonus.list?.[0]?.id||''),n:String(this.bonus.n)});
   await this.ctx.storage.put('bonus',this.bonus);
   // A phone that is here is told the new limit at once.
   const msg=JSON.stringify(await this.report(await this.ctx.storage.get('stats')||{total:{},days:{}}));
   for(const s of this.ctx.getWebSockets())try{s.send(msg)}catch{}
   return reply({ok:true});
  }
  if(url.pathname==='/callback'){
   // From the Worker. A phone that is here gets it at once; otherwise the last twenty wait for it.
   const c=await request.json(),rec={name:c.name,contact:c.contact,message:c.message,...(ENQUIRIES.includes(c.kind)?{kind:c.kind}:{}),at:Math.floor(Date.now()/1000)};
   const socket=this.ctx.getWebSockets().filter(s=>s.deserializeAttachment()?.node).at(-1);
   try{if(socket){socket.send(JSON.stringify({type:'callbacks',list:[rec]}));return reply({ok:true})}}catch{}
   await this.ctx.storage.put('callbacks',[...(await this.ctx.storage.get('callbacks')||[]),rec].slice(-20));
   // Only the kind of request goes through the push service, never the visitor's name or words.
   await this.notify('callback',{type:'callback',kind:rec.kind||''});
   return reply({ok:true,waiting:true});
  }
  if(url.pathname==='/guest'){
   // A site whose phone said its guestbook is off takes no note: the writer is told, nothing is lost silently.
   if(await this.ctx.storage.get('gb')===false)return reply({error:'guestbook off'},409);
   // A phone that is here gets the note at once; otherwise the last twenty wait for it, like knocks and requests.
   const text=await request.text(),socket=this.ctx.getWebSockets().filter(s=>s.deserializeAttachment()?.node).at(-1);
   try{if(socket){socket.send(text);return reply({ok:true})}}catch{}
   await this.ctx.storage.put('guests',[...(await this.ctx.storage.get('guests')||[]),text].slice(-20));
   let name='';try{name=String(JSON.parse(text).name||'').slice(0,40)}catch{}
   await this.notify('guest',{type:'guest',name});
   return reply({ok:true,waiting:true});
  }
  // Whether the phone is here, and the version of its site (from its last status), for the edge copy of a page.
  if(url.pathname==='/here'){
   if(this.v===undefined)this.v=await this.ctx.storage.get('v')||0;
   const brought=(this.bonus||(this.bonus=await this.ctx.storage.get('bonus')||{n:0})).n;
   const card=await this.siteCard();
   return reply({here:this.ctx.getWebSockets().some(s=>s.deserializeAttachment()?.node),v:this.v,quiet:brought>0,gb:await this.ctx.storage.get('gb')!==false,cover:card?.cover||null,lang:card?.lang||null});
  }
  if(url.pathname==='/card')return reply({card:await this.siteCard()});
  const path=url.searchParams.get('path')||'/';
  const host=url.searchParams.get('host');
  const sockets=this.ctx.getWebSockets().filter(s=>s.deserializeAttachment()?.node);
  const socket=sockets[sockets.length-1];
  const away=async()=>reply({error:'this phone is offline',seen:await this.ctx.storage.get('seen')||null,knock:!!push,knocked:await this.ctx.storage.get('knocked')||null,status:await this.ctx.storage.get('status')||null,card:await this.siteCard()},503);
  if(!socket)return away();
  const node=socket.deserializeAttachment().node;
  // Only a request that goes on to the phone is counted; at the limit the phone is not asked.
  if(await this.spend(url.searchParams.get('start')!==null,url.searchParams.get('day')||undefined))return reply({error:'resting'},429);
  const reqId=crypto.randomUUID();
  const key='res:'+reqId;
  try{await this.ctx.storage.delete(key)}catch{}
  const start=url.searchParams.get('start'),length=url.searchParams.get('length');
  // `own`: the owner's own view, which the phone leaves out of "right now".
  const own=url.searchParams.get('own')==='1'?{own:true}:{};
  try{socket.send(JSON.stringify(start===null?{type:'get',id:reqId,path,...own}:{type:'get',id:reqId,path,start:Number(start),length:Number(length)}))}
  catch{try{socket.close(1011,'send failed')}catch{} return away()}
  const started=Date.now();
  let msg=null;
  while(Date.now()-started<18000){
   msg=this.wait.get(reqId)||await this.ctx.storage.get(key);
   if(msg)break;
   await scheduler.wait(100);
  }
  this.wait.delete(reqId);
  try{await this.ctx.storage.delete(key)}catch{}
  if(!msg)return away();
  if(Date.now()-(this.seen||0)>60000){this.seen=Date.now();await this.ctx.storage.put('seen',this.seen)}
  let raw=msg.body?decode64(msg.body):new Uint8Array();
  let mime=msg.mime||'application/octet-stream';
  if(String(mime).startsWith('text/html')||String(mime).startsWith('text/css')){
   // At its own name the site sits at the root, so its links are right as they are.
   if(!host)raw=new TextEncoder().encode(scopeRoot(new TextDecoder().decode(raw||new Uint8Array()),'/s/'+node));
  }else if(String(mime).includes('xml')){
   raw=new TextEncoder().encode(scopeFeed(new TextDecoder().decode(raw||new Uint8Array()),url.searchParams.get('base')||'https://'+(host||PARTY+'/s/'+node)));
   mime='application/rss+xml; charset=utf-8';
  }
  const secure={'x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://open.spotify.com"};
  // A slice of a video. The phone says how long the whole file is. A phone that sent anything else passes through below as it is.
  if(start!==null&&Number(msg.status)===206&&raw.length)return new Response(raw,{status:206,headers:{'content-type':mime,'cache-control':'no-store','accept-ranges':'bytes','content-range':'bytes '+start+'-'+(Number(start)+raw.length-1)+'/'+Number(msg.total),...secure}});
  if(start!==null&&Number(msg.status)===416)return new Response(null,{status:416,headers:{'content-range':'bytes */'+Number(msg.total),'cache-control':'no-store',...secure}});
  return new Response(raw,{status:Number(msg.status)||502,headers:{'content-type':mime,'cache-control':Number(msg.status)===200?'public, max-age=60':'no-store',...secure}});
 }
 // PUSH_ECHO is only set by the simulator: the push is written to the error log (the one the local runtime passes on) instead of going to Firebase.
 async send(token,data){
  if(this.env.PUSH_ECHO){console.error('pocketweb-push '+JSON.stringify({token,data}));return 200}
  return sendPush(this.env.FCM_SERVICE_ACCOUNT,token,fetch,data);
 }
 // A push to a phone that is away, at most one a minute per kind; the app fetches the rest when it opens.
 async notify(kind,data){
  const push=this.env.FCM_SERVICE_ACCOUNT&&await this.ctx.storage.get('push');
  if(!push||Date.now()-(await this.ctx.storage.get('pushed:'+kind)||0)<60000)return;
  await this.ctx.storage.put('pushed:'+kind,Date.now());
  try{
   const status=await this.send(push,data);
   if(status===404)await this.ctx.storage.delete('push');
   if(status!==200)console.error(kind+' push refused: '+status);
  }
  catch(e){console.error(kind+' push failed: '+e.message)}
 }
 // The day's budget lives in memory and is written to storage every 25 requests and at the limit, and otherwise at most once in five seconds, so slow steady traffic (a crawler) is counted in full and a burst costs a write one time in 25. An evicted object loses at most 24 uncounted requests per budget; it never counts too many.
 async limits(){
  const n=(this.bonus||(this.bonus=await this.ctx.storage.get('bonus')||{n:0})).n;
  return [(Number(this.env.BUDGET_DAY)||DAY_LIMIT)+Math.min(n*BONUS_DAY,BONUS_MAX_DAY),(Number(this.env.BUDGET_VIDEO)||VIDEO_LIMIT)+Math.min(n*BONUS_VIDEO,BONUS_MAX_VIDEO)]
 }
 async used(day=new Date().toISOString().slice(0,10)){
  let b=this.budget||(this.budget=await this.ctx.storage.get('budget')||{});
  return b.day===day?b:{day,n:0,v:0};
 }
 // What the phone is sent: the counts, and today's use against the limits.
 async report(stats){const b=await this.used(),[limit,videoLimit]=await this.limits();return {type:'stats',stats:{...stats,budget:{day:b.day,used:b.n,video:b.v,limit,videoLimit,brought:this.bonus.n,ask:!!this.bonus.ask,sites:this.bonus.list||[],step:BONUS_DAY,top:(Number(this.env.BUDGET_DAY)||DAY_LIMIT)+BONUS_MAX_DAY}}}}
 async spend(video,day=new Date().toISOString().slice(0,10)){
  const b=this.budget=await this.used(day);
  const k=video?'v':'n',max=(await this.limits())[video?1:0];
  if(b[k]>=max)return true;
  if(++b[k]%25===0||b[k]===max||Date.now()-(this.kept||0)>5000){this.kept=Date.now();await this.ctx.storage.put('budget',b)}
  return false;
 }
 // Thirty days of counts per phone: visits, visitors, away (came by while the phone was
 // off), knocks, feed, visits and readers per page, and visitors who came from (`came`) or went to (`sent`) a friend's site by its
 // Friends block, per site. `total` is all time. Returns whether a came/sent visitor was counted.
 async count(kind,who,page){
  const day=new Date().toISOString().slice(0,10);
  const stats=await this.ctx.storage.get('stats')||{total:{},days:{}};
  if(!stats.days[day]){
   stats.days[day]={};
   for(const old of Object.keys(stats.days).sort().slice(0,-30))delete stats.days[old];
   const stale=[...(await this.ctx.storage.list({prefix:'who:'})).keys()].filter(k=>!k.startsWith('who:'+day));
   if(stale.length)await this.ctx.storage.delete(stale);
  }
  const today=stats.days[day];
  const add=k=>{today[k]=(today[k]||0)+1;stats.total[k]=(stats.total[k]||0)+1};
  // Once a day per visitor for `key`: true the first time. The lists go with the day.
  const first=async key=>{const seen=await this.ctx.storage.get(key)||[];if(seen.includes(who)||seen.length>=5000)return false;seen.push(who);await this.ctx.storage.put(key,seen);return true};
  // A count per page or per other site, at most `max` of them a day.
  const bump=(name,key,max)=>{const m=today[name]||(today[name]={});if(key in m||Object.keys(m).length<max){m[key]=(m[key]||0)+1;return true}return false};
  let fresh=false;
  if(kind==='visit'||kind==='away'){
   if(await first('who:'+day+':'+kind))add(kind==='visit'?'visitors':'away');
   if(kind==='visit'){
    add('visits');
    bump('pages',page,30);
    // `readers`: people (not page views) who opened each page today, for "4 read Posts".
    const reader=page in (today.pages||{})&&await first('who:'+day+':p:'+page);
    if(reader)bump('readers',page,30);
    // The phone hears of every page read, its edge copy included (which never reaches it), for "right now"; `first` when this
    // visitor opened this page for the first time today.
    const socket=this.ctx.getWebSockets().filter(s=>s.deserializeAttachment()?.node).at(-1);
    try{socket?.send(JSON.stringify({type:'read',path:page,...(reader?{first:true}:{})}))}catch{}
   }
  }else if(kind==='came'){
   // A visitor who came from another site's Friends block (`page` is that site), once a day per visitor and site.
   if(!/^[0-9a-f]{64}$/.test(page||'')||!await first('who:'+day+':from:'+page)||!bump('came',page,50))return false;
   stats.total.came=(stats.total.came||0)+1;fresh=true;
  }else if(kind==='sent'){
   // One of those visitors, counted for the site that sent them (`page` is where they went).
   if(!/^[0-9a-f]{64}$/.test(page||'')||!bump('sent',page,50))return false;
   stats.total.sent=(stats.total.sent||0)+1;fresh=true;
  }else add(kind);
  await this.ctx.storage.put('stats',stats);
  // At most every 15 seconds to a phone that is here; an away phone gets them when it is back. Counts that came within the minute
  // go out when it is over (an alarm), so the phone never keeps "1 visitor today" while five more came after it.
  const every=(Number(this.env.STATS_EVERY)||15)*1000;
  if(Date.now()-(this.statsSent||0)>every)await this.sendStats(stats);
  else if(!(await this.ctx.storage.getAlarm()))await this.ctx.storage.setAlarm(this.statsSent+every);
  return fresh;
 }
 async siteCard(){if(this.card===undefined)this.card=await this.ctx.storage.get('card')||null;return this.card}
 async sendStats(stats){
  this.statsSent=Date.now();
  const msg=JSON.stringify(await this.report(stats||await this.ctx.storage.get('stats')||{total:{},days:{}}));
  for(const s of this.ctx.getWebSockets())try{s.send(msg)}catch{}
 }
 async alarm(){await this.sendStats()}
 async webSocketMessage(ws,message){
  const text=typeof message==='string'?message:new TextDecoder().decode(message);
  if(text==='ping')return;
  let msg;try{msg=JSON.parse(text)}catch{return}
  if(msg.type==='push'&&typeof msg.token==='string'&&msg.token.length<4096){
   if(msg.token)await this.ctx.storage.put('push',msg.token);else await this.ctx.storage.delete('push');
   return;
  }
  if(msg.type==='status'){
   // What the owner chose to show while away: a short line and whether today is open. Plain text, capped here again.
   const clean=(t,n)=>typeof t==='string'?[...t.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,' ').replace(/ +/g,' ').trim()].slice(0,n).join('').trim():'';
   // `down`: the owner took the site off the internet (the app's last word before it stops), so visitors are not told to knock.
   const status={line:clean(msg.line,160),open:msg.open===true,hours:clean(msg.hours,40),...(msg.down===true?{down:true}:{})};
   // The site's version number, sent again whenever the site changes: a new key for the edge copy of its pages.
   if(Number.isSafeInteger(msg.site)&&msg.site>0&&msg.site!==this.v){this.v=msg.site;await this.ctx.storage.put('v',msg.site)}
   // The directory leaves out a site that is down, so D1 hears when that changes (only then: this message comes on every connect).
   const was=(await this.ctx.storage.get('status'))?.down===true,id=ws.deserializeAttachment()?.node;
   if(was!==!!status.down&&this.env.DB&&/^[0-9a-f]{64}$/.test(id||''))await (status.down?this.env.DB.prepare('INSERT OR IGNORE INTO offline (id,since) VALUES (?,?)').bind(id,Math.floor(Date.now()/1000)):this.env.DB.prepare('DELETE FROM offline WHERE id=?').bind(id)).run();
   if(status.line||status.open||status.down)await this.ctx.storage.put('status',status);else await this.ctx.storage.delete('status');
   // Whether the site has a guestbook now; a phone that never said is taken as having one.
   if(typeof msg.guestbook==='boolean')await this.ctx.storage.put('gb',msg.guestbook);
   // What the away, offline and thank-you pages show of the site (an app that sends none leaves them as they were).
   if('card' in msg){this.card=siteCard(msg.card);if(this.card)await this.ctx.storage.put('card',this.card);else await this.ctx.storage.delete('card')}
   return;
  }
  if(msg.type==='file'&&msg.id){
   const saved={status:msg.status,mime:msg.mime,body:typeof msg.body==='string'?msg.body:'',total:msg.total};
   this.wait.set(msg.id,saved);
   try{await this.ctx.storage.put('res:'+msg.id,saved)}catch{}
  }
 }
 async webSocketClose(ws){
  await this.ctx.storage.put('seen',Date.now());
  try{ws.close()}catch{}
 }
}