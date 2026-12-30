// Prüft das Einlesen mit erfundenen Daten: node health/test.cjs
const fs = require('fs'), path = require('path'), assert = require('assert'), test = require('node:test');
const parse = new Function(fs.readFileSync(path.join(__dirname, 'health.js'), 'utf8') + ';return parse')();
const J = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b), bsp = fs.readFileSync(path.join(__dirname, 'beispiel.txt'), 'utf8');
const datei = (M, tr = []) => ['dashboard-health-1', '=stand', '29.12.2026, 14:03', '=start', ...M.map(m => m[0]), '=ende', ...M.map(m => m[1]), '=wert', ...M.map(m => m[2]), '=quelle', ...M.map(m => m[3]), '=trainings', ...tr].join('\n');
const alt = ['2026-12-01T10:00:00+01:00', '2026-12-01T10:01:00+01:00', '1', 'iPhone'];
test('Beispiel: Uhr vor iPhone, überschneidende iPhone-Messung fällt ganz weg, erster Tag fällt weg', () => J(parse(bsp), {
  'steps-2026-03-11': { t: 'steps', date: '2026-03-11', n: 1000 + 2100 }, 'steps-2026-03-12': { t: 'steps', date: '2026-03-12', n: 950, at: '14:03' },
  'wo-2026-03-11T17-02': { t: 'wo', date: '2026-03-11', at: '17:02', art: 'Traditional Strength Training', min: 63, kcal: 412 },
  'wo-2026-03-12T07-00': { t: 'wo', date: '2026-03-12', at: '07:00', art: 'Running', min: 31, kcal: 312, km: 5.2 } }));
test('deutsche Datumsangaben, Tausenderpunkt, Windows-Zeilen', () => {
  const r = parse(datei([alt, ['28.12.2026, 09:00', '28.12.2026, 09:30', '1.234', 'X'], ['29. Dez. 2026 um 08:00', '29. Dezember 2026 um 08:10', '12 Schritte', 'X']]).replace(/\n/g, '\r\n'));
  assert.equal(r['steps-2026-12-28'].n, 1234); assert.equal(r['steps-2026-12-29'].n, 12); assert.equal(r['steps-2026-12-29'].at, '14:03');
});
test('drei Quellen zählen gemeinsame Zeit nur einmal', () => {
  const z = ['2026-12-28T09:00:00+01:00', '2026-12-28T09:10:00+01:00'], r = parse(datei([alt, [...z, '100', 'Schritt-App'], [...z, '110', 'iPhone'], [...z, '120', 'Apple Watch']])); assert.equal(r['steps-2026-12-28'].n, 120);
});
test('iPhone zählt neben der Uhr erst ab fünf Minuten Abstand', () => {
  const t = (a, z, n, q) => [`2026-12-28T${a}:00+01:00`, `2026-12-28T${z}:00+01:00`, n, q], uhr = t('12:00', '12:10', '1000', 'Apple Watch');
  for (const [a, z, soll] of [['11:40', '11:54', 1050], ['11:40', '11:56', 1000], ['12:02', '12:04', 1000], ['12:09', '12:30', 1000], ['12:14', '12:20', 1000], ['12:15', '12:20', 1050]]) assert.equal(parse(datei([alt, uhr, t(a, z, '50', 'iPhone')]))['steps-2026-12-28'].n, soll, a);
  assert.equal(parse(datei([alt, t('09:00', '09:05', '70', 'iPhone'), t('09:05', '09:10', '80', 'iPhone')]))['steps-2026-12-28'].n, 150);
});
test('Trainings mit fehlenden Angaben und verschiedenen Einheiten', () => {
  const s = '2026-12-28T18:00:00+01:00|2026-12-28T18:45:30+01:00', w = (a, b = '') => { const v = Object.values(parse(datei([], [`Yoga|${s}|${a}|${b}`])))[0]; return [v.min, v.kcal, v.km]; };
  assert.deepEqual(w(''), [46, undefined, undefined]); assert.deepEqual(w('280,5 kcal', '5200 m'), [46, 281, 5.2]); assert.deepEqual(w('280.5', '3.1 mi'), [46, 281, 4.99]); assert.deepEqual(w('1,172 kcal', '10,25 km'), [46, 1172, 10.25]);
  J(parse(datei([], ['kaputt', '||||'])), {});
});
test('Format vom echten iPhone: Dezimalkomma mit vielen Stellen, Leerzeilen, umbrochene Zeilen', () => {
  const a = '2026-05-04T18:00:10+02:00|', z = '2026-05-04T19:10:40+02:00|', soll = { t: 'wo', date: '2026-05-04', at: '18:00', art: 'Tennis', min: 71, kcal: 1111, km: 4.54 };
  for (const um of ['', '\n']) J(Object.values(parse(datei([], [`Tennis|${a}${um}${z}1111,22233344455|4,536 km\n`, `Functional Strength Training|2026-05-03T18:00:10+02:00|${um}2026-05-03T18:30:10+02:00|123,456|\n`]))),
    [soll, { t: 'wo', date: '2026-05-03', at: '18:00', art: 'Functional Strength Training', min: 30, kcal: 123 }]);
  J(Object.keys(parse(datei([], ['kaputt|x', `Tennis|${a}${z}5|`]))), ['wo-2026-05-04T18-00']);
});
test('Schrittwert ohne Auswahl „Wert“ wird gemeldet statt falsch gezählt', () => {
  const z = ['2026-12-28T09:00:00+01:00', '2026-12-28T09:10:00+01:00'];
  for (const w of ['100', '100 count', '100 Schritte']) assert.equal(parse(datei([alt, [...z, w, 'X']]))['steps-2026-12-28'].n, 100);
  for (const w of ['Schritte', '28.12.2026, 09:00', '2026-12-28T09:00:00+01:00']) assert.throws(() => parse(datei([alt, [...z, w, 'X']])), /=wert/);
});
test('falsche oder abgeschnittene Dateien werden abgelehnt', () => {
  assert.throws(() => parse('hallo')); assert.throws(() => parse(bsp.replace('Apple Watch Beispiel\n', ''))); assert.throws(() => parse(bsp.replace('2026-03-11T08:00:00+01:00', 'gestern')));
});
