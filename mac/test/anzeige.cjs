// Prüft das Gym-Dashboard gegen den Firebase-Emulator mit erfundenen Daten. Aufruf über pruefen.sh, Bilder landen in mac/test/tmp/.
// Mit HELFER=<Pfad zu testlauf> lädt zusätzlich das echte Mac-Programm eine Health-Datei hoch.
const { chromium, devices } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const ok = (n, c, x = '') => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : x); if (!c) process.exitCode = 1; }, tmp = path.join(__dirname, 'tmp'), U = 'http://127.0.0.1:8123/';
const p2 = n => String(n).padStart(2, '0'), tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const I = { profil: { t: 'profil', name: 'Test' } };
['Push', 'Pull', 'Beine'].forEach((g, j) => { for (let i = 0; i < 5; i++) { const id = `ex-${j}${i}`, neu = i % 2; I[id] = { t: 'ex', day: g, ord: i, name: `${g} Übung ${i + 1}`, kg: 50 + i * 5 + (neu ? 5 : 0), start: 50 + i * 5, since: tag(-60), sets: '3', reps: '10', note: '' }; if (neu) { I[`log-${id}-${tag(-30 - j)}`] = { t: 'log', ex: id, date: tag(-30 - j), kg: 52.5 + i * 5 }; I[`log-${id}-${tag(-3 - j)}`] = { t: 'log', ex: id, date: tag(-3 - j), kg: 55 + i * 5 }; } } });
[[-70, 75.4], [-48, 74.6], [-30, 74.1], [-12, 73.3], [0, 72.9]].forEach(([n, kg]) => I['kg-' + tag(n)] = { t: 'kg', date: tag(n), kg });
for (let n = -50; n < -2; n += 3) I['done-' + tag(n)] = { t: 'done', date: tag(n), day: ['Push', 'Pull', 'Beine'][(n + 50) / 3 % 3] };
// Bizeps steht still, die andere Bizepsübung ist gestiegen. Trizeps steht still, dort ist keine andere gestiegen.
I['ex-b1'] = { t: 'ex', day: 'Pull', ord: 8, name: 'Bizepsmaschine', kg: 25, start: 25, since: tag(-40), sets: '3', reps: '', note: '' }; I['ex-b2'] = { t: 'ex', day: 'Pull', ord: 9, name: 'Hammercurls', kg: 22.5, start: 20, since: tag(-40), sets: '3', reps: '', note: '' }; I['log-ex-b2-' + tag(-4)] = { t: 'log', ex: 'ex-b2', date: tag(-4), kg: 22.5 };
I['ex-t1'] = { t: 'ex', day: 'Push', ord: 8, name: 'Trizepsdrücken', kg: 25, start: 25, since: tag(-40), sets: '3', reps: '', note: '' };
I['ex-t2'] = { t: 'ex', day: 'Push', ord: 9, name: 'Bankdrücken', kg: null, sets: '3', reps: '', note: '' };
for (let i = 0; i < 14; i++) I['steps-' + tag(-i)] = { t: 'steps', date: tag(-i), n: 6000 + i * 700 % 6000, ...(i ? {} : { at: '14:00' }) };
I['wo-' + tag(-1) + 'T18-00'] = { t: 'wo', date: tag(-1), at: '18:00', art: 'Running', min: 34, km: 5.6, kcal: 410 };
(async () => {
  fs.mkdirSync(tmp, { recursive: true });
  const b = await chromium.launch({ args: ['--no-proxy-server'] }), em = 'm' + Date.now() + '@example.com', pw = 'ein-Test-Pässwort-1'; let wetter = false;
  const mk = async o => {
    const c = await b.newContext({ timezoneId: 'Europe/Berlin', reducedMotion: 'reduce', locale: 'de-DE', serviceWorkers: 'block', ...o }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => ok('Seitenfehler ' + e.message, false));
    await c.route(/open-meteo/, r => { const u = r.request().url(); if (!wetter && !u.includes('geocoding')) return r.abort(); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: u.includes('geocoding') ? { results: [{ name: 'Teststadt', admin1: 'Testland', country: 'Deutschland', latitude: 51.51494, longitude: 7.466 }] } : { current: { temperature_2m: 4.4, weather_code: 61 }, daily: { time: [0, 1, 2, 3].map(tag), weather_code: [61, 3, 71, 0], temperature_2m_max: [6.2, 5, 1, 3], temperature_2m_min: [-.8, 1, -4, -6], precipitation_probability_max: [70, 20, 60, null] } } }); });
    await p.goto(U, { timeout: 60000 }); await p.waitForSelector('#em'); return p;
  };
  const an = async p => { await p.fill('#em', em); await p.fill('#pw', pw); await p.click('#lo .p'); await p.waitForSelector('.home'); };
  const zu = async (p, v) => { await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(250); return p.innerText('#v'); };
  const A = await mk({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), B = await mk({ ...devices['iPhone 14'] });
  await A.click('#sw'); await an(A);
  if (process.env.HELFER) console.log(execFileSync(process.env.HELFER, [em, pw, path.join(__dirname, 'health-beispiel.txt'), path.join(__dirname, '../../health/health.js')]).toString().trim());
  for (const v of ['heute', 'gym', 'kalender', 'verlauf', 'fitness', 'woche', 'mehr']) ok('leer: ' + v, (await zu(A, v)).length > 20);
  await A.setInputFiles('#imp', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'dashboard-v1', items: I })) }); await A.waitForFunction(n => document.querySelector('#toast').innerText.includes(n + ' Eintr'), Object.keys(I).length); ok('Sicherung eingelesen', true);
  // Daten aus den alten Bereichen verschwinden aus dem Speicher, alles andere bleibt
  const alt = ['mac-kal-' + tag(0).slice(0, 7), 'mac-geb', 'mac-mail', 'mac-paket', 'mac-status', 'gelesen', 'mailfilter', 'event-a', 'todo-a', 'gehalt', 'folge-a', 'notiz-a', 'punkt-a', 'datei-a', 'teil-a-0', 'aktie-SAP', 'kurse', 'kurskey'];
  const lesen = () => A.evaluate(async () => { const { resume } = await import('./sync.js'), s = await resume(); return new Promise(k => { const u = s.collection('dash').onSnapshot(x => { if (!x.metadata.fromCache && !x.metadata.pending) { setTimeout(() => u(), 0); k(x.docs.map(d => d.id)); } }, () => k(null)); }); });
  await A.evaluate(async L => { const { resume } = await import('./sync.js'), s = await resume(); for (const k of L) await s.doc('dash/' + k).set({ t: 'mac', ev: [], geb: [], mails: [], boxen: [], pakete: [] }); }, alt);
  await A.waitForFunction(() => /aus dem Speicher gelöscht/.test(document.querySelector('#toast').innerText)); await A.waitForTimeout(1500);
  const ids = await lesen(); ok('alte Einträge gelöscht', ids && !ids.some(i => alt.includes(i)), ids); ok('eigene Einträge bleiben', ids && Object.keys(I).every(i => ids.includes(i)));
  // Wetter: Ort eintragen, Ausfall, neuer Versuch
  await zu(A, 'heute'); await A.click('.wxc[data-form=ort]'); await A.fill('#f-name', 'Teststadt'); await A.click('#fo .p'); await A.click('[data-ort]');
  await A.waitForSelector('[data-wx]'); ok('Ausfall wird mit Ort angezeigt', /Wetter in Teststadt[\s\S]*nicht erreichbar/.test(await A.innerText('.wxc'))); wetter = true; await A.click('[data-wx]'); await A.waitForSelector('.wxd');
  ok('Wetter mit Ort, Regen und drei Tagen', /Wetter in Teststadt[\s\S]*4°[\s\S]*Regen[\s\S]*−1° bis 6°, 70 % Regen/.test(await A.innerText('.wxc')) && await A.locator('.wxd>div').count() === 3, await A.innerText('.wxc'));
  await A.waitForTimeout(1000); await an(B); await B.waitForSelector('.wxn');
  for (const [p, n] of [[A, 'mac'], [B, 'iphone']]) {
    ok(n + ' Menü nur Gym', !/Events|Podcast|Aktien|Mails|Pakete/.test(await p.innerText('nav')) && /Heute[\s\S]*Training[\s\S]*Kalender[\s\S]*Verlauf[\s\S]*Health/.test(await p.innerText('nav')));
    for (const v of ['heute', 'gym', 'kalender', 'verlauf', 'fitness', 'woche', 'mehr']) {
      const t = await zu(p, v); ok(`${n} ${v} ohne Reste`, !/Mails|Pakete|undefined|NaN|Event|Podcast|Folge|Aktie|Gehalt|To-do/.test(t), t.slice(0, 300));
      ok(`${n} ${v} ragt nicht heraus`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#m').scrollWidth <= document.querySelector('#m').clientWidth));
      await p.evaluate(() => document.querySelector('#toast').hidden = true); const s = p.viewportSize(), H = await p.evaluate(() => document.querySelector('#m').scrollHeight + (innerWidth < 900 ? 75 : 0)); await p.setViewportSize({ width: s.width, height: Math.max(s.height, H) }); await p.waitForTimeout(150); await p.screenshot({ path: path.join(tmp, `${n}-${v}.png`) }); await p.setViewportSize(s);
    }
    const t = await zu(p, 'verlauf'); ok(n + ' Verlauf', await p.locator('.kgc svg').count() === 1 && await p.locator('.wks .bar').count() === 8 && await p.locator('.cols .card').count() === 7 && await p.locator('.same .li').count() === 11, t);
    // Erwartete Kalenderwochen unabhängig von der App gerechnet: Wochen seit dem Montag der Woche mit dem 4. Januar
    const soll = [...Array(8)].map((_, i) => { const d = new Date(tag(-7 * (7 - i)) + 'T00:00Z'), m = x => x - (new Date(x).getUTCDay() + 6) % 7 * 864e5, j = new Date(m(+d) + 3 * 864e5).getUTCFullYear(); return 'KW ' + (1 + (m(+d) - m(Date.UTC(j, 0, 4))) / 6048e5); }), ist = (await p.locator('.bl.wks span').allInnerTexts()).map(x => x.replace(/\s+/g, ' '));
    ok(n + ' Kalenderwochen', ist.join() === soll.join() && await p.evaluate(() => [...document.querySelectorAll('.bl.wks span')].every(e => e.scrollWidth <= e.clientWidth)), [ist, soll]);
    if (n === 'mac') { await p.hover('.kgc'); ok('Gewicht zeigt Wert beim Zeigen', /kg/.test(await p.locator('.kgc g').textContent())); }
    await p.click('[data-range="28"]'); ok(n + ' Zeitraum', await p.locator('[data-range="28"][aria-pressed=true]').count() === 1 && await p.locator('.kgc svg').count() === 1); await p.click('[data-range="125"]');
    await p.click('.cols [data-id=ex-01]'); await p.waitForSelector('#d[open] .past'); await p.click('[data-close]');
  }
  ok('Symbole vorhanden', await A.evaluate(() => [...document.querySelectorAll('use')].every(u => document.querySelector(u.getAttribute('href')))));
  // Hinweis nur bei der Übung, die stehen geblieben ist, während die Muskelgruppe gestiegen ist
  await zu(A, 'gym'); ok('Hinweis „Da geht mehr“ bei Bizepsmaschine und drei Beinübungen, nicht bei Trizeps', await A.locator('.ex.tip').count() === 4 && /Bizepsmaschine[\s\S]*Da geht mehr[\s\S]*5 Wochen gleich, bei „Hammercurls“/.test(await A.innerText('.ex.tip[data-id=ex-b1]')));
  await A.click('[data-id=ex-t2]'); ok('Bankdrücken ist Brust, nicht Rücken', /Automatisch \(Brust\)/.test(await A.innerText('#f-mus'))); await A.click('[data-close]'); ok('Hinweis auf der Startseite', /Da geht mehr: [\s\S]* und 3 weitere/.test(await zu(A, 'heute'))); await zu(A, 'gym'); await A.click('[data-id=ex-b1]'); ok('Muskelgruppe erkannt', /Automatisch \(Bizeps\)/.test(await A.innerText('#f-mus'))); await A.selectOption('#f-mus', 'Brust'); await A.click('#fo .p'); await A.waitForTimeout(300); ok('Muskelgruppe geändert, Hinweis weg', await A.locator('.ex.tip[data-id=ex-b1]').count() === 0);
  await A.click('[data-done=Pull]'); await zu(B, 'heute'); await B.waitForFunction(() => /Pull\s*heute erledigt/.test(document.querySelector('.gy').innerText)); ok('Training kommt auf dem zweiten Gerät an', true);
  // Kalender: gestern eintragen, ändern, rückgängig, entfernen; Rest und kommende Tage zählen nicht als Training
  const tagOeffnen = async n => { await A.click(`.wkc [data-new="${tag(n)}"], .mo [data-new="${tag(n)}"]`); await A.waitForSelector('.pick'); }, zahl = async () => +(await zu(A, 'woche')).match(/Trainings?\n+(\d+)/)[1];
  await zu(A, 'kalender'); await tagOeffnen(-1); await A.screenshot({ path: path.join(tmp, 'mac-tag.png') }); await A.click('[data-set=Cardio]'); await A.waitForTimeout(300); ok('Lauf der Uhr abgewählt', /nichts eingetragen$/.test(await A.getAttribute(`[data-new="${tag(-1)}"]`, 'aria-label'))); await tagOeffnen(-1); await A.click('[data-set=Cardio]'); await A.waitForTimeout(300); ok('Cardio für gestern', /Cardio$/.test(await A.getAttribute(`[data-new="${tag(-1)}"]`, 'aria-label')));
  const n1 = await zahl(); await zu(A, 'kalender'); await tagOeffnen(-1); await A.click('[data-set=Rest]'); await A.waitForTimeout(300); ok('Rest ersetzt Cardio', /Rest$/.test(await A.getAttribute(`[data-new="${tag(-1)}"]`, 'aria-label')));
  const n2 = await zahl(); ok('Cardio und Lauf der Uhr zählen einmal, Rest gar nicht', n1 === n2 + 1, [n1, n2]); // Rest nimmt auch den Lauf der Uhr weg
  await zu(A, 'kalender'); await A.click('[data-mon="1"]'); await A.click('.mo .dc:not(.out) >> nth=9'); await A.click('[data-set=Beine]'); await A.waitForTimeout(300); ok('kommender Tag geplant', await A.locator('.mo b').filter({ hasText: 'Beine' }).count() === 1 && /Beine\s*0/.test(await A.innerText('.sumc'))); await A.click('.mo .dc:not(.out) >> nth=9'); await A.click('.pick ~ [data-set=""]'); await A.waitForTimeout(300); ok('Eintrag entfernt', await A.locator('.mo b').filter({ hasText: 'Beine' }).count() === 0);
  // Notiz, Muskelgruppen-Check, Wochenziel, Zielgewicht
  await zu(A, 'woche'); await zu(A, 'kalender'); await tagOeffnen(0); await A.fill('#f-text', 'Lief <b>gut</b>'); await A.click('.pick [data-set=Push]'); await A.waitForTimeout(300); ok('Notiz zusammen mit Training', /Notizen[\s\S]*Push[\s\S]*Lief <b>gut<\/b>/.test(await A.innerText('#v')) && await A.locator('.dc em').count() === 1);
  let h = await zu(A, 'heute'); ok('Begrüßung', /Hallo Test/.test(h), h); ok('Muskelgruppen-Check', /Push\s*zuletzt\s*heute\s*Passt/.test(h) && /Pull\s*zuletzt vor\s*\d+ Tagen/.test(h) && /Beine\s*zuletzt vor\s*\d+ Tagen/.test(h), h);
  ok('Wochenziel', /Gym\s*\d von 4\s*Cardio\s*\d von 1/.test(h), h);
  await zu(A, 'verlauf'); await A.click('[data-form=zielkg]'); await A.fill('#f-kg', '70'); await A.click('#fo .p'); await A.waitForTimeout(300); h = await A.innerText('#v'); ok('Zielgewicht', /Noch 2,9 kg bis 70 kg/.test(h) && /Ziel 70 kg/.test(await A.locator('.kgc').textContent()), h);
  await A.waitForTimeout(800); for (const [p, n] of [[A, 'mac'], [B, 'iphone']]) for (const v of ['heute', 'kalender', 'verlauf']) { await zu(p, v); ok(`${n} ${v} gefüllt ragt nicht heraus`, await p.evaluate(() => document.querySelector('#m').scrollWidth <= document.querySelector('#m').clientWidth)); const s = p.viewportSize(); await p.evaluate(() => document.querySelector('#toast').hidden = true); await p.setViewportSize({ width: s.width, height: await p.evaluate(() => document.querySelector('#m').scrollHeight + (innerWidth < 900 ? 75 : 0)) }); await p.waitForTimeout(150); await p.screenshot({ path: path.join(tmp, `${n}-${v}.png`) }); await p.setViewportSize(s); }
  await zu(A, 'kalender'); await tagOeffnen(0); await A.waitForTimeout(400); await A.screenshot({ path: path.join(tmp, 'mac-tag.png') }); await A.click('[data-close]'); await zu(B, 'heute');
  // Wasser
  await zu(A, 'heute'); for (let i = 0; i < 5; i++) await A.click('[data-trink="0.5"]'); ok('Wasser über dem Ziel', /2,5 l[\s\S]*Ziel geschafft, 0,5 Liter mehr/.test(await A.innerText('.wat'))); await A.click('[data-trink="-0.5"]'); ok('Wasser zurück', /2 l[\s\S]*Ziel geschafft/.test(await A.innerText('.wat')));
  await B.waitForFunction(() => /2 l/.test(document.querySelector('.wat').innerText)); ok('Wasser auf dem zweiten Gerät', true);
  await zu(A, 'mehr'); const [d] = await Promise.all([A.waitForEvent('download'), A.click('[data-export]')]), f = fs.readFileSync(await d.path(), 'utf8'); ok('Sicherung nur mit Gym-Daten', /"wasser-/.test(f) && !/"(event|todo|folge|aktie|kurs|gehalt|mac-)/.test(f));
  const vorher = (await lesen()).length; await A.setInputFiles('#imp', { name: 'alt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'dashboard-v1', items: { 'event-b': { t: 'event', name: 'x', date: tag(1) }, gehalt: { t: 'gehalt', tag: 1 }, kurskey: { t: 'kurskey', av: 'x' } } })) }); await A.waitForFunction(() => /^0 Eintr/.test(document.querySelector('#toast').innerText)); ok('Alte Sicherung bringt nichts davon zurück', (await lesen()).length === vorher);
  await A.setViewportSize({ width: 1000, height: 800 }); await zu(A, 'heute'); await A.setViewportSize({ width: 1000, height: await A.evaluate(() => document.querySelector('#m').scrollHeight) }); await A.waitForTimeout(150); await A.screenshot({ path: path.join(tmp, 'schmal-heute.png') });
  await b.close();
})().catch(e => { console.log('FAIL', (e.stack || e.message).slice(0, 900)); process.exit(1); });
