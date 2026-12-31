// Which address this relay runs at, and who runs it. Anyone can run one: the settings come from the environment (wrangler.toml
// or docker/compose.yml), never from the code. HOME, SITE and the rest are live bindings, set again at the start of each request
// (one running copy of the Worker has one environment).
//   RELAY_HOST      the relay's domain, as in relay.example. Without one: the address it was asked at (a *.workers.dev address).
//   RELAY_OPERATOR  who runs it, one line. RELAY_CONTACT: an email or https address for questions and reports.
//   RELAY_RULES     an https address with the operator's own rules and legal notice, shown instead of the built-in page.
//   SHORT_NAMES     "off": no <name>.<host> addresses (they need a wildcard DNS record and certificate).
//   OWN_DOMAINS     "on": sites may bring a domain of their own.
export const PARTY='pocketweb.party';
export let HOME=PARTY,SITE='https://'+PARTY+'/',NAMES=true,DOMAINS=false,OPERATOR='',CONTACT='',RULES='',POINTS=[];
// A public domain name in lowercase: no address in numbers, no port, nothing that only exists on a local network.
export const hostOk=h=>typeof h==='string'&&h.length<=120&&/^(?=.*[a-z])[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(h)&&!/\.(?:local|internal|localhost|lan|home|arpa|\d+)$/.test(h)&&h.split('.').every(p=>p.length<=63);
const plain=(t,n)=>String(t||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
export function configure(env={},asked=''){
 const set=String(env.RELAY_HOST||'').trim().toLowerCase(),ours=!asked||asked===PARTY||asked.endsWith('.'+PARTY);
 HOME=hostOk(set)?set:!ours&&hostOk(asked)?asked:PARTY;
 SITE='https://'+HOME+'/';
 NAMES=env.SHORT_NAMES?env.SHORT_NAMES!=='off':HOME===set||HOME===PARTY;
 if(HOME.endsWith('.workers.dev'))NAMES=false;
 DOMAINS=env.OWN_DOMAINS==='on';
 OPERATOR=plain(env.RELAY_OPERATOR,120);CONTACT=plain(env.RELAY_CONTACT,200);
 RULES=/^https:\/\/[^\s"'<>]+$/.test(env.RELAY_RULES||'')?env.RELAY_RULES:'';
 // Where an owner's own domain has to point: this host, or the addresses the operator names (comma-separated).
 POINTS=String(env.RELAY_IPS||'').split(',').map(x=>x.trim()).filter(x=>/^[0-9a-f.:]{3,45}$/i.test(x)).slice(0,4);
}
// The first lines of every text a site signs for a relay. What is signed for one relay must be worthless at any other, so the
// text names the relay. pocketweb.party came first and its apps sign the shorter form: that form means pocketweb.party and no
// other relay takes it.
export const signedFor=(kind,host=HOME)=>host===PARTY?'pocketweb-'+kind+'-v1\n':'pocketweb-'+kind+'-v2\n'+host+'\n';
