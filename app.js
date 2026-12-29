import { ready, resume, login, logout, problem, account, changePassword, onSignedOut } from './sync.js';
import podcast,{TYPES as POD} from './podcast.js';
import woche from './woche.js';
import { payday, paydays, places, weather } from './extras.js';
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const ic=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`,tile=(c,n)=>`<span class="tile" style="background:var(--${c})">${ic(n)}</span>`;
const p2=n=>String(n).padStart(2,'0'),iso=d=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`,day=s=>{const[a,b,c]=s.split('-');return new Date(a,b-1,c)};
const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x},today=()=>iso(new Date()),diff=(a,b)=>Math.round((day(b)-day(a))/864e5);
const df=(s,o)=>day(s).toLocaleDateString('de-DE',o),short=s=>df(s,{weekday:'short',day:'numeric',month:'long'}).replace('.,',',');
const nf=(n,x=2)=>Number(n).toLocaleString('de-DE',{maximumFractionDigits:x}),pct=n=>(n>=.05?'+':n<=-.05?'−':'')+Math.abs(n).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %';
const num=s=>{const n=parseFloat(String(s).replace(',','.'));return isFinite(n)?n:null},hm=x=>`${p2(Math.floor(x))}:${p2(Math.round(x%1*60))}`;
const DAYS=['Push','Pull','Beine'];
const AREAS=[['heute','Heute','house','paper'],['kalender','Kalender','calendar-days','blue'],['gym','Gym','dumbbell','green'],['mails','Mails','mail','lilac'],['pakete','Pakete','package','gold','desk'],['events','Events','ticket','coral','desk'],['podcast','Podcast','mic','teal','desk'],['woche','Woche','trending-up','green','desk'],['mehr','Mehr','ellipsis','paper']];

// Beispieldaten für Bereiche, die noch nicht angebunden sind. Index = Wochentag (0 = Sonntag).
const WEEK=[[[10.5,12,'Brunch','mit der Familie'],[18,19,'Woche planen','']],[[9,10,'Podcast: Themen sammeln',''],[14,15.5,'Bibliothek','']],[[9,9.75,'Einkaufen',''],[11,12,'Podcast planen','mit Tim, Video-Call'],[15,15.75,'Zahnarzt',''],[20,21,'Kochen','bei Max']],[[10,11,'Folge schneiden',''],[13,14,'Mittagessen','mit Lena']],[[9.5,10.5,'Telefonat Studio',''],[19,21,'Spieleabend','']],[[11,12,'Podcast planen','mit Tim'],[16,17,'Friseur',''],[20,22,'Kino','']],[[12,14,'Podcast-Aufnahme','im Studio'],[17,18.5,'Fußball schauen','']]];
const MAILS=[['Tim','Themen und Ablauf für die nächste Folge','Podcast','09:52'],['Amazon','Dein Paket kommt heute','Gmail','08:30'],['Zahnarztpraxis','Erinnerung an deinen Termin','Gmail','08:05'],['Studio Nord','Mikrofon ist abholbereit','Podcast','Gestern'],['Deutsche Bahn','Deine Buchungsbestätigung','Gmail','Gestern']];
const PACKS=[['Kopfhörer','Heute, 14 bis 18 Uhr',3],['Trinkflasche','Morgen',2],['Laufschuhe','In 4 Tagen',1]],STEPS=['Bestellt','Versendet','Unterwegs','Zugestellt'];

let sync={},S={},db=null,st='load',view='heute',sub='',gday=null,range=125,cal=today(),box='Alle',read=new Set(),form=null,tt;
const list=t=>Object.entries(S).filter(([,v])=>v.t===t).map(([id,v])=>({id,...v})),exs=d=>list('ex').filter(e=>!d||e.day===d).sort((a,b)=>a.ord-b.ord);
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

