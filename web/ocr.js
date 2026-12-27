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

// ---- a payment history: many payments in one screenshot, one row each ----
// The separate marks (letters, digits, signs) in a strip of the picture, left to right.
function marks(src,x0,y0,x1,y1){const x=Math.max(0,Math.round(x0)),y=Math.max(0,Math.round(y0)),w=Math.min(src.width,Math.round(x1))-x,h=Math.min(src.height,Math.round(y1))-y;if(w<3||h<6)return[];
  const d=src.getContext('2d',{willReadFrequently:true}).getImageData(x,y,w,h).data,l=new Float32Array(w*h);let lo=255,hi=0;for(let i=0;i<l.length;i++){const v=l[i]=.3*d[i*4]+.59*d[i*4+1]+.11*d[i*4+2];lo=Math.min(lo,v);hi=Math.max(hi,v)}if(hi-lo<30)return[];
  const bg=[...l].sort((a,b)=>a-b)[l.length>>1],T=(hi-lo)*.35,out=[];let m=null;
  for(let i=0;i<=w;i++){let a=h,z=-1;if(i<w)for(let j=0;j<h;j++)if(Math.abs(l[j*w+i]-bg)>T){a=Math.min(a,j);z=j}
    if(z>=0){m??={x0:x+i,y0:y+h,y1:y};m.y0=Math.min(m.y0,y+a);m.y1=Math.max(m.y1,y+z+1);m.x1=x+i+1}else if(m){out.push(m);m=null}}return out}
const tint=(src,b)=>{const d=src.getContext('2d',{willReadFrequently:true}).getImageData(b.x0,b.y0,Math.max(1,b.x1-b.x0),Math.max(1,b.y1-b.y0)).data,p=[];for(let i=0;i<d.length;i+=4)p.push([d[i],d[i+1],d[i+2]]);
  const L=c=>.3*c[0]+.59*c[1]+.11*c[2],s=p.slice().sort((a,b)=>L(a)-L(b)),bg=L(s[s.length>>1]),far=p.sort((a,b)=>Math.abs(L(b)-bg)-Math.abs(L(a)-bg)).slice(0,Math.max(4,p.length*.08|0));return far.reduce((o,c)=>o.map((v,i)=>v+c[i]/far.length),[0,0,0])};
