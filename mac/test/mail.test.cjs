// Prüft Mail- und Paketerkennung mit erfundenen Mails: node mac/test/mail.test.cjs
const fs = require('fs'), path = require('path'), assert = require('assert'), test = require('node:test');
const L = f => fs.readFileSync(path.join(__dirname, '../Skripte', f), 'utf8');
const { lesen, pakete, versand, liefertag, status } = new Function(L('paket.js') + L('mail.js') + ';return{lesen,pakete,versand,liefertag,status}')();
const J = new Date(2026, 11, 29, 23, 0), vor = h => new Date(J - h * 36e5);
// Nachgebautes Mail: log zählt jede Abfrage
function app(K, log = []) {
  const M = id => K.find(k => k.id === id).m, F = { id: m => m.id, bet: m => m.s, abs: m => m.f, dat: m => m.t, gel: m => !!m.r, kopf: m => m.h || 'Subject: x\n', text: m => m.c || '' };
  return { konten: () => K.map(k => ({ id: k.id, name: k.name, mails: [] })), eingang: id => { log.push('eingang'); const k = K.find(k => k.id === id); return k.weg ? null : { n: 'INBOX', hinten: !!k.hinten }; }, anzahl: id => { log.push('anzahl'); return M(id).length; },
    block: (id, n, a, b, felder) => { log.push(`${a}-${b} ${felder}`); const L = M(id); if (a < 1 || b > L.length) throw Error('Bereich'); return Object.fromEntries(felder.map(f => [f, L.slice(a - 1, b).map(F[f])])); } };
}
const amz = 'Amazon.de <versandbestaetigung@amazon.de>', nr = 'Bestellnr. 111-2222222-3333333';
const K = () => [{ id: 'A', name: 'Eins', m: [
  { id: 3, s: 'Hallo', f: 'Kim Beispiel <kim@example.com>', t: vor(1), r: 1 },
  { id: 4, s: '50 % auf alles', f: 'Laden <news@example.org>', t: vor(2), h: 'List-Unsubscribe: <x>\n' },
  { id: 2, s: 'Versendet: „Kopfhörer Modell X...“', f: amz, t: vor(3), c: nr + '\nZustellung: morgen zwischen 14:00 und 18:00 Uhr' },
  { id: 1, s: 'Bestellt: „Kopfhörer Modell X...“', f: amz, t: vor(9), c: nr + ' Lieferung: Donnerstag, 31. Dezember' },
  { id: 9, s: 'Gestern', f: 'a@example.com', t: vor(30) }] },
{ id: 'B', name: 'Zwei', hinten: 1, m: [{ id: 7, s: 'alt', f: 'a@example.com', t: vor(50) }, { id: 1, s: 'Folge 12', f: '"Gast, Alex" <alex@example.com>', t: vor(5) }] },
{ id: 'C', name: 'Drei', m: [{ id: 5, s: 'geheim', f: 'x@example.com', t: vor(1) }] }];
const kopie = x => JSON.parse(JSON.stringify(x));