// Formkurve: Summe aller Trainingsgewichte und Körpergewicht, jeweils in Prozent seit Beginn des Zeitraums
function hist(e){const h={[e.since]:e.start};for(const l of list('log'))if(l.ex===e.id)h[l.date]=l.kg;return Object.entries(h).sort((a,b)=>a[0]<b[0]?-1:1)}
const at=(h,d)=>{let v=h[0][1];for(const[x,k]of h)if(x<=d)v=k;return v};
const mid=(h,d)=>{const i=h.findIndex(x=>x[0]>=d);if(i<0)return h.at(-1)[1];if(i===0||h[i][0]===d)return h[i][1];const[a,b]=[h[i-1],h[i]];return a[1]+(b[1]-a[1])*diff(a[0],d)/diff(a[0],b[0])};
const weights=()=>list('kg').map(w=>[w.date,w.kg]).sort((a,b)=>a[0]<b[0]?-1:1);
function curve(){
  const E=exs().filter(e=>e.kg!=null&&e.start!=null).map(hist),W=weights(),all=[...new Set([...E.flat(),...W].map(x=>x[0]))].sort();
  if(all.length<2){const K=[0,.9,1.6,2.1,3.4,4,5.3,5.8,7.2,8.3,9,10.7,11.9],B=[0,.2,.1,.4,.6,.5,.9,1,1.3,1.4,1.6,1.8,2];return{demo:1,D:K.map((_,i)=>iso(add(new Date(),7*(i-12)))),K,B}}
  const from=iso(add(new Date(),-range)),D=[...new Set([from>all[0]?from:all[0],...all.filter(d=>d>from),today()])].sort();
  const sum=d=>E.reduce((a,h)=>a+at(h,d),0),rel=(f,i=0)=>{const z=f(D[i]);return D.map((d,j)=>j<i?null:z?(f(d)/z-1)*100:0)};
  // Kraft beginnt erst am Tag des ersten Trainingseintrags, davor gibt es keine Werte
  const k0=E.length?D.findIndex(d=>d>=E.map(h=>h[0][0]).sort()[0]):0,w0=W.length?D.findIndex(d=>d>=W[0][0]):0,B=W.length?rel(d=>mid(W,d),w0):null,K=E.length?rel(sum,k0):null,n=D.length-1;
  return{D,K,B,k0,w0,grow:K&&k0<n?(B&&w0<=k0?((sum(D[n])/sum(D[k0]))/(mid(W,D[n])/mid(W,D[k0]))-1)*100:K[n]):null,both:B&&w0<=k0}
}
function draw(el){
  const c=curve(),w=el.clientWidth,h=el.clientHeight,l=50,rr=10,t=30,b=26;if(!w)return;
  const V=[...(c.K||[]),...(c.B||[]),0].filter(v=>v!=null);let lo=Math.min(...V),hi=Math.max(...V,lo+2);const step=[1,2,5,10,20,50,100].find(s=>(hi-lo)/s<=4)||200;lo=Math.floor(lo/step)*step;const bl=c.B?.at(-1),fall=c.B&&bl<Math.max(...c.B)-.3&&!(c.K&&c.K.at(-1)<bl);if(fall&&(bl-lo)*(h-t-b)/(hi-lo)<30)lo-=step;
  const n=Math.max(1,diff(c.D[0],c.D.at(-1))),X=i=>l+diff(c.D[0],c.D[i])*(w-l-rr)/n,Y=v=>h-b-(v-lo)*(h-t-b)/(hi-lo),P=A=>A.map((v,i)=>v==null?'':`${X(i)},${Y(v)}`).join(' '),fr=Math.max(c.k0||0,c.w0||0);
  let o='';for(let v=lo;v<=hi+.01;v+=step)o+=`<path d="M${l} ${Y(v)}H${w-rr}" stroke="#17181b" stroke-opacity=".18"/><text x="0" y="${Y(v)+5}" opacity=".8">${v>0?'+':v<0?'−':''}${Math.abs(v)} %</text>`;
  if(c.K&&c.B)o+=`<polygon points="${P(c.K.map((v,i)=>i<fr?null:v))} ${c.B.map((v,i)=>i<fr?'':`${X(i)},${Y(v)}`).reverse().join(' ')}" fill="#fff" fill-opacity=".34"/>`;
  if(c.B)o+=`<polyline points="${P(c.B)}" fill="none" stroke="#17181b" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>`;
  if(c.K)o+=`<polyline points="${P(c.K)}" fill="none" stroke="#17181b" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`;
  const e=c.D.length-1,dot=v=>`<circle cx="${X(e)}" cy="${Y(v)}" r="6" stroke="#86c94a" stroke-width="2"/>`,tx=(s,y)=>`<text x="${X(e)}" y="${y}" text-anchor="end" font-weight="750">${s}</text>`;
  const kUp=!c.B||!c.K||c.K[e]>=c.B[e],near=c.K&&c.B&&Math.abs(Y(c.K[e])-Y(c.B[e]))<40;
  if(c.B)o+=dot(c.B[e])+tx('Körpergewicht',Y(c.B[e])+(fall||near&&kUp?24:-13));if(c.K)o+=dot(c.K[e])+tx('Kraft',Y(c.K[e])+(near&&!kUp?22:-13));
  const dl=s=>df(s,{day:'numeric',month:'short'});o+=`<text x="${l}" y="${h-4}" opacity=".8">${dl(c.D[0])}</text><text x="${w-rr}" y="${h-4}" text-anchor="end" opacity=".8">Heute</text>`;
  el.innerHTML=`<svg style="font:600 14px Figtree,sans-serif" fill="#17181b" role="img" aria-label="${c.demo?'Beispielverlauf der':''} Formkurve">${o}<g></g></svg>`;
  const G=el.querySelector('g');
  el.onpointermove=ev=>{const x=ev.clientX-el.getBoundingClientRect().left;let i=0;c.D.forEach((_,j)=>{if(Math.abs(X(j)-x)<Math.abs(X(i)-x))i=j});
    const s=[dl(c.D[i]),c.K?.[i]!=null&&`Kraft ${pct(c.K[i])}`,c.B?.[i]!=null&&`Gewicht ${pct(c.B[i])}`].filter(Boolean).join(', '),bw=s.length*7.2+20,bx=Math.max(0,Math.min(w-bw,X(i)-bw/2));
    G.innerHTML=`<path d="M${X(i)} ${t-4}V${h-b}" stroke="#17181b" stroke-width="1.5"/><rect x="${bx}" y="-4" width="${bw}" height="28" rx="9"/><text x="${bx+bw/2}" y="15" text-anchor="middle" fill="#fff">${s}</text>`};
  el.onpointerleave=()=>G.innerHTML='';
}
const ro=new ResizeObserver(es=>es.forEach(e=>draw(e.target)));

