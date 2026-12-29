// Aktien: neutrale Beobachtungsliste mit Kursen aus zwei kostenlosen Zugängen.
//   Alpha Vantage: deutsche und US-Aktien, Schlusskurse. 25 Abfragen am Tag, eine je Aktie oder Suche, höchstens eine je Sekunde.
//   Twelve Data (freiwillig): US-Aktien während des Handels. 800 Abfragen am Tag, 8 je Minute, eine je Aktie.
// Einträge: aktie-<Kürzel> {t,code,name,cur,us,ord}, kurse {t,day,n,q:{<code>:{p,c,d oder z,e,k,a}}}, kurskey {t,av,td}
//   p Kurs, c Veränderung in Prozent, d Handelstag (Schlusskurs), z Zeitpunkt (laufender Kurs),
//   e erwarteter Handelstag, k Versuche dafür, a letzter Versuch. n zählt die Abfragen bei Alpha Vantage je Tag für alle Geräte.
// Alles liegt verschlüsselt im eigenen Speicher. Die Anbieter sehen nur Kürzel, Suchwort, IP-Adresse und Schlüssel.
export const TYPES = ['aktie', 'kurse'];
const LIMIT = 25, RESERVE = 3, MAX = 15, MIN = 60000;
const p2 = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

// Jüngster Werktag, dessen Schlusskurs vorliegen müsste: deutsche Aktien ab 20 Uhr, US-Aktien ab 23 Uhr
export function expected(now, us) { const d = new Date(now); if (d.getHours() < (us ? 23 : 20)) d.setDate(d.getDate() - 1); while (d.getDay() % 6 === 0) d.setDate(d.getDate() - 1); return iso(d); }
// Schlusskurs: je Handelstag höchstens drei Versuche mit drei Stunden Abstand (Feiertage, späte Lieferung)
export const dueClose = (q, now, us) => { const e = expected(now, us); return !q || !(q.d >= e) && (q.e !== e || q.k < 3 && now - q.a > 180 * MIN); };
// Laufender Kurs: werktags 15 bis 23 Uhr alle zehn Minuten, sonst einmal nach Handelsschluss
export function dueLive(q, now) {
  if (!q?.z) return !q || now - q.a > 10 * MIN;
  const c = new Date(now); c.setHours(22, 10, 0, 0); while (c > now || c.getDay() % 6 === 0) c.setDate(c.getDate() - 1);
  return q.a < +c || now.getDay() % 6 !== 0 && now.getHours() >= 15 && now.getHours() < 23 && now - q.a > 10 * MIN;
}

