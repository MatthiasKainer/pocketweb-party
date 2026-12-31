/* Generated token registry and validated editor adapter. */
(function(g){
 'use strict';
 var rows=__REGISTRY__;
 function name(k){return k.replace(/\./g,'-').replace(/_/g,'-');}
 function cssValue(r,v){
  var kind=r.type;
  if(kind==='color')return typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():null;
  if(kind==='weight')return Number.isInteger(v)&&v>=100&&v<=900&&v%100===0?String(v):null;
  if(kind==='columns')return Number.isInteger(v)&&v>=1&&v<=4?'repeat('+v+',minmax(0,1fr))':null;
  if(kind.indexOf('enum:')===0){
   if(kind.slice(5).split(',').indexOf(v)<0)return null;
   if(r.values&&Object.prototype.hasOwnProperty.call(r.values,v))return r.values[v];
   if(/^(heading|text)\.font$/.test(r.key))return {serif:'Georgia,serif',sans:'system-ui,sans-serif',mono:'ui-monospace,monospace'}[v];
   if(r.key==='nav.align')return {left:'flex-start',right:'flex-end',center:'center'}[v];
   if(r.key==='card.shadow')return {none:'none',soft:'0 3px 12px rgba(0,0,0,.12)',strong:'0 8px 24px rgba(0,0,0,.25)'}[v];
   if(r.key==='motion.type')return v==='none'?'none':'pw-token-'+v;
   return v;
  }
  var p=kind.split(':');
  if(p.length===3&&typeof v==='number'&&Number.isFinite(v)&&v>=Number(p[1])&&v<=Number(p[2]))return v.toFixed(3)+(p[0]==='number'?'':p[0]);
  return null;
 }
 function apply(node,styles){
  var keys=[];
  rows.forEach(function(r){
   var v=cssValue(r,(styles||{})[r.key]);
   if(v!==null){var k=name(r.key);keys.push(k);node.style.setProperty('--pw-'+k,v);}
  });
  node.dataset.pwStyle=keys.join(' ');
 }
 function merged(a,b){return Object.assign({},a||{},b||{});}
 function colors(styles,palette,ink){
  var out=merged({},styles);
  if(out['page.background']&&!out['page.color'])out['page.color']=ink(palette.ink,out['page.background']);
  if(out['card.background']&&!out['card.color'])out['card.color']=ink(out['page.color']||palette.ink,out['card.background']);
  return out;
 }
 function sectionColors(styles,parent,palette,ink){
  var out=merged({},styles);
  if(out['card.background']&&!out['card.color']&&!parent['card.color'])
   out['card.color']=ink(parent['page.color']||palette.ink,out['card.background']);
  return out;
 }
 g.PocketDesign={apply:apply,registry:rows,merged:merged,colors:colors,sectionColors:sectionColors};
})(typeof globalThis!=='undefined'?globalThis:this);