const events=d=>WEEK[day(d).getDay()].map(e=>({a:e[0],z:e[1],n:e[2],s:e[3]}));
const nextDay=()=>{const l=list('done').sort((a,b)=>a.date<b.date?1:-1)[0];return l?(l.date===today()?l.day:DAYS[(DAYS.indexOf(l.day)+1)%3]):'Push'},doneToday=()=>!!S['done-'+today()];
function line(d,k=46){
  const A=8,Z=22,nw=new Date(),h=nw.getHours()+nw.getMinutes()/60,T=d===today();let o='';
  for(let x=A;x<Z;x++)o+=`<div class="h" style="top:${(x-A)*k}px"><span>${p2(x)}</span></div>`;
  for(const e of events(d)){const H=(e.z-e.a)*k-3;o+=`<div class="ev" style="top:${(e.a-A)*k+2}px;height:${H}px;background:var(--blue);${T&&e.z<h||d<today()?'opacity:.5':''}"><div class="r sp" style="gap:6px"><b class="el">${e.n}</b><span class="s nw">${hm(e.a)}</span></div>${e.s&&H>40?`<span class="s el">${e.s}</span>`:''}</div>`}
  if(T&&h>=A&&h<Z)o+=`<div class="now" style="top:${(h-A)*k}px"><span>${hm(Math.floor(h*60)/60)}</span></div>`;
  return`<div class="tl" style="height:${(Z-A)*k}px">${o}</div>`}
const head=(c,i,t,x='',go='')=>`<div class="r hd">${tile(c,i)}<h2 class="g">${t}</h2><span class="m s">${x}</span>${go?`<button class="ib m" data-go="${go}" aria-label="${t} öffnen">${ic('chevron-right')}</button>`:''}</div>`;
const wait=()=>`<p class="m" style="padding:12px 0">${st==='load'?'Deine Daten werden geladen …':st==='off'?'Der Speicher ist gerade nicht erreichbar. Lade die Seite neu.':'Noch nichts eingetragen.'}</p>`;
const mailRow=(m,i)=>`<button class="li" data-mail="${i}" style="${read.has(i)?'opacity:.55':''}"><div class="r sp"><b class="el">${m[0]}</b><span class="m s">${m[3]}</span></div><div class="r sp"><span class="m s el">${m[1]}</span><span class="s nw" style="color:var(--lilac);font-weight:650">${m[2]}</span></div></button>`;
const packRow=p=>`<div class="li" style="padding:16px 0 18px"><div class="r sp"><b>${p[0]}</b><span class="m s">${p[1]}</span></div><div class="st">${STEPS.map((_,i)=>`<i class="${i<p[2]?'f':''}"></i>`).join('')}</div></div>`;
const evs=()=>list('event').filter(e=>e.date>=today()).sort((a,b)=>a.date<b.date?-1:1),inD=n=>n===0?'Heute':n===1?'Morgen':n+' Tage';
const sm=e=>e.sample?' (Beispiel)':'';
const top_=(t,s,x='')=>`<div class="r sp top"><div><h1>${t}</h1><div class="m" style="margin-top:6px">${s}</div></div>${x}</div>`;
const total=()=>exs().reduce((a,e)=>a+(e.kg||0),0),lastW=()=>weights().at(-1);
const pod=podcast({get:id=>S[id],list,save,toast,esc,ic,top_,p2,today,diff,short});
const wo=woche({list,hist,at,weights,ic,esc,nf,top_,iso,add,day,diff,today,df});
// Events samt nächstem Gehalt, nach Datum sortiert
const coming=()=>{const g=S.gehalt?.tag;return g?[...evs(),{id:'gehalt',pay:1,name:'Gehalt',date:paydays(g,today(),1)[0].date}].sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0):evs()};
const three=()=>{const E=coming(),L=E.slice(0,3),p=E.find(e=>e.pay);if(p&&!L.includes(p))L[2]=p;return L};
const until=(n,e)=>n>1?(e.pay?'Tage bis zum ':'Tage bis ')+esc(e.name):esc(e.name);
function pays(){const g=S.gehalt?.tag;if(!g)return`<button class="card r" data-form="gehalt" style="min-height:72px">${tile('coral','wallet')}<span class="g"><b>Gehalt eintragen</b><br><span class="m s">Dann siehst du, in wie vielen Tagen es kommt.</span></span>${ic('chevron-right')}</button>`;
  const y=+today().slice(0,4)+(paydays(g,today(),1)[0].date.slice(0,4)>today().slice(0,4)?1:0);
  return`<div class="card"><div class="r sp hd"><h2>Gehaltstage ${y}</h2><button class="btn" data-form="gehalt" style="min-height:40px">Ändern</button></div><div class="pays">${[...Array(12)].map((_,m)=>{const p=payday(y,m,g);return`<div class="${p.date<today()?'m':''}"><b>${df(p.date,{day:'numeric',month:'long'})}</b><div class="s m">${df(p.date,{weekday:'long'})}${p.back?', vorgezogen':''}</div></div>`}).join('')}</div></div>`}
