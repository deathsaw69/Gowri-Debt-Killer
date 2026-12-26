// Reads a payment screenshot on the device itself. Nothing is sent anywhere.
(() => {
const MON='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const pad=n=>String(n).padStart(2,'0');
let worker;
const load=()=>worker??=(async()=>{
  if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/tesseract.min.js';s.onload=ok;s.onerror=no;document.head.append(s)});
  const base=new URL('vendor/',location.href).href;
  return Tesseract.createWorker('eng',1,{workerPath:base+'worker.min.js',corePath:base,langPath:base,gzip:true});
})().catch(e=>{worker=null;throw e});

const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.round(w),height:Math.round(h)});
function scaled(img,w){const k=w/img.width,c=canvas(w,img.height*k),g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(img,0,0,c.width,c.height);return c}

// The rupee sign is often misread as a digit (₹7,899 becomes 37,899), so compare the first symbol with drawn glyphs.
const W=20,H=28;
function norm(src,x,y,w,h){ // crop to ink, resize, unit-length vector
  const g=src.getContext('2d',{willReadFrequently:true});x=Math.max(0,x|0);y=Math.max(0,y|0);w=Math.min(src.width-x,Math.ceil(w));h=Math.min(src.height-y,Math.ceil(h));if(w<3||h<5)return null;
  const d=g.getImageData(x,y,w,h).data,l=new Float32Array(w*h);let lo=255,hi=0;for(let i=0;i<l.length;i++){l[i]=.3*d[i*4]+.59*d[i*4+1]+.11*d[i*4+2];lo=Math.min(lo,l[i]);hi=Math.max(hi,l[i])}
  if(hi-lo<40)return null;let edge=0,n=0;for(let i=0;i<w;i++){edge+=l[i]+l[(h-1)*w+i];n+=2}const light=edge/n>(lo+hi)/2;
  let x0=w,x1=0,y0=h,y1=0;for(let j=0;j<h;j++)for(let i=0;i<w;i++){const v=l[j*w+i]=light?(hi-l[j*w+i])/(hi-lo):(l[j*w+i]-lo)/(hi-lo);if(v>.5){x0=Math.min(x0,i);x1=Math.max(x1,i);y0=Math.min(y0,j);y1=Math.max(y1,j)}}
  if(x1<=x0||y1<=y0)return null;const o=new Float32Array(W*H);let m=0;
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){const a=x0+(i+.5)*(x1-x0+1)/W-.5,b=y0+(j+.5)*(y1-y0+1)/H-.5,p=Math.max(0,Math.floor(a)),q=Math.max(0,Math.floor(b)),P=Math.min(w-1,p+1),Q=Math.min(h-1,q+1),u=Math.max(0,a-p),t=Math.max(0,b-q);
    o[j*W+i]=(l[q*w+p]*(1-u)+l[q*w+P]*u)*(1-t)+(l[Q*w+p]*(1-u)+l[Q*w+P]*u)*t;m+=o[j*W+i]}
  m/=W*H;let s=0;for(let i=0;i<o.length;i++){o[i]-=m;s+=o[i]*o[i]}s=Math.sqrt(s)||1;for(let i=0;i<o.length;i++)o[i]/=s;return o}
let glyphs;
function drawn(){if(glyphs)return glyphs;glyphs=[];for(const f of['400','500','700'])for(const fam of['Roboto,sans-serif','"Google Sans","Noto Sans",sans-serif','Inter,"Open Sans",Arial,sans-serif'])for(const ch of'\u20b90123456789'){
  const c=canvas(90,110),g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,90,110);g.fillStyle='#000';g.font=f+' 72px '+fam;g.textBaseline='alphabetic';g.fillText(ch,18,82);const v=norm(c,0,0,90,110);if(v)glyphs.push([ch,v])}return glyphs}
