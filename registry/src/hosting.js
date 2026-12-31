// Moving between relays and domains of one's own: what a relay tells about itself, a signed "this site moved" note, and the
// check that a domain belongs to a site.
import {HOME,SITE,NAMES,DOMAINS,OPERATOR,CONTACT,RULES,POINTS,hostOk,signedFor} from './host.js';
const isHex=(s,n)=>typeof s==='string'&&new RegExp('^[0-9a-f]{'+n+'}$').test(s);
const bytes=s=>new Uint8Array(s.match(/../g).map(v=>parseInt(v,16)));
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
// The id of the site whose key signed `text` within the last ten minutes, or null.
async function signer(c,text,now){
 if(!c||typeof c!=='object'||!isHex(c.public_key,64)||!isHex(c.signature,128)||!Number.isSafeInteger(c.issued)||c.issued>now+300||c.issued<now-600)return null;
 try{
  const key=bytes(c.public_key),k=await crypto.subtle.importKey('raw',key,{name:'Ed25519'},false,['verify']);
  return await crypto.subtle.verify('Ed25519',k,bytes(c.signature),new TextEncoder().encode(text))?hex(await crypto.subtle.digest('SHA-256',key)):null;
 }catch{return null}
}
const NAME=/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;
// "From now on my site is at `to`" (with its short name there, or ''): signed for the relay it leaves. An empty `to` takes it back.
// The text always names the relay, so the note a follower's phone is handed later says by itself which address it replaces.
export const moveCanonical=c=>'pocketweb-move-v1\n'+[c.public_key,c.host,c.to,c.name,c.issued].join('\n')+'\n';
export const verifyMove=(c,now)=>c&&c.host===HOME&&(c.to===''?c.name==='':hostOk(c.to)&&c.to!==HOME&&!c.to.endsWith('.'+HOME)&&(c.name===''||NAME.test(c.name||'')))?signer(c,moveCanonical(c),now):null;
export const domainCanonical=c=>signedFor('domain')+[c.public_key,c.domain,c.issued].join('\n')+'\n';
export const domainOk=d=>hostOk(d)&&d!==HOME&&!d.endsWith('.'+HOME)&&!HOME.endsWith('.'+d);
export const verifyDomain=(c,now)=>c&&(c.domain===''||domainOk(c.domain))?signer(c,domainCanonical(c),now):null;

// The two tables below came later than the rest. A relay whose database has not got them yet works as before, without moves and domains.
const first=async(env,sql,...args)=>{try{return await env.DB.prepare(sql).bind(...args).first()}catch{return null}};
// Where a site went: the note its owner signed, or null while it is here.
export const movedOf=(env,id)=>first(env,'SELECT public_key,host,to_host AS "to",name,issued,signature FROM moves WHERE id=?',id);
export const movedTo=(m,id)=>m.name?'https://'+m.name+'.'+m.to+'/':'https://'+m.to+'/s/'+id+'/';
export const domainOf=async(env,id)=>DOMAINS?(await first(env,'SELECT domain FROM domains WHERE id=?',id))?.domain||'':'';
export const siteAt=async(env,domain)=>DOMAINS&&hostOk(domain)?(await first(env,'SELECT id FROM domains WHERE domain=?',domain))?.id||'':'';

