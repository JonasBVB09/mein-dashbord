// Prüft Mail- und Paketerkennung mit erfundenen Mails: node mac/test/mail.test.cjs
const fs = require('fs'), path = require('path'), assert = require('assert'), test = require('node:test');
const L = f => fs.readFileSync(path.join(__dirname, '../Skripte', f), 'utf8');
const { lesen0, blockEinzeln, pakete, versand, liefertag, status } = new Function(L('paket.js') + L('mail.js') + ';return{lesen0:lesen,blockEinzeln,pakete,versand,liefertag,status}')();
const lesen = (M, e, j, h = blockEinzeln, u) => lesen0(M, e, j, h, u);
const J = new Date(2026, 11, 29, 14, 0), vor = h => new Date(J - h * 36e5);
function box(msgs, log) {
  const E = msgs.map(m => ({ id: () => m.id, subject: () => m.s, sender: () => m.f, dateReceived: () => m.t, readStatus: () => !!m.r, allHeaders: () => { log.push('h' + m.id); return m.h || 'Subject: x\n'; }, content: () => { log.push('c' + m.id); return m.c || ''; } }));
  const M = { at: i => E[i], length: E.length }; for (const p of ['id', 'subject', 'sender', 'dateReceived', 'readStatus']) M[p] = () => E.map(e => e[p]()); return M;
}
function app(K, log = []) {
  const A = K.map(k => ({ id: () => k.id, name: () => k.name, emailAddresses: () => [k.id + '@example.com'], mailboxes: { byName: n => { if (n !== k.box) throw Error('fehlt'); return B(k); } } }));
  const B = k => ({ name: () => k.box, account: () => A[K.indexOf(k)], messages: box(k.m, log) });
  return { accounts: () => A, inbox: { mailboxes: () => K.filter(k => k.top).map(B) } };
}
const amz = 'Amazon.de <versandbestaetigung@amazon.de>', nr = 'Bestellnr. 111-2222222-3333333';
const K = () => [{ id: 'A', name: 'Eins', top: 1, m: [
  { id: 1, s: 'Bestellt: „Kopfhörer Modell X...“', f: amz, t: vor(72), c: nr + ' Lieferung: Donnerstag, 31. Dezember' },
  { id: 2, s: 'Versendet: „Kopfhörer Modell X...“', f: amz, t: vor(30), c: nr + '\nZustellung: morgen zwischen 14:00 und 18:00 Uhr' },
  { id: 3, s: 'Hallo', f: 'Kim Beispiel <kim@example.com>', t: vor(1), r: 1 },
  { id: 4, s: '50 % auf alles', f: 'Laden <news@example.org>', t: vor(2), h: 'List-Unsubscribe: <x>\n' },
  { id: 9, s: 'Uralt', f: 'a@example.com', t: vor(24 * 90) }] },
{ id: 'B', name: 'Zwei', box: 'Posteingang', m: [{ id: 1, s: 'Folge 12', f: '"Gast, Alex" <alex@example.com>', t: vor(5) }] },
{ id: 'C', name: 'Drei', top: 1, m: [{ id: 5, s: 'geheim', f: 'x@example.com', t: vor(1) }] }];

test('nur gewählte Konten, neueste zuerst, Text nur bei Versandmails', () => {
  const log = [], r = lesen(app(K(), log), { konten: ['A', 'B'] }, J);
  assert.deepEqual(r.mails.map(m => m.s), ['Hallo', '50 % auf alles', 'Folge 12', 'Versendet: „Kopfhörer Modell X...“', 'Bestellt: „Kopfhörer Modell X...“']);
  assert.equal(r.mails[2].f, 'Gast, Alex'); assert.equal(r.mails[1].w, 0); assert.equal(r.mails[0].r, 1);
  assert.deepEqual(log.filter(x => x[0] === 'c'), ['c2', 'c1']); assert(!JSON.stringify(r).includes('geheim'));
  assert.equal(r.pakete.length, 1); assert.deepEqual({ ...r.pakete[0], i: 0, at: 0 }, { i: 0, n: 'Kopfhörer Modell X', h: 'Amazon', s: 2, x: '', d: '2026-12-29', w: '14 bis 18 Uhr', at: 0 });
});
test('zweiter Lauf liest nichts doppelt, gelöschte Versandmail behält ihr Paket', () => {
  const k = K(), r = lesen(app(k), { konten: ['A', 'B'] }, J), log = []; k[0].m.splice(1, 1);
  const r2 = lesen(app(k, log), { konten: ['A', 'B'], merk: JSON.parse(JSON.stringify(r.merk)) }, J);
  assert.deepEqual(log, []); assert.equal(r2.pakete[0].s, 2); assert.equal(r2.mails.length, 4);
  assert.equal(lesen(app(k), { konten: ['B'], merk: r.merk }, J).pakete.length, 0);
});
test('Konto ohne Posteingang meldet Fehler und behält Pakete', () => {
  const k = K(), r = lesen(app(k), { konten: ['A'] }, J); k[0].top = 0; const r2 = lesen(app(k), { konten: ['A'], merk: r.merk }, J);
  assert.deepEqual(r2.fehler, ['A']); assert.equal(r2.pakete.length, 1);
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

const viele = n => [{ id: 'A', name: 'Eins', top: 1, m: Array.from({ length: n }, (_, i) => ({ id: i + 1, s: 'Mail ' + i, f: 'x@example.com', t: vor(i) })) }];
test('volles Postfach: liest nur so weit wie nötig, danach nur noch den Anfang', () => {
  for (const dreh of [0, 1]) {
    const k = viele(5000); if (dreh) k[0].m.reverse(); const B = [], h = (a, b, v, z) => { B.push([v, z]); return blockEinzeln(a, b, v, z); };
    const r = lesen(app(k), { konten: ['A'] }, J, h); assert.equal(r.mails.length, 40); assert.equal(r.mails[0].s, 'Mail 0'); assert.equal(B.length, 16); assert.deepEqual(B[0], dreh ? [4951, 5000] : [1, 50]);
    B.length = 0; const log = [], r2 = lesen(app(k, log), { konten: ['A'], merk: r.merk }, J, h); assert.equal(B.length, 1); assert.deepEqual(log, []); assert(Object.keys(r2.merk).length > 700);
  }
});
test('Zeitbudget: Teilergebnis, nächster Lauf macht weiter', () => {
  const k = viele(500); let t = 0; const uhr = () => t, h = (a, b, v, z) => { t += 40e3; return blockEinzeln(a, b, v, z); };
  const r = lesen(app(k), { konten: ['A'] }, J, h, uhr); assert.equal(r.mails.length, 40); assert(!r.merk['voll:A']); const n = Object.keys(r.merk).length;
  t = 0; const h2 = (a, b, v, z) => { t += 5e3; return blockEinzeln(a, b, v, z); }, r2 = lesen(app(k), { konten: ['A'], merk: r.merk }, J, h2, uhr); assert(r2.merk['voll:A']); assert(Object.keys(r2.merk).length > n);
});
test('Blockabfrage scheitert: einzeln weiter', () => { assert.equal(lesen(app(viele(60)), { konten: ['A'] }, J, () => { throw Error('x'); }).mails.length, 40); });