const like=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s};
const mid=a=>{const s=a.slice().sort((x,y)=>x-y);return s[s.length>>1]};
const DAY='(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*', MTH='(?:'+MON.join('|')+')[a-z]*\\.?';
const HEAD=new RegExp('^\\W*(?:today|yesterday|(?:'+DAY+'[ ,]*)?\\d{1,2}(?:st|nd|rd|th)?[ -]*'+MTH+"(?:[ ,'-]*(?:20)?\\d\\d)?|(?:"+DAY+'[ ,]*)?'+MTH+"[ ,'-]*(?:\\d{1,2}(?:st|nd|rd|th)?[ ,]*)?(?:20\\d\\d)?|\\d{1,2}[\\/.-]\\d{1,2}[\\/.-](?:20)?\\d\\d)\\W*$",'i');
const TIME=/\b(\d{1,2})[:.](\d{2})\s*([ap])\.?\s?(?:m|rn|n)\b\.?|\b([01]?\d|2[0-3]):([0-5]\d)\b/i;
const clock=t=>{const m=t.match(TIME);if(!m)return'';const h=m[3]?(+m[1]%12)+(/p/i.test(m[3])?12:0):+m[4];return h<24&&+(m[2]||m[5])<60?pad(h)+':'+(m[2]||m[5]):''};
const VERB=/^\W*(?:upi )?(?:payment failed|failed payment|payment|paid|money sent|sent|transferred|transfer|money received|received|refund|cashback|added)\s*(?:to|from|for)\b:?\s*/i;
const IDLE=/^\W*(?:upi(?: (?:payment|transaction|transfer|lite))?|paid|sent|payment|success(?:ful)?|completed|failed|pending|processing|received|debited(?: from)?|credited(?: to)?|view(?: details?)?|repeat|split|pay again|(?:paid )?(?:via|using|from) .*|.*\bbank (?:a\/?c|account).*)\W*$/i;
const TRADE=/\b(pvt|ltd|llp|limited|store|stores|mart|traders?|trading|enterprises?|services?|agency|agencies|technologies|tech|solutions|industries|sons|bros|brothers|foods?|shop|shoppe|studio|centre|center|company|corp|india|online|labs?|parlour|parlor|motors?|electricals?|hardware|textiles?|jewell\w+|associates|foundation|trust|school|college|university|society|association|club)\b/i;
const BILL=/grand total|item total|sub ?total|delivery (?:fee|charge|partner)|\bgst\b|\bmrp\b|bill (?:total|details)|to pay\b|packaging|platform fee|handling|taxes|order (?:id|no|placed|summary)/ig;
const TOTAL=/\btotal\b|\bthis (?:month|week|year)\b|\bbal(?:ance)?\b|\blimit\b/i, SUM=/^\W*(?:money |you(?:'ve)? )?(?:spent|sent|received|paid)\W*(?:in \w+)?\W*$/i;
const IFSC=/^(?:upi|dr|cr|p2[amp]|pay(?:ment)?|hdfc|icic|sbin|utib|yesb|kkbk|punb|barb|cnrb|idib|ubin|ioba|fdrl|indb|idfb|aubl|ratn|pytm|airp|karb|sibl|mahb|cbin|bkid|ucba|ibkl|kvbl|tmbl|ciub|dbss|hsbc|citi|scbl|jaka|nspb|fino|ipos|esfb|usfb|ujvn)\d*$/i;
// words, as lines; words far apart on the same height stay separate
const group=(words,H)=>{const lines=[];for(const x of words.slice().sort((a,b)=>a.bbox.x0-b.bbox.x0)){const b=x.bbox;let best=null,gap=H*1.1;
    for(const l of lines){const e=l.w.at(-1).bbox,o=Math.min(e.y1,b.y1)-Math.max(e.y0,b.y0);if(o>Math.min(e.y1-e.y0,b.y1-b.y0)*.5&&b.x0-e.x1<gap){gap=b.x0-e.x1;best=l}}
    if(best)best.w.push(x);else lines.push({w:[x]})}
  for(const l of lines){l.t=l.w.map(x=>x.text).join(' ').trim();l.x0=l.w[0].bbox.x0;l.x1=l.w.at(-1).bbox.x1;l.y0=Math.min(...l.w.map(x=>x.bbox.y0));l.y1=Math.max(...l.w.map(x=>x.bbox.y1));l.y=(l.y0+l.y1)/2}
  return lines.sort((a,b)=>a.y-b.y)};
function layout(all,full,now){
  const H=mid(all.map(x=>x.bbox.y1-x.bbox.y0));
  // 1. the amounts: a number with the rupee sign or Rs. in front
  const am=[], digits=t=>t.replace(/\D/g,'').length;
  // a number split in two at its comma is one number
  const whole_=l=>{const w=[];for(const x of l.w){const p=w.at(-1);if(p&&/\d[,.]?$/.test(p.text)&&/^[,.]?\d[\d,.]*$/.test(x.text)&&(/[,.]$/.test(p.text)||/^[,.]/.test(x.text))&&x.bbox.x0-p.bbox.x1<H*.5)w[w.length-1]={...p,text:p.text+x.text,bbox:{x0:p.bbox.x0,y0:Math.min(p.bbox.y0,x.bbox.y0),x1:x.bbox.x1,y1:Math.max(p.bbox.y1,x.bbox.y1)},parts:[...(p.parts||[p]),x]};else w.push(x)}l.w=w;return l};
  for(const l of group(all,H).map(whole_))l.w.forEach((x,i)=>{const t=x.text.replace(/[|()[\]]/g,''), before=l.w[i-1]?.text||'';if(!/^\D{0,4}(?:\d[^\d\s,.])?\d[\d,. ]*\D?$/.test(t)||/%$|^\d+[a-z]$|[:\/@]/i.test(t))return;let b=x.bbox;const h=b.y1-b.y0;if(h<H*.55||h>H*2.6)return;
    if(new RegExp('^\\W*'+MTH,'i').test(l.w[i+1]?.text||'')||/^\d{1,4}\W*$/.test(t)&&new RegExp(MTH+'\\W*$','i').test(before))return; // part of a date
    if(/\d{4}\W*$/.test(t)&&!/\d[,.]\d/.test(t)&&/\b(bank|a\/?c|acct?|account|card|ending|wallet|upi|no|x+|savings|current|visa|rupay|mastercard)\b\W*$/i.test(l.w.slice(0,i).map(w=>w.text).join(' ')))return; // an account number
    // the box around the word can stop short, so follow the digits to where they end
    const m=marks(full,b.x0-h*2.4,b.y0-3,b.x1+h*6,b.y1+4);let z=m.findLastIndex(k=>k.x0<b.x1+4);while(z>=0&&m[z+1]&&m[z+1].x0-m[z].x1<h*.3)z++;m.length=z+1;
    const at=m.findIndex(k=>(k.x0+k.x1)/2>=b.x0-1);if(at<0)return;b={...b,x1:Math.max(b.x1,m[z].x1)};
    const big=Math.max(...m.slice(at).map(k=>k.y1-k.y0),1), tall=k=>k.y1-k.y0>=big*.72;let s=at;while(s>0&&at-s<2&&m[s].x0-m[s-1].x1<h*.8)s--;
    const rs=/(?:rs|inr)\W*$/i.test(before+' '+t.match(/^\D*/)[0]);let r=-1, d;for(let k=s;k<=Math.min(at+1,m.length-1)&&r<0;k++)if(tall(m[k])&&isRupee(full,m[k]))r=k;
    const rupee=r>=0;if(rs&&!(rupee&&/\u20b9/.test(t))){r=-1;d=at;while(d<m.length-1&&m.slice(d).filter(tall).length>digits(t))d++}else{if(!rupee){r=m.findIndex((k,n)=>n>=s&&tall(k))}d=r+1}
    const rest=m.slice(d);if(!rest.some(tall))return; // a rupee sign on its own
    const f=r>=0?m[r]:null;am.push({b,parts:x.parts||[x],big,sign:f?m.slice(s,r):[],first:f,rest,y:(b.y0+b.y1)/2,raw:t,rs,rupee:rupee&&!rs,plus:/\+\W*$/.test(before)||/^\+/.test(t),x0:f?f.x0:rest[0].x0,face:f&&norm(full,f.x0-1,f.y0-1,f.x1-f.x0+2,f.y1-f.y0+2)})});
  const most=am.filter(a=>a.rupee||a.rs).map(a=>a.big).sort((a,b)=>b-a), top=mid(most.slice(0,Math.ceil(most.length/2))), sure=am.filter(a=>(a.rupee||a.rs)&&a.big>top*.74);if(sure.length<2)return null; // small print is not the amount
  // the amounts stand in one column and are the same size, so one whose rupee sign is a blur is known by its place
  const right=mid(sure.map(a=>a.b.x1)), left=mid(sure.map(a=>a.x0)), off=f=>mid(sure.map(f)), byR=off(a=>Math.abs(a.b.x1-right))<=off(a=>Math.abs(a.x0-left)), size=mid(sure.map(a=>a.big)), signs=sure.filter(a=>a.face), wide=signs.length?mid(signs.map(a=>a.first.x1-a.first.x0)):0;
  let rows=am.filter(a=>sure.includes(a)||sure.length>2&&(byR?Math.abs(a.b.x1-right):Math.abs(a.x0-left))<full.width*.012&&Math.abs(a.big-size)<size*.2).sort((a,b)=>a.y-b.y);
  rows=rows.filter(a=>!rows.some(o=>o!==a&&Math.abs(o.y-a.y)<H*.6&&o.b.x0<a.b.x0)); // a running balance beside the amount
  for(const a of rows){const f=a.first;if(f&&wide&&f.x1-f.x0>wide*1.4){const x=Math.round(f.x0+wide);a.rest.unshift({...f,x0:x+1});a.first={...f,x1:x}}
    a.unsure=!a.rupee&&!a.rs&&!(a.face&&signs.length&&signs.reduce((n,o)=>n+like(o.face,a.face),0)/signs.length>.6)}
  // 2. the other words
  const taken=new Set(rows.flatMap(a=>a.parts.map(x=>x.bbox))), lines=group(all.filter(({bbox:o})=>!taken.has(o)&&!rows.some(a=>o.x0>a.x0-3&&o.x1<a.b.x1+3&&Math.abs((o.y0+o.y1)/2-a.y)<(a.b.y1-a.b.y0)*.5)),H);
  // 3. a day or month standing on its own is a heading for the rows below it: not tucked under a name
  const gaps=(l,skip)=>{const f=[...lines,...rows.map(a=>a.b)].filter(o=>o!==l&&o!==skip);return[l.y0-Math.max(0,...f.filter(o=>o.y0<l.y0).map(o=>Math.min(o.y1,l.y0))),Math.min(full.height,...f.filter(o=>o.y0>l.y0).map(o=>Math.max(o.y0,l.y1)))-l.y1]};
  for(const l of lines)if(HEAD.test(l.t)){const same=rows.find(a=>Math.abs(a.y-l.y)<H*.8),[up,dn]=gaps(l,same?.b);if(up>H*.42&&up>dn*.6&&(!same||!lines.some(o=>o!==l&&Math.abs(o.y-l.y)<H*2&&/[a-z]{3}/i.test(o.t)&&!HEAD.test(o.t)))){l.head=true;if(same)same.total=true}}
  const first=Math.min(...lines.filter(l=>l.y>full.height*.06&&(clock(l.t)||findDate(l.t,now))).map(l=>l.y0));
  rows=rows.filter(a=>!a.total&&!lines.some(l=>Math.abs(l.y-a.y)<H*.8&&l.x0<a.x0&&(TOTAL.test(l.t)||a.b.y1<first-H*2&&SUM.test(l.t))));
  if(rows.length<2)return null;
  // 4. where one row ends and the next begins: the widest gap between two amounts
  const heads=lines.filter(l=>l.head), body=lines.filter(l=>!l.head&&!junk(l.t)), cut=[];
  for(let i=0;i<rows.length-1;i++){const a=rows[i],z=rows[i+1],h=heads.find(l=>l.y>a.y&&l.y<z.y);if(h){const last=heads.findLast(l=>l.y>a.y&&l.y<z.y),up=Math.max(a.b.y1,...body.filter(l=>l.y<h.y).map(l=>l.y1));cut.push([(up+h.y0)/2,(last.y1+Math.min(z.b.y0,...body.filter(l=>l.y>last.y).map(l=>l.y0)))/2]);continue}
    const iv=[[a.b.y0,a.b.y1],[z.b.y0,z.b.y1],...body.filter(l=>l.y1>a.b.y0&&l.y0<z.b.y1).map(l=>[l.y0,l.y1])].sort((p,q)=>p[0]-q[0]);let end=iv[0][1],best=[-1,(a.y+z.y)/2];for(const[p,q]of iv){if(p-end>best[0]&&(p+end)/2>a.y&&(p+end)/2<z.y)best=[p-end,(p+end)/2];end=Math.max(end,q)}cut.push([best[1],best[1]])}
  // the first and last rows have no neighbour on one side: they are as tall as the others
  const pitch=mid(rows.slice(1).map((a,i)=>a.y-rows[i].y)), over=[], under=[];
  rows.forEach((a,i)=>{const mine=body.filter(l=>l.x0<a.b.x1&&l.y>(i?cut[i-1][1]:a.y-pitch*.75)&&l.y<(i<rows.length-1?cut[i][0]:a.y+pitch*.75));if(i)over.push(a.y-Math.min(a.b.y0,...mine.map(l=>l.y0)));if(i<rows.length-1)under.push(Math.max(a.b.y1,...mine.map(l=>l.y1))-a.y)});
  const ups=mid(over)+H*.7, downs=mid(under)+H*.7;
  const text0=mid(body.filter(l=>/[a-z]{3}.*[a-z]/i.test(l.t)&&rows.some(a=>Math.abs(a.y-l.y)<pitch*.5&&l.x0<a.b.x0)).map(l=>l.x0)); // where the names begin; left of it are only round pictures
  rows.forEach((a,i)=>{const h=heads.filter(l=>l.y<a.y).at(-1);a.top=i?cut[i-1][1]:Math.max(h?h.y1+2:0,a.y-ups);a.end=i<rows.length-1?cut[i][0]:Math.min(full.height,a.y+downs);
    a.lines=body.filter(l=>l.y>a.top&&l.y<a.end&&(l.x0<a.b.x1||clock(l.t)||findDate(l.t,now))&&!(l.x1<text0&&l.t.length<5));
    // two times, or two dates, in one row: the amount between them was not found, so keep the part this amount belongs to
    for(const kind of[l=>clock(l.t),l=>findDate(l.t,now)]){const at=a.lines.filter(kind).filter((l,i,s)=>!i||l.y-s[i-1].y>H*1.5);for(let i=0;i<at.length-1;i++){const p=at[i].y,q=at[i+1].y;if(p<a.top||q>a.end)continue;const iv=a.lines.filter(l=>l.y>=p&&l.y<=q).map(l=>[l.y0,l.y1]).sort((m,n)=>m[0]-n[0]);let end=iv[0][1],best=[-1,(p+q)/2];for(const[m,n]of iv){if(m-end>best[0])best=[m-end,(m+end)/2];end=Math.max(end,n)}
      if(best[1]>a.y)a.end=Math.min(a.end,best[1]);else a.top=Math.max(a.top,best[1])}a.lines=a.lines.filter(l=>l.y>a.top&&l.y<a.end)}
    a.t=a.lines.map(l=>l.t).join('\n');a.own=findDate(a.t,now);a.time=clock(a.t);const d=heads.filter(l=>l.y<a.y&&findDate(l.t,now)).at(-1);a.date=a.own||(d&&findDate(d.t,now))||null;a.said=a.own?a.t:d?.t||''});
  return{H,rows,heads,body,text0,right:Math.max(...rows.map(a=>a.b.x1))}}
// Writing on the page that no word covers: the text reader sometimes skips a whole block.
function missed(L,all,full){const x0=Math.max(0,Math.round(L.text0-4)), x1=Math.min(full.width,Math.round(L.right+L.H)), W=x1-x0, hh=full.height;if(!(W>40))return null;
  const d=full.getContext('2d',{willReadFrequently:true}).getImageData(x0,0,W,hh).data, free=new Uint8Array(W*hh).fill(1), P=5;
  for(const{bbox:b}of all)for(let y=Math.max(0,b.y0-P);y<Math.min(hh,b.y1+P);y++)free.fill(0,y*W+Math.min(W,Math.max(0,b.x0-P-x0)),y*W+Math.max(0,Math.min(W,b.x1+P-x0)));
  const from=Math.max(0,Math.min(...L.rows.map(a=>a.top),...L.heads.map(l=>l.y0))), runs=[];let run=null;
  for(let y=Math.round(from);y<=hh;y++){let n=0;if(y<hh){const row=[];for(let x=0;x<W;x+=3){const i=(y*W+x)*4;row.push(.3*d[i]+.59*d[i+1]+.11*d[i+2])}const bg=mid(row);for(let k=0;k<row.length;k++)if(free[y*W+k*3]&&Math.abs(row[k]-bg)>55)n++}
    if(n>2)run?run[1]=y:run=[y,y];else if(run&&y-run[1]>3){runs.push(run);run=null}}
  const f=runs.filter(r=>r[1]-r[0]>L.H*.45&&r[1]-r[0]<L.H*4);return f.length?[Math.max(0,f[0][0]-L.H*2),Math.min(hh,f.at(-1)[1]+L.H*2)]:null}
// Lists run in order of date, so one that is out of order was misread; its last digits usually tell which day it was.
function order(rows,now){const has=rows.filter(a=>a.date);if(has.length<3)return;let keep=null;
  for(const dir of[1,-1]){const n=has.length,len=Array(n).fill(1),from=Array(n).fill(-1);for(let i=0;i<n;i++)for(let j=0;j<i;j++)if((dir>0?has[j].date>=has[i].date:has[j].date<=has[i].date)&&len[j]+1>len[i]){len[i]=len[j]+1;from[i]=j}
    let k=len.indexOf(Math.max(...len));const s=[];while(k>=0){s.unshift(has[k]);k=from[k]}if(!keep||s.length>keep.s.length)keep={s,dir}}
  if(keep.s.length===has.length||has.length-keep.s.length>has.length*.34)return;
  const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()), day=(s,n)=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d+n)};
  rows.forEach((a,i)=>{if(!a.date||keep.s.includes(a))return;const p=rows.slice(0,i).findLast(o=>keep.s.includes(o))?.date, q=rows.slice(i+1).find(o=>keep.s.includes(o))?.date;let[lo,hi]=keep.dir>0?[q,p]:[p,q];hi??=iso(now);lo??=iso(day(hi,-45));
    const n=String(+a.date.slice(8)), m=a.date.slice(5,7), fit=[];for(let k=0,d=day(lo,0);k<400&&iso(d)<=hi;k++,d=day(lo,k)){const t=String(d.getDate());if(iso(d).slice(5,7)===m&&(t.endsWith(n)||t.startsWith(n)))fit.push(iso(d))}
    a.date=fit.length===1?fit[0]:null;a.odd=true})}
