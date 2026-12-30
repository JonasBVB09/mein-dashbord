// Liest die Textdatei, die der iPhone-Kurzbefehl aus Apple Health schreibt, und macht daraus Einträge fürs Dashboard.
// Läuft unverändert im Browser und im Mac-Helfer (JavaScriptCore), deshalb ohne import, export und Browser-Funktionen.
// Ergebnis: { "steps-<Datum>": {t:'steps',date,n,at?}, "wo-<Datum>T<hh-mm>": {t:'wo',date,at,art,min,kcal?,km?} }
// Aufbau der Datei, je Schrittmessung eine Zeile in jedem der ersten vier Blöcke:
//   dashboard-health-1 / =stand / =start / =ende / =wert / =quelle / =trainings
//   Trainings: Art|Start|Ende|Kalorien|Distanz
function parse(text) {
  const p2 = n => String(n).padStart(2, '0');
  const MON = ['jan', 'feb', 'mär|mar|mrz', 'apr', 'mai|may', 'jun', 'jul', 'aug', 'sep', 'okt|oct', 'nov', 'dez|dec'];
  // Uhrzeit so, wie sie auf dem iPhone stand, als Zahl zum Rechnen. Zeitzonen bleiben bewusst außen vor.
  const time = s => {
    s = String(s).trim();
    let m = s.match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/), a;
    if (m) a = [m[1], m[2], m[3], m[4], m[5], m[6]];
    else if ((m = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{2,4})\D+(\d{1,2}):(\d\d)(?::(\d\d))?/))) a = [m[3], m[2], m[1], m[4], m[5], m[6]];
    else if ((m = s.match(/^(\d{1,2})\.?\s+([A-Za-zäÄ]{3,})\.?\s+(\d{4})\D+(\d{1,2}):(\d\d)(?::(\d\d))?/))) a = [m[3], MON.findIndex(x => new RegExp('^(' + x + ')', 'i').test(m[2])) + 1, m[1], m[4], m[5], m[6]];
    if (!a) return null;
    a = a.map(x => +(x || 0)); if (a[0] < 100) a[0] += 2000;
    if (a[1] < 1 || a[1] > 12 || a[2] < 1 || a[2] > 31 || a[3] > 23) return null;
    return Date.UTC(a[0], a[1] - 1, a[2], a[3], a[4], a[5]);
  };
  const date = t => new Date(t).toISOString().slice(0, 10), clock = t => new Date(t).toISOString().slice(11, 16);
  // Deutsche und englische Zahlen. big: Punkt oder Komma vor genau drei Ziffern trennt Tausender.
  const num = (s, big) => {
    const m = String(s || '').replace(/[\s\u00a0\u202f'’]/g, '').match(/\d[\d.,]*/); if (!m) return null;
    let x = m[0].replace(/[.,]$/, ''); const k = Math.max(x.lastIndexOf('.'), x.lastIndexOf(',')), both = x.includes('.') && x.includes(',');
    if (k >= 0) x = !both && (big && /^\d{1,3}([.,]\d{3})+$/.test(x) || x.split(/[.,]/).length > 2) ? x.replace(/[.,]/g, '') : x.slice(0, k).replace(/[.,]/g, '') + '.' + x.slice(k + 1);
    return isFinite(+x) ? +x : null;
  };

  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map(l => l.trim()).filter(Boolean);
  if (lines[0] !== 'dashboard-health-1') throw new Error('Das ist keine Health-Datei fürs Dashboard.');
  const B = {}; let cur = null;
  for (const l of lines.slice(1)) { const m = l.match(/^=(stand|start|ende|wert|quelle|trainings)$/i); if (m) B[cur = m[1].toLowerCase()] = []; else if (cur) B[cur].push(l); }
  const out = {}, now = time((B.stand || [])[0] || ''), n = (B.wert || []).length;
  for (const k of ['start', 'ende', 'quelle']) if ((B[k] || []).length !== n) throw new Error(`Die Health-Datei ist unvollständig: ${n} Werte, aber ${(B[k] || []).length} Zeilen bei „${k}“.`);

  // Schritte: iPhone und Uhr zählen beide, die Uhr hat Vorrang. Eine iPhone-Messung zählt ganz oder gar nicht: Sie fällt weg, sobald sie
  // eine Uhr-Messung berührt, die vorn und hinten um RAND verlängert ist. Apple nennt seine Regel nicht. Diese hier trifft die Health-App
  // an drei verglichenen Tagen auf den Schritt genau (jeder Rand zwischen 140 und 920 Sekunden), anteiliges Zählen lag 7 bis 9 % darüber.
  const RAND = 3e5;
  const Q = {};
  for (let i = 0; i < n; i++) {
    const a = time(B.start[i]), z = time(B.ende[i]), v = /^\d[\d.,\s\u202f]*[^\d]*$/.test(B.wert[i]) ? num(B.wert[i], true) : null;
    if (a == null || z == null) throw new Error('In der Health-Datei ist ein Datum nicht lesbar. Im Kurzbefehl muss ISO 8601 mit Uhrzeit eingestellt sein.');
    if (v == null) throw new Error('In der Health-Datei sind die Schrittwerte nicht lesbar. Im Kurzbefehl muss unter „=wert“ der Wert ausgewählt sein.');
    const q = B.quelle[i]; (Q[q] = Q[q] || []).push({ a, z: Math.max(z, a + 1000), v });
  }
  const rank = q => /watch/i.test(q) ? 0 : /iphone/i.test(q) ? 1 : 2, sum = q => Q[q].reduce((s, x) => s + x.v, 0), days = {};
  let used = []; // belegte Zeiträume, sortiert und ohne Überschneidung
  for (const q of Object.keys(Q).sort((x, y) => rank(x) - rank(y) || sum(y) - sum(x))) {
    let i = 0;
    for (const s of Q[q].sort((x, y) => x.a - y.a)) {
      while (i < used.length && used[i][1] + RAND <= s.a) i++;
      const belegt = i < used.length && used[i][0] - RAND < s.z;
      days[date(s.a)] = (days[date(s.a)] || 0) + (belegt ? 0 : s.v);
    }
    const all = used.concat(Q[q].map(s => [s.a, s.z])).sort((x, y) => x[0] - y[0]); used = [];
    for (const r of all) { const l = used[used.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else used.push([r[0], r[1]]); }
  }
  // Der älteste Tag ist am Rand des Zeitraums abgeschnitten und würde einen richtigen Wert überschreiben
  const D = Object.keys(days).sort().slice(1);
  for (const d of D) { out['steps-' + d] = { t: 'steps', date: d, n: Math.round(days[d]) }; if (now != null && date(now) === d) out['steps-' + d].at = clock(now); }

  // Ein Training hat genau vier Striche. Ist eine Zeile dazwischen umbrochen, gehört die nächste dazu.
  const T = []; let buf = '';
  for (const l of B.trainings || []) {
    const c = x => x.split('|').length - 1; buf = c(buf + l) > 4 ? l : buf + l;
    if (c(buf) >= 4) { T.push(buf); buf = ''; }
  }
  for (const l of T) {
    const f = l.split('|').map(x => x.trim()), a = time(f[1] || ''), z = time(f[2] || ''); if (a == null || z == null || z <= a) continue;
    const v = { t: 'wo', date: date(a), at: clock(a), art: f[0].slice(0, 60) || 'Training', min: Math.max(1, Math.round((z - a) / 6e4)) };
    // Ohne Einheit (Actions liefert „201,875…“) ist das Komma immer ein Dezimalkomma
    let e = num(f[3], /[a-z]/i.test(f[3])), k = num(f[4]);
    if (e && /kj/i.test(f[3])) e /= 4.184; if (e) v.kcal = Math.round(e);
    if (k) { if (/\d\s*m$/i.test(f[4]) || !/[a-z]/i.test(f[4]) && k > 200) k /= 1000; else if (/mi/i.test(f[4])) k *= 1.609344; if (k >= .05) v.km = Math.round(k * 100) / 100; }
    out['wo-' + v.date + 'T' + v.at.replace(':', '-')] = v;
  }
  return out;
}
