// Regenerate: node mobile-core/generate-design.cjs
// Canonical registry: mobile-core/src/design-registry.json
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const rows=JSON.parse(read('mobile-core/src/design-registry.json'));
function css(mode){
 const published=mode==='published',root=published?'body':'.site',section=published?'.feature':'.s-feature';
 const field=published?'published':'editor';
 let out='\n/* Typed design token overrides. Generated from the registry. */\n';
 for(const r of rows){
  const name=r.key.replace(/\./g,'-').replace(/_/g,'-'),attr='[data-pw-style~="'+name+'"]',v='var(--pw-'+name+')';
  for(const s of r[field]){
   const sel=s==='@'?[root+attr]:[root+attr+' '+s];
   if(s!=='@'&&r.scopes.includes('section')){
    if(s===section)sel.push(section+attr);
    else if(s.startsWith(section+' '))sel.push(section+attr+s.slice(section.length));
    else sel.push(section+attr+' '+s);
   }
   if(!published&&r.key==='section.span')sel.push('.s-section-slot'+attr);
    let value=v;
   if(r.key==='card.color'&&/h2|section-title/.test(s))value='var(--pw-heading-color,'+v+')';
   if(r.key==='card.color'&&/ p$|\.s-p$/.test(s))value='var(--pw-text-color,'+v+')';
   out+=sel.join(',')+'{'+r.property+':'+value+'}\n';
  }
 }
 const alias=published?{'page-background':'--bg','page-color':'--ink','accent-color':'--accent','card-background':'--card','secondary-background':'--soft'}:{'page-background':'--s-bg','page-color':'--s-ink','accent-color':'--s-teal','card-background':'--s-card','secondary-background':'--s-mist'};
 // Published legacy palette vars live on :root; overrides on body cascade.
 // Editor sets the palette inline from the same merged scoped tokens.
 if(published)for(const [key,variable] of Object.entries(alias))out+=root+'[data-pw-style~="'+key+'"]{'+variable+':var(--pw-'+key+')}\n';
 const nav=published?'.top':'.s-nav',bg=published?'--bg':'--s-bg';
 out+=root+'[data-pw-style~="nav-position"] '+nav+'{top:0;z-index:5;background:var(--pw-nav-background,var('+bg+'))}\n';
 out+=root+'[data-pw-style~="motion-type"] '+section+','+section+'[data-pw-style~="motion-type"]{animation-duration:var(--pw-motion-duration,450ms);animation-timing-function:var(--pw-motion-easing,ease);animation-fill-mode:both}\n';
 if(published)out+='@media(max-width:700px){body[data-pw-style~="layout-columns"] .grid{grid-template-columns:1fr}}\n';
 if(!published)out+='.s-page-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:18px}.s-page-link{color:var(--s-ink);background:var(--s-mist);border-radius:8px;padding:12px;font-weight:600;text-align:left}.s-footer{margin:18px;padding:12px 0;border-top:1px solid var(--s-mist);font-size:11px;color:var(--s-ink2)}\n';
 out+='@keyframes pw-token-fade{from{opacity:0}to{opacity:1}}@keyframes pw-token-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@keyframes pw-token-pop{from{opacity:.3;transform:scale(.94)}to{opacity:1;transform:none}}\n@media(prefers-reduced-motion:reduce){'+section+'{animation:none!important}}\n';
 // Composite rules use only validated enum attributes/variables.
  const hero=published?'.hero':'.s-hero', feature=published?'.feature':'.s-feature';
  const picture=published?':is(.section-photo,.gallery,.section-video)':':is(.s-photo,.s-gallery,.s-video)';
  const grid=published?'.grid':'.s-sections';
  out+=root+'[data-pw-style~="page-pattern"]{background-size:var(--pw-page-pattern-size,24px) var(--pw-page-pattern-size,24px);background-position:0 0,12px 12px}\n';
  out+=root+'[data-pw-style~="hero-direction"] '+hero+'{display:flex;align-items:stretch}\n';
  out+=root+'[data-pw-style~="hero-border-width"] '+hero+'{border-style:var(--pw-hero-border-style,solid)}\n';
  out+=root+'[data-pw-style~="nav-link-border-width"] '+(published?'nav a':'.s-links button')+'{border-style:var(--pw-nav-link-border-style,solid)}\n';
  out+=root+'[data-pw-style~="page-frame-width"]{border-style:var(--pw-page-frame-style,solid)}\n';
  out+=root+'[data-layout="grid"] '+grid+'{grid-template-columns:repeat(2,minmax(0,1fr))}\n';
  out+=root+'[data-layout="stack"] '+grid+'{grid-template-columns:1fr}\n';
  out+=root+'[data-pw-style~="layout-columns"] '+grid+'{grid-template-columns:var(--pw-layout-columns)}\n';
  out+=feature+'[data-card-layout="stack"]{display:block}\n';
  out+=feature+'[data-card-layout="media-top"]{display:flex;flex-direction:column}\n';
  out+=feature+'[data-card-layout="media-top"] > '+picture+'{order:-1}\n';
  for(const side of ['left','right']){
   const selector=feature+'[data-card-layout="media-'+side+'"]';
   const col=side==='left'?1:2, text=side==='left'?2:1;
   out+=selector+'{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:16px;align-items:start;min-height:0}\n';
   out+=selector+' > '+picture+'{grid-column:'+col+';grid-row:1 / span 5;width:100%;margin:0}\n';
   out+=selector+' > :not('+picture+'){grid-column:'+text+';min-width:0}\n';
  }
  if(published)out+='@media(max-width:700px){body[data-layout="grid"] .grid,body[data-pw-style~="layout-columns"] .grid{grid-template-columns:1fr}body[data-pw-style~="hero-direction"] .hero{flex-direction:column}}\n';
  else out+='@media(max-width:430px){.site[data-pw-style~="hero-direction"] .s-hero{flex-direction:column}}\n';
  out+='@media(max-width:380px){'+feature+'[data-card-layout^="media-"]{display:flex;flex-direction:column}'+feature+'[data-card-layout^="media-"] > '+picture+'{order:-1}}\n';
  return out;
}
// The editor draws the page with the published page's own rules: its layout CSS is these two files with each selector
// put on the editor's markup (.site for body, .s-nav for .top, ...). A rule for something the editor does not draw is left out.
const EDITOR_NAMES=[
 [/^body(?=$|[\s:.\[>])/,'.site'],[/\.article-page\b/g,'.s-article'],[/header\.top\b/g,'.s-nav'],[/\.top(?![\w-])/g,'.s-nav'],
 [/\.brand span\b/g,'.s-logo i'],[/\.brand(?![\w-])/g,'.s-logo'],
 [/(^|[\s>+~(])nav a\[aria-current\]/g,'$1.s-links .on'],[/(^|[\s>+~(])nav a(?![\w-])/g,'$1.s-links button'],[/(^|[\s>+~(])nav(?![\w-])/g,'$1.s-links'],
 [/\.hero-copy\b/g,'.s-hero-copy'],[/\.hero-call(?![\w-])/g,'.s-hero-call'],[/\.hero(?![\w-])/g,'.s-hero'],[/(^|[\s>+~(])h1(?![\w-])/g,'$1.s-h'],
 [/\.lead(?![\w-])/g,'.s-hero-copy>.s-p'],[/\.eyebrow\b/g,'.s-eye'],[/\.art\.cover\b/g,'.s-art.s-cover'],[/\.cover(?![\w-])/g,'.s-cover'],[/\.art(?![\w-])/g,'.s-art'],
 [/\.shape2\b/g,'.c2'],[/\.shape(?![\w-])/g,'.c1'],
 [/\.grid>\.feature(:[\w-]+(\([^)]*\))?)/g,'.s-sections>.s-section-slot$1>.s-feature'],[/\.grid>\.feature(?![\w-])/g,'.s-sections>.s-section-slot>.s-feature'],
 [/\.feature(:(?:nth-child|first-child|last-child)(\([^)]*\))?)/g,'.s-section-slot$1>.s-feature'],
 [/\.feature>small\[aria-hidden\]/g,'.s-feature>.s-entry-number'],[/\.feature>p(?![\w-])/g,'.s-feature>.s-p'],[/\.feature h2(?![\w-])/g,'.s-feature .s-section-title'],[/\.feature p(?![\w-])/g,'.s-feature .s-p'],
 [/\.feature(?![\w-])/g,'.s-feature'],[/\.photos(?![\w-])/g,'.s-photos'],[/\.prose(?![\w-])/g,'.s-prose'],[/\.grid(?![\w-])/g,'.s-sections'],[/\.work(?![\w-])/g,'.s-sections'],
 [/\.links a(?![\w-])/g,'.s-page-link'],[/\.links(?![\w-])/g,'.s-page-links'],[/\.section-heading(?![\w-])/g,'.s-more-head'],[/(^|[\s>+~(])footer(?![\w-])/g,'$1.s-footer'],
 [/\.wide(?![\w-])/g,'.s-wide'],[/\.gallery-caption\b/g,'.s-caption'],[/\.gallery-item\b/g,'.s-gallery-cell'],[/\.gallery(?![\w-])/g,'.s-gallery'],[/\.section-photo\b/g,'.s-photo img'],
];
const SHELL='.site .s-nav,.site .s-hero,.site .s-sections,.site .s-page-links,.site .s-footer';
function editorSelector(sel){
 sel=sel.trim();
 if(sel==='.shell')return SHELL;
 // ":where(body[...]) x" keeps a rule weak; the editor's class does the same.
 let s=sel.replace(/^:where\(body((?:\[[^\]]*\])*)\)/,':where(.site$1)');
 const weak=s.startsWith(':where(.site');
 for(const [from,to] of EDITOR_NAMES)s=s.replace(from,to);
 if(s.startsWith('[data-'))s='.site'+s;
 if(!weak&&!s.startsWith('.site'))s='.site '+s;
 // Only the editor's own names may be left: anything else is something it does not draw.
 const bare=s.replace(/^:where\(\.site(\[[^\]]*\])*\)/,'.site').replace(/\[[^\]]*\]/g,'').replace(/::?[\w-]+(\([^)]*\))?/g,' ');
 for(const c of bare.match(/\.[\w-]+/g)||[])if(!/^\.(site|s-[\w-]+|c1|c2|on|fx|sticker|stickers|sticker-wall|rule|ticker|badges|badge|pet|pet-[a-z]+|tune|tune-[a-z]+)$/.test(c))return null;
 for(const e of bare.replace(/\.[\w-]+/g,' ').match(/[a-z][a-z0-9]*/gi)||[])if(!['i','button','img','svg','span'].includes(e))return null;
 return s;
}
function parseCss(text){
 text=text.replace(/\/\*[\s\S]*?\*\//g,'');
 const out=[];let i=0;
 while(i<text.length){
  const open=text.indexOf('{',i);if(open<0)break;
  const head=text.slice(i,open).trim();
  if(head.startsWith('@')){
   let depth=1,j=open+1;while(depth&&j<text.length){if(text[j]==='{')depth++;else if(text[j]==='}')depth--;j++;}
   out.push({media:head,rules:parseCss(text.slice(open+1,j-1))});i=j;
  }else{const close=text.indexOf('}',open);out.push({sel:head,body:text.slice(open+1,close).trim()});i=close+1;}
 }
 return out;
}
function editorRules(rules){
 let out='';
 for(const r of rules){
  // Animations are the same by name on both sides.
  if(r.media&&r.media.startsWith('@keyframes')){out+=r.media+'{'+r.rules.map(k=>k.sel+'{'+k.body+'}').join('')+'}\n';continue;}
  if(r.media){const inner=editorRules(r.rules);if(inner)out+=r.media+'{\n'+inner+'}\n';continue;}
  const sels=r.sel.split(/,(?![^(]*\))/).map(editorSelector).filter(Boolean);
  if(!sels.length||!r.body)continue;
  // A grid placement belongs on the slot that holds a section in the editor.
  const decls=r.body.split(';').map(d=>d.trim()).filter(Boolean),grid=decls.filter(d=>/^grid-(column|row)\s*:/.test(d)),rest=decls.filter(d=>!grid.includes(d));
  // A class on the section (".s-wide") is on its slot as well.
 const slot=sels.filter(x=>/\.s-section-slot[^>\s]*>\.s-feature((?:\.s-[\w-]+)*)$/.test(x)).map(x=>x.replace(/>\.s-feature((?:\.s-[\w-]+)*)$/,'$1'));
  if(grid.length&&slot.length){out+=slot.join(',')+'{'+grid.join(';')+'}\n';if(rest.length)out+=sels.join(',')+'{'+rest.join(';')+'}\n';}
  else out+=sels.join(',')+'{'+decls.join(';')+'}\n';
 }
 return out;
}
const editorLayout='/* Generated by mobile-core/generate-design.cjs from base-published.css and layout-published.css: the published page\'s own rules on the editor\'s markup. Do not edit. */\n'+editorRules(parseCss(read('mobile-core/src/base-published.css')+'\n'+read('mobile-core/src/layout-published.css')));
// The worlds and toys, drawn in the editor as on the page.
const editorRetro='/* Generated by mobile-core/generate-design.cjs from retro-published.css. Do not edit. */\n'+editorRules(parseCss(read('mobile-core/src/retro-published.css')));
const template=read('mobile-core/src/design-editor.template.js');
const outputs={
 'mobile-core/src/design-published.css':css('published'),
 'android/app/src/main/assets/ui/design.css':css('editor'),
 'android/app/src/main/assets/ui/layout-editor.css':editorLayout,
 'android/app/src/main/assets/ui/retro-editor.css':editorRetro,
 'android/app/src/main/assets/ui/design.js':template.replace('__REGISTRY__',JSON.stringify(rows))
};
for(const [f,v] of Object.entries(outputs)){
 const dest=path.join(root,f);
 if(process.argv.includes('--check')){
  if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==v)throw Error(f+' is out of sync; run node mobile-core/generate-design.cjs');
 }else fs.writeFileSync(dest,v);
}
