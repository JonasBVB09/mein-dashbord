// Prüft die Anzeige gegen den Firebase-Emulator mit erfundenen Daten.
// Mit HELFER=<Pfad zu testlauf> lädt das echte Mac-Programm hoch, sonst schreibt die Web-App die Testdaten selbst.
// Aufruf über pruefen.sh. Bilder landen in mac/test/tmp/.
const { chromium, devices } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const ok = (n, c) => { console.log(c ? 'OK  ' : 'FAIL', n); if (!c) process.exitCode = 1; }, tmp = path.join(__dirname, 'tmp'), U = 'http://127.0.0.1:8123/';
const p2 = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const jetzt = Date.now(), at = h => new Date(jetzt - h * 36e5).toISOString();
const mail = { mails: [{ i: 'A:1', f: 'Kim <i>Beispiel</i>', s: 'Fragen zur nächsten Folge', k: 'A', at: at(0), r: 0, w: 1 }, { i: 'A:2', f: 'Laden', s: 'Newsletter-Angebot', k: 'A', at: at(1), r: 0, w: 0 }, { i: 'A:3', f: 'Praxis', s: 'Terminerinnerung', k: 'A', at: at(30), r: 1, w: 1 }, { i: 'A:4', f: 'Mode', s: 'Winteraktion: 20 % auf alles', k: 'A', at: at(3), r: 1, w: 1 }, { i: 'A:5', f: 'Strom', s: 'Deine Rechnung ist da', k: 'A', at: at(4), r: 1, w: 0 }],
  pakete: [{ i: 'b1', n: 'Kopfhörer Modell X', h: 'Amazon', s: 3, x: '', d: tag(0), w: '14 bis 18 Uhr', at: at(2) }, { i: 's2', n: 'Paket von Zalando', h: 'Zalando', s: 2, x: '', d: tag(1), w: '', at: at(9) }, { i: 's3', n: 'Buch', h: 'Amazon', s: 4, x: '', d: tag(0), w: '', at: at(3) }] };
