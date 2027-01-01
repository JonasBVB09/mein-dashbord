import { ready, resume, login, logout, problem, account, changePassword, onSignedOut } from './sync.js';
import * as motion from './motion.js';
import woche from './woche.js';
import { places, weather, retry } from './extras.js';
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const ic=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`,tile=(c,n)=>`<span class="tile" style="background:var(--${c})">${ic(n)}</span>`;
const p2=n=>String(n).padStart(2,'0'),iso=d=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`,day=s=>{const[a,b,c]=s.split('-');return new Date(a,b-1,c)};
const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x},today=()=>iso(new Date()),diff=(a,b)=>Math.round((day(b)-day(a))/864e5);
const df=(s,o)=>day(s).toLocaleDateString('de-DE',o),short=s=>df(s,{weekday:'short',day:'numeric',month:'long'}).replace('.,',',');
const nf=(n,x=2)=>Number(n).toLocaleString('de-DE',{maximumFractionDigits:x}),pct=n=>(n>=.05?'+':n<=-.05?'−':'')+Math.abs(n).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %';
const num=s=>{const n=parseFloat(String(s).replace(',','.'));return isFinite(n)?n:null},hm=x=>`${p2(Math.floor(x))}:${p2(Math.round(x%1*60))}`;
const DAYS=['Push','Pull','Beine'],ARTEN_TAG=[...DAYS,'Cardio','Rest'],TAGFARBE={Push:'coral',Pull:'blue',Beine:'gold',Cardio:'mint',Rest:'rest'};
const AREAS=[['heute','Heute','house','paper'],['gym','Training','dumbbell','green'],['kalender','Kalender','calendar-days','coral'],['verlauf','Verlauf','chart-line','blue'],['fitness','Health','activity','pink'],['woche','Woche','chart-column','green','desk'],['mehr','Mehr','ellipsis','paper']];

let sync={},S={},db=null,st='load',view='heute',sub='',gday=null,mon=0,range=125,sort='',frange=7,form=null,tt;
const list=t=>Object.entries(S).filter(([,v])=>v.t===t).map(([id,v])=>({id,...v})),exs=d=>list('ex').filter(e=>!e.weg&&(!d||e.day===d)).sort((a,b)=>a.ord-b.ord);
const toast=(t,undo)=>{clearTimeout(tt);$('toast').innerHTML=`<span>${esc(t)}</span>`+(undo?'<button class="btn d" id="undo" style="min-height:38px">Rückgängig</button>':'<i></i>');$('toast').hidden=false;if(undo)$('undo').onclick=()=>{undo();$('toast').hidden=true};tt=setTimeout(()=>$('toast').hidden=true,undo?7000:3500)};
// Eigene Änderungen haben 3 Sekunden Vorrang, weil der Abgleich kurz noch den alten Stand liefern kann. Danach gilt der Speicher.
const q={},mine={};let raw={};
function mix(){S={...raw};for(const[id,w]of Object.entries(mine))if(w.v)S[id]=w.v;else delete S[id]}
function settle(id,w){if(mine[id]!==w)return;delete mine[id];const old=JSON.stringify(S[id]);mix();if(JSON.stringify(S[id])!==old)render()}
function save(id,v){ // v === null löscht; ein Schreibvorgang je Dokument zur Zeit
  if(v)S[id]=v;else delete S[id];render();
  if(!db){toast('Nicht gespeichert, der Speicher ist gerade nicht erreichbar');return}
  const w=mine[id]={v};
  q[id]=(q[id]||Promise.resolve()).then(()=>v?db.doc('dash/'+id).set(v):db.doc('dash/'+id).delete()).then(()=>setTimeout(settle,3000,id,w)).catch(()=>{settle(id,w);toast('Speichern hat nicht geklappt, bitte noch einmal versuchen')});
}
const del=(id,t)=>{const old=S[id];save(id,null);toast(t,()=>save(id,old))};

// Formkurve: durchschnittliche Steigerung je Übung und Körpergewicht, jeweils in Prozent seit Beginn des Zeitraums
// Entfernte Übungen bleiben mit weg:<Datum> gespeichert, damit ihr Anteil an der Kurve erhalten bleibt. exs() lässt sie aus.
// Eine Änderung noch am ersten Tag zählt als Fortschritt, der Startwert rückt dann auf den Tag davor
function hist(e){const L=list('log').filter(l=>l.ex===e.id),h={};h[L.some(l=>l.date===e.since&&l.kg!==e.start)?iso(add(day(e.since),-1)):e.since]=e.start;for(const l of L)h[l.date]=l.kg;return Object.entries(h).sort((a,b)=>a[0]<b[0]?-1:1)}
// Kalenderwoche wie in Deutschland üblich: Der Donnerstag entscheidet, zu welchem Jahr eine Woche gehört
const kw=s=>{const d=day(s),t=add(d,3-(d.getDay()+6)%7);return 1+Math.floor(diff(`${t.getFullYear()}-01-01`,iso(t))/7)};
const at=(h,d)=>{let v=h[0][1];for(const[x,k]of h)if(x<=d)v=k;return v};
const mid=(h,d)=>{const i=h.findIndex(x=>x[0]>=d);if(i<0)return h.at(-1)[1];if(i===0||h[i][0]===d)return h[i][1];const[a,b]=[h[i-1],h[i]];return a[1]+(b[1]-a[1])*diff(a[0],d)/diff(a[0],b[0])};
const weights=()=>list('kg').map(w=>[w.date,w.kg]).sort((a,b)=>a[0]<b[0]?-1:1);
// Jede Übung zählt gleich viel. Von Tag zu Tag kommt der Durchschnitt der Änderungen dazu, gerechnet über die Übungen, die es gerade gibt.
// Eine neue oder entfernte Übung ändert deshalb nur, was danach kommt, und die Kurve springt nicht.
// Zu 0 kg (ohne Zusatzgewicht) gibt es keine Prozentzahl, der Schritt von oder auf 0 zählt deshalb nicht.
function kraft(E,D,k0){
  const L=E.map(e=>({...e,z:at(e.h,D[k0])||e.h.find(x=>x[1]>0)?.[1]})).filter(e=>e.z>0);let s=0;
  return D.map((b,i)=>{if(i<k0)return null;if(i===k0)return 0;const a=D[i-1],A=L.filter(e=>e.h[0][0]<=a&&!(e.weg<b));if(A.length)s+=A.reduce((t,e)=>t+((at(e.h,b)||at(e.h,a)||e.z)-(at(e.h,a)||at(e.h,b)||e.z))/e.z,0)/A.length*100;return s})}
function curve(){
  const E=list('ex').filter(e=>e.kg!=null&&e.start!=null).map(e=>({h:hist(e),weg:e.weg})),W=weights(),all=[...new Set([...E.flatMap(e=>e.h),...W].map(x=>x[0]))].sort();
  if(all.length<2){const K=[0,.9,1.6,2.1,3.4,4,5.3,5.8,7.2,8.3,9,10.7,11.9],B=[0,.2,.1,.4,.6,.5,.9,1,1.3,1.4,1.6,1.8,2];return{demo:1,D:K.map((_,i)=>iso(add(new Date(),7*(i-12)))),K,B}}
  const from=iso(add(new Date(),-range)),D=[...new Set([from>all[0]?from:all[0],...all.filter(d=>d>from),today()])].sort();
  const rel=(f,i=0)=>{const z=f(D[i]);return D.map((d,j)=>j<i?null:z?(f(d)/z-1)*100:0)};
  // Kraft beginnt erst am Tag des ersten Trainingseintrags, davor gibt es keine Werte
  const k0=E.length?D.findIndex(d=>d>=E.map(e=>e.h[0][0]).sort()[0]):0,w0=W.length?D.findIndex(d=>d>=W[0][0]):0,B=W.length?rel(d=>mid(W,d),w0):null,K=E.length?kraft(E,D,k0):null,n=D.length-1;
  const Ba=B&&D.map((d,i)=>i<w0?null:mid(W,d));
  return{D,K,B,k0,w0,Ba,dK:K&&k0<n?K[n]:null,dB:B&&w0<n?Ba[n]-Ba[w0]:null,grow:K&&k0<n?(B&&w0<=k0?((1+K[n]/100)/(mid(W,D[n])/mid(W,D[k0]))-1)*100:K[n]):null,both:B&&w0<=k0}
}
const r1=n=>Math.round(n*10)/10,kgd=n=>n==null||!r1(n)?'':` ${n>0?'+':'−'}${nf(Math.abs(n),1)} kg`;
const arr=n=>`<svg class="i ar" viewBox="0 0 24 24" role="img" aria-label="${n>0?'gestiegen um':'gesunken um'}"><path d="${n>0?'M12 20V4M5 11l7-7 7 7':'M12 4v16M5 13l7 7 7-7'}"/></svg>`;
const stat=(l,d,from,now,x='kg')=>`<div><b>${l}</b><div class="big r" style="font-size:46px;gap:6px;margin:6px 0 5px">${d!=null&&r1(d)?arr(d)+nf(Math.abs(d),1)+' '+x:now}</div><div class="s" style="font-weight:600">${d!=null&&r1(d)?`${x==='kg'?`jetzt ${now}`:'im Schnitt je Übung'}, seit ${df(from,{day:'numeric',month:'long'})}`:d!=null?'unverändert seit '+df(from,{day:'numeric',month:'long'}):now==='Offen'?'Noch nichts eingetragen':'Der Verlauf startet mit deiner nächsten Änderung'}</div></div>`;
// Kleine Kurve eines Gewichts über die Zeit
function mini(P){const v=P.map(p=>p[1]),lo=Math.min(...v),hi=Math.max(...v),n=diff(P[0][0],P.at(-1)[0])||1,X=p=>8+diff(P[0][0],p[0])*324/n,Y=p=>hi===lo?35:62-(p[1]-lo)*54/(hi-lo),z=P.at(-1);
  return`<svg viewBox="0 0 340 70" style="display:block;width:100%;margin-top:8px;overflow:visible" aria-hidden="true"><polyline points="${P.map(p=>X(p)+','+Y(p)).join(' ')}" fill="none" stroke="var(--green)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(z)}" cy="${Y(z)}" r="5" fill="var(--green)"/></svg>`}
