// Animationen der Oberfläche, nur mit Bordmitteln des Browsers. app.js ruft before() und after() rund um jeden Neuaufbau auf.
// Beim Öffnen eines Bereichs läuft der Auftritt der Karten, bei geänderten Daten nur das, was sich geändert hat.
// Wer am Gerät „Bewegung reduzieren“ eingestellt hat, sieht alles sofort im Endzustand.
const $=s=>document.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
// Federkurve als linear(), ältere Browser (Safari vor 17.2) bekommen eine einfache Kurve
const LIN=CSS.supports('transition-timing-function','linear(0,1)');
const spring=(z,w)=>{if(!LIN)return'cubic-bezier(.2,1.1,.3,1)';const d=w*Math.sqrt(1-z*z),p=[];for(let i=0;i<=40;i++){const t=i/40;p.push(i===40?1:+(1-Math.exp(-z*w*t)*(Math.cos(d*t)+z*w/d*Math.sin(d*t))).toFixed(4))}return`linear(${p.join(',')})`};
const SOFT=spring(.78,9),POP=spring(.48,12),OUT='cubic-bezier(.16,1,.3,1)';
const an=(e,k,o)=>e&&e.animate(k,{fill:'backwards',easing:OUT,...o,...(calm?{duration:0,delay:0}:{})});
// Ein Neuaufbau mitten in einer Animation würde sie abschneiden. ruhe() führt ihn erst danach aus, mehrere Anfragen nur einmal.
let busy=0,later;const hold=ms=>busy=Math.max(busy,performance.now()+(calm?0:ms));
export const ruhe=f=>{clearTimeout(later);const w=busy-performance.now();if(w<=0)f();else later=setTimeout(()=>ruhe(f),w+20)};
const tween=(ms,f,end)=>{const t0=performance.now(),s=()=>{const t=Math.min(1,(performance.now()-t0)/ms);f(1-(1-t)**4);t<1?requestAnimationFrame(s):end?.()};s()};
const RE=/−?\d[\d.]*(,\d+)?/;
function count(e,from=0,ms=1000){ // Zahl im ersten passenden Textknoten hochzählen
  const n=[...e.childNodes].find(x=>x.nodeType===3&&RE.test(x.data));if(!n)return;const s=n.data,m=s.match(RE)[0],dec=(m.split(',')[1]||'').length,v=+m.replace('−','-').replace(/\./g,'').replace(',','.');
  tween(ms,p=>{n.data=p===1?s:s.replace(m,(from+(v-from)*p).toLocaleString('de-DE',{minimumFractionDigits:dec,maximumFractionDigits:dec}).replace('-','−'))})}
// Kurve zeichnet sich, der Punkt fährt an der Spitze mit
export function chart(el){
  if(calm||el._t===undefined)return;const svg=el.querySelector('svg');if(!svg)return;const L=$$('polyline',svg),C=$$('circle',svg);if(!L.length)return;
  const id='c'+Math.random().toString(36).slice(2),NS='http://www.w3.org/2000/svg',cp=document.createElementNS(NS,'clipPath'),r=document.createElementNS(NS,'rect');cp.id=id;cp.append(r);svg.prepend(cp);
  [...L,...$$('polygon',svg)].forEach(x=>x.setAttribute('clip-path',`url(#${id})`));
  const P=L.map(l=>l.getAttribute('points').trim().split(/\s+/).map(p=>p.split(',').map(Number))),x0=Math.min(...P.map(p=>p[0][0])),x1=Math.max(...P.map(p=>p.at(-1)[0])),T=$$('text[font-weight="750"]',svg);
  r.setAttribute('y',-50);r.setAttribute('height',900);r.setAttribute('x',x0-6);T.forEach(t=>t.style.opacity=0);
  const f=()=>{const t=el._t===null?0:Math.min(1,(performance.now()-el._t)/1500),p=t<.5?4*t**3:1-(2-2*t)**3/2,x=x0+(x1-x0)*p;r.setAttribute('width',Math.max(0,x-x0+6+(t===1?20:0)));
    P.forEach((p,i)=>{const j=p.findIndex(q=>q[0]>=x-.01),b=p[j<0?p.length-1:j],a=p[Math.max(0,j-1)],y=b[0]===a[0]?b[1]:a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);C[i]?.setAttribute('cx',Math.max(x,p[0][0]));C[i]?.setAttribute('cy',y);if(C[i])C[i].style.opacity=x<p[0][0]-.1||el._t===null?0:1});
    if(t<1){if(el._t!==null&&svg.isConnected)requestAnimationFrame(f)}else{const first=!el._done;el._done=1;T.forEach((t,i)=>{t.style.opacity='';first&&an(t,{opacity:[0,1],transform:['translateY(8px)','none']},{duration:400,delay:i*80})});if(first)C.forEach(c=>{c.style.transformBox='fill-box';c.style.transformOrigin='center';an(c,{transform:['scale(1)','scale(1.7)','scale(1)']},{duration:420})})}};f()}
