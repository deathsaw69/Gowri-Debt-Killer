// Storage and live sync. Every expense and limit is encrypted on the phone with the budget code
// before it is sent, so the database only ever holds unreadable text.
(() => {
const URL_=(window.DB_URL||'').replace(/\/+$/,''), LS=localStorage, enc=new TextEncoder, dec=new TextDecoder;
const get=(k,d)=>{try{return JSON.parse(LS.getItem(k))??d}catch{return d}}, put=(k,v)=>{try{LS.setItem(k,JSON.stringify(v))}catch{}};
const AB='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const tidy=s=>String(s).toUpperCase().replace(/[^0-9A-Z]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1').replace(/U/g,'V');
const show=c=>c.match(/.{1,5}/g).join('-');
const mint=()=>[...crypto.getRandomValues(new Uint8Array(20))].map(b=>AB[b&31]).join('');
const b64=u=>{let s='';for(const b of u)s+=String.fromCharCode(b);return btoa(s)}, un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let code=get('dk.code',''), id, key, raw=get('dk.raw',{l:{},e:{}}), q=get('dk.q',{}), view={l:{},e:{}}, subs=[], known=!URL_||!!get('dk.seen',0), live=false, es, busy=false, chain=Promise.resolve();
const memo=new Map, here=()=>location.origin+location.pathname.replace(/^\/+/,'/');

async function keys(){
  id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('dk-id:'+code)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('dk-key:'+code)),'AES-GCM',false,['encrypt','decrypt'])}
async function seal(path,v){const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(path)},key,enc.encode(JSON.stringify(v))));const u=new Uint8Array(12+c.length);u.set(iv);u.set(c,12);return b64(u)}
async function open_(path,s){const k=path+s;if(memo.has(k))return memo.get(k);let v;try{const u=un(s);v=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12),additionalData:enc.encode(path)},key,u.slice(12))))}catch{}memo.set(k,v);return v}

// what the page sees = what the server last said, with this phone's unsent changes on top
const emit=()=>chain=chain.then(async()=>{const m={};for(const g of'le')for(const k in raw[g]||{})m[g+'/'+k]=raw[g][k];Object.assign(m,q);const n={l:{},e:{}};
  for(const p in m){if(m[p]==null)continue;const v=await open_(p,m[p]);if(v!==undefined)n[p[0]][p.slice(2)]=v}view=n;put('dk.raw',raw);put('dk.q',q);for(const f of subs)f()}).catch(()=>{});

function status(){const el=document.getElementById('dkstat');if(!el)return;const n=Object.keys(q).length;const t=!URL_?'This phone only':!navigator.onLine||!live?(n?'Offline, will sync':'Offline'):n?'Syncing':'Synced';if(el.textContent!==t)el.textContent=t}
async function flush(){if(busy||!URL_||!id)return;busy=true;
  try{for(let p;p=Object.keys(q)[0];){const v=q[p],r=await fetch(`${URL_}/b/${id}/${p}.json`,v==null?{method:'DELETE'}:{method:'PUT',body:JSON.stringify(v)});
    if(!r.ok)throw r.status;const[g,k]=[p[0],p.slice(2)];raw[g]??={};if(v==null)delete raw[g][k];else raw[g][k]=v;if(q[p]===v)delete q[p];put('dk.raw',raw);put('dk.q',q)}}catch{}
  busy=false;status()}
async function write(p,v){q[p]=v===null?null:await seal(p,v);await emit();status();flush()}

function apply(path,data,patch){ // one change from the live stream
  const s=path.split('/').filter(Boolean);
  if(patch){for(const k in data)apply('/'+[...s,...k.split('/')].join('/'),data[k]);return}
  if(!s.length)raw={l:data?.l||{},e:data?.e||{}};else if(s[0]!=='l'&&s[0]!=='e')return;
  else if(s.length===1)raw[s[0]]=data||{};else{raw[s[0]]??={};if(data==null)delete raw[s[0]][s[1]];else raw[s[0]][s[1]]=data}}