// Verlauf im Eingabefenster: kleine Kurve und alle Änderungen, neueste zuerst. P = [[Datum, kg, id zum Löschen]]
function past(P){
  if(P.length<2)return'<p class="m s" style="margin-top:20px">Der Verlauf erscheint hier, sobald sich das Gewicht zum ersten Mal ändert.</p>';
  const v=P.map(p=>p[1]),d=v.at(-1)-v[0];
  return`<div class="r sp" style="margin-top:24px"><b>Verlauf</b><span class="r nw" style="gap:4px;font-weight:700">${r1(d)?arr(d)+nf(Math.abs(d))+' kg':'unverändert'}</span></div>${mini(P)}<div class="past">${P.map((p,i)=>`<div class="li r"><span class="g m s">${df(p[0],{day:'numeric',month:'short',year:'numeric'})}</span><b class="nw">${i&&p[1]!==v[i-1]?nf(v[i-1])+' → ':''}${nf(p[1])} kg</b>${p[2]?`<button type="button" class="ib m" data-past="${p[2]}" aria-label="${nf(p[1])} kg vom ${df(p[0],{day:'numeric',month:'long'})} löschen">${ic('x')}</button>`:'<span style="width:34px"></span>'}</div>`).reverse().join('')}</div>`}
const pastOf=f=>f.k==='kg'?past(weights().map(([d,k])=>[d,k,'kg-'+d])):f.k==='ex'&&S[f.id]?.start!=null?past(hist({id:f.id,...S[f.id]}).map(([d,k])=>[d,k,S[`log-${f.id}-${d}`]&&`log-${f.id}-${d}`])):'';
function delPast(id){
  const f=form,l=S[id],e=l.t==='log'&&S[l.ex];close();save(id,null);
  if(e){const kg=hist({id:l.ex,...e}).at(-1)[1];if(kg!==e.kg)save(l.ex,{...e,kg})}
  toast('Eintrag gelöscht',()=>{save(id,l);if(e)save(l.ex,e)})}
function draw(el){
  const c=curve(),w=el.clientWidth,h=el.clientHeight,l=50,rr=10,t=30,b=26;if(!w)return;
  const V=[...(c.K||[]),...(c.B||[]),0].filter(v=>v!=null);let lo=Math.min(...V),hi=Math.max(...V,lo+2);const step=[1,2,5,10,20,50,100].find(s=>(hi-lo)/s<=4)||200;lo=Math.floor(lo/step)*step;const bl=c.B?.at(-1),kl=c.K?.at(-1),fall=c.B&&bl<Math.max(...c.B)-.3&&!(kl<bl),px=v=>v*(h-t-b)/(hi-lo);
  // Steht eine Beschriftung unter ihrer Linie, braucht sie Platz über dem Datum
  if((fall||c.K&&c.B&&px(Math.abs(kl-bl))<40)&&px(Math.min(bl,kl??bl)-lo)<30)lo-=step;
  const n=Math.max(1,diff(c.D[0],c.D.at(-1))),X=i=>l+diff(c.D[0],c.D[i])*(w-l-rr)/n,Y=v=>h-b-(v-lo)*(h-t-b)/(hi-lo),P=A=>A.map((v,i)=>v==null?'':`${X(i)},${Y(v)}`).join(' '),fr=Math.max(c.k0||0,c.w0||0);
  let o='';for(let v=lo;v<=hi+.01;v+=step)o+=`<path d="M${l} ${Y(v)}H${w-rr}" stroke="#17181b" stroke-opacity=".18"/><text x="0" y="${Y(v)+5}" opacity=".8">${v>0?'+':v<0?'−':''}${Math.abs(v)} %</text>`;
  if(c.K&&c.B)o+=`<polygon points="${P(c.K.map((v,i)=>i<fr?null:v))} ${c.B.map((v,i)=>i<fr?'':`${X(i)},${Y(v)}`).reverse().join(' ')}" fill="#fff" fill-opacity=".34"/>`;
  if(c.B)o+=`<polyline points="${P(c.B)}" fill="none" stroke="#17181b" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>`;
  if(c.K)o+=`<polyline points="${P(c.K)}" fill="none" stroke="#17181b" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`;
  const e=c.D.length-1,dot=v=>`<circle cx="${X(e)}" cy="${Y(v)}" r="6" stroke="#86c94a" stroke-width="2"/>`,tx=(s,y)=>`<text x="${X(e)}" y="${y}" text-anchor="end" font-weight="750">${s}</text>`;
  const kUp=!c.B||!c.K||c.K[e]>=c.B[e],near=c.K&&c.B&&Math.abs(Y(c.K[e])-Y(c.B[e]))<40;
  if(c.B)o+=dot(c.B[e])+tx('Körpergewicht'+kgd(c.dB),Y(c.B[e])+(fall||near&&kUp?24:-13));if(c.K)o+=dot(c.K[e])+tx('Kraft'+(c.dK!=null&&r1(c.dK)?' '+pct(c.dK):''),Y(c.K[e])+(near&&!kUp?22:-13));
  const dl=s=>df(s,{day:'numeric',month:'short'});o+=`<text x="${l}" y="${h-4}" opacity=".8">${dl(c.D[0])}</text><text x="${w-rr}" y="${h-4}" text-anchor="end" opacity=".8">Heute</text>`;
  el.innerHTML=`<svg style="font:600 14px Figtree,sans-serif" fill="#17181b" role="img" aria-label="${c.demo?'Beispielverlauf der':''} Formkurve">${o}<g></g></svg>`;
  const G=el.querySelector('g');
  el.onpointermove=ev=>{const x=ev.clientX-el.getBoundingClientRect().left;let i=0;c.D.forEach((_,j)=>{if(Math.abs(X(j)-x)<Math.abs(X(i)-x))i=j});
    const s=[dl(c.D[i]),c.K?.[i]!=null&&`Kraft ${pct(c.K[i])}`,c.B?.[i]!=null&&`Gewicht ${c.Ba?nf(c.Ba[i],1)+' kg':pct(c.B[i])}`].filter(Boolean).join(', '),bw=s.length*7.2+20,bx=Math.max(0,Math.min(w-bw,X(i)-bw/2));
    G.innerHTML=`<path d="M${X(i)} ${t-4}V${h-b}" stroke="#17181b" stroke-width="1.5"/><rect x="${bx}" y="-4" width="${bw}" height="28" rx="9"/><text x="${bx+bw/2}" y="15" text-anchor="middle" fill="#fff">${s}</text>`};
  el.onpointerleave=()=>G.innerHTML='';
}
// Körpergewicht in kg über den gewählten Zeitraum. Der letzte Wert davor wird als Startpunkt mitgenommen.
const zielKg=()=>S.zielkg?.kg; // Zielgewicht: zielkg {t:'zielkg',kg,ab}, ab ist das Gewicht, von dem aus der Fortschritt zählt
const zielAb=()=>S.zielkg?.ab??weights()[0]?.[1],amZiel=(a,n,z)=>a>z?n<=z:a<z?n>=z:n===z;
const wPts=()=>{const from=iso(add(new Date(),-range)),W=weights(),i=W.findIndex(w=>w[0]>=from);return i<0?[]:W.slice(Math.max(0,i-1))};
function drawKg(el){
  const P=wPts(),w=el.clientWidth,h=el.clientHeight,l=50,rr=14,t=30,b=26;if(!w||P.length<2)return;
  const v=P.map(p=>p[1]),zk=zielKg();let lo=Math.min(...v,zk??Infinity),hi=Math.max(...v,zk??0);const step=[.5,1,2,5,10,20,50].find(s=>(hi-lo)/s<=4)||100;lo=Math.floor(lo/step)*step;hi=Math.max(Math.ceil(hi/step)*step,lo+step);
  const n=diff(P[0][0],P.at(-1)[0])||1,X=p=>l+diff(P[0][0],p[0])*(w-l-rr)/n,Y=x=>h-b-(x-lo)*(h-t-b)/(hi-lo),dl=s=>df(s,{day:'numeric',month:'short'}),z=P.at(-1);
  let o='';for(let x=lo;x<=hi+.01;x+=step)o+=`<path d="M${l} ${Y(x)}H${w-rr}" stroke="var(--line)"/><text x="0" y="${Y(x)+5}" fill="var(--mut)">${nf(x,1)} kg</text>`;
  if(zk!=null)o+=`<path d="M${l} ${Y(zk)}H${w-rr}" stroke="var(--green)" stroke-width="2.5" stroke-dasharray="7 6"/><text x="${l+6}" y="${Y(zk)-8}" fill="var(--ink)" font-weight="750">Ziel ${nf(zk,1)} kg</text>`;
  o+=`<polyline points="${P.map(p=>X(p)+','+Y(p[1])).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(z)}" cy="${Y(z[1])}" r="6" fill="var(--blue)" stroke="var(--card)" stroke-width="2"/><text x="${l}" y="${h-4}" fill="var(--mut)">${dl(P[0][0])}</text><text x="${w-rr}" y="${h-4}" text-anchor="end" fill="var(--mut)">${z[0]===today()?'Heute':dl(z[0])}</text>`;
  el.innerHTML=`<svg style="font:600 14px Figtree,sans-serif" role="img" aria-label="Körpergewicht von ${nf(v[0],1)} auf ${nf(z[1],1)} kg">${o}<g></g></svg>`;const G=el.querySelector('g');
  el.onpointermove=ev=>{const x=ev.clientX-el.getBoundingClientRect().left,p=P.reduce((a,q)=>Math.abs(X(q)-x)<Math.abs(X(a)-x)?q:a),s=`${dl(p[0])}, ${nf(p[1],1)} kg`,bw=s.length*7.4+20,bx=Math.max(0,Math.min(w-bw,X(p)-bw/2));
    G.innerHTML=`<path d="M${X(p)} ${t-4}V${h-b}" stroke="var(--mut)"/><circle cx="${X(p)}" cy="${Y(p[1])}" r="5" fill="var(--ink)"/><rect x="${bx}" y="-4" width="${bw}" height="28" rx="9" fill="var(--ink)"/><text x="${bx+bw/2}" y="15" text-anchor="middle" fill="var(--dk)">${s}</text>`};
  el.onpointerleave=()=>G.innerHTML=''}
// Fortschritt vom Startgewicht (ohne ab das erste eingetragene) bis zum Ziel, egal ob es nach unten oder oben geht
function zielText(){const z=zielKg(),W=weights();if(z==null||!W.length)return'';const a=zielAb(),n=W.at(-1)[1],rest=Math.abs(n-z),da=amZiel(a,n,z);
  return`<div style="margin-bottom:16px"><div class="r sp" style="margin-bottom:8px"><b>${da?'Zielgewicht erreicht':`Noch ${nf(rest,1)} kg bis ${nf(z,1)} kg`}</b>${da?ic('check'):`<span class="m s nw">Start ${nf(a,1)} kg</span>`}</div><div class="mt gz"><i style="width:${da?100:a===z?0:Math.max(0,Math.min(100,(a-n)/(a-z)*100))}%"></i></div></div>`}