(async () => {
  fs.mkdirSync(tmp, { recursive: true }); fs.writeFileSync(path.join(tmp, 'mail.json'), JSON.stringify(mail));
  const b = await chromium.launch({ args: ['--no-proxy-server'] }), em = 'm' + Date.now() + '@example.com', pw = 'ein-Test-Pässwort-1';
  const mk = async o => { const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => ok('Seitenfehler ' + e.message, false)); await p.goto(U); await p.waitForSelector('#em'); return p; };
  const an = async p => { await p.fill('#em', em); await p.fill('#pw', pw); await p.click('#lo .p'); await p.waitForSelector('.home'); };
  const zu = async (p, v) => { await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(150); return p.evaluate(() => document.querySelector('#v').innerText); };
  const A = await mk({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), B = await mk({ ...devices['iPhone 14'] });
  await A.click('#sw'); await an(A); ok('ohne Helfer stehen Beispieldaten da', /noch Beispieldaten/.test(await zu(A, 'heute')));
  if (process.env.HELFER) console.log(execFileSync(process.env.HELFER, [em, pw, path.join(tmp, 'mail.json'), path.join(__dirname, 'health-beispiel.txt'), path.join(__dirname, '../../health/health.js')]).toString().trim());
  else await A.evaluate(async ([mail, T, U2, U3, U4]) => {
    const { resume } = await import('./sync.js'), s = await resume(), set = (id, v) => s.doc('dash/' + id).set({ t: 'mac', ...v });
    await set('mac-kal-' + T.slice(0, 7), { ev: [{ i: 'a', n: 'Mac-Termin <b>&', o: 'Büro', k: 'P', a: T + 'T10:00', z: T + 'T11:30' }, { i: 'b', n: 'Mac-Überschneidung', k: 'P', a: T + 'T11:00', z: T + 'T12:00' }, { i: 'c', n: 'Mac-Ganztag', k: 'P', g: 1, a: T, z: U2 }] });
    await set('mac-geb', { geb: [{ n: 'Oma Test', d: U3 }, { n: 'Alex Muster', d: U4 }] });
    await set('mac-mail', { mails: mail.mails.map(m => ({ ...m, b: 'Gmail' })), boxen: ['Gmail'] }); await set('mac-paket', { pakete: mail.pakete }); await set('mac-status', { at: new Date().toISOString(), problem: false });
  }, [mail, tag(0), tag(1), tag(2).slice(5), tag(100).slice(5)]);
  await A.waitForFunction(() => /Stand \d\d:\d\d/.test(document.querySelector('#v').innerText)); await an(B); await B.waitForFunction(() => /Stand/.test(document.querySelector('#v').innerText));
  for (const [p, n] of [[A, 'mac'], [B, 'iphone']]) {
    let t = await zu(p, 'heute'); ok(n + ' Heute: Termine, Mails, Pakete', /Mac-Termin <b>&/.test(t) && /Mac-Ganztag/.test(t) && /Kim <i>Beispiel<\/i>/.test(t) && /Kopfhörer Modell X/.test(t) && /Heute, 14 bis 18 Uhr/.test(t) && /2 unterwegs/.test(t) && /1 neu/.test(t));
    ok(n + ' keine Beispiele mehr', !/Zahnarzt|Trinkflasche|Tim\b/.test(t)); ok(n + ' Newsletter ausgeblendet', !/Newsletter-Angebot/.test(t));
    const box = await p.evaluate(() => [...document.querySelectorAll('.day .ev')].slice(0, 2).map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; })); ok(n + ' Überschneidung nebeneinander', box.length === 2 && box[0][1] <= box[1][0]);
    ok(n + ' nichts ragt seitlich heraus', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: path.join(tmp, n + '-heute.png'), fullPage: true });
    t = await zu(p, 'kalender'); ok(n + ' Kalender', /Mac-Überschneidung/.test(t) && /Stand/.test(t)); await p.screenshot({ path: path.join(tmp, n + '-kalender.png') });
    t = await zu(p, 'pakete'); ok(n + ' Pakete', /Zugestellt heute/.test(t) && /Morgen/.test(t)); await p.screenshot({ path: path.join(tmp, n + '-pakete.png') });
    t = await zu(p, 'events'); ok(n + ' Ganztägiges unter Events', /Mac-Ganztag[\s\S]*aus dem Kalender/.test(t));
    ok(n + ' Geburtstage', /2\s+Tage bis Geburtstag von Oma Test/.test(t) && /Geburtstage[\s\S]*Oma Test[\s\S]*2 Tage[\s\S]*Alex Muster[\s\S]*100 Tage/.test(t) && !/bis Geburtstag von Alex/.test(t)); await p.screenshot({ path: path.join(tmp, n + '-events.png') });
  }
  let t = await zu(A, 'mails'); ok('Wichtig ohne Werbung', !/Newsletter-Angebot|Winteraktion/.test(t) && /Deine Rechnung/.test(t));
  await A.click('[data-box=Ausgeblendet]'); t = await A.innerText('#v'); ok('Ausgeblendetes ist auffindbar', /Newsletter-Angebot/.test(t) && /Winteraktion/.test(t) && !/Terminerinnerung/.test(t));
  await A.click('[data-wer=Laden]'); await A.click('[data-box=Wichtig]'); ok('Absender wieder anzeigen', /Newsletter-Angebot/.test(await A.innerText('#v')));
  await A.click('[data-wer=Laden]'); ok('Absender ausblenden', !/Newsletter-Angebot/.test(await A.innerText('#v'))); await A.screenshot({ path: path.join(tmp, 'mac-mails.png') });
  await A.click('[data-mail]'); await zu(B, 'mails'); await B.waitForFunction(() => /0 neu/.test(document.querySelector('#v').innerText)); ok('gelesen wird abgeglichen', true); await B.screenshot({ path: path.join(tmp, 'iphone-mails.png') });
  await zu(A, 'mehr'); const [d] = await Promise.all([A.waitForEvent('download'), A.click('[data-export]')]); ok('Sicherung ohne Mails und Termine', !/mac-|gelesen/.test(fs.readFileSync(await d.path(), 'utf8')));
  await b.close();
})().catch(e => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