function reveal(c,d,dx){
  c.style.opacity='';an(c,{opacity:[0,1]},{duration:300,delay:d});an(c,{transform:[`translate(${dx}px,${dx?0:46}px) scale(.95)`,'none']},{duration:900,delay:d,easing:SOFT});
  const go=()=>{$$('.big,.wv,.cn,.sumc b',c).forEach(e=>count(e));$$('.chart',c).forEach(e=>{e._t=performance.now()+150;e._go?.()})};setTimeout(go,d+60);
  const q=(s,k,o,st)=>$$(s,c).forEach((e,i)=>an(e,k,{...o,delay:d+(o.delay||0)+i*st}));
  q('.mt i',{transform:['scaleX(0)','none'],transformOrigin:['0 0','0 0']},{duration:1100,delay:200},0);
  q('.bars b',{transform:['scaleY(0)','none'],transformOrigin:['50% 100%','50% 100%']},{duration:900,delay:150,easing:spring(.62,10)},55);q('.bars .bar>span',{opacity:[0,1]},{duration:300,delay:550},55);
  q('.dc b',{transform:['scale(0)','none']},{duration:700,delay:220,easing:POP},c.querySelector('.mo')?22:60);q('.zi i.f',{transform:['scaleX(0)','none'],transformOrigin:['0 0','0 0']},{duration:450,delay:500},110);
  q('.ck>div',{opacity:[0,1],transform:['translateY(22px) scale(.9)','none']},{duration:800,delay:150,easing:SOFT},80);q('.li',{opacity:[0,1],transform:['translateX(18px)','none']},{duration:500,delay:120},45);
  const s=c.querySelector('svg[viewBox="0 0 340 70"] polyline');if(s){s.setAttribute('pathLength',1);an(s,{strokeDasharray:['1 1','1 1'],strokeDashoffset:[1,0]},{duration:1100,delay:d+200});an(s.nextElementSibling,{opacity:[0,0,1]},{duration:1200,delay:d+200})}
}
let last=null,lastBox=null,lvl=null,wxOn=false,io,ORDER=['heute','gym','kalender','verlauf','fitness','woche','mehr'];
// Regen und Wellen pausieren außerhalb des Bildes, das spart Akku
const sicht=new IntersectionObserver(E=>E.forEach(x=>x.target.classList.toggle('aus',!x.isIntersecting)));
let ziel=2;const levelY=l=>100-Math.min(1,l/ziel)*86; // Prozent der Kartenhöhe
function sea(l){const c=$('.wat');if(!c)return;const P='M0 8'+[...Array(8)].map((_,i)=>`q12.5 ${i%2?8:-8} 25 0`).join('')+'V16H0Z',w=n=>`<svg class="${n}" viewBox="0 0 200 16" preserveAspectRatio="none"><path d="${P}"/></svg>`;
  c.insertAdjacentHTML('afterbegin',`<div class="sea"><div class="lv">${w('w0')}${w('w1')}</div></div>`);const e=c.querySelector('.lv');e.style.top=levelY(l)+'%';return e}
export const before=()=>{const p=$('#pill');lastBox=p&&p._box};
// Gleitende Auswahl in der Navigation
function pill(move){
  const cur=$$('nav [aria-current]').find(e=>e.offsetParent),n=$('#n'); // auf dem iPhone ist „Woche“ ausgeblendet und „Mehr“ markiert
  $('#pill')?.remove();if(!cur)return;
  const nb=n.getBoundingClientRect(),b=(matchMedia('(max-width:899px)').matches?cur.querySelector('svg'):cur).getBoundingClientRect(),box={x:b.x-nb.x-n.clientLeft,y:b.y-nb.y-n.clientTop+n.scrollTop,w:b.width,h:b.height,c:getComputedStyle(cur).getPropertyValue('--c')},at=q=>`translate(${q.x}px,${q.y}px)`,p=document.createElement('i');
  p.id='pill';p._box=box;p.style.cssText=`width:${box.w}px;height:${box.h}px;transform:${at(box)};background:${box.c}`;n.prepend(p);
  if(move&&!calm&&lastBox&&lastBox.w===box.w&&(lastBox.x!==box.x||lastBox.y!==box.y)){an(p,{transform:[at(lastBox),at(box)]},{duration:700,easing:SOFT});an(p,{background:[lastBox.c,box.c]},{duration:350});an(cur.querySelector('svg'),{transform:['scale(.7) rotate(-14deg)','none']},{duration:700,easing:POP})}}