const paint=e=>{(e.classList.contains('kgc')?drawKg:draw)(e);e._go=()=>paint(e);motion.chart(e)},ro=new ResizeObserver(es=>es.forEach(e=>paint(e.target)));

// Fitness: Schritte und Trainings aus Apple Health, gelesen von health/health.js
const ZIEL=10000,goal=()=>S.ziel?.steps||ZIEL,steps=d=>S['steps-'+d],hasFit=()=>Object.keys(S).some(k=>/^(steps|wo)-/.test(k)),int=n=>nf(n,0);
const ARTEN=[[/strength|kraft|\bcore\b|rumpf/i,'Krafttraining'],[/table tennis|tischtennis/i,'Tischtennis'],[/american football/i,'American Football'],[/\brun|lauf|joggen/i,'Laufen'],[/walk|gehen|spazier/i,'Gehen'],[/hik|wander/i,'Wandern'],[/cycling|\bbik|\brad/i,'Radfahren'],[/swim|schwimm/i,'Schwimmen'],[/high.?intensity|hiit|intervall/i,'HIIT'],[/soccer|football|fu(ß|ss)ball/i,'Fußball'],[/ellip|cross.?train/i,'Crosstrainer'],[/\brow|ruder/i,'Rudern'],[/stair|step training|treppe/i,'Treppen'],[/climb/i,'Klettern'],[/box/i,'Boxen'],[/martial/i,'Kampfsport'],[/danc/i,'Tanzen'],[/snowboard/i,'Snowboarden'],[/ski/i,'Skifahren'],[/skat/i,'Skaten'],[/jump rope/i,'Seilspringen'],[/flexib|stretch/i,'Dehnen'],[/cool.?down/i,'Cooldown'],[/cardio/i,'Cardio'],[/^other$|sonstige|andere/i,'Training']];
const art=a=>ARTEN.find(x=>x[0].test(a))?.[1]||a,dur=m=>m<60?m+' Min.':`${Math.floor(m/60)} Std.${m%60?` ${m%60} Min.`:''}`;
const wos=()=>list('wo').sort((a,b)=>a.date+a.at<b.date+b.at?1:-1),woFacts=w=>[dur(w.min),w.km&&nf(w.km)+' km',w.kcal&&int(w.kcal)+' kcal'].filter(Boolean).join(', ');
const monday=()=>iso(add(new Date(),-((new Date().getDay()+6)%7))),ago=d=>{const n=diff(d,today());return n===0?'Heute':n===1?'Gestern':short(d)};
const fitStand=()=>{const L=list('steps').filter(x=>x.at).sort((a,b)=>a.date<b.date?1:-1)[0];return L?`Stand ${L.date===today()?L.at:short(L.date)+', '+L.at}`:''};
function bars(n){ // Schritte der letzten n Tage mit Ziellinie
  const D=[...Array(n)].map((_,i)=>iso(add(new Date(),i-n+1))),V=D.map(d=>steps(d)?.n),z=goal(),hi=Math.max(z*1.15,...V.map(v=>v||0)),lab=n<=7;
  return`<div class="bars${lab?'':' many'}" role="img" aria-label="Schritte der letzten ${n} Tage, Ziel ${int(z)} am Tag"><i class="goal" style="bottom:${z/hi*100}%"><span>Ziel<br>${int(z)}</span></i>${D.map((d,i)=>`<div class="bar" tabindex="0" data-tip="${ago(d)}: ${V[i]==null?'keine Daten':int(V[i])+' Schritte'}"><b style="height:${(V[i]||0)/hi*100}%" class="${V[i]>=z?'ok':''}"></b></div>`).join('')}</div><div class="bl">${D.map((d,i)=>`<span>${lab?df(d,{weekday:'short'}).replace('.',''):i===0||i===n-1||i===Math.floor(n/2)?df(d,{day:'numeric',month:'short'}):''}</span>`).join('')}</div>`}
const meter=x=>`<div class="mt" role="img" aria-label="${Math.round(x*100)} % vom Ziel"><i style="width:${Math.min(100,x*100)}%"></i></div>`;
const goalText=n=>n==null?'Für heute ist noch nichts angekommen':n>=goal()?'Schrittziel erreicht':`Noch ${int(goal()-n)} bis zu deinem Ziel`;
function fitCard(){
  const t=steps(today())?.n,w=wos()[0];
  return`<div class="card fit"><div class="fl">${head('pink','activity','Health','','fitness')}${hasFit()?`<div class="big" style="font-size:48px">${t==null?'–':int(t)}</div><div class="m" style="margin:8px 0 12px">Schritte heute. ${goalText(t)}.</div>${meter((t||0)/goal())}</div><div class="fb">${bars(7)}</div><div class="fw"><b>Letztes Training</b>${w?`<div style="font-size:22px;font-weight:750;margin-top:8px">${esc(art(w.art))}</div><div class="m">${ago(w.date)}, ${w.at}</div><div style="margin-top:6px">${woFacts(w)}</div>`:`<div class="m" style="margin-top:8px">Noch keins angekommen.</div>`}</div>`:`${none('Hier erscheinen deine Schritte und Trainings, sobald das iPhone sie zum ersten Mal schickt.')}</div>`}</div>`}
// Trainings der Uhr im Kalender. Krafttraining und unbekannte Arten fragt die App ab, eindeutiges Cardio zählt von allein.
// Kurzes Cardio ist Aufwärmen, Spaziergänge zählen nicht. Antworten stehen in uhr-<Datum>T<hh-mm> {t:'uhr',date,als}, als:'' heißt nicht eintragen.
const KRAFT=/strength|kraft|\bcore\b|rumpf/i,GEHEN=/walk|gehen|spazier/i,AUFWARM=10,
  CARDIO=/\brun|lauf|jogg|cycling|\bbik|\brad|fahrrad|tennis|badminton|squash|racquet|pickleball|padel|swim|schwimm|high.?intensity|hiit|intervall|soccer|football|fu(ß|ss)ball|basketball|handball|hockey|volleyball|ellip|crosstrainer|\brow|ruder|stair|step training|treppe|jump rope|seilspr|box|martial|kampfsport|danc|tanz|hik|wander|ski|skat|snowboard|cardio/i;
const uhrId=w=>'uhr-'+w.id.slice(3);
function klasse(w){ // 'kraft', 'cardio', '' (zählt nicht) oder '?' (nachfragen)
  const a=S[uhrId(w)]?.als;if(a!=null)return a===''?'':a==='Cardio'?'cardio':'kraft';
  return KRAFT.test(w.art)?'kraft':GEHEN.test(w.art)?'':CARDIO.test(w.art)?(w.min>=AUFWARM?'cardio':''):'?'}
// Der Kalender beginnt mit dem ersten eigenen Eintrag, ältere Trainings der Uhr bleiben draußen
const kalAb=()=>list('done').map(d=>d.date).sort()[0]||iso(add(new Date(),-7)),uhrCardio=d=>d>=kalAb()&&list('wo').some(w=>w.date===d&&klasse(w)==='cardio');
const doneToday=()=>plan(today()),hatCardio=d=>plan(d)==='Cardio'||!!S['done-'+d]?.cardio||uhrCardio(d);
// Offene Fragen der letzten sieben Tage, Krafttraining höchstens einmal am Tag
function offen(){const ab=[kalAb(),iso(add(new Date(),-7))].sort()[1],K=new Set;
  return wos().filter(w=>{if(w.date<ab||w.date>today())return false;const k=klasse(w);if(k==='?')return true;
    if(k!=='kraft'||DAYS.includes(S['done-'+w.date]?.day)||K.has(w.date))return false;K.add(w.date);return true})}
const askCard=()=>{const L=offen();return L.length?`<div class="card ask"><div class="r hd">${tile('pink','activity')}<h2>Was hast du trainiert?</h2></div>${L.slice(0,3).map(w=>`<div class="aq"><div><b>${esc(art(w.art))}</b><div class="m s">${ago(w.date)}, ${w.at}, ${dur(w.min)}</div></div><div class="ab">${[...DAYS,...(klasse(w)==='?'?['Cardio']:[])].map(t=>`<button class="btn p" data-uhr="${w.id}" data-als="${t}" style="--b:var(--${TAGFARBE[t]})">${t}</button>`).join('')}<button class="btn" data-uhr="${w.id}" data-als="">Nicht eintragen</button></div></div>`).join('')}${L.length>3?`<p class="m s" style="margin-top:12px">Danach ${L.length===4?'kommt noch ein Training':`kommen noch ${L.length-3} Trainings`}.</p>`:''}</div>`:''};
// Mehrere Einträge zusammen ändern, mit einem gemeinsamen Rückgängig
function setAll(M,t){const old=Object.fromEntries(Object.keys(M).map(k=>[k,S[k]||null]));for(const[k,v]of Object.entries(M))if(v||S[k])save(k,v);toast(typeof t==='function'?t():t,()=>{for(const[k,v]of Object.entries(old))if(v||S[k])save(k,v)})}
function answer(id,als){const w=S[id]&&{id,...S[id]};if(!w)return;const d=w.date,old=S['done-'+d],M={};
  if(klasse(w)==='?'||!als)M[uhrId(w)]={t:'uhr',date:d,als};
  if(DAYS.includes(als))M['done-'+d]={t:'done',date:d,day:als,...(old?.day==='Cardio'||old?.cardio?{cardio:true}:{})};
  setAll(M,als?`${df(d,{day:'numeric',month:'long'})}: ${als}`:'Wird nicht eingetragen')}
