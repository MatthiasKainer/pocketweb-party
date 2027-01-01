// The example sites of pocketweb.party (/examples): ten invented sites, made with the app's engine and shipped with the relay
// (tools/examples). They are the only pages the relay has itself. Every page says at its top that it is an example, and leads at
// its end to the next one, in a ring. There is no phone behind them, so they offer no guestbook, no following and no knocking.
import {doc} from './landing.js';
import {words} from './words.js';
import {SITE} from './host.js';
import {lines,sites} from './examples/pages.js';
import {pictures} from './examples/pictures.js';
export {sites};
const TYPES={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8'};
const at=slug=>'/examples/'+slug+'/';
const esc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// A file of an example as the engine made it, its links moved under /examples/<slug>/, or null.
export function exampleFile(slug,path){
 const site=sites.find(s=>s.slug===slug),name=path==='/'?'/index.html':path;
 if(!site||!Object.hasOwn(site.files,name))return null;
 const kept=site.files[name],text=Array.isArray(kept)?kept.map(i=>lines[i]).join('\n'):kept,own=at(slug);
 return {site,type:TYPES[name.split('.').pop()],body:name.endsWith('.js')?text:text.replace(/(href|src)=("|')\/(?!\/)/g,(_,a,q)=>a+'='+q+own).replace(/url\(\s*(["']?)\/(?!\/)/g,(_,q)=>'url('+q+own)};
}
// The two lines on every example, in the language of the site. Style attributes only, as for the bar under a real site.
const box='clear:both;position:relative;z-index:5;padding:8px 12px;background:#163D2E;color:#FBF6EC;font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center;text-shadow:none;letter-spacing:normal;text-transform:none';
const link='display:inline-block;padding:8px 6px;color:#FBF6EC;background:none;text-decoration:underline;text-underline-offset:3px;font:inherit';
const a=(href,text,rel='')=>'<a href="'+href+'"'+(rel?' rel="'+rel+'"':'')+' style="'+link+'">'+text+'</a>';
function dress({site,body},path){
 const w=words(site.lang),i=sites.indexOf(site),n=sites.length;
 const top='<div role="note" lang="'+w.lang+'" style="'+box+'">'+w('ex.note')+' '+a(SITE,w('bar.makeOwn'))+'</div>';
 // Not a <nav>: a site's style sheet dresses those as its own menu (folders on the old desktop).
 const ring='<div role="navigation" aria-label="'+w('ex.ring')+'" lang="'+w.lang+'" style="'+box+';margin-top:2.5em;padding-bottom:16px"><b>'+w('ex.ring')+'</b><br>'+a(at(sites[(i+n-1)%n].slug),'← '+w('ex.previous'),'prev')+' '+a('/examples/random',w('ex.random'))+' '+a('/examples',w('ex.all'))+' '+a(at(sites[(i+1)%n].slug),w('ex.next')+' →','next')+'</div>';
 const here=SITE.slice(0,-1)+at(site.slug);
 return body
  .replace('</head>',()=>'<meta property="og:url" content="'+esc(here.slice(0,-1)+(path==='/index.html'?'/':path))+'"><meta property="og:image" content="'+here+'preview.jpg"></head>')
  .replace(/<body[^>]*>(?:<a class="skip-link"[^>]*>[^<]*<\/a>)?/,m=>m+top)
  .replace('</body>',()=>ring+'</body>');
}
// The same rules a site from a phone gets, and no place in a search engine: these are invented.
const SAFE={'x-content-type-options':'nosniff','x-robots-tag':'noindex','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'"};
const CSS='.shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:22px;margin:28px 0;padding:0;list-style:none}.doc .shelf{padding:0}.doc .shelf li{margin:0}.shelf a{display:block;height:100%;background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden;text-decoration:none;color:var(--ink)}.shelf a:hover b{text-decoration:underline}.shelf img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover;object-position:top}.shelf b,.shelf span{display:block;padding:0 16px}.shelf b{font:600 18px/1.25 var(--serif);padding-top:14px}.shelf span{padding-top:4px;padding-bottom:16px;font-size:14.5px;color:var(--ink-2)}';
// Pictures that lead to the examples: all of them, or the ones named (the front page).
export const shelf=(w,slugs=sites.map(s=>s.slug))=>'<ul class="shelf">'+slugs.map(k=>sites.find(s=>s.slug===k)).map(s=>'<li><a href="'+at(s.slug)+'"><img src="'+at(s.slug)+'preview.jpg" width="400" height="500" alt="" loading="lazy"><b lang="'+s.lang+'">'+esc(s.title)+'</b><span>'+w('ex.'+s.slug)+'</span></a></li>').join('')+'</ul>';
export const shelfStyle=CSS;
// GET /examples…, or null when there is nothing there.
export function examples(path,w){
 if(path==='/examples'||path==='/examples/')return doc(w('ex.title')+' · PocketWeb','<h1>'+w('ex.title')+'</h1><p>'+w('ex.lead')+'</p><p><a class="btn" href="/examples/random">'+w('ex.surprise')+'</a><a class="btn soft" href="'+SITE+'#get">'+w('bar.makeOwn')+'</a></p>'+shelf(w)+'<h2>'+w('ex.linkTitle')+'</h2><p>'+w('ex.link')+'</p>',{w,css:CSS+'.doc{max-width:1040px}.doc>p{max-width:40em}'});
 if(path==='/examples/random')return new Response(null,{status:302,headers:{location:at(sites[crypto.getRandomValues(new Uint32Array(1))[0]%sites.length].slug),'cache-control':'no-store'}});
 const [,,slug,...rest]=path.split('/'),name='/'+rest.join('/');
 if(!sites.some(s=>s.slug===slug))return null;
 if(!rest.length)return new Response(null,{status:301,headers:{location:at(slug),'cache-control':'public, max-age=3600'}});
 if(name==='/preview.jpg'&&pictures[slug])return new Response(Uint8Array.from(atob(pictures[slug]),c=>c.charCodeAt(0)),{headers:{...SAFE,'content-type':'image/jpeg','cache-control':'public, max-age=86400'}});
 const file=exampleFile(slug,name);
 if(!file)return null;
 const html=file.type===TYPES.html;
 return new Response(html?dress(file,name==='/'?'/index.html':name):file.body,{headers:{...SAFE,'content-type':file.type,'cache-control':'public, max-age='+(html?300:3600)}});
}
