// Liest Apple Mail, verändert nichts. Aufruf: osascript -l JavaScript <paket.js + mail.js> <Eingabe als JSON>
// Eingabe: {konten: [Konto-IDs] oder null für die reine Kontenliste, merk: Ergebnis des letzten Laufs}
const ALT = 30, OBEN = 40;

function eingang(Mail, acc) {
  const id = acc.id();
  try { for (const b of Mail.inbox.mailboxes()) if (b.account().id() === id) return b; } catch (e) { /* zweiter Weg */ }
  for (const n of ['INBOX', 'Inbox', 'Posteingang']) try { const b = acc.mailboxes.byName(n); b.name(); return b; } catch (e) { /* nächster Name */ }
  return null;
}

function lesen(Mail, ein, jetzt) {
  const konten = Mail.accounts().map(a => ({ id: a.id(), name: a.name(), mails: [].concat(a.emailAddresses() || []) }));
  if (!ein.konten) return { konten };
  const merk = {}, alt = ein.merk || {}, mails = [], fehler = [], grenze = new Date(jetzt - ALT * 864e5);
  for (const [k, m] of Object.entries(alt)) if (m.v && ein.konten.includes(k.split(':')[0]) && new Date(m.v.at) > grenze) merk[k] = m;
  for (const acc of Mail.accounts()) {
    const aid = acc.id(); if (!ein.konten.includes(aid)) continue;
    try {
      const box = eingang(Mail, acc); if (!box) { fehler.push(aid); continue; }
      const M = box.messages, ids = M.id(), dat = M.dateReceived(), bet = M.subject(), von = M.sender(), gel = M.readStatus();
      if ([dat, bet, von, gel].some(x => x.length !== ids.length)) { fehler.push(aid); continue; } // Postfach hat sich beim Lesen geändert
      const R = ids.map((id, i) => i).filter(i => dat[i] && dat[i] > grenze).sort((a, b) => dat[b] - dat[a]);
      R.forEach((i, platz) => {
        const k = aid + ':' + ids[i], neu = !alt[k]; let e = alt[k];
        const m = () => { const x = M.at(i); if (x.id() !== ids[i]) throw Error('verschoben'); return x; };
        const masse = () => { try { return /^(list-unsubscribe|list-id):|^precedence:\s*(bulk|list)/im.test(m().allHeaders()); } catch (x) { return false; } };
        if (neu) { e = {}; try { const v = versand(von[i] || '', bet[i] || '', () => m().content(), dat[i], masse); if (v) e.v = v; } catch (x) { return; } }
        if (platz < OBEN) {
          if (e.w === undefined) e.w = e.v || !masse() ? 1 : 0;
          mails.push({ i: k, f: absender(von[i]).name, s: (bet[i] || '(kein Betreff)').replace(/\s+/g, ' ').slice(0, 160), k: aid, at: dat[i].toISOString(), r: gel[i] ? 1 : 0, w: e.w });
        }
        merk[k] = e;
      });
    } catch (e) { fehler.push(aid); }
  }
  // Bei einem Lesefehler das Gemerkte behalten, damit keine Pakete verschwinden
  for (const [k, m] of Object.entries(alt)) if (!merk[k] && fehler.includes(k.split(':')[0])) merk[k] = m;
  return { konten, fehler, merk, mails: mails.sort((a, b) => a.at < b.at ? 1 : -1), pakete: pakete(Object.values(merk).filter(m => m.v).map(m => m.v), jetzt) };
}

function run(argv) { return JSON.stringify(lesen(Application('com.apple.mail'), JSON.parse(argv[0]), new Date())); }