const head=(c,i,t,x='',go='')=>`<div class="r hd">${tile(c,i)}<h2 class="ht">${t}</h2><span class="m s el">${x}</span>${go?`<button class="ib m" data-go="${go}" aria-label="${t} öffnen">${ic('chevron-right')}</button>`:''}</div>`;
const wait=()=>`<p class="m" style="padding:12px 0">${st==='load'?'Deine Daten werden geladen …':st==='off'?'Der Speicher ist gerade nicht erreichbar. Lade die Seite neu.':'Noch nichts eingetragen.'}</p>`;
const none=t=>`<p class="m" style="padding:12px 0">${t}</p>`;
const top_=(t,s,x='')=>`<div class="r sp top"><div><h1>${t}</h1><div class="m" style="margin-top:6px">${s}</div></div>${x}</div>`;
const total=()=>exs().reduce((a,e)=>a+(e.kg||0),0),lastW=()=>weights().at(-1);
const gain=x=>{if(x.kg==null||x.start==null)return'';const h=hist(x),d=h.at(-1)[1]-h[0][1];return r1(d)?`<span class="s no r gain ${d>0?'up':'m'}">${arr(d)}${nf(Math.abs(d))} kg seit ${df(h[0][0],{day:'numeric',month:'long'})}</span>`:''};
const wo=woche({list,hist,at,weights,ic,esc,nf,top_,iso,add,day,diff,today,df,art,klasse});
// Trainingskalender: ein Eintrag je Tag, done-<Datum> {t:'done',date,day}. Frühere und kommende Tage lassen sich ebenso eintragen.
const plan=d=>{const p=S['done-'+d]?.day;return(!p||p==='Rest')&&uhrCardio(d)?'Cardio':p},note=d=>S['tagnotiz-'+d]?.text||''; // Trainingsnotiz: tagnotiz-<Datum> {t:'tagnotiz',date,text}
const dayCell=(d,out)=>{const p=plan(d),c=p!=='Cardio'&&hatCardio(d);return`<button class="dc${out?' out':''}${d===today()?' now':''}" data-form="tag" data-new="${d}" aria-label="${df(d,{weekday:'long',day:'numeric',month:'long'})}: ${p||'nichts eingetragen'}${c?' und Cardio':''}${note(d)?', mit Notiz':''}"><span>${day(d).getDate()}${note(d)?'<em></em>':''}</span>${p?`<b style="background:var(--${TAGFARBE[p]||'rest'})" class="${p==='Rest'?'rs':''}">${esc(p)}</b>${c?'<u></u>':''}`:'<i></i>'}</button>`};
const WTAG=`<div class="cal wt7" aria-hidden="true">${['Mo','Di','Mi','Do','Fr','Sa','So'].map(x=>`<span>${x}</span>`).join('')}</div>`;
// Eigene Ziele: ziele {t:'ziele',gym,cardio,l}, Trainings je Woche und Liter Wasser am Tag. Cardio 0 blendet das Cardio-Ziel aus.
const ziele=()=>({gym:4,cardio:1,l:2,...S.ziele}),zieleText=()=>{const z=ziele();return`${z.gym}-mal Gym, ${z.cardio?z.cardio+'-mal Cardio, ':''}${nf(z.l)} Liter Wasser`};
// Wochenziel: gezählt werden die Einträge im Trainingskalender von Montag bis heute, Rest zählt nicht
const goals=()=>{const Z=ziele(),L=[...Array(7)].map((_,i)=>iso(add(day(monday()),i))).filter(d=>d<=today()),z=(l,n,m,c)=>`<div><div class="r sp"><b>${l}</b><span class="s nw" style="font-weight:650">${n>=m?'<span class="r" style="gap:5px">'+ic('check')+n+' von '+m+'</span>':n+' von '+m}</span></div><div class="zi" style="--c:var(--${c})">${[...Array(m)].map((_,i)=>`<i class="${i<n?'f':''}"></i>`).join('')}</div></div>`;
  return`<button class="zw${Z.cardio?'':' ein'}" data-form="ziele">${z('Gym',L.filter(d=>DAYS.includes(plan(d))).length,Z.gym,'green')}${Z.cardio?z('Cardio',L.filter(hatCardio).length,Z.cardio,'mint'):''}</button>`};
// Muskelgruppen-Check: Farbe je Tag seit dem letzten Training, bis 4 Tage grün, 5 bis 7 orange, ab 8 rot
const AMPEL=['#86c94a','#86c94a','#86c94a','#9bca4b','#b4cb4d','#ffc65c','#ffb150','#ff9d47','#ff6b5e'],GRUPPE={Push:'Brust, Schulter, Trizeps',Pull:'Rücken, Bizeps',Beine:'Beine, Waden'};
const checkCard=()=>`<div class="card chk"><div class="r hd">${tile('green','activity')}<h2>Muskelgruppen-Check</h2></div><div class="ck">${DAYS.map(g=>{const l=list('done').filter(d=>d.day===g&&d.date<=today()).map(d=>d.date).sort().at(-1),n=l?diff(l,today()):null;return`<div style="${n==null?'':`background:${AMPEL[Math.min(n,8)]};color:var(--dk)`}"><b>${g}</b><div class="s" style="margin-top:5px">${n>1?'zuletzt vor':'zuletzt'}</div><div class="cn">${n==null?'–':n===0?'heute':n===1?'gestern':n+' Tagen'}</div><div class="s">${n==null?'Noch nicht eingetragen':n<=4?'Passt':n<=7?'Bald wieder dran':'Wird Zeit'}</div><div class="s nomob">${GRUPPE[g]}</div></div>`}).join('')}</div></div>`;
const weekCard=()=>`<div class="card wkc">${head('coral','calendar-days','Diese Woche','','kalender')}${WTAG}<div class="cal">${[...Array(7)].map((_,i)=>dayCell(iso(add(day(monday()),i)))).join('')}</div>${goals()}</div>`;
// Wasser: wasser-<Datum> {t:'wasser',date,l}
const water=()=>S['wasser-'+today()]?.l||0;
const waterCard=()=>{const l=water(),Z=ziele().l,r=Math.round((Z-l)*100)/100;return`<div class="card solid wat" style="background:var(--teal)"><div class="r hd" style="gap:9px">${ic('droplet')}<h2 class="g">Wasser</h2><button class="s r" data-form="ziele" style="font-weight:650;gap:6px;min-height:44px;margin:-5px 0">Ziel ${nf(Z)} Liter${ic('pencil')}</button></div><div class="r sp"><button class="wb" data-trink="-0.5" aria-label="Einen halben Liter abziehen" ${l?'':'disabled'}>${ic('minus')}</button><div style="text-align:center"><div class="big">${nf(l,1)} l</div></div><button class="wb p" data-trink="0.5" aria-label="Einen halben Liter dazu">${ic('plus')}</button></div><div style="font-weight:650;text-align:center;margin-top:22px">${r>0?`Noch ${nf(r)} Liter`:r===0?'Ziel geschafft':`Ziel geschafft, ${nf(-r)} Liter mehr`}</div></div>`};
// Muskelgruppe: selbst gewählt (mus) oder aus dem Namen der Übung erkannt
const MUSKELN=['Brust','Rücken','Schulter','Trizeps','Bizeps','Beine','Bauch'],MUS=[['Bauch',/bauch(?!lage)(?!.*(curl|beug))|crunch|plank|sit.?up/i],['Beine',/bein|squat|kniebeug|wade|leg|hüft|glute|ausfallschritt|adduk|abduk/i],['Trizeps',/trizeps|dips?\b/i],['Bizeps',/bizeps|curl/i],['Schulter',/schulter|seitheb|frontheb|umgekehrt|reverse|face.?pull/i],['Rücken',/(^|[^d])rücken|rudern|latzug|\blat\b|klimmz|kreuzheb/i],['Brust',/brust|bank|flieg|butterfly/i]];
const guess=e=>MUS.find(x=>x[1].test(e.name))?.[0]||'',mus=e=>e.mus||guess(e)||(e.day==='Beine'?'Beine':'');
// Hinweis „Da geht mehr“: seit drei Wochen gleiches Gewicht, während eine andere Übung derselben Muskelgruppe seitdem gestiegen ist
const STILL=21;
function tip(e){
  const m=mus(e);if(!m||e.kg==null||e.start==null)return null;
  const h=hist(e),i=h.findLastIndex((x,j)=>j&&x[1]!==h[j-1][1]),since=i<0?e.since:h[i][0],n=diff(since,today());if(n<STILL)return null;
  const o=exs().find(x=>x.id!==e.id&&x.start!=null&&mus(x)===m&&hist(x).some((p,j,A)=>j&&p[0]>since&&p[1]>A[j-1][1]));
  return o?{w:Math.floor(n/7),o:o.name,m}:null}
const tipText=t=>`Seit ${t.w} Wochen gleich, bei „${esc(t.o)}“ hast du schon erhöht.`;
const deg=n=>String(n).replace('-','−')+'°';
// Wetterkarte der Startseite, zeigt immer den Ort und sagt, wenn der Wetterdienst nicht antwortet
function wx(){const o=S.ort;if(!o)return st==='ok'?`<button class="card solid wxc r" data-form="ort" style="background:var(--blue)">${ic('cloud-sun')}<span class="g"><b>Wetter</b><br>Ort eintragen</span>${ic('chevron-right')}</button>`:'';
  const{data:w,failed}=weather(o,()=>motion.ruhe(()=>{if(view==='heute'&&!form)render()}));
  return`<div class="card solid wxc" style="background:var(--blue)"><div class="r sp"><h2 class="el">Wetter in ${esc(o.name)}</h2><button class="ib" data-form="ort" aria-label="Ort ändern">${ic('pencil')}</button></div>${w?`<div class="r wxn">${ic(w.icon)}<span class="big">${deg(w.now)}</span><span><b>${w.text}</b><br>${deg(w.lo)} bis ${deg(w.hi)}, ${w.rain} % Regen</span></div><div class="wxd">${w.next.map(d=>`<div><b>${df(d.date,{weekday:'short'}).replace('.','')}</b>${ic(d.icon)}<span class="nw">${deg(d.lo)} bis ${deg(d.hi)}</span></div>`).join('')}</div>`:failed?`<p style="margin:10px 0 14px">Der Wetterdienst ist gerade nicht erreichbar.</p><button class="btn d" data-wx>Noch einmal versuchen</button>`:'<p style="margin-top:10px">Wird geladen …</p>'}</div>`}
