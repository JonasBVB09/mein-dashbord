// Erkennt Versandmails und macht daraus Pakete. Läuft nur auf dem Mac, Mailtexte verlassen ihn nie.
const HAENDLER = [[/(^|\.)amazon\./, 'Amazon', 1], [/(^|\.)(dhl|deutschepost|paket)\./, 'DHL'], [/hermes/, 'Hermes'], [/(^|\.)dpd\./, 'DPD'], [/(^|\.)gls-/, 'GLS'], [/(^|\.)ups\.com$/, 'UPS'], [/fedex/, 'FedEx'],
  [/zalando/, 'Zalando', 1], [/(^|\.)otto\.de$/, 'OTTO', 1], [/(^|\.)ebay\./, 'eBay', 1], [/aboutyou/, 'About You', 1], [/mediamarkt/, 'MediaMarkt', 1], [/saturn\.de$/, 'Saturn', 1], [/(^|\.)apple\.com$/, 'Apple', 1], [/thomann/, 'Thomann', 1], [/decathlon/, 'Decathlon', 1], [/(^|\.)hm\.com$/, 'H&M', 1], [/asos/, 'ASOS', 1], [/nike\./, 'Nike', 1], [/adidas/, 'adidas', 1], [/vinted|kleiderkreisel/, 'Vinted', 1]];
const MONATE = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'], TAGE = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];
const z2 = n => String(n).padStart(2, '0'), tagStr = d => `${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())}`, plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function absender(s) {
  const m = /^\s*"?(.*?)"?\s*<([^>]*)>\s*$/.exec(s || ''), a = (m ? m[2] : s || '').trim().toLowerCase();
  return { name: ((m && m[1].trim()) || a).slice(0, 80), adresse: a, domain: a.split('@')[1] || '' };
}

// 0 storniert, 1 bestellt, 2 versendet, 3 unterwegs, 4 zugestellt, null keine Versandmail
function status(betreff, haendler, shop) {
  const s = betreff.toLowerCase().normalize('NFC');
  if (/storniert|stornierung/.test(s)) return haendler ? [0] : null;
  if (/rücksend|retoure|rückgabe|erstattung|rechnung|bewert|feedback|gutschein|newsletter|rabatt|zufrieden/.test(s)) return null;
  if (!haendler && !/paket|sendung|lieferung|bestellung|order|package|parcel|shipment/.test(s)) return null;
  if (/abholbereit|zur abholung|bereit zum abholen|liegt .*(bereit|filiale|packstation|paketshop)/.test(s)) return [3, 'Abholbereit'];
  if (/nicht (zugestellt|zustellen|ausgeliefert)|zustellversuch|verspät|verzöger/.test(s)) return [3, /verspät|verzöger/.test(s) ? 'Verspätet' : 'Zustellung nicht geklappt'];
  if (/in zustellung|out for delivery|zustellung heute|(wird|kommt|trifft|werden|kommen) .*(zugestellt|geliefert|heute|morgen|bald|an$|an[ .!])|^(kommt|lieferung) (heute|morgen)|(paket|sendung|lieferung|bestellung).* (unterwegs|auf dem weg)|on (the|its) way/.test(s)) return [3];
  if (/zugestellt|geliefert|delivered|angekommen/.test(s)) return [4];
  if (/versendet|versandt|verschickt|versandbestätigung|shipped|dispatched|abgeschickt/.test(s)) return [2];
  if (shop && /^bestellt|bestellbestätigung|(danke|dank) für (deine|ihre) bestellung|bestellung .*(eingegangen|erhalten|bestätigt)|^(deine|ihre) (amazon\S* )?bestellung/.test(s)) return [1];
  return null;
}

function liefertag(text, mail) {
  const s = text.toLowerCase().normalize('NFC').replace(/\s+/g, ' '), K = /zustellung|zugestellt|lieferung|geliefert|liefertermin|lieferdatum|ankunft|kommt|unterwegs/g;
  for (let k; (k = K.exec(s));) {
    const t = s.slice(k.index, k.index + 110); let d = null, m;
    const c = [];
    if ((m = /übermorgen/.exec(t))) c.push([m.index, plus(mail, 2)]);
    else if ((m = /(^|[^a-zäöüß])morgen([^a-zäöüß]|$)/.exec(t))) c.push([m.index, plus(mail, 1)]);
    if ((m = /(^|[^a-zäöüß])heute([^a-zäöüß]|$)/.exec(t))) c.push([m.index, plus(mail, 0)]);
    if ((m = /(\d{1,2})\. ?(jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez|(\d{1,2})\.)/.exec(t))) {
      const mo = m[3] ? +m[3] - 1 : MONATE.indexOf(m[2]);
      if (+m[1] >= 1 && +m[1] <= 31 && mo >= 0 && mo < 12) { let x = new Date(mail.getFullYear(), mo, +m[1]); if (x < plus(mail, -60)) x = new Date(mail.getFullYear() + 1, mo, +m[1]); if (x >= plus(mail, -1) && x < plus(mail, 60)) c.push([m.index, x]); }
    }
    TAGE.forEach((n, i) => { const j = t.indexOf(n); if (j >= 0 && !(m && Math.abs(m.index - j) < 20)) c.push([j, plus(mail, (i - mail.getDay() + 7) % 7)]); });
    if (!c.length) continue;
    d = c.sort((a, b) => a[0] - b[0])[0][1];
    const w = /(\d{1,2})(?:[:.](\d\d))? ?(?:uhr)? ?(?:-|–|bis|und) ?(\d{1,2})(?:[:.](\d\d))? ?uhr/.exec(t), h = (a, b) => a + (b && b !== '00' ? ':' + b : '');
    return { d: tagStr(d), w: w && +w[1] < 24 && +w[3] <= 24 ? `${h(w[1], w[2])} bis ${h(w[3], w[4])} Uhr` : '' };
  }
  return {};
}