// /.well-known/pocketweb: what an app needs to know before it trusts a relay with a site, and what a link's address stands for.
export async function wellKnown(env,now,id=''){
 const out={pocketweb:1,host:HOME,names:NAMES,domains:DOMAINS,points:POINTS,push:!!env.FCM_SERVICE_ACCOUNT,operator:OPERATOR,contact:CONTACT,rules:RULES||SITE+'terms'};
 if(!isHex(id,64))return out;
 const removed=await first(env,'SELECT 1 AS n FROM blocked WHERE id=?',id),node=removed?null:await first(env,'SELECT 1 AS n FROM nodes WHERE id=? AND expires>?',id,now);
 out.site={id,here:!!node,name:(await first(env,'SELECT name FROM names WHERE id=?',id))?.name||'',domain:await domainOf(env,id),moved:removed?null:await movedOf(env,id)};
 return out;
}
// The same page of another relay, or null. PEERS is only set by the local tests, which have no names for two relays.
async function ask(env,host,id){
 const local=env.PEERS?JSON.parse(env.PEERS)[host]:'';
 try{
  const res=await fetch((local||'https://'+host)+'/.well-known/pocketweb?site='+id,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{accept:'application/json',...(local?{[env.HOST_FROM]:host}:{})}});
  if(res.status!==200||Number(res.headers.get('content-length')||0)>16384)return null;
  const text=await res.text();return text.length>16384?null:JSON.parse(text);
 }catch{return null}
}
// POST /v1/move. The new relay is asked first: a note that led anywhere but to this same site there would make old links a trap.
export async function move(env,c,now){
 const id=await verifyMove(c,now);if(!id)return [{error:'invalid signature or address'},422];
 if(await first(env,'SELECT 1 AS n FROM blocked WHERE id=?',id))return [{error:'this site was removed'},403];
 if(!await first(env,'SELECT 1 AS n FROM first_seen WHERE id=?',id))return [{error:'that site is not here'},404];
 if(c.to===''){await env.DB.prepare('DELETE FROM moves WHERE id=?').bind(id).run();return [{ok:true,to:''},200]}
 const there=await ask(env,c.to,id);
 if(!there||there.pocketweb!==1||there.host!==c.to)return [{error:'there is no PocketWeb host at that address'},502];
 if(there.site?.id!==id||!there.site.here||there.site.moved||(c.name&&there.site.name!==c.name))return [{error:'the site is not online there yet'},409];
 // The listing here is over: it would lead people around a corner. The short name stays held, so its links lead on.
 await env.DB.batch([
  env.DB.prepare('INSERT OR REPLACE INTO moves (id,public_key,host,to_host,name,issued,signature) VALUES (?,?,?,?,?,?,?)').bind(id,c.public_key,c.host,c.to,c.name,c.issued,c.signature),
  env.DB.prepare('DELETE FROM listings WHERE id=?').bind(id),env.DB.prepare('DELETE FROM listing_towns WHERE id=?').bind(id)]);
 return [{ok:true,to:movedTo(c,id)},200];
}
// The owner of a domain says which site it is for with a TXT record. It stays the same when the site moves to another relay.
async function txtNames(env,domain,id){
 const res=await fetch((env.DOH_URL||'https://cloudflare-dns.com/dns-query')+'?name=_pocketweb.'+domain+'&type=TXT',{signal:AbortSignal.timeout(8000),headers:{accept:'application/dns-json'}});
 if(!res.ok)throw Error('dns '+res.status);
 return ((await res.json()).Answer||[]).some(a=>a.type===16&&String(a.data).replace(/["\s]/g,'')==='pocketweb-site='+id);
}
// On Cloudflare a domain from outside needs a certificate through "custom hostnames"; a relay behind Caddy gets its own (hostKnown).
const cloudflare=(env,path,init={})=>fetch((env.CF_API||'https://api.cloudflare.com/client/v4')+'/zones/'+env.CF_ZONE_ID+'/custom_hostnames'+path,{...init,signal:AbortSignal.timeout(8000),headers:{authorization:'Bearer '+env.CF_API_TOKEN,'content-type':'application/json'}});
async function certificate(env,domain,on){
 if(!env.CF_API_TOKEN||!env.CF_ZONE_ID)return true;
 const have=await cloudflare(env,'?hostname='+domain);if(!have.ok)return false;
 const row=((await have.json()).result||[]).find(r=>r.hostname===domain);
 if(on)return !!row||(await cloudflare(env,'',{method:'POST',body:JSON.stringify({hostname:domain,ssl:{method:'http',type:'dv',settings:{min_tls_version:'1.2'}}})})).ok;
 return !row||(await cloudflare(env,'/'+row.id,{method:'DELETE'})).ok;
}
// POST /v1/domain: one domain per site; an empty one gives it back. Whoever the TXT record names has it, also when another site had it before.
export async function claimDomain(env,c,now){
 if(!DOMAINS)return [{error:'this host takes no domains of your own'},404];
 const id=await verifyDomain(c,now);if(!id)return [{error:'invalid signature or domain'},422];
 if(await first(env,'SELECT 1 AS n FROM blocked WHERE id=?',id))return [{error:'this site was removed'},403];
 const had=await domainOf(env,id);
 if(c.domain===had)return [{ok:true,domain:had},200];
 if(c.domain){
  if(!await first(env,'SELECT 1 AS n FROM nodes WHERE id=?',id))return [{error:'publish the site first'},403];
  const day=new Date().toISOString().slice(0,10),who='domain:'+id,used=await first(env,'SELECT n FROM claim_log WHERE who=? AND day=?',who,day);
  if(used&&used.n>=20)return [{error:'too many tries today; try again tomorrow'},429];
  await env.DB.prepare('INSERT INTO claim_log (who,day,n) VALUES (?,?,1) ON CONFLICT(who,day) DO UPDATE SET n=n+1').bind(who,day).run();
  let named;try{named=await txtNames(env,c.domain,id)}catch{return [{error:'the domain could not be looked up; try again later'},503]}
  if(!named)return [{error:'the TXT record is not there yet'},409];
  if(!await certificate(env,c.domain,true).catch(()=>false))return [{error:'no certificate for that domain; try again later'},503];
 }
 await env.DB.batch([env.DB.prepare('DELETE FROM domains WHERE id=?').bind(id),...(c.domain?[env.DB.prepare('INSERT OR REPLACE INTO domains (domain,id,claimed) VALUES (?,?,?)').bind(c.domain,id,now)]:[])]);
 if(had)await certificate(env,had,false).catch(()=>false);
 return [{ok:true,domain:c.domain},200];
}
// For a web server in front that makes certificates as they are asked for (Caddy's `ask`): only for addresses that lead somewhere.
export async function hostKnown(env,host){
 if(host===HOME||host==='www.'+HOME)return true;
 if(host.endsWith('.'+HOME)){const name=host.slice(0,-HOME.length-1);return NAMES&&NAME.test(name)&&!!await first(env,'SELECT 1 AS n FROM names WHERE name=?',name)}
 return !!await siteAt(env,host);
}