const V={
woche(){return wo.view()},
heute(){
  const T=today(),dn=doneToday(),c=curve(),up=exs().filter(tip);
  return top_(['Hallo',esc(S.profil?.name)].filter(Boolean).join(' '),df(T,{weekday:'long',day:'numeric',month:'long'}),`<button class="btn" data-form="kg">${ic('weight')}<span>Gewicht<span class="nomob"> eintragen</span></span></button>`)+`<div class="home">
${askCard()}
<div class="card solid gy" style="background:var(--green);display:flex;flex-direction:column;gap:14px"><div class="r sp" style="align-items:flex-start"><div><h2>Training</h2><div class="big" style="margin-top:10px">${dn||'Dein Plan'}</div><div style="margin-top:8px;font-weight:600">${dn==='Rest'?'heute ist Pause':dn?'heute erledigt':DAYS.slice(0,-1).join(', ')+' und '+DAYS.at(-1)}</div></div><button class="btn d" data-go="gym">Zum Plan</button></div>${up.length?`<button class="tipb r" data-go="gym/${up[0].day}">${ic('trending-up')}<span class="g"><b>Da geht mehr:</b> ${esc(up[0].name)}${up.length>1?` und ${up.length-1} weitere`:''}</span>${ic('chevron-right')}</button>`:''}<div style="margin-top:auto"><div class="r sp"><b>Formkurve</b>${c.demo?'<span class="pill">Beispielverlauf</span>':`<button class="r" data-go="verlauf" style="gap:4px;font-weight:650;min-height:44px;margin:-12px 0">Alle Diagramme ${ic('chevron-right')}</button>`}</div><div class="chart" style="height:200px;margin-top:10px"></div></div></div>
${wx()}
${weekCard()}
${waterCard()}
${checkCard()}
${fitCard()}
${wo.home()}
</div>`},
gym(){
  const dn=doneToday(),sel=[gday,sub,dn].find(d=>DAYS.includes(d))||DAYS[0];
  return top_('Trainingsplan',dn==='Rest'?'Heute ist Pause':dn?`${dn} ist für heute erledigt`:DAYS.slice(0,-1).join(', ')+' und '+DAYS.at(-1),`<button class="btn p" data-form="kg">${ic('weight')}<span>Gewicht<span class="nomob"> eintragen</span></span></button>`)
  +`<div class="only card chips" style="padding:5px" id="seg">${DAYS.map(d=>`<button class="g" data-gday="${d}" aria-pressed="${d===sel}" style="text-align:center">${d}</button>`).join('')}</div>
<button class="card r" data-form="tag" data-new="${today()}">${ic('pencil')}<span class="g"><b>Notiz zum Training heute</b><span class="nt m">${esc(note(today()))||'Zum Beispiel wie es lief oder was wehgetan hat'}</span></span>${ic('chevron-right')}</button>
<div class="three">${DAYS.map(d=>{const L=exs(d),on=d===dn;return`<div class="card ${d===sel?'sel':''}"><div class="r sp hd"><span style="font-size:26px;font-weight:750;letter-spacing:-.02em">${d}</span><button class="btn ${on?'p':''}" data-done="${d}" aria-pressed="${on}" style="min-height:40px">${on?ic('check')+'Erledigt':'Training fertig'}</button></div>${sort===d?L.map((x,i)=>`<div class="li r so"><b class="g">${esc(x.name)}</b>${[[-1,'nach oben','chevron-left',!i],[1,'nach unten','chevron-right',i===L.length-1]].map(([n,l,c,z])=>`<button class="btn" data-hoch="${n}" data-ex="${x.id}" aria-label="${esc(x.name)} ${l}" ${z?'disabled':''}>${ic(c)}</button>`).join('')}</div>`).join(''):L.length?L.map(x=>{const t=tip(x);return`<button class="li ex${t?' tip':''}" data-form="ex" data-id="${x.id}"><b>${esc(x.name)}</b><span class="m s">${x.sets&&x.reps?`${esc(x.sets)} × ${esc(x.reps)}`:x.sets?esc(x.sets)+' Sätze':'Sätze offen'}</span><b class="k">${x.kg==null?'– ':nf(x.kg)} kg</b>${x.note?`<span class="m s no">${esc(x.note)}</span>`:''}${gain(x)}${t?`<span class="no tipl"><span class="tipp r">${ic('trending-up')}Da geht mehr</span><span class="s">${tipText(t)}</span></span>`:''}</button>`}).join(''):wait()}<div class="li r sp fu">${sort===d?'':`<button class="r m" data-form="ex" data-new="${d}">${ic('plus')}Übung hinzufügen</button>`}${L.length>1?`<button class="m" data-sort="${sort===d?'':d}">${sort===d?'Fertig':'Sortieren'}</button>`:''}</div></div>`}).join('')}</div>
<p class="note">Tippe auf eine Übung, um Gewicht, Sätze und Wiederholungen zu ändern. Grün markiert die App Übungen, bei denen du seit mindestens drei Wochen gleich stehst, während du bei derselben Muskelgruppe woanders schon erhöht hast.</p>`},
kalender(){
  const n=new Date(),a=new Date(n.getFullYear(),n.getMonth()+mon,1),z=new Date(n.getFullYear(),n.getMonth()+mon+1,0),s=add(a,-((a.getDay()+6)%7)),len=Math.ceil((diff(iso(s),iso(z))+1)/7)*7,D=[...Array(len)].map((_,i)=>iso(add(s,i))),mm=iso(a).slice(0,7),K=D.filter(d=>d.startsWith(mm)&&d<=today()),N=list('tagnotiz').filter(d=>d.date.startsWith(mm)).sort((a,b)=>a.date<b.date?1:-1);
  return top_('Trainingskalender',df(iso(a),{month:'long',year:'numeric'}),`<div class="r" style="gap:8px"><button class="btn" data-mon="-1" aria-label="Monat zurück" style="padding:0 13px">${ic('chevron-left')}</button>${mon?'<button class="btn nomob" data-mon="0">Heute</button>':''}<button class="btn" data-mon="1" aria-label="Monat vor" style="padding:0 13px">${ic('chevron-right')}</button></div>`)
  +askCard()+`<div class="card">${WTAG}<div class="cal mo">${D.map(d=>dayCell(d,!d.startsWith(mm))).join('')}</div></div><div class="card sumc">${ARTEN_TAG.map(t=>`<div><span class="r" style="gap:8px"><i style="background:var(--${TAGFARBE[t]})"></i>${t}</span><b>${K.filter(d=>t==='Cardio'?hatCardio(d):plan(d)===t).length}</b></div>`).join('')}</div>${N.length?`<div class="card"><h2 class="hd">Notizen</h2>${N.map(x=>`<button class="li" data-form="tag" data-new="${x.date}"><div class="r sp"><b>${df(x.date,{weekday:'short',day:'numeric',month:'long'})}</b><span class="m s">${esc(plan(x.date)||'')}</span></div><div class="nt">${esc(x.text)}</div></button>`).join('')}</div>`:''}<p class="note">Tippe auf einen Tag, um dein Training einzutragen, zu ändern oder eine Notiz zu schreiben. Cardio von deiner Uhr trägt sich selbst ein.</p>`},

verlauf(){
  const c=curve(),w=lastW(),t=total(),rel=c.demo||!c.both||c.grow==null||!r1(c.grow)?null:c.grow,P=wPts();
  const X=exs().filter(e=>e.kg!=null&&e.start!=null).sort((a,b)=>DAYS.indexOf(a.day)-DAYS.indexOf(b.day)||a.ord-b.ord).map(e=>({e,h:hist(e)})),up=X.filter(x=>new Set(x.h.map(p=>p[1])).size>1),same=X.filter(x=>!up.includes(x)),N=wo.counts(8),hi=Math.max(3,...N.map(n=>n.n));
  return top_('Verlauf','Kraft, Gewicht und Trainings',c.demo?'':`<div class="chips rng">${[[28,'4 Wochen'],[125,'4 Monate'],[365,'1 Jahr']].map(([d,l])=>`<button data-range="${d}" aria-pressed="${d===range}">${l}</button>`).join('')}</div>`)
  +`<div class="card solid form" style="background:var(--green)"><div style="display:flex;flex-direction:column;gap:18px"><h2 style="font-size:22px">Formkurve</h2><div class="duo">${stat('Körpergewicht',c.dB,c.D[c.w0||0],w?nf(w[1],1)+' kg':'Offen')}${stat('Kraft, alle Übungen',c.dK,c.D[c.k0||0],t?'0 %':'Offen','%')}</div>${rel!=null?`<p style="margin-top:auto;font-weight:650">Im Verhältnis zu deinem Körpergewicht bist du ${nf(Math.abs(rel),1)} % ${rel>0?'stärker':'schwächer'}.</p>`:''}</div>
<div><div class="r sp" style="flex-wrap:wrap">${c.demo?'<span class="pill">Beispielverlauf</span><span class="s" style="font-weight:600">Deine echte Kurve startet mit dem ersten neuen Eintrag an einem anderen Tag.</span>':'<span class="s" style="font-weight:600">Veränderung in Prozent</span>'}</div><div class="chart" style="margin-top:12px"></div><p class="s m" style="margin-top:6px">Kraft ist der Durchschnitt aller Übungen, jede zählt gleich viel. Nimmst du eine aus dem Plan, bleibt ihr bisheriger Fortschritt in der Kurve.${!c.demo&&c.K&&c.k0===c.D.length-1?' Die Kurve wird ab heute aufgezeichnet.':''}</p></div></div>
<div class="fcols"><div class="card"><div class="r sp hd"><h2>Körpergewicht</h2><span class="r" style="gap:8px"><button class="btn" data-form="zielkg" style="min-height:40px">Ziel</button><button class="btn" data-form="kg" style="min-height:40px">Eintragen</button></span></div>${zielText()}${P.length>1?'<div class="chart kgc"></div>':none('In diesem Zeitraum gibt es noch keine zwei Einträge. Trag dein Gewicht ab und zu ein, dann entsteht hier die Kurve.')}</div>
<div class="card"><div class="r sp hd"><h2>Trainings pro Woche</h2><span class="m s">letzte 8 Wochen</span></div><div class="bars wks" role="img" aria-label="Trainings pro Woche: ${N.map(n=>`KW ${kw(n.a)}: ${n.n}`).join(', ')}">${N.map(n=>`<div class="bar" tabindex="0" data-tip="KW ${kw(n.a)}, ab ${df(n.a,{day:'numeric',month:'long'})}: ${n.n===1?'1 Training':n.n+' Trainings'}">${n.n?`<span>${n.n}</span>`:''}<b style="height:${n.n/hi*82}%"></b></div>`).join('')}</div><div class="bl wks">${N.map((n,i)=>`<span${i===7?' class="jz"':''}>KW ${kw(n.a)}</span>`).join('')}</div></div></div>
<h2 style="font-size:22px;margin-top:6px">Übungen</h2>${up.length?`<div class="cols">${up.map(({e,h})=>`<button class="card" data-form="ex" data-id="${e.id}"><div class="r sp"><b class="el">${esc(e.name)}</b><span class="m s">${e.day}</span></div><div class="r sp" style="margin-top:4px"><span style="font-size:28px;font-weight:770;letter-spacing:-.03em" class="nw">${nf(e.kg)} kg</span>${gain(e)}</div>${mini(h)}</button>`).join('')}</div>`:''}
${same.length?`<div class="card"><b>${up.length?'Noch unverändert':'Noch keine Steigerung eingetragen'}</b><p class="m s" style="margin-top:4px">Sobald du bei einer Übung ein neues Gewicht einträgst, bekommt sie ihre eigene Kurve.</p><div class="same">${same.map(({e})=>`<button class="li r sp" data-form="ex" data-id="${e.id}"><span class="el">${esc(e.name)}</span><b class="nw">${nf(e.kg)} kg</b></button>`).join('')}</div></div>`:up.length?'':wait()}`},
fitness(){
  const T=today(),t=steps(T),mo=monday(),W=wos(),K=W.filter(w=>w.date>=mo),n=frange,D=[...Array(n)].map((_,i)=>steps(iso(add(new Date(),-i)))?.n).filter(v=>v!=null),hit=D.filter(v=>v>=goal()).length,voll=D.length>1&&t?D.slice(1):D; // Schnitt ohne den laufenden Tag
  const imp=`<label class="btn" style="margin:0;font-size:16px;color:inherit;cursor:pointer">Datei einlesen<input id="himp" type="file" accept="text/plain,.txt" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0"></label>`;
  const T0=top_('Health',hasFit()?['Aus Apple Health',fitStand()].filter(Boolean).join(', '):'Schritte und Trainings aus Apple Health',`<button class="btn" data-form="ziel">Ziel ändern</button>`);
  if(!hasFit())return T0+(st==='ok'?`<div class="card"><h2>Noch keine Daten</h2><p class="m" style="margin:8px 0 16px;max-width:60ch">Ein Kurzbefehl auf deinem iPhone legt Schritte und Trainings als Datei in iCloud Drive ab, der Helfer am Mac holt sie von dort ab. Zum Ausprobieren kannst du die Datei auch selbst auswählen.</p>${imp}</div>`:`<div class="card">${wait()}</div>`);
  const sum=k=>K.reduce((a,w)=>a+(w[k]||0),0),fact=(v,l)=>`<div><div class="nw" style="font-size:28px;font-weight:770;letter-spacing:-.03em">${v}</div><div class="s m" style="font-weight:600">${l}</div></div>`;
  return T0+`<div class="card solid" style="background:var(--pink)"><h2>Schritte heute</h2><div class="big" style="font-size:clamp(56px,8vw,84px);margin:12px 0 10px">${t?int(t.n):'–'}</div><div class="r sp" style="font-weight:650;margin-bottom:12px"><span>${goalText(t?.n)}</span><span class="nw">Ziel ${int(goal())}</span></div>${meter((t?.n||0)/goal())}</div>
<div class="fcols"><div class="card"><div class="r sp" style="flex-wrap:wrap;margin-bottom:16px"><h2>Schritte</h2><div class="chips">${[[7,'7 Tage'],[30,'30 Tage']].map(([d,l])=>`<button data-frange="${d}" aria-pressed="${d===n}">${l}</button>`).join('')}</div></div>${bars(n)}<div class="r" style="gap:30px;margin-top:20px">${fact(voll.length?int(voll.reduce((a,b)=>a+b,0)/voll.length):'–','im Schnitt am Tag')}${fact(`${hit} von ${D.length}`,D.length===1?'Tag mit Ziel':'Tagen mit Ziel')}</div></div>
<div class="card"><h2>Trainings</h2><div class="r" style="gap:30px;margin:14px 0 16px">${fact(K.length,'diese Woche')}${K.length?fact(dur(sum('min')),'Dauer'):''}${sum('kcal')?fact(int(sum('kcal')),'kcal'):''}</div>${W.slice(0,12).map(w=>`<div class="li"><div class="r sp"><b class="el">${esc(art(w.art))}</b><span class="m s nw">${ago(w.date)}, ${w.at}</span></div><div class="m s">${woFacts(w)}</div></div>`).join('')||none('Trainings von deiner Apple Watch erscheinen hier.')}</div></div>
<div class="r" style="flex-wrap:wrap">${imp}<span class="note g" style="min-width:220px">Neue Daten kommen an, wenn dein Mac an ist. Die Health-Datei kannst du auch selbst einlesen.</span></div>`},
mehr(){return top_('Mehr','Weitere Bereiche')+'<div class="more">'+[['woche','Woche','chart-column','green','Dein Rückblick']].map(a=>`<button class="card solid r" data-go="${a[0]}" style="background:var(--${a[3]})">${ic(a[2])}<span class="g"><b style="font-size:22px">${a[1]}</b><br>${a[4]}</span></button>`).join('')+`</div><div class="card"><h2>Konto und Sicherung</h2><div class="li" style="margin-top:12px">${st==='ok'?(sync.pending?(navigator.onLine?'Wird gerade abgeglichen …':'Änderungen warten auf Internet.'):sync.fromCache?'Offline, du siehst den letzten Stand.':'Alles abgeglichen.'):'Kein Abgleich.'}</div><button class="li" data-form="profil">Name: <b>${esc(S.profil?.name)||'eintragen'}</b></button><button class="li" data-form="ziele">Ziele: <b>${zieleText()}</b></button><button class="li" data-form="zielkg">Zielgewicht: <b>${zielKg()==null?'eintragen':nf(zielKg(),1)+' kg'}</b></button><button class="li" data-form="ort">Wetter: <b>${esc(S.ort?.name)||'Ort eintragen'}</b></button><button class="li" data-export>Sicherung als Datei speichern<br><span class="m s">Die Datei ist nicht verschlüsselt. Bewahre sie sicher auf.</span></button><label class="li" style="margin:0;font-size:16px;color:inherit;cursor:pointer">Sicherung einlesen<input id="imp" type="file" accept="application/json,.json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0"></label><button class="li" data-form="pw">Passwort ändern</button><button class="li" data-out style="color:var(--coral);font-weight:650">Auf diesem Gerät abmelden</button></div>`}};