function wx(){const w=weather(S.ort,()=>{if(view==='heute'&&!form)render()});return w?`<button class="wx r" data-form="ort" aria-label="Wetter in ${esc(S.ort.name)}: ${w.now} Grad, ${w.text}">${ic(w.icon)}<span><b style="font-size:24px">${String(w.now).replace('-','−')}°</b></span><span class="s"><b>${w.text}</b><br><span class="m">${String(w.lo).replace('-','−')}° bis ${String(w.hi).replace('-','−')}°${w.rain>=30?`<span class="nomob">, ${w.rain} % Regen</span>`:''}</span></span></button>`:''}
const V={
woche(){return wo.view()},
podcast(){return pod.view(sub)},
heute(){
  const T=today(),h=new Date().getHours()+new Date().getMinutes()/60,g=nextDay(),dn=doneToday(),E=three(),e=E[0],td=list('todo').sort((a,b)=>a.done-b.done||a.ord-b.ord),unread=MAILS.length-read.size,c=curve();
  let nx=events(T).filter(x=>x.a>h),nt='Als Nächstes';if(!nx.length){nx=events(iso(add(new Date(),1)));nt='Morgen'}
  const mins=Math.round((nx[0].a-h)*60),gx=exs(g).length;
  return top_(['Moin',esc(S.profil?.name)].filter(Boolean).join(' '),df(T,{weekday:'long',day:'numeric',month:'long'}),wx())+`<div class="home">
<button class="card solid next" data-go="kalender" style="background:var(--blue)"><div class="r sp"><b>${nt}</b><b>${nt==='Morgen'?'':mins<90?`in ${mins} Min.`:`in ${Math.round(mins/60)} Std.`}</b></div><div class="el" style="font-size:27px;font-weight:750;letter-spacing:-.025em;margin:5px 0 1px">${nx[0].n}</div><div>${hm(nx[0].a)} bis ${hm(nx[0].z)}${nx[0].s?', '+nx[0].s:''}</div></button>
<div class="card day">${head('blue','calendar-days','Dein Tag',events(T).length+' Termine','kalender')}${line(T,48)}</div>
<div class="card solid gy" style="background:var(--green);display:flex;flex-direction:column;gap:14px"><div class="r sp" style="align-items:flex-start"><div><h2>${dn?'Training erledigt':'Training als Nächstes'}</h2><div class="big" style="margin-top:10px">${g}</div><div style="margin-top:8px;font-weight:600">${gx?gx+' Übungen':''}</div></div><button class="btn d" data-go="gym">Zum Plan</button></div><div style="margin-top:auto"><div class="r sp"><b>Formkurve</b>${c.demo?'<span class="pill">Beispielverlauf</span>':''}</div><div class="chart" style="height:176px;margin-top:10px"></div></div></div>
<div class="card solid" style="background:var(--coral);display:flex;flex-direction:column"><div class="r sp hd"><div class="r" style="gap:9px">${ic('ticket')}<h2>Events</h2></div><button class="ib" data-form="event" aria-label="Event hinzufügen">${ic('plus')}</button></div>${e?`<div class="big" style="font-size:${diff(T,e.date)>1?84:46}px">${diff(T,e.date)>1?diff(T,e.date):inD(diff(T,e.date))}</div><div style="font-size:19px;font-weight:700;margin:6px 0 16px">${until(diff(T,e.date),e)}</div><div style="margin-top:auto">${E.slice(1,3).map(x=>`<div class="li r sp"><div><b class="el">${esc(x.name)}</b><div class="s m">${short(x.date)}${sm(x)}</div></div><b style="white-space:nowrap">${inD(diff(T,x.date))}</b></div>`).join('')}</div>`:wait()}</div>
<div class="card">${head('lilac','mail','Mails',unread+' neu','mails')}${MAILS.slice(0,4).map(mailRow).join('')}</div>
<div class="card">${head('gold','package','Pakete',PACKS.length+' unterwegs','pakete')}${PACKS.map(packRow).join('')}</div>
<div class="card solid" style="background:var(--paper)"><div class="r hd">${ic('list-checks')}<h2 class="g">To-dos</h2><button class="ib" data-form="todo" aria-label="To-do hinzufügen">${ic('plus')}</button></div>${td.length?td.map(x=>`<div class="li r ${x.done?'on':''}" style="padding:4px 0"><button class="r g" data-tick="${x.id}" aria-pressed="${!!x.done}" style="min-height:44px"><span class="bx">${x.done?ic('check'):''}</span><b>${esc(x.name)}<span class="s m" style="font-weight:500">${sm(x)}</span></b></button><button class="ib m" data-del="${x.id}" aria-label="${esc(x.name)} löschen" style="margin:0 -10px 0 0">${ic('x')}</button></div>`).join(''):wait()}</div>
${pod.home()}
${wo.home()}
</div><p class="note">Termine, Mails und Pakete sind noch Beispieldaten. Gym, Gewicht, Events und To-dos kannst du schon echt nutzen.</p>`},
kalender(){
  const mo=add(day(cal),-((day(cal).getDay()+6)%7)),D=[...Array(7)].map((_,i)=>iso(add(mo,i)));
  return top_('Kalender',`${df(D[0],{day:'numeric',month:'long'})} bis ${df(D[6],{day:'numeric',month:'long'})}, Beispieltermine`,`<div class="r" style="gap:8px"><button class="btn" data-cal="-7" aria-label="Woche zurück" style="padding:0 13px">${ic('chevron-left')}</button><button class="btn nomob" data-cal="0">Heute</button><button class="btn" data-cal="7" aria-label="Woche vor" style="padding:0 13px">${ic('chevron-right')}</button></div>`)
  +`<div class="wk">${D.map(d=>`<div><button class="wd ${d===today()?'t':''}" data-day="${d}" aria-pressed="${d===cal}"><span class="m s">${df(d,{weekday:'short'})}</span><b>${day(d).getDate()}</b></button>${line(d,50)}</div>`).join('')}</div><div class="card only"><div class="r hd"><h2>${df(cal,{weekday:'long',day:'numeric',month:'long'})}</h2></div>${line(cal,50)}</div>`},
gym(){
  const n=nextDay(),dn=doneToday(),sel=gday||n,c=curve(),w=lastW(),t=total(),_=0;
  const W=weights(),lost=W.length>1?w[1]-W[0][1]:null,rel=c.demo?null:c.grow;
  const H=rel!=null?[pct(rel),c.both?'Kraft im Verhältnis zu deinem Körpergewicht':'Kraft im gewählten Zeitraum']:lost!=null?[(lost>0?'+':lost<0?'−':'')+nf(Math.abs(lost),1)+' kg','Körpergewicht seit '+df(W[0][0],{month:'long'})]:[t?nf(t)+' kg':'–','Trainingsgewicht über alle Übungen zusammen'];
  return top_('Gym',dn?`${n} ist für heute erledigt`:`Als Nächstes ist ${n} dran`,`<button class="btn p" data-form="kg">${ic('weight')}<span>Gewicht<span class="nomob"> eintragen</span></span></button>`)
  +`<div class="card solid form" style="background:var(--green)"><div style="display:flex;flex-direction:column;gap:18px"><h2 style="font-size:22px">Formkurve</h2><div><div class="big" style="font-size:clamp(52px,6vw,76px)">${H[0]}</div><div style="font-size:17px;font-weight:650;margin-top:8px">${H[1]}</div></div><div class="r" style="margin-top:auto;gap:30px"><div><div class="nw" style="font-size:28px;font-weight:770;letter-spacing:-.03em">${w?nf(w[1],1)+' kg':'Offen'}</div><div class="s" style="font-weight:600">${w?'zuletzt gewogen':'Körpergewicht'}</div></div>${rel!=null||lost!=null?`<div><div class="nw" style="font-size:28px;font-weight:770;letter-spacing:-.03em">${nf(t)} kg</div><div class="s" style="font-weight:600">alle Übungen</div></div>`:''}</div></div>
<div><div class="r sp" style="flex-wrap:wrap;min-height:36px">${c.demo?'<span class="pill">Beispielverlauf</span><span class="s" style="font-weight:600">Deine echte Kurve startet mit dem ersten neuen Eintrag an einem anderen Tag.</span>':`<span class="s" style="font-weight:600">Veränderung in Prozent</span><div class="chips">${[[28,'4 Wochen'],[125,'4 Monate'],[365,'1 Jahr']].map(([d,l])=>`<button data-range="${d}" aria-pressed="${d===range}">${l}</button>`).join('')}</div>`}</div><div class="chart" style="margin-top:12px"></div><p class="s m" style="margin-top:6px">Kraft ist die Summe der Gewichte aus allen Übungen in deinem Plan.${!c.demo&&c.K&&c.k0===c.D.length-1?' Sie wird ab heute aufgezeichnet.':''}</p></div></div>
<div class="only card chips" style="padding:5px" id="seg">${DAYS.map(d=>`<button class="g" data-gday="${d}" aria-pressed="${d===sel}" style="text-align:center">${d}</button>`).join('')}</div>
<div class="three">${DAYS.map(d=>{const L=exs(d),on=d===n;return`<div class="card ${on?'solid':''} ${d===sel?'sel':''}" style="${on?'background:var(--paper)':''}"><div class="r sp hd"><span style="font-size:26px;font-weight:750;letter-spacing:-.02em">${d}</span>${on?`<button class="btn p" data-done="${d}" style="min-height:40px">${dn?ic('check')+'Erledigt':'Training fertig'}</button>`:''}</div>${L.length?L.map(x=>`<button class="li ex" data-form="ex" data-id="${x.id}"><b>${esc(x.name)}</b><span class="m s">${x.sets&&x.reps?`${esc(x.sets)} × ${esc(x.reps)}`:x.sets?esc(x.sets)+' Sätze':'Sätze offen'}</span><b class="k">${x.kg==null?'– ':nf(x.kg)} kg</b>${x.note?`<span class="m s no">${esc(x.note)}</span>`:''}</button>`).join(''):wait()}<button class="li r m" data-form="ex" data-new="${d}" style="display:flex;min-height:50px;font-weight:650">${ic('plus')}Übung hinzufügen</button></div>`}).join('')}</div>
<p class="note">Tippe auf eine Übung, um Gewicht, Sätze und Wiederholungen zu ändern.</p>`},
mails(){const L=MAILS.map((m,i)=>[m,i]).filter(([m])=>box==='Alle'||m[2]===box);return top_('Mails',`${MAILS.length-read.size} neu, Beispieldaten`)+`<div class="chips">${['Alle','Gmail','Podcast'].map(b=>`<button data-box="${b}" aria-pressed="${b===box}">${b}</button>`).join('')}</div><div class="card" style="padding-block:4px">${L.map(([m,i],k)=>mailRow(m,i).replace('class="li" ',k?'class="li" ':'class="li" data-f ')).join('')}</div><p class="note">Antippen markiert eine Mail als gelesen. Angezeigt werden nur Absender und Betreff.</p>`},
pakete(){return top_('Pakete',PACKS.length+' unterwegs, Beispieldaten')+`<div class="cols">${PACKS.map((p,k)=>`<div class="card ${k?'':'solid'}" style="${k?'':'background:var(--gold)'}"><h2 style="font-size:24px">${p[0]}</h2><div class="m" style="margin:4px 0 18px">${p[1]}</div>${STEPS.map((s,i)=>`<div class="li r ${i<p[2]?'':'m'}"><span class="bx" style="${i<p[2]?`background:${k?'var(--gold)':'var(--dk)'};border-color:transparent`:''}">${i<p[2]?ic('check').replace('class="i"',`class="i" style="color:${k?'var(--dk)':'#fff'}"`):''}</span><b>${s}</b></div>`).join('')}</div>`).join('')}</div>`},
events(){const E=coming();return top_('Events','Alles, worauf du dich freust',`<button class="btn p" data-form="event" style="--b:var(--coral)">${ic('plus')}Event</button>`)+(E.length?`<div class="cols">${E.map((e,k)=>{const n=diff(today(),e.date);return`<button class="card ${k?'':'solid'}" data-form="${e.pay?'gehalt':'event'}" data-id="${e.id}" style="${k?'':'background:var(--coral)'}"><div class="big" style="font-size:${n>1?76:46}px;${k?'color:var(--coral)':''}">${n>1?n:inD(n)}</div><div style="font-size:20px;font-weight:700;margin-top:10px">${until(n,e)}</div><div class="m">${short(e.date)}${sm(e)}</div></button>`}).join('')}</div>`:wait())+pays()},
mehr(){return top_('Mehr','Weitere Bereiche')+[['pakete','Pakete','package','gold',PACKS.length+' unterwegs'],['events','Events','ticket','coral',evs().length+' geplant'],['podcast','Podcast','mic','teal',pod.summary()],['woche','Wochenrückblick','trending-up','green','Training, Gewicht und Kraft']].map(a=>`<button class="card solid r" data-go="${a[0]}" style="background:var(--${a[3]});min-height:92px">${ic(a[2])}<span class="g"><b style="font-size:22px">${a[1]}</b><br>${a[4]}</span>${ic('chevron-right')}</button>`).join('')+`<div class="card"><h2>Konto und Sicherung</h2><div class="li" style="margin-top:12px">${st==='ok'?(sync.pending?(navigator.onLine?'Wird gerade abgeglichen …':'Änderungen warten auf Internet.'):sync.fromCache?'Offline, du siehst den letzten Stand.':'Alles abgeglichen.'):'Kein Abgleich.'}</div><button class="li" data-form="profil">Name: <b>${esc(S.profil?.name)||'eintragen'}</b></button><button class="li" data-form="gehalt">Gehalt: <b>${S.gehalt?`zum ${+S.gehalt.tag}. des Monats`:'eintragen'}</b></button><button class="li" data-form="ort">Wetter: <b>${esc(S.ort?.name)||'Ort eintragen'}</b></button><button class="li" data-export>Sicherung als Datei speichern<br><span class="m s">Die Datei ist nicht verschlüsselt. Bewahre sie sicher auf.</span></button><label class="li" style="margin:0;font-size:16px;color:inherit;cursor:pointer">Sicherung einlesen<input id="imp" type="file" accept="application/json,.json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0"></label><button class="li" data-form="pw">Passwort ändern</button><button class="li" data-out style="color:var(--coral);font-weight:650">Auf diesem Gerät abmelden</button></div>`}};