function listen(){if(!URL_||!id)return;es?.close();const s=es=new EventSource(`${URL_}/b/${id}.json`);
  const got=patch=>ev=>{if(s!==es)return;const d=JSON.parse(ev.data);if(!d)return;apply(d.path,d.data,patch);known=true;put('dk.seen',1);live=true;emit();status();flush()};
  s.addEventListener('put',got(false));s.addEventListener('patch',got(true));s.addEventListener('cancel',()=>{live=false;status()});
  s.onerror=()=>{if(s!==es)return;live=false;status()}}
setInterval(()=>{if(document.visibilityState==='visible'&&URL_&&id){if(!es||es.readyState===2)listen();if(Object.keys(q).length)flush()}},5000);
addEventListener('online',()=>{listen();flush()});addEventListener('offline',()=>{live=false;status()});
let hid=0;document.addEventListener('visibilitychange',()=>{if(document.hidden)hid=Date.now();else if(Date.now()-hid>20000)listen()});

// the same small interface the page already uses
const meta=()=>({fromCache:!known});
const sub=(f,make)=>{let old;const g=()=>{const s=make(),k=JSON.stringify([s.sig,s.metadata]);if(k!==old){old=k;f(s)}};subs.push(g);g();return()=>subs=subs.filter(x=>x!==g)};
const freeze=v=>v&&JSON.parse(JSON.stringify(v));
const limits={async set(d){if(d.cycle)await write('l/cycle',d.cycle);for(const m in d.limits||{})await write('l/'+m,d.limits[m])},onSnapshot:f=>sub(f,()=>{const l=Object.fromEntries(Object.entries(view.l).filter(([k])=>/^\d{4}-\d\d$/.test(k))),c=view.l.cycle;return{exists:!!(c||Object.keys(l).length),data:()=>({limits:l,cycle:c}),metadata:meta(),sig:[l,c]}})};limits.update=limits.set;
// a short recording, split into pieces small enough for the database rules
window.DKvoice={get(){const m=view.l.voice;if(!m?.n)return null;let d='';for(let i=0;i<m.n;i++){const c=view.l['voice'+i];if(c?.id!==m.id)return null;d+=c.d}return{id:m.id,type:m.type,data:d}},
  async set(d,type){const old=view.l.voice?.n||0,n=d?Math.ceil(d.length/2880):0,id=mint().slice(0,8);if(n>40)throw{size:true};
    if(!n)await write('l/voice',null);for(let i=0;i<n;i++)await write('l/voice'+i,{id,d:d.slice(i*2880,(i+1)*2880)});if(n)await write('l/voice',{id,n,type});for(let i=n;i<old;i++)await write('l/voice'+i,null)},
  onchange(f){let was;subs.push(()=>{const k=DKvoice.get()?.id;if(k!==was){was=k;f()}})},
  // the doubled slash makes the Android app hand this address to the phone's browser
  link:()=>here().replace(location.origin,location.origin+'/')+'#voice-'+code};
// notes for everyone on this budget; each one is small enough for the database rules (800 characters at most)
window.DKnotes={all:()=>Object.entries(view.l).filter(([k,v])=>k.startsWith('note-')&&v?.text).map(([k,v])=>({...v,id:k.slice(5)})).sort((a,b)=>b.at-a.at),
  set:(id,v)=>write('l/note-'+id,v),
  onchange(f){let was;subs.push(()=>{const k=JSON.stringify(DKnotes.all());if(k!==was){was=k;f()}})}};
const list={doc:i=>({set:d=>write('e/'+i,d),delete:()=>write('e/'+i,null)}),onSnapshot:f=>sub(f,()=>{const e=freeze(view.e),docs=Object.keys(e).map(k=>({id:k,data:()=>e[k]}));return{docs,size:docs.length,metadata:meta(),sig:e}})};
const sample=async()=>({text:''});
sample.limits=async()=>({images:{maxCount:10,mediaTypes:['image/png','image/jpeg','image/webp','image/gif','image/bmp']}});
sample.json=async(p,o={})=>{if(!o.images)return{category:'Other'};const out=[],left={in:0,failed:0,edge:0}, seen=new Set;for(const f of o.images){if(o.signal?.aborted)throw{code:'cancelled'};const r=await DKread(f);if(r?.list){left.edge+=r.off.edge;for(const k of['in','failed'])for(const id of r.off.ids[k].filter(id=>!seen.has(k+id)))left[k]++;for(const k of['in','failed'])r.off.ids[k].forEach(id=>seen.add(k+id));out.push(...r.list.map(x=>({...x,file:f})))}else if(r)out.push({...r,file:f})}if(o.signal?.aborted)throw{code:'cancelled'};return{payments:out,left}};
let ready_;const ready=new Promise(r=>ready_=r);
window.claude={use:async n=>{await ready;return({db:{doc:()=>limits,collection:()=>list},user:{id:async()=>'me'},sample})[n]??null}};