addEventListener('resize',()=>pill());
export function after(view,ok,water,wasserziel){
  ziel=wasserziel;
  const enter=ok&&view!==last,dx=enter&&last?(ORDER.indexOf(view)>ORDER.indexOf(last)?70:-70):0;$('#v').style.setProperty('--now',-performance.now()+'ms');
  pill(true);
  const wc=$('.wxc');if(wc&&wc.querySelector('.wxn [href="#i-cloud-rain"]'))wc.insertAdjacentHTML('beforeend',`<div class="fx">${[...Array(26)].map((_,i)=>`<i style="left:${(i*37+9)%108}%;opacity:${.22+i%4*.1};animation-duration:${900+i%5*130}ms;animation-delay:${Math.round(-performance.now()-i*347)}ms"></i>`).join('')}</div>`);
  const e=sea(water),on=!!$('.wxn');sicht.disconnect();$$('.wat,.wxc').forEach(c=>sicht.observe(c));
  if(ok)last=view;const wxNeu=on&&!wxOn;if(wc)wxOn=on;if(calm)return;
  if(enter){hold(1750);io?.disconnect();let n=0,t=0;io=new IntersectionObserver(E=>{if(performance.now()-t>200){n=0;t=performance.now()}E.filter(x=>x.isIntersecting).forEach(x=>{io.unobserve(x.target);reveal(x.target,n++*75,dx);if(x.target.classList.contains('wat'))an(x.target.querySelector('.lv'),{top:['108%',levelY(water)+'%']},{duration:1500,easing:spring(.5,10),delay:150})})},{root:$('#m'),rootMargin:'0px 0px -40px'});
    an($('.top'),{opacity:[0,1],transform:[`translate(${dx}px,${dx?0:-14}px)`,'none']},{duration:600});
    $$('.card').forEach(c=>{c.style.opacity=0;$$('.chart',c).forEach(x=>{x._t=null});io.observe(c)})}
  else{if(e&&lvl!==null&&lvl!==water){hold(1900);pour(e,lvl,water)}if(wxNeu)$$('.wxn,.wxd').forEach((x,i)=>{an(x,{opacity:[0,1],transform:['translateY(12px)','none']},{duration:600,delay:i*90})})}
  lvl=water}
function pour(e,a,b){
  const c=$('.wat'),up=b>a,y=levelY(a),big=c.querySelector('.big'),D=up?360:0;if(up){const d=document.createElement('i');d.className='drop';c.querySelector('.sea').append(d);an(d,{opacity:[1,1],transform:['translate(0,0) scale(.5)',`translate(${c.clientHeight*y/141}px,${c.clientHeight*y/141}px) scale(1.15)`]},{duration:D,easing:'cubic-bezier(.5,0,.9,.6)'});
    const r=document.createElement('i');r.className='ring';r.style.top=y+'%';c.querySelector('.sea').append(r);an(r,{opacity:[.9,0],transform:['scale(.2)','scale(2.6)']},{duration:800,delay:D,fill:'none'});
    for(let i=0;i<9;i++){const s=document.createElement('i');s.className='bb';const z=5+i%4*2,x=(i-4)*17;s.style.cssText=`left:50%;top:${y}%;width:${z}px;height:${z}px`;c.querySelector('.sea').append(s);an(s,[{opacity:1,transform:'none',easing:'cubic-bezier(.2,.7,.5,1)'},{opacity:1,transform:`translate(${x*.6}px,${-26-i%3*14}px)`,easing:'cubic-bezier(.5,0,.8,.5)'},{opacity:0,transform:`translate(${x}px,20px)`}],{duration:620,delay:D,fill:'none'})}}
  an(e,{top:[y+'%',levelY(b)+'%']},{duration:1500,delay:D,easing:spring(.42,11)});$$('svg',e).forEach(s=>an(s,{scale:['1 1','1 2.6','1 .8','1 1.6','1 1']},{duration:1500,delay:D,easing:'ease-out'}));
  const end=big.textContent;big.textContent=end.replace(RE,a.toLocaleString('de-DE'));setTimeout(()=>{big.textContent=end;count(big,a,600);an(big,{transform:['scale(1)','scale(1.18)','scale(1)']},{duration:520,easing:'ease-out'})},D);
  if(b>=ziel&&a<ziel)setTimeout(()=>{for(let i=0;i<22;i++){const s=document.createElement('i');s.className='bb';const z=6+i%5*4;s.style.cssText=`left:${(i*43+7)%96}%;top:104%;width:${z}px;height:${z}px`;c.querySelector('.sea').append(s);an(s,{opacity:[0,.75,.75,0],transform:['none',`translate(${(i%3-1)*18}px,${-c.clientHeight*(.75+i%4*.1)}px)`]},{duration:1400+i%5*220,delay:i*50,fill:'none',easing:'ease-in-out'})}},D+250)}