// Zahlen für die Bilanz nach einem Training: die Woche und der Kraftverlauf dieses Trainingstags, gerechnet wie die Formkurve
function abschluss(d){
  const n=[...Array(7)].map((_,i)=>iso(add(day(monday()),i))).filter(x=>x<=today()&&DAYS.includes(plan(x))).length,E=exs(d).filter(e=>e.kg!=null&&e.start!=null).map(e=>({h:hist(e)})),D=[...new Set([...E.flatMap(e=>e.h.map(x=>x[0])),today()])].filter(x=>x<=today()).sort(),K=E.length&&D.length>1?kraft(E,D,0):null;
  return{day:d,date:df(today(),{weekday:'long',day:'numeric',month:'long'}),n,goal:ziele().gym,count:exs(d).length,up:E.filter(e=>e.h.at(-1)[1]>e.h[0][1]).length,K,X:K&&D.map(x=>diff(D[0],x)),since:K&&df(D[0],{day:'numeric',month:'long'})}}
function render(){
  motion.before();
  const act=AREAS.find(a=>a[0]===view)?.[4]?'mehr':view;
  $('n').innerHTML=AREAS.map(([k,n,i,c,x])=>`<button class="${x||''}" data-go="${k}" style="--c:var(--${c})" ${k===view||k===act&&k==='mehr'&&matchMedia('(max-width:899px)').matches?'aria-current="page"':''}>${ic(i)}${n}</button>`).join('');
  ro.disconnect();$('v').innerHTML=V[view]();document.querySelectorAll('.chart').forEach(e=>{paint(e);ro.observe(e)});motion.after(view,st==='ok',water(),ziele().l)}
function go(v){[v,sub='']=v.split('/');view=V[v]?v:'heute';gday=null;mon=0;sort='';wo.reset();render();$('m').scrollTop=0}
const route=()=>db&&go(location.hash.slice(1)||'heute');addEventListener('hashchange',route);