/* the code screen */
const copy=async(t,b)=>{let ok=true;try{await navigator.clipboard.writeText(t)}catch{const a=document.createElement('textarea');a.value=t;b.after(a);a.select();ok=document.execCommand('copy');a.remove()}b.textContent=ok?'Copied':'Copy it by hand'};
const msg=()=>`Our budget is in Debt Killer. Open the app, tap "Join with a code" and enter:\n${show(code)}`;
async function begin(c,fresh){const moved=code&&code!==c;code=c;put('dk.code',c);if(moved){raw={l:{},e:{}};q={};memo.clear();known=!URL_;put('dk.seen',0);put('dk.raw',raw);put('dk.q',q)}if(fresh){known=true;put('dk.seen',1)}
  await keys();await emit();listen();flush();status();ready_()}
addEventListener('DOMContentLoaded',()=>{
  const $=i=>document.getElementById(i),D=$('dkpair');
  const screen=n=>{for(const x of['dkstart','dkjoin','dkcode'])$(x).hidden=x!==n;if(!D.open)D.showModal();if(n==='dkcode')$('dkshow').textContent=show(code)};
  D.addEventListener('cancel',e=>{if(!code||$('dkcode').hidden)e.preventDefault()});
  $('dknew').onclick=async()=>{await begin(mint(),true);URL_?screen('dkcode'):D.close()};
  $('dkhave').onclick=()=>{screen('dkjoin');$('dkin').focus()};
  $('dkback').onclick=()=>code?screen('dkcode'):screen('dkstart');
  $('dkform').onsubmit=async e=>{e.preventDefault();const c=tidy($('dkin').value);if(c.length!==20){$('dkerr').textContent='That code is not complete. It has 20 letters and numbers.';return}
    if(!URL_){$('dkerr').textContent='Sharing is not switched on yet.';return}$('dkerr').textContent='';$('dkin').value='';D.close();if(c!==code){const m=!!code;await begin(c,false);if(m)location.reload()}};
  $('dkcopy').onclick=e=>copy(show(code),e.currentTarget);
  $('dksend').onclick=e=>{const t=msg();if(window.Phone?.share)Phone.share(t);else if(navigator.share)navigator.share({text:t}).catch(()=>{});else copy(t,e.currentTarget)};
  $('dkdone').onclick=()=>D.close();$('dkother').onclick=()=>screen('dkjoin');
  $('dkopen').onclick=()=>{$('dkcopy').textContent='Copy code';$('dksend').textContent='Send code';screen('dkcode')};$('dkopen').hidden=!URL_;
  status();const h=location.hash.match(/^#join-([0-9A-Za-z-]+)$/);if(h){history.replaceState(null,'',here());const c=tidy(h[1]);if(c.length===20&&!code&&URL_){begin(c,false);return}}
  const v=location.hash.match(/^#voice-([0-9A-Za-z-]+)$/);if(v&&URL_){history.replaceState(null,'',here());const c=tidy(v[1]);if(c.length===20){if(code&&code!==c){begin(code,false);screen('dkjoin');$('dkin').value=show(c);return}begin(c,false);setTimeout(()=>$('opts').click(),600);return}}
  if(code)begin(code,false);else if(URL_)screen('dkstart');else begin(mint(),true);
  setTimeout(()=>window.DKwarm?.(),2500)});

/* a screenshot shared into the Android app from another app */
window.dkIncoming=(b,type)=>{dispatchEvent(new CustomEvent('dk-image',{detail:new File([un(b)],'shared',{type})}))};
if('serviceWorker'in navigator&&isSecureContext)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