// Splits the word (and a little to its left) into separate marks by empty columns; true if the leftmost mark is a rupee sign, with the count of marks.
function lead(src,b){const h=b.y1-b.y0,x=Math.max(0,Math.round(b.x0-h*.95)),y=Math.max(0,b.y0-2),w=Math.min(src.width,b.x1+3)-x,H2=Math.min(src.height-y,h+4);if(w<4||H2<6)return null;
  const d=src.getContext('2d',{willReadFrequently:true}).getImageData(x,y,w,H2).data,l=[];let lo=255,hi=0;for(let i=0;i<w*H2;i++){const v=.3*d[i*4]+.59*d[i*4+1]+.11*d[i*4+2];l.push(v);lo=Math.min(lo,v);hi=Math.max(hi,v)}if(hi-lo<40)return null;
  const s2=l.slice().sort((a,b)=>a-b),bg=s2[s2.length>>1],T=(hi-lo)*.35,runs=[];let on=-1;for(let i=0;i<=w;i++){let k=false;if(i<w)for(let j=0;j<H2;j++)if(Math.abs(l[j*w+i]-bg)>T){k=true;break}if(k&&on<0)on=i;if(!k&&on>=0){runs.push([on,i]);on=-1}}
  while(runs.length>1&&runs[1][0]-runs[0][1]>h*.42)runs.shift(); // unrelated ink further left
  if(!runs.length)return null;const[a,z]=runs[0];const tall=runs.filter(([p,q])=>{let t=H2,u=0;for(let j=0;j<H2;j++)for(let i=p;i<q;i++)if(Math.abs(l[j*w+i]-bg)>T){t=Math.min(t,j);u=Math.max(u,j)}return u-t>h*.55}).length;
  return{rupee:isRupee(src,{x0:x+a,x1:x+z,y0:y,y1:y+H2}),tall}}
function isRupee(src,b){const p=1,v=norm(src,b.x0-p,b.y0-p,b.x1-b.x0+2*p,b.y1-b.y0+2*p);if(!v)return false;let r=-1,d=-1;for(const[ch,t]of drawn()){let s=0;for(let i=0;i<v.length;i++)s+=v[i]*t[i];if(ch==='\u20b9')r=Math.max(r,s);else d=Math.max(d,s)}return r>d}

const UNIT={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fourty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function words(text){const m=text.replace(/\s+/g,' ').match(/rupees?\s+([a-z -]+?)\s+only/i);if(!m)return 0;let tot=0,cur=0;for(const w of m[1].toLowerCase().split(/[ -]+/)){if(w in UNIT)cur+=UNIT[w];else if(w==='hundred')cur*=100;else if(w==='thousand'){tot+=cur*1e3;cur=0}else if(/^lakhs?$|^lacs?$/.test(w)){tot+=cur*1e5;cur=0}else if(/^crores?$/.test(w)){tot+=cur*1e7;cur=0}else if(w!=='and')return 0}return tot+cur}

function findDate(text,now){
  const mk=(y,m,d)=>{if(y==null){y=now.getFullYear();if(new Date(y,m,d)>now)y--}else if(y<100)y+=2000;const t=new Date(y,m,d);return t.getMonth()===m&&t.getDate()===d&&t<=now&&y>2015?y+'-'+pad(m+1)+'-'+pad(d):null};
  const mon='(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';let m,r;
  const tries=[[new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?[ -]*'+mon+"(?:[ ,'-]*(20\\d\\d|\\d\\d(?![\\d:.]))(?!\\s*[:.]\\d))?",'ig'),a=>mk(a[3]?+a[3]:null,MON.indexOf(a[2].toLowerCase()),+a[1])],
   [new RegExp('\\b'+mon+'\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:[ ,]*(20\\d\\d))?','ig'),a=>mk(a[3]?+a[3]:null,MON.indexOf(a[1].toLowerCase()),+a[2])],
   [/\b(20\d\d)-(\d\d)-(\d\d)\b/g,a=>mk(+a[1],a[2]-1,+a[3])],[/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d|\d\d)\b/g,a=>mk(+a[3],a[2]-1,+a[1])]];
  for(const[re,f]of tries)while(m=re.exec(text))if(r=f(m))return r;
  const back=/\byesterday\b/i.test(text)?1:/\btoday\b/i.test(text)?0:null;
  if(back!=null){const d=new Date(now);d.setDate(d.getDate()-back);return mk(d.getFullYear(),d.getMonth(),d.getDate())}return null}

const clean=s=>s.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g,'').replace(/\s+/g,' ').trim();
const nice=s=>/[a-z]/.test(s)?s:s.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());

