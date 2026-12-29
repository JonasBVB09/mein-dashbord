// Liest Apple Mail, verändert nichts. Aufruf: osascript -l JavaScript <paket.js + mail.js> <Eingabe als JSON>
// Eingabe: {konten: [Konto-IDs] oder null für die reine Kontenliste, merk: Ergebnis des letzten Laufs}
const ALT = 30, OBEN = 40, BLOCK = 50, HOECHSTENS = 1500, BUDGET = 100e3; // Tage, Mails, Mails je Abfrage, Mails je Konto, Millisekunden

function eingang(Mail, acc) {
  const id = acc.id();
  try { for (const b of Mail.inbox.mailboxes()) if (b.account().id() === id) return b; } catch (e) { /* zweiter Weg */ }
  for (const n of ['INBOX', 'Inbox', 'Posteingang']) try { const b = acc.mailboxes.byName(n); b.name(); return b; } catch (e) { /* nächster Name */ }
  return null;
}

// Holt die Mails von..bis (ab 1) in einem Rutsch. Einzelne Abfragen je Mail wären bei vollen Postfächern viel zu langsam.
function blockHolen(kontoId, box, von, bis) {
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"', m = ` of messages ${von} thru ${bis} of b`;
  const app = Application.currentApplication(); app.includeStandardAdditions = true;
  const [id, bet, abs, dat, gel] = app.runScript(`tell application "Mail"
with timeout of 60 seconds
set b to mailbox ${q(box.name())} of account id ${q(kontoId)}
return {id${m}, subject${m}, sender${m}, date received${m}, read status${m}}
end timeout
end tell`);
  return { id, bet, abs, dat, gel };
}
function blockEinzeln(kontoId, box, von, bis) {
  const r = { id: [], bet: [], abs: [], dat: [], gel: [] };
  for (let i = von - 1; i < bis; i++) { const m = box.messages.at(i); r.id.push(m.id()); r.bet.push(m.subject()); r.abs.push(m.sender()); r.dat.push(m.dateReceived()); r.gel.push(m.readStatus()); }
  return r;
}

// Reicht die Zeit nicht, bleibt der Rest für den nächsten Lauf. sagen() bekommt nur Zahlen, nie Inhalte.
function lesen(Mail, ein, jetzt, holen = blockHolen, uhr = Date.now, sagen = () => {}) {
  const konten = Mail.accounts().map(a => ({ id: a.id(), name: a.name(), mails: [].concat(a.emailAddresses() || []) }));
  if (!ein.konten) return { konten };
  const merk = {}, alt = ein.merk || {}, mails = [], fehler = [], grenze = new Date(jetzt - ALT * 864e5), start = uhr(), rest = () => uhr() - start < BUDGET;
  for (const [k, m] of Object.entries(alt)) if (m.v && ein.konten.includes(k.split(':')[0]) && new Date(m.v.at) > grenze) merk[k] = m;
  for (const acc of Mail.accounts()) {
    const aid = acc.id(); if (!ein.konten.includes(aid)) continue;
    const z = { n: 0, bloecke: 0, einzeln: 0, mails: 0, neu: 0, koepfe: 0, texte: 0 };
    try {
      const box = eingang(Mail, acc); if (!box) { fehler.push(aid); sagen('kein Posteingang'); continue; }
      const M = box.messages, n = z.n = M.length; let vorn = true, fertig = true; sagen('Postfach ' + n);
      if (n > 1) try { vorn = M.at(0).dateReceived() >= M.at(n - 1).dateReceived(); } catch (e) { /* neueste zuerst ist üblich */ }
      sagen('neueste ' + (vorn ? 'vorn' : 'hinten') + ', ' + (uhr() - start) + ' ms');
      const oben = []; let gesehen = 0;
      for (let p = 0; p < Math.min(n, HOECHSTENS); p += BLOCK) {
        if (!rest()) { fertig = false; break; }
        const von = vorn ? p + 1 : Math.max(1, n - p - BLOCK + 1), bis = vorn ? Math.min(n, p + BLOCK) : n - p;
        let B; try { B = holen(aid, box, von, bis); } catch (e) { if (z.einzeln++ > 2) throw e; sagen('einzeln: ' + String(e.message || e).slice(0, 120)); B = blockEinzeln(aid, box, von, bis); }
        z.bloecke++; sagen(`Block ${von}-${bis}, ${uhr() - start} ms`);
        const R = B.id.map((id, i) => i).filter(i => B.dat[i] && B.dat[i] > grenze).sort((a, b) => B.dat[b] - B.dat[a]); let neuHier = 0;
        for (const i of R) {
          const k = aid + ':' + B.id[i], bet = B.bet[i] || '', abs = B.abs[i] || ''; let e = alt[k];
          const m = () => { const x = M.at(von - 1 + i); if (x.id() !== B.id[i]) throw Error('verschoben'); return x; };
          const masse = () => { z.koepfe++; return /^(list-unsubscribe|list-id):|^precedence:\s*(bulk|list)/im.test(m().allHeaders() || ''); };
          const platz = gesehen++; z.mails++;
          if (!e) {
            neuHier++; z.neu++; if (!rest()) { fertig = false; if (platz >= OBEN) break; }
            else try { e = { t: B.dat[i].toISOString().slice(0, 10) }; const v = versand(abs, bet, () => { z.texte++; return m().content(); }, B.dat[i], () => { try { return masse(); } catch (x) { return false; } }); if (v) e.v = v; } catch (x) { e = undefined; fertig = false; }
          }
          let w = e && (e.v ? 1 : e.w);
          if (platz < OBEN && w === undefined && rest()) try { w = masse() ? 0 : 1; if (e) e.w = w; } catch (x) { /* nächstes Mal */ }
          if (platz < OBEN) oben.push({ i: k, f: absender(abs).name, s: (bet || '(kein Betreff)').replace(/\s+/g, ' ').slice(0, 160), k: aid, at: B.dat[i].toISOString(), r: B.gel[i] ? 1 : 0, w: w === undefined ? 1 : w });
          if (e) merk[k] = e;
        }
        if (!R.length || (alt['voll:' + aid] && !neuHier && gesehen >= OBEN)) break;
      }
      mails.push(...oben); if (fertig) merk['voll:' + aid] = {};
      sagen(JSON.stringify({ ...z, fertig, ms: uhr() - start }));
    } catch (e) { fehler.push(aid); sagen('Fehler: ' + String(e.message || e).slice(0, 120)); }
  }
  // Was dieser Lauf nicht erreicht hat, bleibt gemerkt: 30 Tage lang, bei Fehlern alles
  for (const [k, m] of Object.entries(alt)) if (!merk[k] && (fehler.includes(k.split(':')[0]) || (ein.konten.includes(k.split(':')[0]) && new Date(m.t || 0) > grenze))) merk[k] = m;
  return { konten, fehler, merk, mails: mails.sort((a, b) => a.at < b.at ? 1 : -1), pakete: pakete(Object.values(merk).filter(m => m.v).map(m => m.v), jetzt) };
}

function run(argv) { return JSON.stringify(lesen(Application('com.apple.mail'), JSON.parse(argv[0]), new Date(), blockHolen, Date.now, t => console.log('#' + t))); }