// Eingabefenster
const step=(v,by,ph='0')=>`<div class="step"><button type="button" data-by="-${by}" aria-label="Weniger">${ic('minus')}</button><input id="f-kg" aria-label="Gewicht in kg" inputmode="decimal" autocomplete="off" placeholder="${ph}" value="${v==null?'':nf(v)}"><button type="button" data-by="${by}" aria-label="Mehr">${ic('plus')}</button></div><div class="m" style="text-align:center">kg</div>`;
const fld=(id,l,v,x='')=>`<label for="f-${id}">${l}<input id="f-${id}" autocomplete="off" value="${esc(v)}" ${x}></label>`;
function open(f,vals){
  const o=f.id?S[f.id]:null;if(f.id&&!o)return;form=f;const O=S.ort,w=lastW();
  const T={kg:'Körpergewicht',zielkg:'Zielgewicht',ex:o?esc(o.name):'Neue Übung',profil:'Dein Name',tag:f.day&&df(f.day,{weekday:'long',day:'numeric',month:'long'}),ort:'Ort fürs Wetter',ziel:'Dein Schrittziel',ziele:'Deine Ziele',pw:'Passwort ändern'}[f.k];
  const B={kg:()=>step(w&&w[1],.1)+`<p class="m s" style="text-align:center;margin-top:8px">${w?`Zuletzt ${nf(w[1],1)} kg, ${short(w[0])}`:'Tippe auf die Zahl und gib dein Gewicht ein.'}</p>`+fld('date','Datum',today(),`type="date" max="${today()}"`),
  zielkg:()=>step(zielKg()??(w&&Math.round(w[1])),.5),
  ex:()=>step(o&&o.kg,2.5)+fld('date','Gewicht gilt ab',today(),`type="date" max="${today()}" ${o?.start!=null?`min="${o.since}"`:''}`)+`<div class="two">${fld('sets','Sätze',o?.sets,'placeholder="offen"')}${fld('reps','Wiederholungen',o?.reps,'placeholder="offen"')}</div>`+fld('name','Übung',o?.name)+`<div class="two"><label for="f-day">Trainingstag<select id="f-day">${DAYS.map(d=>`<option ${(o?.day||f.day)===d?'selected':''}>${d}</option>`).join('')}</select></label><label for="f-mus">Muskelgruppe<select id="f-mus"><option value="">${o&&guess(o)?`Automatisch (${guess(o)})`:'Automatisch'}</option>${MUSKELN.map(m=>`<option ${o?.mus===m?'selected':''}>${m}</option>`).join('')}</select></label></div>`+fld('note','Notiz',o?.note),
  tag:()=>{const an=t=>t==='Cardio'?hatCardio(f.day):plan(f.day)===t;return wos().filter(w=>w.date===f.day).map(w=>`<p class="m s" style="margin-top:10px">Von deiner Uhr: ${esc(art(w.art))}, ${w.at}, ${dur(w.min)}</p>`).join('')+`<div class="pick">${ARTEN_TAG.map(t=>`<button type="button" data-set="${t}" aria-pressed="${an(t)}" style="--b:var(--${TAGFARBE[t]})" class="${t==='Rest'?'rs':''}">${t==='Rest'?'Rest Day':t}${an(t)?ic('check'):''}</button>`).join('')}</div><p class="m s" style="margin-top:10px">Cardio kommt zu Push, Pull oder Beine dazu. Noch einmal tippen nimmt es wieder weg.</p>${plan(f.day)||hatCardio(f.day)?'<button type="button" class="btn" data-set="" style="width:100%;margin-top:12px">Training entfernen</button>':''}<label for="f-text">Trainingsnotiz<textarea id="f-text" rows="3" maxlength="2000" placeholder="Wie lief es?">${esc(note(f.day))}</textarea></label>`},
  pw:()=>`<input type="email" autocomplete="username" value="${esc(account())}" readonly tabindex="-1" aria-hidden="true" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;pointer-events:none">`+[['old','Bisheriges Passwort','current-password'],['new','Neues Passwort','new-password'],['rep','Neues Passwort wiederholen','new-password']].map(([i,l,a])=>`<label for="f-${i}">${l}<input id="f-${i}" type="password" autocomplete="${a}"></label>`).join('')+'<p class="m s" style="margin-top:12px">Mindestens 14 Zeichen. Speichere es in Apple Passwörter, ohne Passwort kann niemand deine Daten wiederherstellen. Andere Geräte musst du danach neu anmelden.</p>',
  ort:()=>fld('name','Stadt',O?.name,'placeholder="Stadt eingeben"')+'<div id="hits"></div><p class="m s" style="margin-top:12px">Für das Wetter fragt die App den Dienst Open-Meteo. Er bekommt den Ort, aber keine deiner Einträge. Wetterdaten: Open-Meteo.com, Orte: GeoNames.</p>',
  ziele:()=>{const z=ziele();return fld('gym','Gym, Trainings pro Woche',z.gym,'inputmode="numeric"')+fld('cardio','Cardio, Trainings pro Woche',z.cardio,'inputmode="numeric"')+fld('l','Wasser am Tag in Litern',nf(z.l),'inputmode="decimal"')+'<p class="m s" style="margin-top:12px">Mit 0 bei Cardio blendest du das Cardio-Ziel aus.</p>'},
  ziel:()=>fld('steps','Schritte am Tag',int(goal()),'inputmode="numeric"'),profil:()=>fld('name','Name',S.profil?.name)}[f.k]();
  $('d').innerHTML=`<form id="fo" novalidate><div class="r sp"><h2>${T}</h2><button type="button" class="ib" data-close aria-label="Schließen" style="margin:0 -10px 0 0">${ic('x')}</button></div>${B}<p id="er" role="alert" style="color:var(--coral);font-weight:650;margin-top:12px;min-height:22px"></p><div class="r" style="margin-top:6px">${o||f.k==='ort'&&O||f.k==='zielkg'&&S.zielkg?`<button type="button" class="btn" data-rm>Löschen</button>`:''}<button class="btn p g" style="min-height:54px;font-size:17px;--b:var(--${{ziel:'pink'}[f.k]||'green'})">${f.k==='ort'?'Suchen':f.k==='tag'?'Notiz speichern':'Speichern'}</button></div>${pastOf(f)}</form>`;
  if(vals)for(const[i,v]of Object.entries(vals))if($(i))$(i).value=v;
  $('d').showModal();if(f.k==='ort'||f.k==='ex'&&!o)$('f-name').focus();else if(f.k==='kg'&&!w)$('f-kg').focus();else document.activeElement?.blur()}
const close=()=>{form=null;$('d').close()};$('d').addEventListener('close',()=>{if(!$('d').open)form=null});
$('d').addEventListener('submit',ev=>{ev.preventDefault();
  const f=form,g=i=>$('f-'+i)?.value.trim()??'',err=t=>$('er').textContent=t,o=f.id&&S[f.id],kg=num(g('kg')),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  if(f.k==='tag'){const d=f.day;saveNote(d);close();return toast('Notiz gespeichert')}if(f.k==='pw')return newPass(err);
  if(f.k==='ort')return findPlace(g('name'),err);
  if(f.k==='ziel'){const n=+g('steps').replace(/\D/g,'');if(n<500||n>100000)return err('Bitte gib eine Zahl zwischen 500 und 100.000 ein.');close();save('ziel',{t:'ziel',steps:n});return toast('Schrittziel gespeichert')}
  if(f.k==='ziele'){const gym=num(g('gym')),cardio=num(g('cardio')),l=num(g('l')),ganz=(n,a)=>Number.isInteger(n)&&n>=a&&n<=7;
    if(!ganz(gym,1))return err('Bitte gib bei Gym eine Zahl von 1 bis 7 ein.');if(!ganz(cardio,0))return err('Bitte gib bei Cardio eine Zahl von 0 bis 7 ein.');if(l==null||l<.5||l>10)return err('Bitte gib beim Wasser 0,5 bis 10 Liter ein.');
    close();save('ziele',{t:'ziele',gym,cardio,l:Math.round(l*100)/100});return toast('Ziele gespeichert')}
  if(f.k==='zielkg'){if(!kg||kg<30||kg>300)return err('Bitte gib dein Zielgewicht in kg ein.');const n=lastW()?.[1],a=zielAb();close();
    // Läge das neue Ziel schon hinter dem Startgewicht, beginnt der Weg dorthin beim jetzigen Gewicht
    save('zielkg',{t:'zielkg',kg,...(a==null?{}:{ab:amZiel(a,n,kg)?n:a})});return toast('Zielgewicht gespeichert')}
  if(f.k==='kg'){if(!kg||kg<30||kg>300)return err('Bitte gib dein Gewicht in kg ein.');if(!g('date')||g('date')>today())return err('Bitte wähle ein Datum bis heute.');close();save('kg-'+g('date'),{t:'kg',date:g('date'),kg});toast(nf(kg)+' kg gespeichert')}
  else if(!g('name'))return err('Bitte gib einen Namen ein.');
  else if(f.k==='ex'){if(g('kg')&&(kg==null||kg<0))return err('Bitte gib das Gewicht als Zahl ein.');const ab=g('date');if(!ab||ab>today())return err('Bitte wähle ein Datum bis heute.');if(o?.start!=null&&ab<o.since)return err(`Diese Übung gibt es erst seit ${df(o.since,{day:'numeric',month:'long',year:'numeric'})}.`);
    const id=f.id||'ex-'+uid(),was=o?.kg,n={...(o||{t:'ex'}),...(o?.day===g('day')?{}:{day:g('day'),ord:Date.now()}),name:g('name'),kg,sets:g('sets'),reps:g('reps'),note:g('note'),mus:g('mus')};
    if(kg!=null&&n.start==null){n.start=kg;n.since=ab}
    // Nachgetragen: Das Gewicht gilt ab dem gewählten Tag, ein späterer Eintrag bleibt das aktuelle Gewicht
    const neu=o?.start!=null&&kg!=null&&(ab<today()?kg!==at(hist({id,...o}),ab):kg!==was);close();
    if(neu)save(`log-${id}-${ab}`,{t:'log',ex:id,date:ab,kg});if(neu&&ab<today())n.kg=hist({id,...n}).at(-1)[1];save(id,n);
    toast(neu&&n.kg!==kg?`Nachgetragen, aktuell bleiben ${nf(n.kg)} kg`:o&&o.day!==n.day?`Jetzt bei ${n.day}`:'Gespeichert')}
  else if(f.k==='profil'){close();save('profil',{t:'profil',name:g('name')})}
});
function saveNote(d){const text=$('f-text').value.trim();if(text!==note(d))save('tagnotiz-'+d,text?{t:'tagnotiz',date:d,text}:null)}
let hits=[];
async function findPlace(n,err){if(n.length<2)return err('Bitte gib eine Stadt ein.');err('');$('hits').textContent='Suche …';
  const h=await places(n).catch(()=>null);if(!$('hits'))return;hits=h||[];
  $('hits').innerHTML=hits.map((x,i)=>`<button type="button" class="li" data-ort="${i}"><b>${esc(x.name)}</b><br><span class="m s">${esc(x.more)}</span></button>`).join('');if(!hits.length)err(h?'Diesen Ort habe ich nicht gefunden.':'Die Ortssuche ist gerade nicht erreichbar.')}