function render(){
  const act=AREAS.find(a=>a[0]===view)?.[4]?'mehr':view;
  $('n').innerHTML=AREAS.map(([k,n,i,c,x])=>`<button class="${x||''}" data-go="${k}" style="--c:var(--${c})" ${k===view||k===act&&k==='mehr'&&matchMedia('(max-width:899px)').matches?'aria-current="page"':''}>${ic(i)}${n}</button>`).join('');
  ro.disconnect();$('v').innerHTML=V[view]();document.querySelectorAll('.chart').forEach(e=>{draw(e);ro.observe(e)})}
function go(v){[v,sub='']=v.split('/');view=V[v]?v:'heute';gday=null;wo.reset();render();$('m').scrollTop=0}
const route=()=>db&&go(location.hash.slice(1)||'heute');addEventListener('hashchange',route);

// Eingabefenster
const step=(v,by,ph='0')=>`<div class="step"><button type="button" data-by="-${by}" aria-label="Weniger">${ic('minus')}</button><input id="f-kg" aria-label="Gewicht in kg" inputmode="decimal" autocomplete="off" placeholder="${ph}" value="${v==null?'':nf(v)}"><button type="button" data-by="${by}" aria-label="Mehr">${ic('plus')}</button></div><div class="m" style="text-align:center">kg</div>`;
const fld=(id,l,v,x='')=>`<label for="f-${id}">${l}<input id="f-${id}" autocomplete="off" value="${esc(v)}" ${x}></label>`;
function open(f,vals){
  const o=f.id?S[f.id]:null;if(f.id&&!o)return;form=f;const G=S.gehalt,O=S.ort;const w=lastW();
  const T={kg:'Körpergewicht',ex:o?esc(o.name):'Neue Übung',todo:'Neues To-do',profil:'Dein Name',gehalt:'Gehalt',ort:'Ort fürs Wetter',pw:'Passwort ändern',event:o?'Event ändern':'Neues Event'}[f.k];
  const B={kg:()=>step(w&&w[1],.1)+`<p class="m s" style="text-align:center;margin-top:8px">${w?`Zuletzt ${nf(w[1],1)} kg, ${short(w[0])}`:'Tippe auf die Zahl und gib dein Gewicht ein.'}</p>`+fld('date','Datum',today(),`type="date" max="${today()}"`),
  ex:()=>step(o&&o.kg,2.5)+`<div class="two">${fld('sets','Sätze',o?.sets,'placeholder="offen"')}${fld('reps','Wiederholungen',o?.reps,'placeholder="offen"')}</div>`+fld('name','Übung',o?.name)+fld('note','Notiz',o?.note),
  pw:()=>`<input type="email" autocomplete="username" value="${esc(account())}" readonly tabindex="-1" aria-hidden="true" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;pointer-events:none">`+[['old','Bisheriges Passwort','current-password'],['new','Neues Passwort','new-password'],['rep','Neues Passwort wiederholen','new-password']].map(([i,l,a])=>`<label for="f-${i}">${l}<input id="f-${i}" type="password" autocomplete="${a}"></label>`).join('')+'<p class="m s" style="margin-top:12px">Mindestens 14 Zeichen. Speichere es in Apple Passwörter, ohne Passwort kann niemand deine Daten wiederherstellen. Andere Geräte musst du danach neu anmelden.</p>',
  gehalt:()=>fld('tag','Tag im Monat, zu dem es spätestens da ist',G?.tag||'','inputmode="numeric" placeholder="1 bis 31"')+'<p class="m s" style="margin-top:12px">Fällt der Tag auf ein Wochenende, zählt der Freitag davor. Feiertage sind nicht berücksichtigt.</p>',
  ort:()=>fld('name','Stadt',O?.name,'placeholder="Stadt eingeben"')+'<div id="hits"></div><p class="m s" style="margin-top:12px">Für das Wetter fragt die App den Dienst Open-Meteo. Er bekommt den Ort, aber keine deiner Einträge. Wetterdaten: Open-Meteo.com, Orte: GeoNames.</p>',
  todo:()=>fld('name','Was steht an?',''),profil:()=>fld('name','Name',S.profil?.name),event:()=>fld('name','Name',o?.name)+fld('date','Datum',o?.date||'',`type="date" min="${today()}"`)}[f.k]();
  $('d').innerHTML=`<form id="fo" novalidate><div class="r sp"><h2>${T}</h2><button type="button" class="ib" data-close aria-label="Schließen" style="margin:0 -10px 0 0">${ic('x')}</button></div>${B}<p id="er" role="alert" style="color:var(--coral);font-weight:650;margin-top:12px;min-height:22px"></p><div class="r" style="margin-top:6px">${o||f.k==='ort'&&O?`<button type="button" class="btn" data-rm>Löschen</button>`:''}<button class="btn p g" style="min-height:54px;font-size:17px;--b:var(--${f.k==='event'||f.k==='gehalt'?'coral':f.k==='todo'?'paper':'green'})">${f.k==='ort'?'Suchen':'Speichern'}</button></div></form>`;
  if(vals)for(const[i,v]of Object.entries(vals))if($(i))$(i).value=v;
  $('d').showModal();if(f.k==='todo'||f.k==='ort'||f.k==='event'&&!o||f.k==='ex'&&!o)$('f-name').focus();else if(f.k==='kg'&&!w)$('f-kg').focus();else document.activeElement?.blur()}
