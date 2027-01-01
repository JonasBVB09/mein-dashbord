// Prüft den Bereich Fitness gegen den Firebase-Emulator, mit erfundenen Daten:
// TEST="$PWD/health/anzeige.cjs" mac/test/pruefen.sh   (Bilder landen in mac/test/tmp/)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const ok = (n, c) => { console.log(c ? 'OK  ' : 'FAIL', n); if (!c) process.exitCode = 1; }, tmp = path.join(__dirname, '../mac/test/tmp'), U = 'http://127.0.0.1:8123/';
const p2 = n => String(n).padStart(2, '0'), tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const werte = [100, 9200, 11840, 6430, 12650, 8120, 10310, 7204], M = werte.map((v, i) => [tag(i - 7) + 'T09:00:00+01:00', tag(i - 7) + 'T10:00:00+01:00', v, 'Apple Watch Test']);
M.push([tag(0) + 'T09:00:00+01:00', tag(0) + 'T10:00:00+01:00', 7000, 'iPhone Test']);
const tr = (n, a, z, art, r) => `${art}|${tag(n)}T${a}:00+01:00|${tag(n)}T${z}:00+01:00|${r}`;
const datei = ['dashboard-health-1', '=stand', tag(0) + 'T14:03:00+01:00', '=start', ...M.map(m => m[0]), '=ende', ...M.map(m => m[1]), '=wert', ...M.map(m => m[2]), '=quelle', ...M.map(m => m[3]), '=trainings',
  tr(0, '07:00', '07:31', 'Running', '312 kcal|5,2 km'), tr(-1, '17:02', '18:15', 'Traditional Strength Training', '412 kcal|'), tr(-3, '19:00', '20:00', '<i>Neu</i>', '|')].join('\n');
(async () => {
  fs.writeFileSync(path.join(tmp, 'health.txt'), datei); fs.writeFileSync(path.join(tmp, 'falsch.txt'), 'hallo');
  const b = await chromium.launch({ args: ['--no-proxy-server'] }), em = 'h' + Date.now() + '@example.com', pw = 'ein-Test-Pässwort-1';
  const mk = async o => { const c = await b.newContext({ timezoneId: 'Europe/Berlin', reducedMotion: 'reduce', ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => ok('Seitenfehler ' + e.message, false)); await p.goto(U); await p.waitForSelector('#em'); return p; };
  const an = async p => { await p.fill('#em', em); await p.fill('#pw', pw); await p.click('#lo .p'); await p.waitForSelector('.home'); };
  const zu = async (p, v) => { await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(200); return p.innerText('#v'); }, meld = p => p.innerText('#toast');
  const A = await mk({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), B = await mk({ ...devices['iPhone 14'] });
  await A.click('#sw'); await an(A); await A.waitForFunction(() => !/geladen/.test(document.querySelector('#v').innerText)); ok('leer: Hinweis statt Zahlen', /Noch keine Daten/.test(await zu(A, 'fitness')));
  await A.setInputFiles('#himp', path.join(tmp, 'falsch.txt')); await A.waitForTimeout(300); ok('falsche Datei abgelehnt', /keine Health-Datei/.test(await meld(A)));
  await A.setInputFiles('#himp', path.join(tmp, 'health.txt')); await A.waitForFunction(() => /übernommen/.test(document.querySelector('#toast').innerText)); ok('10 Einträge übernommen', /10 Einträge/.test(await meld(A)));
  await A.waitForTimeout(1500); await A.setInputFiles('#himp', path.join(tmp, 'health.txt')); await A.waitForFunction(() => /neuesten Stand/.test(document.querySelector('#toast').innerText)); ok('zweites Einlesen ändert nichts', true);
  await an(B); await B.waitForFunction(() => /7\.204/.test(document.querySelector('#v').innerText)); ok('kommt verschlüsselt auf dem zweiten Gerät an', true);
  for (const [p, n] of [[A, 'mac'], [B, 'iphone']]) {
    for (const v of ['heute', 'fitness', 'mehr']) { const t = await zu(p, v); if (v === 'fitness') ok(n + ' Fitness', /7\.204/.test(t) && /Noch 2\.796/.test(t) && /Krafttraining/.test(t) && /Laufen/.test(t) && /1 Std\. 13 Min\./.test(t) && /5,2 km/.test(t) && /<i>Neu<\/i>/.test(t) && /Stand 14:03/.test(t) && /3 von 7/.test(t)); ok(`${n} ${v} ragt nicht heraus`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#m').scrollWidth <= document.querySelector('#m').clientWidth)); await p.waitForTimeout(100); await p.evaluate(() => document.querySelector('#toast').hidden = true); if (v === 'heute' && n === 'iphone') await p.evaluate(() => document.querySelector('.fit').scrollIntoView()); await p.screenshot({ path: path.join(tmp, `fit-${n}-${v}.png`) }); }
  }
  await zu(A, 'fitness'); await A.click('[data-frange="30"]'); ok('30 Tage', await A.locator('.bar').count() === 30); await A.hover('.bar:last-child'); await A.screenshot({ path: path.join(tmp, 'fit-mac-30.png') });
  await A.click('[data-form=ziel]'); await A.fill('#f-steps', '5'); await A.click('#fo .p'); ok('unsinniges Ziel abgelehnt', /zwischen 500/.test(await A.innerText('#er'))); await A.fill('#f-steps', '7.000'); await A.click('#fo .p'); await zu(B, 'fitness'); await B.waitForFunction(() => /Schrittziel erreicht/.test(document.querySelector('#v').innerText)); ok('neues Ziel auf beiden Geräten', true);
  await A.setViewportSize({ width: 1000, height: 800 }); await zu(A, 'heute'); await A.screenshot({ path: path.join(tmp, 'fit-schmal.png'), fullPage: true }); await A.evaluate(() => document.querySelector('.fit').scrollIntoView()); await A.screenshot({ path: path.join(tmp, 'fit-schmal.png') });
  await zu(A, 'mehr'); const [d] = await Promise.all([A.waitForEvent('download'), A.click('[data-export]')]), f = await d.path(); ok('Sicherung enthält Fitness', /"steps-/.test(fs.readFileSync(f, 'utf8'))); await A.setInputFiles('#imp', f); await A.waitForFunction(() => /11 Einträge eingelesen/.test(document.querySelector('#toast').innerText)); ok('Sicherung lässt sich einlesen', true);
  await b.close();
})().catch(e => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
