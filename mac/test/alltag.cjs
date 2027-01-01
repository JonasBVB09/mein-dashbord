// Prüft Fehler aus dem Alltag gegen den Firebase-Emulator, mit erfundenen Daten: TEST="$PWD/mac/test/alltag.cjs" mac/test/pruefen.sh   (Bilder in mac/test/tmp/)
const { chromium, devices } = require('playwright'), path = require('path');
const ok = (n, c, x = '') => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : x); if (!c) process.exitCode = 1; }, tmp = path.join(__dirname, 'tmp'), U = 'http://127.0.0.1:8123/';
const p2 = n => String(n).padStart(2, '0'), tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const ex = (k, name, kg, start, since = -60) => ({ ['ex-' + k]: { t: 'ex', day: 'Push', ord: 1, name, kg, start, since: tag(since), sets: '3', reps: '' } }), log = (k, n, kg) => ({ [`log-ex-${k}-${tag(n)}`]: { t: 'log', ex: 'ex-' + k, date: tag(n), kg } }), kg = (n, v) => ({ ['kg-' + tag(n)]: { t: 'kg', date: tag(n), kg: v } });
(async () => {
  const b = await chromium.launch({ args: ['--no-proxy-server'] }), pw = 'ein-Test-Pässwort-1'; let nr = 0;
  const neu = async (o, daten, regen = [1, 61, 3, 0]) => {
    const c = await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'de-DE', serviceWorkers: 'block', reducedMotion: 'reduce', ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => ok('Seitenfehler ' + e.message, false));
    await c.route(/open-meteo/, r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { current: { temperature_2m: 4, weather_code: regen[0] }, daily: { time: [0, 1, 2, 3].map(tag), weather_code: regen, temperature_2m_max: [6, 5, 1, 3], temperature_2m_min: [1, 1, -4, -6], precipitation_probability_max: [0, 20, 60, 0] } } }));
    p.em = `a${Date.now()}${nr++}@example.com`; await p.goto(U); await p.click('#sw'); await an(p, p.em); await p.waitForFunction(() => !/geladen …/.test(document.querySelector('.home').innerText));
    await zu(p, 'mehr'); await p.setInputFiles('#imp', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'dashboard-v1', items: daten })) }); await p.waitForFunction(() => /eingelesen/.test(document.querySelector('#toast').innerText)); await p.waitForTimeout(500); return p;
  };
  const an = async (p, em) => { await p.fill('#em', em); await p.fill('#pw', pw); await p.click('#lo .p'); await p.waitForSelector('.home'); };
  const zu = async (p, v) => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(250); return p.innerText('#v'); }, bild = async (p, n) => { await p.evaluate(() => document.querySelector('#toast').hidden = true); await p.screenshot({ path: path.join(tmp, `alltag-${n}.png`) }); };
  const mac = { viewport: { width: 1440, height: 900 } }, ort = { ort: { t: 'ort', name: 'Teststadt', lat: 51.5, lon: 7.4 } };

  // Regen in der Karte nur, wenn es gerade regnet, nicht schon bei Regen in der Vorschau
  let p = await neu(mac, { ...ort, ...ex('a', 'Beinpresse', 100, 100), ...kg(-60, 80), ...kg(0, 80.2), ['done-' + tag(0)]: { t: 'done', date: tag(0), day: 'Cardio' } });
  await zu(p, 'heute'); await p.waitForSelector('.wxn'); ok('kein Regen bei Sonne', await p.locator('.fx').count() === 0);
  // Beschriftungen der Formkurve überdecken sich nicht, wenn das Gewicht steigt und die Kraft gleich bleibt
  const frei = p => p.evaluate(() => { const T = [...document.querySelectorAll('.chart svg text')].map(t => [t.textContent, t.getBoundingClientRect()]); return T.flatMap(([a, x], i) => T.slice(i + 1).filter(([, y]) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 4 && y.top < x.bottom - 4).map(([b]) => a + ' / ' + b)); });
  for (const v of ['heute', 'verlauf']) { await zu(p, v); const f = await frei(p); ok('Beschriftung frei: ' + v, !f.length, f); await bild(p, 'kurve-' + v); }
  // Ein Tipp auf den Rand des Fensters darf die Eingabe nicht verwerfen, ein Tipp daneben schließt
  await p.click('[data-form=kg]'); const r = await p.locator('#d').boundingBox(); await p.mouse.click(r.x + 10, r.y + 120); ok('Rand lässt das Fenster offen', await p.locator('#d[open]').count() === 1); if (await p.locator('#d[open]').count()) { await p.fill('#f-kg', '81'); const f = await p.locator('#f-kg').boundingBox(); await p.mouse.move(f.x + f.width / 2, f.y + 20); await p.mouse.down(); await p.mouse.move(r.x - 60, f.y + 20); await p.mouse.up(); ok('Markieren über den Rand hinaus lässt es offen', await p.locator('#d[open]').count() === 1); }
  await p.mouse.click(20, 20); ok('daneben schließt', await p.locator('#d[open]').count() === 0);
  // Training fertig behält das Cardio vom selben Tag
  await zu(p, 'gym'); const fertig = async d => { await p.click(`[data-done=${d}]`); await p.waitForTimeout(200); if (await p.locator('dialog.fin').count()) { await p.click('.fin .btn'); await p.waitForSelector('dialog.fin', { state: 'detached' }); } }, heute = async () => { await zu(p, 'kalender'); const t = await p.getAttribute(`[data-new="${tag(0)}"]`, 'aria-label'); await zu(p, 'gym'); return t; };
  await fertig('Push'); let t = await heute(); ok('Cardio bleibt neben Push', /: Push und Cardio$/.test(t), t); await fertig('Pull'); t = await heute(); ok('Pull ersetzt Push, Cardio bleibt', /: Pull und Cardio$/.test(t), t); await fertig('Pull'); t = await heute(); ok('Haken weg, Cardio bleibt', /: Cardio$/.test(t), t); await p.context().close();

  // Zielgewicht: erreicht ist es nur, wenn das Gewicht wirklich dort ist
  const ziel = async (p, z) => { await zu(p, 'verlauf'); await p.click('[data-form=zielkg]'); await p.fill('#f-kg', z); await p.click('#fo .p'); await p.waitForTimeout(250); return p.innerText('.fcols .card'); };
  p = await neu(mac, { ...kg(-60, 86), ...kg(-20, 82), ...kg(0, 80), ...ex('n', 'Klimmzüge', 5, 0), ...log('n', -20, 5), ...ex('c', 'Rudern', 50, 50) });
  t = await ziel(p, '78'); ok('Ziel nach unten', /Noch 2 kg bis 78 kg\s*Start 86 kg/.test(t), t); t = await ziel(p, '77'); ok('Ziel angepasst, Start bleibt', /Noch 3 kg bis 77 kg\s*Start 86 kg/.test(t), t);
  t = await ziel(p, '84'); ok('neues Ziel nach oben ist nicht schon erreicht', /Noch 4 kg bis 84 kg\s*Start 80 kg/.test(t), t); t = await ziel(p, '86'); ok('Ziel gleich dem ersten Gewicht', /Noch 6 kg bis 86 kg\s*Start 80 kg/.test(t), t); t = await ziel(p, '80'); ok('Ziel erreicht', /Zielgewicht erreicht/.test(t), t);
  // Von 0 kg auf das erste Zusatzgewicht gibt es keine Prozentzahl, es darf die Kurve nicht hochreißen
  t = await p.innerText('.form'); ok('Übung ohne Gewicht zählt nicht als 100 %', /Kraft, alle Übungen\s*0 %/.test(t), t); await p.context().close();

  // Neues Gerät: Solange nichts geladen ist, darf kein Tipp den echten Stand überschreiben
  p = await neu(mac, { ['wasser-' + tag(0)]: { t: 'wasser', date: tag(0), l: 1.5 } }); const em = p.em; { const c = await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'de-DE', serviceWorkers: 'block' }), q = await c.newPage(); q.setDefaultTimeout(8000); await q.goto(U);
    await c.route(/Firestore\/Listen/, async r => { await new Promise(k => setTimeout(k, 2500)); r.continue().catch(() => {}); }); await an(q, em); const leer = /geladen …/.test(await zu(q, 'gym')); await zu(q, 'heute'); await q.click('[data-trink="0.5"]').catch(() => {}); ok('Tipp vor dem Laden wird abgefangen', leer && /geladen/.test(await q.innerText('#toast')), [leer, await q.innerText('#toast')]);
    await q.waitForFunction(() => /1,5 l/.test(document.querySelector('.wat').innerText), null, { timeout: 15000 }).then(() => ok('Wasserstand unverändert', true), async () => ok('Wasserstand unverändert', false, await q.innerText('.wat'))); await c.close(); } await p.context().close();

  // Wer sich beim Anmelden Zeit lässt, behält das Anmeldefeld
  { const c = await b.newContext({ serviceWorkers: 'block' }), q = await c.newPage(); await q.clock.install(); await q.goto(U); await q.waitForSelector('#em'); await q.fill('#em', 'x@example.com'); await q.clock.runFor(125000); ok('Anmeldefeld bleibt stehen', await q.locator('#em').count() === 1 && await q.inputValue('#em') === 'x@example.com'); await c.close(); }

  // App bleibt über Mitternacht offen und kommt am nächsten Tag wieder nach vorn
  p = await neu({ ...devices['iPhone 14'] }, { ['done-' + tag(0)]: { t: 'done', date: tag(0), day: 'Push' }, ...ex('a', 'Bankdrücken', 50, 50) }); t = await zu(p, 'gym'); ok('heute erledigt', /Push ist für heute erledigt/.test(t));
  await zu(p, 'woche'); ok('iPhone: „Mehr“ ist im Wochenrückblick markiert', await p.evaluate(() => { const a = document.querySelector('nav button:last-of-type svg').getBoundingClientRect(), q = document.querySelector('#pill')?.getBoundingClientRect(); return !!q && q.width > 20 && Math.abs(a.x - q.x) < 2; })); await bild(p, 'iphone-woche'); await zu(p, 'gym');
  await p.evaluate(() => { const D = Date, d = 864e5; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + d); } static now() { return D.now() + d; } }; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(200); t = await p.innerText('#v'); ok('neuer Tag beim Zurückkommen', !/für heute erledigt/.test(t), t.slice(0, 200)); await p.context().close();

  // Schnitt der Schritte ohne den laufenden Tag, wie im Wochenrückblick
  const S = {}; for (let i = 0; i < 7; i++) S['steps-' + tag(-i)] = { t: 'steps', date: tag(-i), n: i ? 10000 : 400 }; p = await neu(mac, S); t = await zu(p, 'fitness'); ok('Schnitt ohne heute', /10\.000\s*im Schnitt am Tag/.test(t), t);
  await b.close();
})().catch(e => { console.log('FAIL', (e.stack || e.message).slice(0, 900)); process.exit(1); });
