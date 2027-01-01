// Prüft Formkurve in Prozent und Trainings der Uhr im Kalender, mit erfundenen Daten: TEST="$PWD/mac/test/uhr.cjs" mac/test/pruefen.sh
const { chromium, devices } = require('playwright'), path = require('path');
const ok = (n, c, x = '') => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : x); if (!c) process.exitCode = 1; }, tmp = path.join(__dirname, 'tmp'), U = 'http://127.0.0.1:8123/';
const p2 = n => String(n).padStart(2, '0'), tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const I = { profil: { t: 'profil', name: 'Test' }, ['kg-' + tag(-60)]: { t: 'kg', date: tag(-60), kg: 80 }, ['kg-' + tag(0)]: { t: 'kg', date: tag(0), kg: 80 }, ['done-' + tag(-10)]: { t: 'done', date: tag(-10), day: 'Push' } };
[['a', 'Seitheben', 7.5, 5], ['b', 'Beinpresse', 100, 100], ['c', 'Rudern', 100, 100], ['d', 'Latzug', 100, 100]].forEach(([k, name, kg, start], ord) => I['ex-' + k] = { t: 'ex', day: 'Push', ord, name, kg, start, since: tag(-60), sets: '3', reps: '', note: '' });
I['log-ex-a-' + tag(-20)] = { t: 'log', ex: 'ex-a', date: tag(-20), kg: 7.5 };
const wo = (n, at, art, min) => I[`wo-${tag(n)}T${at.replace(':', '-')}`] = { t: 'wo', date: tag(n), at, art, min };
wo(-1, '17:02', 'Functional Strength Training', 63); wo(-1, '16:45', 'Elliptical', 6); wo(-1, '21:00', 'Walking', 57); wo(-2, '16:13', 'Tennis', 106); wo(-3, '19:00', 'Yoga', 45); wo(-20, '18:00', 'Functional Strength Training', 60); wo(-40, '18:00', 'Running', 30);
(async () => {
  const b = await chromium.launch({ args: ['--no-proxy-server'] }), em = 'u' + Date.now() + '@example.com', pw = 'ein-Test-Pässwort-1';
  const mk = async o => { const c = await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'de-DE', serviceWorkers: 'block', reducedMotion: 'reduce', ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => ok('Seitenfehler ' + e.message, false)); await p.goto(U); await p.waitForSelector('#em'); return p; };
  const an = async p => { await p.fill('#em', em); await p.fill('#pw', pw); await p.click('#lo .p'); await p.waitForSelector('.home'); };
  const zu = async (p, v) => { await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(250); return p.innerText('#v'); };
  const A = await mk({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), B = await mk({ ...devices['iPhone 14'] });
  await A.click('#sw'); await an(A); await zu(A, 'mehr');
  await A.setInputFiles('#imp', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'dashboard-v1', items: I })) }); await A.waitForFunction(n => document.querySelector('#toast').innerText.includes(n + ' Eintr'), Object.keys(I).length);
  const bild = async (p, n) => { await p.evaluate(() => document.querySelector('#toast').hidden = true); await p.screenshot({ path: path.join(tmp, n + '.png') }); };
  // Kalender: Cardio steht von allein da, Aufwärmen, Spaziergang und Trainings vor dem ersten Eintrag nicht
  const zelle = (p, n) => p.evaluate(d => document.querySelector(`[data-new="${d}"]`).getAttribute('aria-label'), tag(n)), monat = async n => { await zu(A, 'heute'); await zu(A, 'kalender'); const k = (new Date(tag(n).slice(0, 7)) - new Date(tag(0).slice(0, 7))) / 864e5; for (let i = 0; i < Math.round(-k / 30); i++) await A.click('[data-mon="-1"]'); };
  await monat(-2); ok('Tennis ist Cardio', /Cardio$/.test(await zelle(A, -2)), await zelle(A, -2));
  await monat(-1); ok('Aufwärmen und Spaziergang zählen nicht', /nichts eingetragen$/.test(await zelle(A, -1)), await zelle(A, -1));
  await monat(-40); ok('vor dem ersten Eintrag bleibt leer', /nichts eingetragen$/.test(await zelle(A, -40)));
  // Abfrage
  await an(B); await B.waitForSelector('.ask'); ok('zwei Fragen', await B.locator('.aq').count() === 2 && /Krafttraining\s*Gestern, 17:02, 1 Std\. 3 Min\.[\s\S]*Yoga/.test(await B.innerText('.ask')), await B.innerText('.ask'));
  ok('Cardio nur bei unbekannter Art wählbar', await B.locator('.aq >> nth=0').locator('button').count() === 4 && await B.locator('.aq >> nth=1').locator('button').count() === 5);
  { const r = await B.evaluate(() => [document.querySelector('#m').scrollWidth - innerWidth, ...[...document.querySelectorAll('.ab .btn,.dc b,.zw b')].filter(e => e.scrollWidth > e.clientWidth).map(e => `${e.textContent} ${e.scrollWidth}>${e.clientWidth}`)]); ok('iPhone ragt nicht heraus', r.length === 1 && r[0] <= 0, r); } await bild(B, 'uhr-iphone'); await zu(A, 'heute'); await bild(A, 'uhr-mac');
  await B.click('.aq >> nth=0 >> [data-als=Pull]'); await B.waitForTimeout(300); ok('Antwort entfernt die Frage', await B.locator('.aq').count() === 1);
  await B.click('#undo'); await B.waitForTimeout(300); ok('Rückgängig fragt wieder', await B.locator('.aq').count() === 2); await B.click('.aq >> nth=0 >> [data-als=Pull]'); await B.waitForTimeout(200);
  await B.click('.aq >> nth=0 >> [data-als=""]'); await B.waitForTimeout(300); ok('Nicht eintragen', await B.locator('.ask').count() === 0);
  await A.waitForFunction(() => !document.querySelector('.ask')); await monat(-1); ok('Pull steht auf dem zweiten Gerät im Kalender', /: Pull$/.test(await zelle(A, -1))); await monat(-3); ok('Yoga nicht eingetragen', /nichts eingetragen$/.test(await zelle(A, -3)));
  // Krafttraining am Cardio-Tag: beides zählt. Entfernen nimmt auch das Cardio der Uhr weg, Rückgängig bringt es zurück
  await monat(-2); const setz = async t => { await A.click(`[data-new="${tag(-2)}"]`); await A.click(`#d [data-set="${t}"]`); await A.waitForTimeout(300); return zelle(A, -2); };
  let z = await setz('Push'); ok('Push und Cardio am selben Tag', /Push und Cardio$/.test(z), z); await bild(A, 'uhr-kalender'); z = await setz(''); ok('Entfernen leert den Tag', /nichts eingetragen$/.test(z), z); await A.click('#undo'); await A.waitForTimeout(300); z = await zelle(A, -2); ok('Rückgängig', /Push und Cardio$/.test(z), z);
  z = await setz('Rest'); ok('Rest ersetzt auch Cardio der Uhr', /Rest$/.test(z), z); z = await setz('Beine'); ok('andere Wahl holt Cardio zurück', /Beine und Cardio$/.test(z), z);
  // Formkurve: eine von vier Übungen ist 50 % gestiegen. Entfernen und Hinzufügen verschieben nichts.
  const kraft = async () => (await zu(A, 'verlauf')).match(/Kraft, alle Übungen\s*([\d,]+ ?%)/)?.[1], weg = async k => { await zu(A, 'gym'); await A.click(`[data-id="ex-${k}"]`); await A.click('[data-rm]'); await A.waitForTimeout(300); };
  let k = await kraft(); ok('Durchschnitt 12,5 %', k === '12,5 %', k); ok('Verhältnis zum Gewicht', /12,5 % stärker/.test(await A.innerText('#v'))); await A.hover('.chart'); await bild(A, 'uhr-formkurve');
  await weg('b'); k = await kraft(); ok('unveränderte Übung entfernt, kein Sprung', k === '12,5 %', k); await weg('a'); k = await kraft(); ok('gesteigerte Übung entfernt, kein Sprung', k === '12,5 %', k);
  ok('entfernte Übungen stehen nirgends mehr', !/Seitheben|Beinpresse/.test(await A.innerText('#v') + await zu(A, 'gym')));
  await A.click('#undo'); await A.waitForTimeout(300); ok('Rückgängig bringt die Übung zurück', /Seitheben/.test(await A.innerText('#v'))); await weg('a');
  await A.click('li,[data-form=ex][data-new=Push]'); await A.fill('#f-name', 'Dips'); await A.fill('#f-kg', '20'); await A.click('#fo .p'); await A.waitForTimeout(300); k = await kraft(); ok('neue Übung, kein Sprung', k === '12,5 %', k);
  await zu(A, 'gym'); await A.click('[data-id="ex-c"]'); await A.fill('#f-kg', '110'); await A.click('#fo .p'); await A.waitForTimeout(300); k = await kraft(); ok('nächste Steigerung zählt dazu', k === '15 %', k);
  const t = await zu(A, 'woche'); ok('Wochenrückblick in Prozent', /Kraft\s*[+±][\d,]+ %/.test(t) && !/NaN|undefined/.test(t), t); await zu(B, 'verlauf'); await B.waitForTimeout(500); await bild(B, 'uhr-iphone-verlauf'); await zu(B, 'heute'); await B.evaluate(() => document.querySelector('.wkc').scrollIntoView()); await bild(B, 'uhr-iphone-woche');
  await b.close();
})().catch(e => { console.log('FAIL', (e.stack || e.message).slice(0, 700)); process.exit(1); });