// a clean black-on-white copy of a small part; the paper colour is the edge around the writing
function plain(full,x0,y0,cw,ch){const d=full.getContext('2d',{willReadFrequently:true}).getImageData(x0,y0,cw,ch),L=[];for(let j=0;j<cw*ch;j++)L.push(.3*d.data[j*4]+.59*d.data[j*4+1]+.11*d.data[j*4+2]);
  const bg=mid([...L.slice(0,cw*2),...L.slice(-cw)]);let far=1;for(const v of L)far=Math.max(far,Math.abs(v-bg));for(let j=0;j<cw*ch;j++){const v=255*(1-Math.min(1,Math.abs(L[j]-bg)/far*1.08));d.data[j*4]=d.data[j*4+1]=d.data[j*4+2]=v;d.data[j*4+3]=255}
  const c=canvas(cw,ch);c.getContext('2d').putImageData(d,0,0);return c}
// a line of stray letters and symbols: the reader tripped over a picture or skipped what was there
const junk=t=>!/[a-z]{3}/i.test(t)&&!/\d[,.:\/]?\d/.test(t)&&(t.trim().split(/\s+/).length>2||/[^\w\s.,&'()\/+-]/.test(t)&&t.length>2);
async function readList(w,A,full,img,now){
  let all=A.lines.flatMap(l=>l.words).filter(x=>x.text.trim());if(all.length<6)return null;const text=A.lines.map(l=>l.text).join('\n');
  if(new Set((text.match(BILL)||[]).map(x=>x.toLowerCase())).size>1)return null; // a bill with several amounts is one payment
  const H0=mid(all.map(x=>x.bbox.y1-x.bbox.y0)), odd_=new Set(group(all,H0).filter(l=>junk(l.t)).flatMap(l=>l.w)), vague=all.filter(x=>odd_.has(x)||x.confidence<60&&!/\d[,.]?\d/.test(x.text));let L=layout(all,full,now);const hole=L?missed(L,all.filter(x=>!vague.includes(x)),full):(text.match(new RegExp(TIME.source,'ig'))||[]).length>2?[0,full.height]:null;
  if(hole){const y0=Math.round(hole[0]),c=canvas(full.width,Math.round(hole[1])-y0);c.getContext('2d').drawImage(full,0,-y0);await w.setParameters({tessedit_pageseg_mode:'11'});
    const more=(await w.recognize(c)).data.lines.flatMap(l=>l.words).filter(x=>x.text.trim()&&x.confidence>25).map(x=>({text:x.text,bbox:{x0:x.bbox.x0,x1:x.bbox.x1,y0:x.bbox.y0+y0,y1:x.bbox.y1+y0}}));
    const hit=(a,b)=>{const x=Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0),y=Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0);return x>0&&y>0&&x*y>.25*Math.min((a.x1-a.x0)*(a.y1-a.y0),(b.x1-b.x0)*(b.y1-b.y0))}, firm=all.filter(o=>!vague.includes(o)), add=more.filter(x=>!firm.some(o=>hit(o.bbox,x.bbox))&&!(/^\W*$/.test(x.text)));
    if(add.length){all=all.filter(o=>!vague.includes(o)||!add.some(x=>hit(o.bbox,x.bbox))).concat(add);L=layout(all,full,now)||L}}
  if(!L)return null;const{H,rows,heads,body}=L, g=window.guessCat||(()=>'');
  if(rows.filter(a=>a.own||a.time).length<Math.max(2,rows.length*.55))return null;
  // days as headings: a wider gap with no heading in it hides one that was not read
  const lost=[];if(heads.some(l=>findDate(l.t,now))&&rows.filter(a=>a.own).length<rows.length/2){const d=rows.slice(1).map((a,i)=>({a,p:rows[i],d:a.y-rows[i].y,h:heads.some(l=>l.y>rows[i].y&&l.y<a.y)})),plainly=d.filter(o=>!o.h).map(o=>o.d),over=d.filter(o=>o.h).map(o=>o.d),base=plainly.length?Math.min(...plainly):0,far=over.length?mid(over):0,lim=base&&far>base*1.2?(base+far)/2:far?far*.9:base*1.4;
    for(const o of d)if(!o.h&&o.d>lim){const y0=Math.max(o.p.b.y1,...o.p.lines.map(l=>l.y1))+2,y1=Math.min(o.a.b.y0,...o.a.lines.map(l=>l.y0))-2,x0=Math.min(...heads.map(l=>l.x0)),x1=Math.max(...heads.map(l=>l.x1));if(y1-y0>H*.8)lost.push({t:'',x0,x1:Math.min(full.width,x1+H*4),y0,y1,y:(y0+y1)/2,tall:H,lost:true,w:[]});o.a.gapless=true}}
  const dated=[...new Set([...heads,...lost,...rows.flatMap(a=>{const ls=a.lines.filter(l=>clock(l.t)||findDate(l.t,now));for(const l of ls)for(const o of a.lines)if(o!==l&&Math.abs(o.y-l.y)<H*.5){l.from=Math.min(l.from??l.x0,o.x0);l.to=Math.max(l.to??l.x1,o.x1)}return ls})])];
  if(dated.length){const th=38,step=84,size=l=>l.tall||l.y1-l.y0,X0=l=>l.from??l.x0,X1=l=>l.to??l.x1,wd=Math.max(...dated.map(l=>(X1(l)-X0(l)+2.4*size(l))*th/size(l)))+40,page=canvas(Math.min(2400,wd),dated.length*step+30),pg=page.getContext('2d',{willReadFrequently:true});pg.fillStyle='#fff';pg.fillRect(0,0,page.width,page.height);pg.imageSmoothingQuality='high';
    dated.forEach((l,i)=>{const h=size(l),x0=Math.max(0,Math.round(X0(l)-h*1.2)),y0=Math.max(0,Math.round(l.y0-4)),cw=Math.min(full.width-x0,Math.round(X1(l)-x0+h*.6)),ch=Math.min(full.height-y0,Math.round(l.y1-l.y0+8));const k=Math.min(th/h,(page.width-30)/cw,(step-6)/ch);pg.drawImage(plain(full,x0,y0,cw,ch),15,20+i*step,cw*k,ch*k);l.at_=20+i*step+ch*k/2});
    await w.setParameters({tessedit_pageseg_mode:'6'});const T=(await w.recognize(page)).data.lines;
    for(const l of dated){let t=T.filter(o=>Math.abs((o.bbox.y0+o.bbox.y1)/2-l.at_)<step*.42).map(o=>o.text).join(' ');
      if(findDate(l.t,now)&&!findDate(t,now)){const c=canvas(page.width,step+30);const cg=c.getContext('2d');cg.fillStyle='#fff';cg.fillRect(0,0,c.width,c.height);cg.drawImage(page,0,Math.round(l.at_-step/2),page.width,step,0,15,page.width,step);await w.setParameters({tessedit_pageseg_mode:'7'});t=(await w.recognize(c)).data.text;await w.setParameters({tessedit_pageseg_mode:'6'})}
      const d1=findDate(l.t,now),d2=findDate(t,now),c1=clock(l.t),c2=clock(t),wk=(d,s)=>{const m=s.match(/\b(sun|mon|tue|wed|thu|fri|sat)/i);return d&&m?'sunmontuewedthufrisat'.indexOf(m[1].toLowerCase())/3===new Date(d+'T12:00').getDay():null};
      if(d1&&d2&&d1!==d2){const a=wk(d1,l.t),b=wk(d2,t);l.date=a&&!b?d1:b&&!a?d2:d2.slice(8)>d1.slice(8)&&String(+d2.slice(8)).endsWith(String(+d1.slice(8)))?d2:d1;l.odd=!(a||b)}else{l.date=d1||d2;l.odd=!!d1&&!d2}
      l.time=c1&&c2&&c1!==c2?(c2.replace(/^0/,'').length>c1.replace(/^0/,'').length?c2:c1):c1||c2}
    for(const l of lost)if(l.date)heads.push(l);heads.sort((a,b)=>a.y-b.y);
    for(const a of rows){const own=a.lines.find(l=>l.date&&dated.includes(l)),h=heads.filter(l=>l.y<a.y&&l.date).at(-1);a.own=own?.date||null;a.date=a.own||h?.date||null;a.odd=(own||h)?.odd;a.time=a.lines.find(l=>l.time)?.time||a.time}
    // still no heading in that gap: the day of the rows below it is a guess
    let guess=false;rows.forEach((a,i)=>{const h=i?heads.some(l=>l.date&&l.y>rows[i-1].y&&l.y<a.y):true;if(h)guess=false;else if(a.gapless)guess=true;if(guess&&!a.own)a.odd=true})}
  order(rows,now);
  // 5. read the digits once more on their own, without the rupee sign, stacked in one clean picture
  const dh=44,gap=52,sheet=canvas(Math.max(...rows.map(a=>(a.b.x1-a.rest[0].x0)*dh/a.big))+90,rows.length*(dh+gap)+gap),sg=sheet.getContext('2d',{willReadFrequently:true});sg.fillStyle='#fff';sg.fillRect(0,0,sheet.width,sheet.height);sg.imageSmoothingQuality='high';
  rows.forEach((a,i)=>{const ds=a.rest.filter(k=>k.x0<a.b.x1+3);if(!ds.length)return;a.ds=ds;const x0=ds[0].x0-2,x1=ds.at(-1).x1+2,y0=Math.min(...ds.map(k=>k.y0))-3,y1=Math.max(...ds.map(k=>k.y1))+3,cw=x1-x0,ch=y1-y0,c=plain(full,x0,y0,cw,ch);const k=dh/a.big;sg.drawImage(c,30,gap+i*(dh+gap)-3*k,cw*k,ch*k);a.count=ds.filter(k=>k.y1-k.y0>=a.big*.72).length});
  await w.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'0123456789.,'});const D=(await w.recognize(sheet)).data;await w.setParameters({tessedit_char_whitelist:''});
  const value=t=>{t=t.replace(/\s/g,'').replace(/^[.,]+|[.,]+$/g,'');const m=t.match(/^([\d,.]*?)(?:[.,](\d\d))?$/);if(!m)return 0;const[,a,c]=m,n=a.replace(/\D/g,'');return n?+(n+(c?'.'+c:'')):0};
  // where the two readings differ, compare the shape of each digit with drawn ones; two out of three win, and the first reading must agree
  const count=t=>t.replace(/\D/g,'').length, shape=k=>{const v=norm(full,k.x0-1,k.y0-1,k.x1-k.x0+2,k.y1-k.y0+2);if(!v)return'?';let best='?',top=0;for(const[ch,t]of drawn()){if(!/\d/.test(ch))continue;const n=like(v,t);if(n>top){top=n;best=ch}}return best};
  for(const[i,a]of rows.entries()){const y=gap+i*(dh+gap)+dh/2;a.got=D.lines.filter(l=>Math.abs((l.bbox.y0+l.bbox.y1)/2-y)<(dh+gap)*.45).map(l=>l.text).join('').trim();if(!a.ds)continue;const raw=a.raw.replace(/^\D+/,'').replace(/\D+$/,'');let k=raw.length;for(let n=0;k>0&&n<a.count;)if(/\d/.test(raw[--k]))n++;a.one=raw.slice(k);
    const same=(p,q)=>p&&q&&value(p)===value(q)&&value(p)>0;if(same(a.got,a.one)&&count(a.got)===a.count){a.sure=true;continue}
    const tall=a.ds.filter(k=>k.y1-k.y0>=a.big*.72), n=tall.length, dot=n>2&&a.ds.filter(k=>k.y1-k.y0<a.big*.72&&k.x0>tall[n-3].x1-1&&k.x1<tall[n-2].x0+1).length>0, sh=tall.map(shape).join(''), third=dot?sh.slice(0,-2)+'.'+sh.slice(-2):sh;a.third=third;
    if(same(third,a.one)&&count(third)===a.count){a.got=a.one;a.sure=true}else if(same(third,a.got)&&count(third)===a.count)a.sure=count(a.one)!==a.count;else a.got=[a.one,a.got].find(t=>count(t)===a.count&&value(t))||a.got}
  // 6. what each row says
  const out=[],off={in:0,failed:0,edge:0,ids:{in:[],failed:[]}}, skip=(k,a,v)=>{off[k]++;off.ids[k].push([a.date,a.time,v].join())};
  rows.forEach((a,i)=>{let v=value(a.got||'');const doubt=a.unsure||!a.sure;if(!v)v=value(a.raw.replace(/^\D+/,''));
    const c=tint(full,{x0:Math.round(a.x0),y0:Math.round(a.b.y0),x1:Math.round(a.b.x1),y1:Math.round(a.b.y1)}), green=c[1]-c[0]>38&&c[1]-c[2]>18;
    const plus=a.plus||a.sign.some(k=>k.y1-k.y0>a.big*.3&&k.x1-k.x0>a.big*.3), t=a.t+' '+body.filter(l=>l.y>a.top&&l.y<a.end).map(l=>l.t).join(' ');
    if(/\b(failed|declined|unsuccessful|cancelled|reversed|pending|processing)\b/i.test(t)){skip('failed',a,v);return}
    if(plus||green||/\b(received|credited|refund(?:ed)?|cashback)\b|\/CR\/|\bcr\b/i.test(t)){skip('in',a,v);return}
    let who='',why='';const code=a.t.replace(/\n/g,' ').match(/\b(?:UPI|IMPS|NEFT|POS|ATM|MB|IB)\s?[\/-].{6,}/i);
    if(code)who=nice(clean(code[0].split(/[\/-]/).slice(1).map(x=>x.trim()).find(x=>/[a-z]{3}/i.test(x)&&!/\d{4,}|@/.test(x)&&!IFSC.test(x))||''));
    else for(const l of a.lines){const m=l.t.match(/^\W*(?:messages?|notes?|remarks?|comments?|for)\b\s*[:;.\-\u2013]\s*(\S.+)/i);if(m){why=clean(m[1]);continue}
      if(who||HEAD.test(l.t))continue;let k=l.t.replace(VERB,'').replace(new RegExp('\\s*(?:\\btoday|\\byesterday|\\b\\d{1,2}(?:st|nd|rd|th)?[ -]*'+MTH+').*$','i'),'').replace(TIME,'');k=clean(k);if(!/[a-z]{2}/i.test(k)||IDLE.test(k)||junk(k)||/@|\d{6,}|^(?:paid|sent|received|payment|debited|credited|to|from)\b\W*\w{0,2}$/i.test(k))continue;who=k;
      const next=a.lines[a.lines.indexOf(l)+1];if(next&&l.x1>a.b.x0-H*5&&Math.abs(next.x0-l.x0)<H*.4&&next.y-l.y<H*2.2&&!clock(next.t)&&!findDate(next.t,now)&&!IDLE.test(next.t))who+=' '+clean(next.t)}
    who=nice(who.slice(0,60));if(!v||!who&&(i===0||i===rows.length-1)||!a.date&&i===rows.length-1&&a.end>=full.height-H){off.edge++;return}
    const near=a.date||rows.slice(i+1).find(o=>o.date)?.date||rows.slice(0,i).findLast(o=>o.date)?.date||null;
    const ys=[a.b.y0,a.b.y1,...a.lines.flatMap(l=>[l.y0,l.y1])], padY=H*1.1;
    out.push({at:[Math.max(a.top,Math.min(...ys)-padY)/full.height,Math.min(a.end,Math.max(...ys)+padY)/full.height],date:near,time:a.time,amount:v,currency:'INR',payee:who||null,reason:why||(who&&(g(who)||TRADE.test(who))?who:null),category:g(why)||g(who)||null,check:[doubt&&'amount',(!a.date||a.odd)&&'date'].filter(Boolean)})});
  for(const a of rows){const n=a.lines.filter(l=>clock(l.t)).length;if(n>1)off.edge+=n-1}
  // a line with a time or date that belongs to no row is a payment whose amount was not found
  let last=-1e9;for(const l of body)if(l.y>Math.max(full.height*.07,heads[0]?.y||0)&&(clock(l.t)||findDate(l.t,now))&&!rows.some(a=>l.y>a.top&&l.y<a.end)&&l.y-last>H*2.5){off.edge++;last=l.y}
  return out.length+off.in+off.failed>1?{list:out,off}:null}