test('nur gewählte Konten, nur ab heute, neueste zuerst, Text nur bei Versandmails', () => {
  const log = [], r = lesen(app(K(), log), { konten: ['A', 'B'] }, J);
  assert.deepEqual(r.mails.map(m => m.s), ['Hallo', '50 % auf alles', 'Versendet: „Kopfhörer Modell X...“', 'Folge 12', 'Bestellt: „Kopfhörer Modell X...“']);
  assert.equal(r.mails[3].f, 'Gast, Alex'); assert.equal(r.mails[1].w, 0); assert.equal(r.mails[0].r, 1); assert.deepEqual(r.fehler, []);
  assert.deepEqual(log.filter(x => /text/.test(x)), ['3-3 id,text', '4-4 id,text']); assert(!/geheim|Gestern/.test(JSON.stringify(r)));
  assert.equal(r.pakete.length, 1); assert.deepEqual({ ...r.pakete[0], i: 0, at: 0 }, { i: 0, n: 'Kopfhörer Modell X', h: 'Amazon', s: 2, x: '', d: '2026-12-30', w: '14 bis 18 Uhr', at: 0 });
});
test('Folgelauf braucht eine einzige Abfrage und übernimmt gelesen, neue und gelöschte Mails', () => {
  const k = K(); k[0].m.push(...Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, s: 'alt', f: 'a@example.com', t: vor(60 + i) })));
  const r = lesen(app(k), { konten: ['A'] }, J), log = []; k[0].m[1].r = 1;
  const r2 = lesen(app(k, log), { konten: ['A'], merk: kopie(r.merk) }, J); assert.deepEqual(log, ['1-10 id,dat,gel']); assert.equal(r2.mails[1].r, 1);
  k[0].m.splice(2, 1); k[0].m.unshift({ id: 50, s: 'Neu', f: 'n@example.com', t: vor(0) }); log.length = 0;
  const r3 = lesen(app(k, log), { konten: ['A'], merk: kopie(r2.merk) }, J); assert.deepEqual(log, ['1-10 id,dat,gel', '1-1 id,bet,abs', '1-1 id,kopf']);
  assert.deepEqual(r3.mails.map(m => m.i), ['A:50', 'A:3', 'A:4', 'A:1']); assert.equal(r3.pakete[0].s, 2);
  assert.equal(lesen(app(k), { konten: ['B'], merk: kopie(r3.merk) }, J).pakete.length, 0);
});
test('am nächsten Tag bleiben die Mails ab dem Starttag sichtbar', () => {
  const k = K(), r = lesen(app(k), { konten: ['A'] }, J), r2 = lesen(app(k), { konten: ['A'], merk: kopie(r.merk) }, new Date(+J + 864e5)); assert.equal(r2.mails.length, 4);
});
test('alte Merkdatei der ersten Fassung stört nicht', () => { assert.equal(lesen(app(K()), { konten: ['A'], merk: { 'A:3': { t: '2026-12-29', w: 1 }, 'voll:A': {} } }, J).mails.length, 4); });
test('Fehler beim Lesen: Bekanntes bleibt, Konto wird gemeldet', () => {
  const k = K(), r = lesen(app(k), { konten: ['A'] }, J), Q = app(k); Q.block = () => { throw Error('Zeit'); };
  const r2 = lesen(Q, { konten: ['A'], merk: kopie(r.merk) }, J); assert.deepEqual(r2.fehler, ['A']); assert.equal(r2.mails.length, 4); assert.equal(r2.pakete.length, 1);
  k[0].weg = 1; assert.deepEqual(lesen(app(k), { konten: ['A'] }, J).fehler, ['A']);
});
test('viele neue Mails: höchstens 40, leeres Postfach geht', () => {
  for (const hinten of [0, 1]) { const m = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, s: 'Mail ' + i, f: 'x@example.com', t: new Date(J - i * 6e4) })); if (hinten) m.reverse();
    const r = lesen(app([{ id: 'A', hinten, m }]), { konten: ['A'] }, J); assert.equal(r.mails.length, 40); assert.equal(r.mails[0].s, 'Mail 0'); assert.equal(r.mails[39].s, 'Mail 39'); }
  assert.deepEqual(lesen(app([{ id: 'A', m: [] }]), { konten: ['A'] }, J).fehler, []);
});
test('Status aus Betreffzeilen', () => {
  const t = (s, h = true, l = true) => (status(s, h, l) || [null])[0];
  for (const [s, w] of [['Zugestellt: „X“', 4], ['In Zustellung: „X“', 3], ['Ihr Paket wird heute zugestellt', 3], ['Dein Paket kommt heute', 3], ['Dein Paket wurde zugestellt', 4], ['Ihr DHL Paket liegt in der Filiale bereit', 3], ['Wir konnten dein Paket nicht zustellen', 3], ['Deine Bestellung wurde versandt', 2], ['Storniert: „X“', 0], ['Deine Rechnung', null], ['Rücksendung zugestellt', null], ['Angebote der Woche', null], ['Wir haben deine Bestellung erhalten', 1]]) assert.equal(t(s), w, s);
  assert.equal(t('Einladung verschickt', false, false), null); assert.equal(t('Deine Bestellung wurde versandt', false, false), 2); assert.equal(t('Deine Bestellbestätigung', false, false), null);
});
test('Liefertag', () => {
  const d = (s, m = J) => liefertag(s, m);
  assert.equal(d('Zustellung: Übermorgen').d, '2026-12-31'); assert.equal(d('Ankunft Montag, 4. Januar').d, '2027-01-04'); assert.equal(d('Lieferung am 02.01.2027').d, '2027-01-02');
  assert.equal(d('Lieferung am Samstag').d, '2027-01-02'); assert.deepEqual(d('Guten Morgen, hier ist nichts'), {}); assert.equal(d('kommt heute zwischen 9:30 - 12 Uhr').w, '9:30 bis 12 Uhr');
});
test('Shop und Zusteller werden über die Sendungsnummer ein Paket, Zugestelltes verschwindet nach zwei Tagen', () => {
  const n = '00340434161094000001', a = versand('Shop <info@example.shop>', 'Deine Bestellung wurde versandt', () => 'Sendungsnummer: ' + n, vor(40)), b = versand('DHL <noreply@dhl.de>', 'Ihr Paket von Example wurde zugestellt', () => n, vor(3));
  const p = pakete([a, b], J); assert.equal(p.length, 1); assert.equal(p[0].s, 4); assert.equal(p[0].h, 'Shop'); assert.equal(pakete([a, b], new Date(+J + 3 * 864e5)).length, 0);
});
test('Lieferdienste und fremde Massenmails sind keine Pakete', () => {
  assert.equal(versand('x@lieferando.de', 'Deine Bestellung ist unterwegs', () => '', J), null); assert.equal(versand('x@example.org', 'Deine Bestellung ist unterwegs', () => '', J, () => true), null);
});

