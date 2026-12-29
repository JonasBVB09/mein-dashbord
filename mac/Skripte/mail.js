// Liest Apple Mail, verändert nichts. Aufruf: osascript -l JavaScript <paket.js + mail.js> <Eingabe als JSON>
// Eingabe: {konten: [Konto-IDs] oder null für die reine Kontenliste, merk: Ergebnis des letzten Laufs}
// In vollen Postfächern kostet jede einzelne Abfrage mehrere Sekunden. Deshalb: nur Mails ab dem Tag der Einrichtung,
// wenige Sammelabfragen, und alles Bekannte bleibt in merk (nur auf dem Mac gespeichert).
const ALT = 30, OBEN = 40, ERSTE = 10, BUDGET = 150e3; // Tage, Mails in der App, Mails der ersten Abfrage, Millisekunden

function quelle(Mail) {
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"', app = Application.currentApplication(); app.includeStandardAdditions = true;
  const FELD = { id: 'id', bet: 'subject', abs: 'sender', dat: 'date received', gel: 'read status', kopf: 'all headers', text: 'content' };
  const frage = (konto, name, was) => app.runScript(`tell application "Mail"\nwith timeout of 60 seconds\nset b to mailbox ${q(name)} of account id ${q(konto)}\nreturn ${was}\nend timeout\nend tell`);
  return {
    konten: () => Mail.accounts().map(a => ({ id: a.id(), name: a.name(), mails: [].concat(a.emailAddresses() || []) })),
    eingang(konto) { // Name des Posteingangs und ob die neueste Mail hinten steht
      const acc = Mail.accounts().find(a => a.id() === konto); if (!acc) return null;
      let box = null;
      try { box = Mail.inbox.mailboxes().find(b => b.account().id() === konto) || null; } catch (e) { /* zweiter Weg */ }
      for (const n of box ? [] : ['INBOX', 'Inbox', 'Posteingang']) try { const b = acc.mailboxes.byName(n); b.name(); box = b; break; } catch (e) { /* nächster Name */ }
      if (!box) return null;
      const n = box.messages.length; let hinten = false;
      if (n > 1) try { hinten = box.messages.at(0).dateReceived() < box.messages.at(n - 1).dateReceived(); } catch (e) { /* vorn ist üblich */ }
      return { n: box.name(), hinten };
    },
    anzahl: (konto, name) => frage(konto, name, 'count of messages of b'),
    block(konto, name, von, bis, felder) {
      const r = frage(konto, name, '{' + felder.map(f => `${FELD[f]} of messages ${von} thru ${bis} of b`).join(', ') + '}');
      return Object.fromEntries(felder.map((f, i) => [f, r[i]]));
    }
  };
}