// "Yesterday" means the day before the screenshot was taken; its name, or the file's own date, usually tells when that was
function taken(f){const t=new Date(),ok=d=>d&&!isNaN(d)&&d<=t&&d.getFullYear()>2015,m=(f.name||'').match(/(20\d\d)[-_.]?([01]\d)[-_.]?([0-3]\d)(?:[-_. T]*(?:at[-_. ]*)?([0-2]\d)[-_.:]?([0-5]\d))?/);
  if(m){const d=new Date(+m[1],m[2]-1,+m[3]);if(ok(d)&&d.getMonth()===m[2]-1)return d.toDateString()===t.toDateString()?t:new Date(+m[1],m[2]-1,+m[3],23,59)}const l=f.lastModified&&new Date(f.lastModified);return ok(l)?l:t}

async function read(file,now=taken(file)){
  let img;try{img=await createImageBitmap(file)}catch{throw{code:'image_rejected'}}
  const w=await load(), full=scaled(img,Math.min(Math.max(img.width,900),1300)), small=scaled(img,Math.round(full.width*.42));
  await w.setParameters({tessedit_pageseg_mode:'3'});const A=(await w.recognize(full)).data;
  const many=await readList(w,A,full,img,now);if(many)return many;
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
  const say=A.lines.map(l=>l.text), i=say.findIndex(l=>findDate(l,now)), time=i<0?'':clock(say[i])||(say[i+1]&&!/\d{1,2}:\d\d\D{0,4}$/.test(say[i])?clock(say[i+1]):'');
  return{at:[top,end],date:findDate(all,now),time,amount,currency:'INR',payee:payee||null,reason:note||(g(payee)?payee:null),category:cat||null}}
window.DKread=read;window.DKwarm=()=>load().catch(()=>{});
})();