const close=()=>{form=null;$('d').close()};$('d').addEventListener('close',()=>form=null);
$('d').addEventListener('submit',ev=>{ev.preventDefault();
  const f=form,g=i=>$('f-'+i)?.value.trim()??'',err=t=>$('er').textContent=t,o=f.id&&S[f.id],kg=num(g('kg')),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  if(f.k==='pw')return newPass(err);
  if(f.k==='gehalt'){const t=+g('tag');if(!Number.isInteger(t)||t<1||t>31)return err('Bitte gib einen Tag von 1 bis 31 ein.');close();save('gehalt',{t:'gehalt',tag:t});return toast('Gehaltstag gespeichert')}
  if(f.k==='ort')return findPlace(g('name'),err);
  if(f.k==='kg'){if(!kg||kg<30||kg>300)return err('Bitte gib dein Gewicht in kg ein.');if(!g('date')||g('date')>today())return err('Bitte wähle ein Datum bis heute.');close();save('kg-'+g('date'),{t:'kg',date:g('date'),kg});toast(nf(kg)+' kg gespeichert')}
  else if(!g('name'))return err('Bitte gib einen Namen ein.');
  else if(f.k==='ex'){if(g('kg')&&(kg==null||kg<0))return err('Bitte gib das Gewicht als Zahl ein.');const id=f.id||'ex-'+uid(),was=o?.kg,n={...(o||{t:'ex',day:f.day,ord:Date.now()}),name:g('name'),kg,sets:g('sets'),reps:g('reps'),note:g('note')};
    if(kg!=null&&n.start==null){n.start=kg;n.since=today()}close();save(id,n);if(o&&kg!=null&&kg!==was)save(`log-${id}-${today()}`,{t:'log',ex:id,date:today(),kg});toast('Gespeichert')}
  else if(f.k==='profil'){close();save('profil',{t:'profil',name:g('name')})}
  else if(f.k==='todo'){close();save('todo-'+uid(),{t:'todo',name:g('name'),done:false,ord:Date.now()})}
  else{if(!g('date')||g('date')<today())return err('Bitte wähle ein Datum ab heute.');close();save(f.id||'event-'+uid(),{t:'event',name:g('name'),date:g('date')})}});