// sagen() bekommt nur Zahlen, nie Inhalte. Reicht die Zeit nicht, macht der nächste Lauf weiter.
function lesen(Q, ein, jetzt, uhr = Date.now, sagen = () => {}) {
  if (!ein.konten) return { konten: Q.konten() };
  const alt = ein.merk || {}, merk = {}, fehler = [], start = uhr(), zeit = () => uhr() - start;
  const ab = alt.ab || { t: tagStr(jetzt) }; merk.ab = ab;
  const [j, m, t] = ab.t.split('-').map(Number), grenze = new Date(Math.max(new Date(j, m - 1, t), jetzt - ALT * 864e5));
  for (const [k, e] of Object.entries(alt)) if (ein.konten.includes(k.split(':')[0]) && e.s !== undefined && new Date(e.at) >= grenze) merk[k] = { ...e };
  for (const konto of ein.konten) {
    const z = { neu: 0, texte: 0 }, eigene = Object.keys(merk).filter(k => k.startsWith(konto + ':'));
    try {
      const box = alt['box:' + konto] || Q.eingang(konto); if (!box) { fehler.push(konto); sagen('kein Posteingang'); continue; }
      merk['box:' + konto] = box; sagen('Posteingang ' + zeit() + ' ms');
      let n = box.hinten ? Q.anzahl(konto, box.n) : Infinity; const da = new Set(); let von = 1, breite = Math.min(OBEN, Math.max(ERSTE, eigene.length + 5)), ganz = false;
      // Platz 1 ist immer die neueste Mail, egal an welchem Ende Mail sie führt
      const hole = (a, b, felder) => {
        if (!box.hinten) return Q.block(konto, box.n, a, b, felder);
        const r = Q.block(konto, box.n, n - b + 1, n - a + 1, felder); for (const f of felder) r[f] = [...r[f]].reverse(); return r;
      };
      while (von <= OBEN && von <= n) {
        if (von > 1 && zeit() > BUDGET) break;
        let bis = Math.min(n, von + breite - 1), B;
        try { B = hole(von, bis, ['id', 'dat', 'gel']); } catch (e) { if (n !== Infinity) throw e; n = Q.anzahl(konto, box.n); if (!n) { ganz = true; break; } bis = Math.min(n, bis); B = hole(von, bis, ['id', 'dat', 'gel']); }
        sagen(`Liste ${von}-${bis}, ${zeit()} ms`);
        const H = B.id.map((id, i) => i).filter(i => B.dat[i] && B.dat[i] >= grenze), neu = H.filter(i => !merk[konto + ':' + B.id[i]]);
        for (const i of H) { const k = konto + ':' + B.id[i]; da.add(k); if (merk[k]) { merk[k].r = B.gel[i] ? 1 : 0; delete merk[k].x; } }
        if (neu.length) {
          const a = von + Math.min(...neu), b = von + Math.max(...neu), D = hole(a, b, ['id', 'bet', 'abs']); let K = null;
          sagen(`Neue ${a}-${b}, ${zeit()} ms`);
          try { K = hole(a, b, ['id', 'kopf']); } catch (e) { sagen('ohne Kopfzeilen'); }
          for (const i of neu) {
            const id = B.id[i], p = D.id.indexOf(id), kp = K ? K.id.indexOf(id) : -1; if (p < 0) continue; // inzwischen verschoben, nächstes Mal
            const bet = D.bet[p] || '', abs = D.abs[p] || '', masse = kp >= 0 && /^(list-unsubscribe|list-id):|^precedence:\s*(bulk|list)/im.test(K.kopf[kp] || '');
            const e = { at: B.dat[i].toISOString(), f: absender(abs).name, s: (bet || '(kein Betreff)').replace(/\s+/g, ' ').slice(0, 160), r: B.gel[i] ? 1 : 0, w: masse ? 0 : 1 };
            const v = versand(abs, bet, () => { z.texte++; try { const x = hole(von + i, von + i, ['id', 'text']); return x.id[0] === id ? x.text[0] : ''; } catch (x) { return ''; } }, B.dat[i], () => masse);
            if (v) { e.v = v; e.w = 1; }
            merk[konto + ':' + id] = e; z.neu++;
          }
        }
        if (H.length < B.id.length || bis >= n) { ganz = true; break; }
        von = bis + 1; breite = 15;
      }
      // Gelöschte oder verschobene Mails nicht mehr zeigen, ihre Pakete aber behalten
      if (ganz) for (const k of eigene) if (!da.has(k)) merk[k].x = 1;
      sagen(JSON.stringify({ gezeigt: da.size, ...z, ganz, ms: zeit() }));
    } catch (e) { fehler.push(konto); delete merk['box:' + konto]; sagen('Fehler: ' + String(e.message || e).slice(0, 120)); }
  }
  const E = Object.entries(merk).filter(([, e]) => e.s !== undefined);
  return { fehler, merk, pakete: pakete(E.filter(([, e]) => e.v).map(([, e]) => e.v), jetzt),
    mails: E.filter(([, e]) => !e.x).map(([i, e]) => ({ i, f: e.f, s: e.s, k: i.split(':')[0], at: e.at, r: e.r, w: e.w })).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, OBEN) };
}

function run(argv) { return JSON.stringify(lesen(quelle(Application('com.apple.mail')), JSON.parse(argv[0]), new Date(), Date.now, t => console.log('#' + t))); }