// text ist eine Funktion, damit der Mailtext nur bei echten Versandmails gelesen wird
function versand(von, betreff, text, wann, massenmail) {
  const a = absender(von); if (/lieferando|ubereats|uber\.com|wolt|flink|gorillas|flaschenpost/.test(a.domain)) return null;
  const h = HAENDLER.find(x => x[0].test(a.domain)), st = status(betreff, !!h, !!(h && h[2])); if (!st) return null;
  if (!h && massenmail && massenmail()) return null;
  const T = String(text() || ''), b = betreff.replace(/\s+/g, ' ');
  let q = /[„“"»]\s*(.+?)\s*["“”«]/.exec(b), titel = q ? q[1].replace(/\s*(\.\.\.|…)\s*$/, '').trim() : '', laden = h ? h[1] : a.name;
  const v = /(?:paket|sendung|bestellung|lieferung) (?:von|bei) (.+?)(?: (?:ist|kommt|wird|wurde|liegt|hat|befindet|im|in|mit)\b|[,:!(]|$)/i.exec(b) || (!(h && h[2]) && /(?:ihr|dein) (\S+) paket\b/i.exec(b));
  if (!titel && v && !(h && h[2])) laden = v[1].slice(0, 40).trim();
  const S = [];
  for (const m of (b + '\n' + T).matchAll(/\b(\d{3}-\d{7}-\d{7})\b/g)) S.push('b' + m[1] + (titel ? '|' + titel.slice(0, 12).toLowerCase() : ''));
  for (const m of (b + '\n' + T).matchAll(/\b(JJD\d{10,22}|00\d{18}|1Z[0-9A-Z]{16})\b/g)) S.push('s' + m[1]);
  for (const m of (b + '\n' + T).matchAll(/(?:sendungsnummer|paketnummer|sendungsverfolgungsnummer|paketscheinnummer|tracking[- ]?(?:nummer|number|id|code))[\s:#]{1,10}([A-Z0-9]{8,30})\b/gi)) if (/\d{5}/.test(m[1])) S.push('s' + m[1].toUpperCase());
  if (!S.length) S.push('t' + laden.toLowerCase() + '|' + (titel || '').slice(0, 16).toLowerCase());
  return { k: [...new Set(S)].slice(0, 8), n: titel.slice(0, 80), h: laden, s: st[0], x: st[1] || '', at: wann.toISOString(), ...(st[0] === 4 ? { d: tagStr(wann) } : st[0] ? liefertag(b + '. ' + T, wann) : {}) };
}

function pakete(liste, jetzt) {
  const G = [];
  for (const e of [...liste].sort((a, b) => a.at < b.at ? -1 : 1)) {
    const T = G.filter(g => e.k.some(k => g.k.has(k))), g = T[0] || { k: new Set(), L: [] };
    for (const x of T.slice(1)) { x.k.forEach(k => g.k.add(k)); g.L.push(...x.L); G.splice(G.indexOf(x), 1); }
    if (!T.length) G.push(g); e.k.forEach(k => g.k.add(k)); g.L.push(e);
  }
  const heute = tagStr(jetzt), alter = s => (jetzt - new Date(s)) / 864e5;
  return G.map(g => {
    const L = g.L.sort((a, b) => a.at < b.at ? -1 : 1), z = L.at(-1), max = Math.max(...L.map(x => x.s)), s = L.some(x => x.s === 0) ? 0 : max;
    const t = s === 4 ? L.filter(x => x.s === 4).at(-1) : L.filter(x => x.d).at(-1), n = (L.find(x => x.n) || {}).n, h = (L.find(x => x.n) || L[0]).h;
    return { i: [...g.k][0], n: n || 'Paket von ' + h, h, s, x: s === 3 ? z.x : '', d: t ? t.d : '', w: t && s < 4 ? t.w || '' : '', at: z.at };
  }).filter(p => p.s > 0 && alter(p.at) < (p.s === 4 ? 2 : p.s === 1 ? 30 : 14))
    .sort((a, b) => (a.s === 4) - (b.s === 4) || (a.d || '9').localeCompare(b.d || '9') || b.at.localeCompare(a.at)).slice(0, 30);
}