export default function ({ get, list, save, toast, esc, ic, top_, ready, redraw }) {
  let busy = false, wait = 0, note = '';
  const all = () => list('aktie').sort((a, b) => a.ord - b.ord), keys = () => get('kurskey') || {}, data = () => get('kurse') || { t: 'kurse', day: '', n: 0, q: {} };
  const today = () => iso(new Date()), used = () => data().day === today() ? data().n : 0, live = a => !!(a.us && keys().td);
  const idOf = code => 'aktie-' + code.replace(/[^\w-]/g, '-');
  const money = (p, cur) => { try { return p.toLocaleString('de-DE', { style: 'currency', currency: cur, minimumFractionDigits: 2, maximumFractionDigits: Math.abs(p) < 1 ? 4 : 2 }); } catch { return p.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' ' + cur; } };
  const date = d => d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  const clock = ms => { const d = new Date(ms), t = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr'; return iso(d) === today() ? t : date(d) + ', ' + t; };
  const pause = ms => new Promise(r => setTimeout(r, ms)), fin = x => { const n = parseFloat(x); return isFinite(n) ? n : null; };

  async function ask(url, params) {
    let r; try { r = await fetch(url + '?' + new URLSearchParams(params), { referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' }); }
    catch { throw Error(navigator.onLine ? 'Der Kursdienst ist gerade nicht erreichbar.' : 'Keine Verbindung zum Internet.'); }
    return r.json().catch(() => { throw Error('Der Kursdienst hat unverständlich geantwortet.'); });
  }
  let lastAv = 0;
  async function av(params) { // Fehler kommen hier mit Status 200 und einem Satz als Text
    await pause(Math.max(0, lastAv + 1500 - Date.now())); lastAv = Date.now();
    const j = await ask('https://www.alphavantage.co/query', { ...params, apikey: keys().av }), t = String(j.Information || j.Note || j['Error Message'] || '');
    if (/per day|daily/i.test(t)) throw Error('Alpha Vantage: Die kostenlosen Abfragen für heute sind aufgebraucht.');
    if (/apikey|api key/i.test(j['Error Message'] || '')) throw Error('Alpha Vantage nimmt den Schlüssel nicht an.');
    if (j.Information || j.Note) throw Error('Alpha Vantage ist gerade ausgelastet. Die App versucht es später noch einmal.');
    return j;
  }
  async function td(codes) {
    const sym = c => c.replace('-', '.'), j = await ask('https://api.twelvedata.com/quote', { symbol: codes.map(sym).join(','), apikey: keys().td });
    if (j.code === 401) throw Error('Twelve Data nimmt den Schlüssel nicht an.');
    if (j.code === 429) throw Error('Twelve Data ist gerade ausgelastet. Die App versucht es gleich noch einmal.');
    return Object.fromEntries(codes.map(c => [c, codes.length > 1 ? j[sym(c)] : j]));
  }

  async function load(L) {
    if (busy || !L.length) return; busy = true; note = ''; redraw();
    const N = {}, old = data().q; let n = 0, bad = 0;
    try {
      const T = L.filter(live).slice(0, 8), A = L.filter(a => !live(a));
      if (T.length) { const R = await td(T.map(a => a.code)); for (const a of T) { const x = R[a.code], p = fin(x?.close), z = Number(x?.last_quote_at || x?.timestamp); if (p > 0 && z > 0) N[a.code] = { p, c: fin(x.percent_change), z: z * 1000, a: Date.now() }; else { bad++; N[a.code] = { ...old[a.code], a: Date.now() }; } } }
      for (const a of A) {
        const e = expected(new Date(), a.us), o = old[a.code]; n++;
        const x = (await av({ function: 'GLOBAL_QUOTE', symbol: a.code }))['Global Quote'], p = fin(x?.['05. price']);
        N[a.code] = { ...(p > 0 ? { p, c: fin(x['10. change percent']), d: x['07. latest trading day'] } : o), e, k: o?.e === e ? o.k + 1 : 1, a: Date.now() }; if (!(p > 0)) bad++;
      }
      if (bad) note = bad === 1 ? 'Für eine Aktie gab es gerade keinen Kurs.' : `Für ${bad} Aktien gab es gerade keinen Kurs.`;
    } catch (e) { note = e.message; wait = Date.now() + (/aufgebraucht|Schlüssel/.test(note) ? 60 : 3) * MIN; }
    busy = false;
    const keep = new Set(all().map(a => a.code)), q = Object.fromEntries(Object.entries({ ...data().q, ...N }).filter(([c]) => keep.has(c)));
    if (n || Object.keys(N).length) save('kurse', { t: 'kurse', q, day: today(), n: used() + n });
    redraw();
  }
  function tick() {
    const K = keys(); if (!K.av && !K.td || busy || !ready() || !navigator.onLine || document.hidden || Date.now() < wait) return;
    const now = new Date(), q = data().q, L = all(), old = (a, b) => (q[a.code]?.a || 0) - (q[b.code]?.a || 0);
    const T = L.filter(a => live(a) && dueLive(q[a.code], now)).sort(old).slice(0, 8);
    const A = K.av ? L.filter(a => !live(a) && dueClose(q[a.code], now, a.us)).sort(old).slice(0, Math.max(0, LIMIT - RESERVE - used())) : [];
    load([...T, ...A]);
  }

  // Eigenes Fenster, damit das Neuzeichnen der Seite keine Eingaben löscht
  const box = document.createElement('dialog'); document.body.append(box);
  const $ = s => box.querySelector(s); let submit = null;
  const show = (title, body, ok) => { box.innerHTML = `<form novalidate><div class="r sp"><h2>${title}</h2><button type="button" class="ib" data-x aria-label="Schließen" style="margin:0 -10px 0 0">${ic('x')}</button></div>${body}</form>`; submit = ok; box.showModal(); };
  const err = t => { const e = $('#a-er'); if (e) e.textContent = t; };
  const er = '<p id="a-er" role="alert" style="color:var(--coral);font-weight:650;margin-top:12px;min-height:22px"></p>', go = t => `<button class="btn p" style="width:100%;min-height:54px;font-size:17px;margin-top:6px;--b:var(--lime)">${t}</button>`;
  box.addEventListener('submit', e => { e.preventDefault(); submit?.(); });
  box.addEventListener('close', () => { submit = null; box.innerHTML = ''; });
  box.addEventListener('click', e => {
    if (e.target === box || e.target.closest('[data-x]')) return box.close();
    const b = e.target.closest('[data-hit]'); if (!b) return;
    const x = JSON.parse(b.dataset.hit), id = idOf(x.code); box.close();
    if (get(id)) return toast(x.name + ' ist schon in deiner Liste');
    save(id, { t: 'aktie', ...x, ord: Date.now() }); toast(x.name + ' hinzugefügt');
    wait = 0; tick();
  });

  const field = (id, label, set) => `<label for="${id}">${label}<input id="${id}" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${set ? 'Gespeichert, hier ersetzen' : ''}"></label>`;
  function keyForm() {
    const K = keys();
    show('Schlüssel für Kurse', `${field('a-av', 'Alpha Vantage', K.av)}${field('a-td', 'Twelve Data (freiwillig)', K.td)}<p class="m s" style="margin-top:12px">Die Schlüssel werden verschlüsselt gespeichert und gelten auf allen deinen Geräten. In der Sicherungsdatei stehen sie nicht.</p>${er}${go('Speichern')}`, () => {
      const v = $('#a-av').value.trim(), w = $('#a-td').value.trim(); if (!v && !w) return err('Bitte füge einen Schlüssel ein.');
      if ([v, w].some(k => k && !/^\w{8,64}$/.test(k))) return err('Das sieht nicht nach dem Schlüssel aus. Kopiere ihn noch einmal vollständig.');
      box.close(); wait = 0; note = ''; save('kurskey', { t: 'kurskey', ...K, ...(v && { av: v }), ...(w && { td: w }) }); toast('Schlüssel gespeichert'); tick();
    });
  }
  function addForm() {
    if (all().length >= MAX) return toast(`Mehr als ${MAX} Aktien schafft der kostenlose Zugang nicht`);
    let run = false;
    show('Aktie hinzufügen', `<label for="a-q">Name der Firma<input id="a-q" autocomplete="off" spellcheck="false" placeholder="zum Beispiel Siemens"></label>${er}${go('Suchen')}<div id="a-hits" style="margin-top:10px"></div>`, async () => {
      const q = $('#a-q').value.trim(), b = $('.p'); if (run) return; if (q.length < 2) return err('Bitte gib einen Namen ein.');
      if (used() >= LIMIT) return err('Die kostenlosen Abfragen für heute sind aufgebraucht. Morgen geht es weiter.');
      run = true; err(''); b.textContent = 'Einen Moment …';
      try {
        const j = await av({ function: 'SYMBOL_SEARCH', keywords: q }); save('kurse', { ...data(), day: today(), n: used() + 1 });
        const rank = x => x.code.endsWith('.DEX') ? 0 : x.us ? 1 : 2;
        const H = (Array.isArray(j.bestMatches) ? j.bestMatches : []).map(x => ({ code: String(x['1. symbol'] || ''), name: String(x['2. name'] || '').slice(0, 80), cur: String(x['8. currency'] || '').slice(0, 5), us: x['4. region'] === 'United States', r: String(x['4. region'] || '') })).filter(x => x.code).sort((a, b) => rank(a) - rank(b));
        if (!box.open || !b.isConnected) return;
        $('#a-hits').innerHTML = H.map(({ r, ...x }) => `<button type="button" class="li" data-hit="${esc(JSON.stringify(x))}"><b>${esc(x.name)}</b><br><span class="m s">${esc([place(x) || r, x.cur, x.code.split('.')[0]].join(', '))}</span></button>`).join('') || '<p class="m">Nichts gefunden. Versuch es mit einem kürzeren Namen.</p>';
      } catch (e) { err(e.message); }
      run = false; if (b.isConnected) b.textContent = 'Suchen';
    });
    $('#a-q').focus();
  }

  const place = a => a.us ? 'USA' : ({ DEX: 'Xetra', FRK: 'Frankfurt', LON: 'London', PAR: 'Paris', AMS: 'Amsterdam' })[a.code.split('.')[1]] || a.code.split('.')[1] || '';
  const quote = a => {
    const q = data().q[a.code]; if (!(q?.p > 0)) return { p: '–', c: '', t: busy ? 'Wird geladen …' : 'Noch kein Kurs' };
    const up = q.c >= .005, dn = q.c <= -.005;
    return { p: money(q.p, a.cur), t: q.z ? 'Stand ' + clock(q.z) : 'Schlusskurs ' + (q.d ? date(new Date(q.d + 'T12:00')) : ''), c: q.c == null ? '' : `<span class="nw" style="color:var(--${up ? 'green' : dn ? 'coral' : 'mut'});font-weight:700">${up ? '▲ +' : dn ? '▼ −' : ''}${Math.abs(q.c).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %</span>` };
  };
  const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer" style="color:var(--lime);font-weight:650">${t}</a>`;
  const kind = () => { const L = all(), n = L.filter(live).length; return !n ? 'Schlusskurse, nicht live' : n === L.length ? 'US-Kurse, alle 10 Minuten neu' : 'US-Kurse alle 10 Minuten neu, übrige Schlusskurse'; };
  return {
    tick,
    summary: () => all().length ? all().length + (all().length === 1 ? ' Aktie' : ' Aktien') : 'Kurse beobachten',
    home() {
      const L = all(); if (!L.length) return '';
      return `<div class="card akh"><div class="r hd"><span class="tile" style="background:var(--lime)">${ic('trending-up')}</span><h2 class="g">Aktien</h2><button class="ib m" data-go="aktien" aria-label="Aktien öffnen">${ic('chevron-right')}</button></div><div class="akg">${L.map(a => { const q = quote(a); return `<div><div class="el m s">${esc(a.name)}</div><div class="r" style="gap:0 10px;flex-wrap:wrap"><b class="nw" style="font-size:20px">${q.p}</b>${q.c}</div><div class="m s">${q.t}</div></div>`; }).join('')}</div></div>`;
    },
    view() {
      const L = all(), K = keys(), left = Math.max(0, LIMIT - used());
      const setup = `<div class="card"><h2 style="font-size:22px">Einmal einrichten</h2><p class="m" style="margin-top:8px">Die Kurse kommen von Alpha Vantage. Das ist kostenlos, du brauchst dafür nur einen eigenen Schlüssel.</p><ol style="padding-left:22px;margin:16px 0 20px;line-height:1.7"><li>Öffne ${link('https://www.alphavantage.co/support/#api-key', 'die Seite von Alpha Vantage')}.</li><li>Wähle „Investor“, trag bei „Organization“ zum Beispiel „privat“ ein, dazu deine E-Mail, und tippe auf „GET FREE API KEY“.</li><li>Kopiere den Schlüssel, der dann erscheint.</li><li>Tippe hier auf „Schlüssel eintragen“ und füge ihn ein.</li></ol><button class="btn p" data-ak="key" style="--b:var(--lime)">Schlüssel eintragen</button></div>`;
      const more = `<div class="card"><h2>US-Kurse auch während des Handels</h2><p class="m" style="margin:8px 0 14px">Freiwillig: Mit einem zweiten kostenlosen Schlüssel von ${link('https://twelvedata.com/register', 'Twelve Data')} sind US-Aktien tagsüber aktuell. Deutsche Aktien bleiben beim Schlusskurs, laufende Kurse dafür kosten dort Geld.</p><button class="btn" data-ak="key">Zweiten Schlüssel eintragen</button></div>`;
      return top_('Aktien', kind(), K.av ? `<button class="btn p" data-ak="add" style="--b:var(--lime)">${ic('plus')}Aktie</button>` : '') + (K.av ? '' : setup)
        + (L.length ? `<div class="card" style="padding-block:4px">${L.map((a, i) => { const q = quote(a); return `<div class="li r" ${i ? '' : 'data-f'}><div class="g"><b class="el" style="display:block">${esc(a.name)}</b><span class="m s">${esc(place(a))}, ${q.t}</span></div><div style="text-align:right" class="nw"><b style="font-size:19px;display:block">${q.p}</b><span class="s">${q.c}</span></div><button class="ib m" data-ak="rm" data-id="${esc(a.id)}" aria-label="${esc(a.name)} entfernen" style="margin:0 -10px 0 0">${ic('x')}</button></div>`; }).join('')}</div>` : K.av ? '<div class="card"><p class="m">Deine Liste ist noch leer. Tippe oben auf „Aktie“ und such nach dem Namen.</p></div>' : '')
        + (note ? `<p role="status" style="color:var(--coral);font-weight:650">${esc(note)}</p>` : '')
        + (K.av && !K.td ? more : '')
        + (K.av || K.td ? `<div class="r" style="flex-wrap:wrap">${L.length ? `<button class="btn" data-ak="load" ${busy ? 'disabled' : ''}>${busy ? 'Lädt …' : 'Jetzt aktualisieren'}</button>` : ''}<button class="btn" data-ak="key">Schlüssel</button></div><p class="note">Prozent zeigt die Veränderung zum vorherigen Schlusskurs. Die App holt neue Kurse von selbst, solange sie offen ist. Heute sind bei Alpha Vantage noch ${left} von ${LIMIT} kostenlosen Abfragen übrig, jeder Schlusskurs und jede Suche braucht eine.</p>` : '');
    },
    click(a) {
      if (a.ak === 'key') keyForm();
      else if (a.ak === 'add') addForm();
      else if (a.ak === 'rm') { const old = get(a.id); if (old) { save(a.id, null); toast(old.name + ' entfernt', () => save(a.id, old)); } }
      else if (a.ak === 'load') {
        const K = keys(), L = all().filter(x => live(x) || K.av), n = L.filter(x => !live(x)).length;
        if (used() + n > LIMIT) toast('Dafür reichen die kostenlosen Abfragen heute nicht mehr'); else load(L);
      }
    }
  };
}