// Bilanz nach einem geschafften Training: {day, date, n, goal, count, up, K, X, since}. done läuft, wenn sie geschlossen ist.
export function bilanz(d,done){
  const k=d.K?d.K.at(-1):0,rund=Math.abs(k)<9.95?1:0,kurve=!!d.K&&d.K.some(v=>Math.abs(v)>=.05),lo=Math.min(0,...(d.K||[])),hi=Math.max(lo+1,...(d.K||[])),Xm=d.X?.at(-1)||1,Y=v=>140-(v-lo)*130/(hi-lo),pts=kurve&&d.K.map((v,i)=>`${d.X[i]*338/Xm} ${Y(v)}`).join('L');
  const pz=v=>{const z=Math.abs(v).toLocaleString('de-DE',{minimumFractionDigits:rund,maximumFractionDigits:rund});return`${v>=.05?'+':v<=-.05?'−':''}${z} %`},w=document.createElement('dialog');w.className='fin';w.setAttribute('aria-label',d.day+', Training abgeschlossen');
  w.innerHTML=`<div><span class="mk"><span class="m">${d.date}</span></span><span class="mk"><h1>${d.day}</h1></span><span class="mk"><span class="fu">Training abgeschlossen</span></span><div class="hl"></div>${d.count?`<div class="rw"><span>Übungen</span><b>${d.count}</b></div>`:''}${kurve?`<div class="rw"><span>Gesteigert seit Beginn</span><b>${d.up}</b></div><div class="rw kr"><span>Kraft seit ${d.since}</span><b>${pz(k)}</b></div><svg class="kv" viewBox="0 0 338 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${Y(0)}H338" stroke="#34373e" vector-effect="non-scaling-stroke"/><path class="ar" d="M${pts}L338 ${Y(0)}L0 ${Y(0)}Z" fill="#86c94a" opacity=".1"/><path class="ln" d="M${pts}" pathLength="1" fill="none" stroke="#86c94a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`:d.count?'<p class="m" style="margin-top:16px">Deine Kraftkurve erscheint hier, sobald du bei einer Übung ein neues Gewicht einträgst.</p>':''}</div>
<div class="ft"><div class="r sp" style="margin-bottom:12px"><b>Diese Woche</b><span class="m">${d.n} von ${d.goal} Trainings</span></div><div class="seg">${[...Array(Math.max(d.goal,d.n))].map((_,i)=>`<i>${i<d.n?'<b></b>':''}</i>`).join('')}</div><button type="button" class="btn">Fertig</button></div>`;
  const q=s=>w.querySelector(s),IO='cubic-bezier(.65,0,.35,1)';document.body.append(w);w.showModal();
  an(w,{clipPath:['inset(100% 0 0 0)','inset(0% 0 0 0)']},{duration:700,easing:'cubic-bezier(.7,0,.2,1)'});
  $$('.mk>*',w).forEach((e,i)=>an(e,{transform:['translateY(110%)','none']},{duration:900,delay:480+i*90}));an(q('.hl'),{transform:['scaleX(0)','none']},{duration:900,delay:750,easing:IO});
  $$('.rw,p.m',w).forEach((e,i)=>an(e,{opacity:[0,1],transform:['translateY(12px)','none']},{duration:700,delay:900+i*110}));
  if(kurve&&!calm){an(q('.ln'),{strokeDasharray:['1 1.1','1 1.1'],strokeDashoffset:[1,0]},{duration:1300,delay:1250,easing:IO});an(q('.ln'),{opacity:[0,1]},{duration:60,delay:1250});an(q('.ar'),{opacity:[0,.1]},{duration:700,delay:2200});const z=q('.kr b');z.textContent=pz(0);setTimeout(()=>tween(1300,p=>z.textContent=pz(k*p)),1250)}
  an(q('.ft'),{opacity:[0,1]},{duration:600,delay:1300});$$('.seg b',w).forEach((b,i,A)=>an(b,{transform:['scaleX(0)','none']},i===A.length-1?{duration:700,delay:1610+i*60,easing:IO}:{duration:350,delay:1450+i*60}));
  let zu=false;const ende=()=>{if(zu)return;zu=true;removeEventListener('hashchange',ende);an(w,{clipPath:['inset(0% 0 0 0)','inset(100% 0 0 0)']},{duration:420,easing:'cubic-bezier(.7,0,.3,1)',fill:'both'}).finished.finally(()=>{w.close();w.remove();done()})};
  q('button').onclick=ende;w.addEventListener('cancel',ev=>{ev.preventDefault();ende()});addEventListener('hashchange',ende)}