let hits=[];
async function findPlace(n,err){if(n.length<2)return err('Bitte gib eine Stadt ein.');err('');$('hits').textContent='Suche …';
  const h=await places(n).catch(()=>null);if(!$('hits'))return;hits=h||[];
  $('hits').innerHTML=hits.map((x,i)=>`<button type="button" class="li" data-hit="${i}"><b>${esc(x.name)}</b><br><span class="m s">${esc(x.more)}</span></button>`).join('');if(!hits.length)err(h?'Diesen Ort habe ich nicht gefunden.':'Die Ortssuche ist gerade nicht erreichbar.')}
async function newPass(err){
  const[o,n,r]=['old','new','rep'].map(i=>$('f-'+i).value),b=$('fo').querySelector('.p');if(b.disabled)return;
  if(!o)return err('Bitte gib dein bisheriges Passwort ein.');if(n.length<14)return err('Das neue Passwort braucht mindestens 14 Zeichen.');
  if(n!==r)return err('Die beiden neuen Passwörter sind verschieden.');if(n===o)return err('Das neue Passwort ist dasselbe wie das bisherige.');
  err('');b.disabled=true;b.textContent='Einen Moment …';
  try{await changePassword(o,n);if(b.isConnected)close();toast('Passwort geändert')}
  catch(e){const t=e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'?'Das bisherige Passwort stimmt nicht.':problem(e);if(b.isConnected){err(t);b.disabled=false;b.textContent='Speichern'}else toast(t)}}

document.addEventListener('click',ev=>{
  if(ev.target===$('d'))return close();
  const b=ev.target.closest('button');if(!b)return;const a=b.dataset;
  if(a.go){if(location.hash.slice(1)===a.go)go(a.go);else location.hash=a.go}
  else if(a.pod)pod.click(a);
  else if(a.form)open({k:a.form,id:a.id,day:a.new});
  else if('close'in a)close();
  else if('export'in a){const u=URL.createObjectURL(new Blob([JSON.stringify({format:'dashboard-v1',items:S},null,1)],{type:'application/json'})),l=document.createElement('a');l.href=u;l.download=`dashboard-sicherung-${today()}.json`;l.click();setTimeout(()=>URL.revokeObjectURL(u),5000)}
  else if('out'in a){if(sync.pending)toast('Es warten noch Änderungen auf Internet. Melde dich später ab.');else logout()}
  else if(a.hit){const{name,lat,lon}=hits[+a.hit];close();save('ort',{t:'ort',name,lat,lon});toast('Wetter für '+name)}
  else if(a.week){wo.go(a.week);render()}
  else if('rm'in a){const id=form.id||form.k;close();del(id,'Gelöscht')}
  else if(a.by){const i=$('f-kg'),n=num(i.value);if(n==null)return i.focus();i.value=nf(Math.max(0,Math.round((n+ +a.by)*100)/100))}
  else if(a.tick){const o=S[a.tick];save(a.tick,{...o,done:!o.done})}
  else if(a.del)del(a.del,'To-do gelöscht');
  else if(a.done){const id='done-'+today();if(S[id])save(id,null);else{save(id,{t:'done',date:today(),day:a.done});toast(a.done+' ist erledigt',()=>save(id,null))}}
  else if(a.mail){const i=+a.mail;read.has(i)?read.delete(i):read.add(i);render()}
  else if(a.box){box=a.box;render()}
  else if(a.range){range=+a.range;render()}
  else if(a.gday){gday=a.gday;render()}
  else if(a.day){cal=a.day;render()}
  else if(a.cal){cal=+a.cal?iso(add(day(cal),+a.cal)):today();render()}});
setInterval(()=>{if(!form&&!document.hidden&&(view==='heute'||view==='kalender'))render()},60000);


document.addEventListener('change',async ev=>{
  if(ev.target.id!=='imp')return;const file=ev.target.files[0];if(!file)return;
  try{const j=JSON.parse(await file.text());if(j.format!=='dashboard-v1')throw 0;
    const L=Object.entries(j.items).filter(([id,v])=>new RegExp(`^(ex|log|kg|todo|event|done|profil|gehalt|ort|${POD.join('|')})(-[\\w-]+)?$`).test(id)&&v&&typeof v==='object'&&v.t===id.split('-')[0]);
    for(const[id,v]of L){S[id]=v;await db.doc('dash/'+id).set(v)}render();toast(L.length+' Einträge eingelesen')}
  catch{toast('Diese Datei ist keine Dashboard-Sicherung')}});

// Anmeldung und Start
function gate(create,msg=''){
  $('app').className='out';
  $('v').innerHTML=`<div class="gate"><h1>${create?'Konto anlegen':'Mein Dashboard'}</h1>${!ready?'<p class="m" style="margin-top:12px">Der Speicher ist noch nicht eingerichtet.</p>':`<form id="lo"><label for="em">E-Mail<input id="em" type="email" autocomplete="username" required></label><label for="pw">Passwort<input id="pw" type="password" autocomplete="${create?'new-password':'current-password'}" minlength="${create?14:1}" required></label>${create?'<p class="m s" style="margin-top:12px">Mindestens 14 Zeichen, am besten von deinem Gerät vorschlagen und speichern lassen. Mit dem Passwort werden deine Daten verschlüsselt. Ist es weg und kein Gerät mehr angemeldet, kann niemand sie wiederherstellen.</p>':''}<p id="le" role="alert" style="color:var(--coral);font-weight:650;margin:12px 0;min-height:22px">${msg}</p><button class="btn p" style="width:100%;min-height:54px">${create?'Konto anlegen':'Anmelden'}</button><button type="button" id="sw" class="m" style="display:block;margin:20px auto;min-height:44px">${create?'Ich habe schon ein Konto':'Zum ersten Mal hier? Konto anlegen'}</button></form>`}</div>`;
  if(!ready)return;
  $('sw').onclick=()=>gate(!create);
  $('lo').onsubmit=async ev=>{ev.preventDefault();const b=ev.submitter||$('lo').querySelector('.p');$('le').textContent='';b.disabled=true;b.textContent='Einen Moment …';
    try{const x=await login($('em').value,$('pw').value,create);begin(x)}catch(e){$('le').textContent=problem(e);b.disabled=false;b.textContent=create?'Konto anlegen':'Anmelden'}}}
function begin(x){db=x;onSignedOut(()=>location.reload());$('app').className='';route();
  db.collection('dash').onSnapshot(s=>{sync=s.metadata;if(sync.fromCache&&!s.docs.length&&st==='load')return;raw=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]));mix();st='ok';render()},()=>{if(st==='load')st='off';render();toast('Speichern oder Laden wurde vom Speicher abgelehnt')})}
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
const x0=await resume().catch(()=>null);x0?begin(x0):gate(false);