async function read(file,now=new Date()){
  let img;try{img=await createImageBitmap(file)}catch{throw{code:'image_rejected'}}
  const w=await load(), full=scaled(img,Math.min(Math.max(img.width,900),1300)), small=scaled(img,Math.round(full.width*.42));
  await w.setParameters({tessedit_pageseg_mode:'3'});const A=(await w.recognize(full)).data;
  await w.setParameters({tessedit_pageseg_mode:'11'});const B=(await w.recognize(small)).data; // large lone amounts are only seen when shrunk
  const lines=A.lines.map(l=>({t:l.text.trim(),y:l.bbox.y0/full.height})).filter(l=>l.t), text=lines.map(l=>l.t).join('\n'), all=text+'\n'+B.text;
  const hs=A.words.map(x=>x.bbox.y1-x.bbox.y0).sort((a,b)=>a-b), med=(hs[hs.length>>1]||30)/full.height;
  const cands=[];
  for(const[d,src]of[[A,full],[B,small]])for(const l of d.lines)l.words.forEach((x,i)=>{
    let t=x.text.replace(/[|()[\]]/g,''), prev=l.words[i-1]?.text||'', mark=/^(\u20b9|[\u00a5\u20ac]|rs\.?|inr)/i.test(t)||/^(\u20b9|[\u00a5\u20ac]|rs\.?|inr|z|%|&)$/i.test(prev);
    t=t.replace(/^(\u20b9|[\u00a5\u20ac]|rs\.?|inr)/i,'').replace(/[-\/.,]+$/,'');
    if(/^[^\d]\d/.test(t))t=t.slice(1);
    if(!mark&&/^\d/.test(t)){const f=lead(src,x.bbox);if(f?.rupee){mark=true;const n=t.replace(/\D/g,'').length;if(f.tall-1===n-1&&n>1)t=t.slice(1).replace(/^,/,'')}} // rupee sign was read as the first digit
    if(!/^(\d{1,3}(,\d{2,3})*,\d{3}|\d{1,7})(\.\d{1,2})?$/.test(t))return;const v=parseFloat(t.replace(/,/g,''));if(!(v>0))return;
    const lt=l.text, h=(x.bbox.y1-x.bbox.y0)/src.height/med;let s=0;
    if(mark)s+=4;if(/[,.]/.test(t))s+=1.5;s+=Math.min(6,Math.max(0,(h-1.15)*3));
    if(/\b(paid|sent|debited|amount|total|spent|payable|charged)\b/i.test(lt))s+=2.5;if(/grand total|total paid|amount paid|you paid|bill total|to pay/i.test(lt))s+=5;
    if(/bal(ance)?\b|limit|cashback|discount|saved?\b|offer|reward|sub ?total|mrp/i.test(lt))s-=5;
    if(/\b(id|utr|ref|a\/c|ac|card|call|bank|no\.?|otp|ending)\b/i.test(lt)&&!mark)s-=5;if(/[*x]{2,}|\*$/i.test(prev)||/^\*/.test(x.text))s-=6;
    if(/:\d\d|\b(am|pm)\b/i.test(lt)&&!mark)s-=4;if(new RegExp('\\b('+MON.join('|')+')','i').test(lt)&&!mark&&(v<32||v>2000&&v<2100))s-=6;
    cands.push({v,s,mark})});
  for(const a of cands)if(cands.some(b=>b.mark&&b.v!==a.v&&String(a.v).slice(1)===String(b.v)))a.s-=5; // 2455 beside a sure 455
  const sum={};for(const c of cands)sum[c.v]=Math.max(sum[c.v]??-9,c.s)+(c.v in sum?1:0);
  const best=Object.entries(sum).sort((a,b)=>b[1]-a[1])[0], said=words(text);
  const amount=said||(best&&best[1]>=2.5?+best[0]:null);
  if(/\b(failed|declined|unsuccessful|cancelled|reversed|refunded)\b/i.test(all))return null;
  if(/\b(received from|credited to your|money received|you received)\b/i.test(all)&&!/\b(debited|paid to|sent to)\b/i.test(all))return null;
  if(!amount&&!findDate(all,now))return null;
  let payee='';const tr=s=>clean(s.replace(/\s+(on|ref|via|upi)\b.*$/i,'').replace(/[\u20b9%]?\s*[\d,]+(\.\d\d)?\s*$/,'')).slice(0,60);
  const flat=text.replace(/\n/g,' ');let m;
  lines.some((l,i)=>{let k;if(/^(paid|sent|payment|money sent|transferred) to:?$/i.test(l.t))k=lines[i+1]?.t;else if(k=l.t.match(/^(?:(?:paid|sent|payment|transferred) )?to:?\s+(.+)/i))k=k[1];if(k&&!/@|^\W*$/.test(k)){payee=tr(k);return payee.length>1}});
  if(!payee&&(m=flat.match(/\b(?:[Tt]o|TO|at|AT)\s+([A-Z][A-Za-z0-9 &.'-]{2,50}?)\s+(?:[Oo]n|ON|[Rr]ef|UPI|[Vv]ia)\b/)))payee=clean(m[1]);
  if(!payee&&(m=flat.match(/UPI\/[A-Z0-9]+\/\d+\/\s?([A-Za-z][A-Za-z &]{2,40})/)))payee=clean(m[1]);
  payee=nice(payee);
  let note='';const done=lines.findIndex(l=>/\bcompleted\b/i.test(l.t)), to=lines.findIndex(l=>/^to\b/i.test(l.t));
  if(done>0&&to>=0&&done>to){const c=lines.slice(to+1,done).map(l=>clean(l.t)).filter(t=>/[a-z]{3}/i.test(t)&&!/@|^\+?\d|banking name|pay again|\d{4,}/i.test(t));note=c.pop()||''}
  // a label and its value: "Notes: dinner" is "dinner", also when the value sits on the next line
  const LABEL=/^\W*(?:messages?|notes?|remarks?|comments?|descriptions?|narration|purpose|reason|paid for|payment for)\b\s*[:;.\-\u2013]*\s*/i, FIELD=/^\W*(transaction|txn|upi|utr|ref|order|paid|from|to|date|time|status|bank|account|a\/c|amount|total|payment|share|repeat|done|view|need|help|contact|powered|add|edit)\b|@|\d{6,}|generated|signature|do not share/i;
  if(!note)lines.some((l,i)=>{if(!LABEL.test(l.t))return;let v=l.t.replace(LABEL,'');if(!/[a-z\d\u0900-\u0d7f]/i.test(v))v=lines[i+1]?.t||'';if(!FIELD.test(v)&&clean(v).length>1)note=clean(v).slice(0,60);return note});
  else{const i=note.indexOf(':');if(i>=0&&/[a-z\u0900-\u0d7f]{2}/i.test(note.slice(i+1)))note=clean(note.slice(i+1))}
  if(!payee&&!note)for(const l of lines.slice(0,8)){const t=clean(l.t);if(window.guessCat?.(t)&&t.length<40){payee=t;break}}
  const g=window.guessCat||(()=>'' ), cat=g(note)||g(payee);
  const F=.8*img.width/img.height, near=(t,v)=>v&&t.toLowerCase().includes(v.toLowerCase().slice(0,12)), hits=[];
  for(const[d,h]of[[A,full.height],[B,small.height]])for(const l of d.lines){const t=l.text,k=[amount&&t.replace(/[^\d.]/g,'').includes(String(amount))&&'a',near(t,note)&&'n',near(t,payee)&&'p',findDate(t,now)&&'d'].filter(Boolean);if(k.length)hits.push({a:l.bbox.y0/h,b:l.bbox.y1/h,k})}
  let top=0,end=Math.min(1,F),won=0;for(const h of hits){const x=hits.filter(o=>o.a>=h.a&&o.b<=h.a+F), n=[...new Set(x.flatMap(o=>o.k))].reduce((n,k)=>n+({a:3,n:3,p:2,d:1})[k],0);if(n>won||n===won&&h.a<top){won=n;top=h.a;end=Math.max(h.b,...x.map(o=>o.b))}}
  if(won){const u=img.width/img.height;top=Math.max(0,top-.05*u);end=Math.min(1,Math.max(end+.05*u,top+.36*u));for(const l of A.lines){const a=l.bbox.y0/full.height,b=l.bbox.y1/full.height;if(a<top&&b>top)top=Math.max(0,a-.02*u);if(a<end&&b>end)end=Math.min(1,b+.02*u)}} // never slice through a line of text
  return{at:[top,end],date:findDate(all,now),amount,currency:'INR',payee:payee||null,reason:note||(g(payee)?payee:null),category:cat||null}}
window.DKread=read;window.DKwarm=()=>load().catch(()=>{});
})();