async function newPass(err){
  const[o,n,r]=['old','new','rep'].map(i=>$('f-'+i).value),b=$('fo').querySelector('.p');if(b.disabled)return;
  if(!o)return err('Bitte gib dein bisheriges Passwort ein.');if(n.length<14)return err('Das neue Passwort braucht mindestens 14 Zeichen.');
  if(n!==r)return err('Die beiden neuen Passwörter sind verschieden.');if(n===o)return err('Das neue Passwort ist dasselbe wie das bisherige.');
  err('');b.disabled=true;b.textContent='Einen Moment …';
  try{await changePassword(o,n);if(b.isConnected)close();toast('Passwort geändert')}
  catch(e){const t=e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'?'Das bisherige Passwort stimmt nicht.':problem(e);if(b.isConnected){err(t);b.disabled=false;b.textContent='Speichern'}else toast(t)}}

// Nur ein Tipp neben das Fenster schließt es, nicht einer auf seinen Rand und nicht das Ende einer Textmarkierung
let neben=false;$('d').addEventListener('pointerdown',ev=>{const r=$('d').getBoundingClientRect();neben=ev.target===$('d')&&(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)});
document.addEventListener('click',ev=>{
  if(ev.target===$('d'))return neben&&close();
  const b=ev.target.closest('button');if(!b)return;const a=b.dataset;
  // Ohne den echten Stand würde ein Eintrag ihn überschreiben, zum Beispiel 1,5 Liter Wasser mit 0,5
  if(st!=='ok'&&(a.form||a.done||a.trink||a.uhr))return toast(st==='off'?'Der Speicher ist gerade nicht erreichbar. Lade die Seite neu.':'Deine Daten werden noch geladen, einen Moment');
  if(a.go){if(location.hash.slice(1)===a.go)go(a.go);else location.hash=a.go}
  else if(a.form)open({k:a.form,id:a.id,day:a.new});
  else if('close'in a)close();
  else if('export'in a){const u=URL.createObjectURL(new Blob([JSON.stringify({format:'dashboard-v1',items:Object.fromEntries(Object.entries(S).filter(([k])=>!/^kurskey/.test(k)))},null,1)],{type:'application/json'})),l=document.createElement('a');l.href=u;l.download=`dashboard-sicherung-${today()}.json`;l.click();setTimeout(()=>URL.revokeObjectURL(u),5000)}
  else if('out'in a){if(sync.pending)toast('Es warten noch Änderungen auf Internet. Melde dich später ab.');else logout()}
  else if(a.past)delPast(a.past);
  else if(a.ort){const{name,lat,lon}=hits[+a.ort];close();save('ort',{t:'ort',name,lat,lon});toast('Wetter für '+name)}
  else if('wx'in a){retry();render()}
  else if(a.week){wo.go(a.week);render()}
  else if('rm'in a){const id=form.id||form.k,o=S[id];close();
    if(o?.t==='ex'&&o.kg!=null&&o.start!=null&&o.since<today()){save(id,{...o,weg:today()});toast('Aus dem Plan genommen, dein Fortschritt bleibt in der Formkurve',()=>save(id,o))}else del(id,'Gelöscht')}
  else if(a.by){const i=$('f-kg'),n=num(i.value);if(n==null)return i.focus();i.value=nf(Math.max(0,Math.round((n+ +a.by)*100)/100))}
  else if('set'in a){ // Push, Pull oder Beine und dazu Cardio. Ein Tipp auf etwas Markiertes nimmt es weg, Rest und Entfernen gelten für den ganzen Tag
    const d=form.day,t=a.set,old=S['done-'+d],W=list('wo').filter(w=>w.date===d),M={},c=hatCardio(d);saveNote(d);close();
    let k=DAYS.includes(old?.day)?old.day:null,hand=old?.day==='Cardio'||!!old?.cardio; // hand: Cardio von Hand eingetragen, sonst kommt es von der Uhr
    const uhr=f=>W.filter(f).forEach(w=>M[uhrId(w)]={t:'uhr',date:d,als:''}),zurueck=()=>W.filter(w=>S[uhrId(w)]?.als===''&&CARDIO.test(w.art)&&!GEHEN.test(w.art)&&w.min>=AUFWARM).map(w=>M[uhrId(w)]=null).length;
    if(!t||t==='Rest'){k=t||null;hand=false;uhr(w=>klasse(w))}
    else if(t==='Cardio'){if(c){hand=false;uhr(w=>klasse(w)==='cardio')}else hand=!zurueck()||d<kalAb()}
    else if(k===t){k=null;uhr(w=>klasse(w)==='kraft')}
    else{k=t;if(old?.day==='Rest')zurueck()}
    M['done-'+d]=k?{t:'done',date:d,day:k,...(hand?{cardio:true}:{})}:hand?{t:'done',date:d,day:'Cardio'}:null;
    setAll(M,()=>{const p=plan(d);return`${df(d,{day:'numeric',month:'long'})}: ${p?p+(p!=='Cardio'&&hatCardio(d)?' und Cardio':''):'Eintrag entfernt'}`})}
  else if(a.uhr)answer(a.uhr,a.als);
  else if(a.trink){const id='wasser-'+today(),l=Math.max(0,Math.round((water()+ +a.trink)*10)/10);save(id,l?{t:'wasser',date:today(),l}:null)}
  else if(a.mon){mon=+a.mon?mon+ +a.mon:0;render()}
  else if(a.done){const id='done-'+today(),old=S[id]||null,cardio=old?.day==='Cardio'||old?.cardio;gday=a.done; // je Tag ein Trainingstag, ein anderer ersetzt ihn. Cardio vom selben Tag bleibt stehen
    if(old?.day===a.done){save(id,cardio?{t:'done',date:today(),day:'Cardio'}:null);toast(a.done+' ist nicht mehr abgehakt',()=>save(id,old))}
    else{save(id,{t:'done',date:today(),day:a.done,...(cardio?{cardio:true}:{})});motion.bilanz(abschluss(a.done),()=>toast(old&&old.day!=='Cardio'?`${a.done} statt ${old.day} ist erledigt`:a.done+' ist erledigt',()=>save(id,old)))}}
  else if(a.frange){frange=+a.frange;render()}
  else if(a.range){range=+a.range;render()}
  else if('sort'in a){sort=a.sort;if(sort)gday=sort;render()}
  else if(a.hoch){const L=exs(S[a.ex].day),i=L.findIndex(e=>e.id===a.ex),j=i+ +a.hoch;if(!L[j])return;[L[i],L[j]]=[L[j],L[i]];
    L.forEach(({id},n)=>{if(S[id].ord!==n)save(id,{...S[id],ord:n})});const k=document.querySelector(`[data-ex="${a.ex}"][data-hoch="${a.hoch}"]`);(k?.disabled?k.parentNode.querySelector('.btn:not(:disabled)'):k)?.focus({preventScroll:true})}
  else if(a.gday){gday=a.gday;render()}
});
// Jede Minute und beim Zurückkommen auffrischen. Hat ein neuer Tag begonnen, gilt das für jeden Bereich. Ohne Anmeldung steht hier das Anmeldefeld.
let heut=today();
const wach=()=>{if(!db||form||document.hidden||!(view==='heute'||view==='fitness'||heut!==today()))return;heut=today();motion.ruhe(render)};
setInterval(wach,60000);document.addEventListener('visibilitychange',wach);


async function healthFile(ev){
  if(ev.target.id!=='himp')return;const f=ev.target.files[0];if(!f)return;let L;
  try{L=Object.entries(parse(await f.text())).filter(([id,v])=>JSON.stringify(S[id])!==JSON.stringify(v))}catch(e){render();return toast(e.message)}
  try{for(const[id,v]of L){S[id]=v;await db.doc('dash/'+id).set(v)}render();toast(L.length?`${L.length===1?'1 Eintrag':L.length+' Einträge'} aus Apple Health übernommen`:'Alles schon auf dem neuesten Stand')}catch{toast('Speichern hat nicht geklappt, bitte noch einmal versuchen')}}
async function backupFile(ev){
  if(ev.target.id!=='imp')return;const file=ev.target.files[0];if(!file)return;
  try{const j=JSON.parse(await file.text());if(j.format!=='dashboard-v1')throw 0;
    const L=Object.entries(j.items).filter(([id,v])=>/^(ex|log|kg|zielkg|done|tagnotiz|wasser|profil|steps|wo|uhr|ziel|ziele|ort)(-[\w-]+)?$/.test(id)&&v&&typeof v==='object'&&v.t===id.split('-')[0]);
    for(const[id,v]of L){delete mine[id];S[id]=v;await db.doc('dash/'+id).set(v)}render();toast(L.length+' Einträge eingelesen')}
  catch{toast('Diese Datei ist keine Dashboard-Sicherung')}}
const fileIn=ev=>{healthFile(ev);backupFile(ev)};document.addEventListener('change',fileIn);
// Baut der Abgleich die Seite neu auf, während die Dateiauswahl offen ist, hängt das Feld nicht mehr in der Seite
document.addEventListener('click',ev=>{const t=ev.target;if(t.type==='file')t.onchange=e=>{if(!t.isConnected)fileIn(e)}},true);

// Anmeldung und Start
function gate(create,msg=''){
  $('app').className='out';
  $('v').innerHTML=`<div class="gate"><h1>${create?'Konto anlegen':'Gym-Dashboard'}</h1>${!ready?'<p class="m" style="margin-top:12px">Der Speicher ist noch nicht eingerichtet.</p>':`<form id="lo"><label for="em">E-Mail<input id="em" type="email" autocomplete="username" required></label><label for="pw">Passwort<input id="pw" type="password" autocomplete="${create?'new-password':'current-password'}" minlength="${create?14:1}" required></label>${create?'<p class="m s" style="margin-top:12px">Mindestens 14 Zeichen, am besten von deinem Gerät vorschlagen und speichern lassen. Mit dem Passwort werden deine Daten verschlüsselt. Ist es weg und kein Gerät mehr angemeldet, kann niemand sie wiederherstellen.</p>':''}<p id="le" role="alert" style="color:var(--coral);font-weight:650;margin:12px 0;min-height:22px">${msg}</p><button class="btn p" style="width:100%;min-height:54px">${create?'Konto anlegen':'Anmelden'}</button><button type="button" id="sw" class="m" style="display:block;margin:20px auto;min-height:44px">${create?'Ich habe schon ein Konto':'Zum ersten Mal hier? Konto anlegen'}</button></form>`}</div>`;
  if(!ready)return;
  $('sw').onclick=()=>gate(!create);
  $('lo').onsubmit=async ev=>{ev.preventDefault();const b=ev.submitter||$('lo').querySelector('.p');$('le').textContent='';b.disabled=true;b.textContent='Einen Moment …';
    try{const x=await login($('em').value,$('pw').value,create);begin(x)}catch(e){$('le').textContent=problem(e);b.disabled=false;b.textContent=create?'Konto anlegen':'Anmelden'}}}
// Die früheren Bereiche gibt es nicht mehr. Ihre Einträge werden aus dem Speicher gelöscht: Termine, Mails und Pakete (mac-…, gelesen, mailfilter),
// Events, To-dos, Gehalt, Podcast (folge, notiz, punkt, datei, teil), Aktien samt Kursen und Zugangsschlüsseln (aktie, kurse, kurskey)
const ALT=/^(mac-|(event|todo|folge|notiz|punkt|datei|teil|aktie)-|(gelesen|mailfilter|gehalt|kurse|kurskey)$)/;let weg=new Set();
function purge(ids){const L=ids.filter(k=>ALT.test(k)),neu=L.filter(k=>!weg.has(k));weg=new Set(L);if(!neu.length)return;
  neu.forEach(k=>db.doc('dash/'+k).delete());toast('Daten aus den alten Bereichen werden aus dem Speicher gelöscht')}
// Nur neu aufbauen, wenn sich wirklich etwas geändert hat, sonst bricht jede Bestätigung vom Speicher laufende Animationen ab
const stand=()=>JSON.stringify(Object.keys(S).sort().map(k=>[k,S[k]]));
function begin(x){db=x;onSignedOut(()=>location.reload());$('app').className='';route();
  db.collection('dash').onSnapshot(s=>{sync=s.metadata;if(sync.fromCache&&!s.docs.length&&st==='load')return;raw=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]).filter(([k])=>!ALT.test(k)));purge(s.docs.map(d=>d.id));const neu=st!=='ok',vor=stand();mix();st='ok';if(neu)render();else if(vor!==stand()||view==='mehr')motion.ruhe(render)},()=>{if(st==='load')st='off';render();toast('Speichern oder Laden wurde vom Speicher abgelehnt')})}
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
const x0=await resume().catch(()=>null);x0?begin(x0):gate(false);
