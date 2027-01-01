// Prüft eigene Ziele, Cardio neben dem Krafttraining und das Umbauen des Plans, mit erfundenen Daten: TEST="$PWD/mac/test/plan.cjs" mac/test/pruefen.sh
const { chromium, devices } = require('playwright'), path = require('path');
const ok = (n, c, x = '') => { console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : x); if (!c) process.exitCode = 1; }, tmp = path.join(__dirname, 'tmp'), U = 'http://127.0.0.1:8123/';
const p2 = n => String(n).padStart(2, '0'), tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const I = { ['done-' + tag(-9)]: { t: 'done', date: tag(-9), day: 'Push' }, ['wasser-' + tag(0)]: { t: 'wasser', date: tag(0), l: 2 }, ['wo-' + tag(0) + 'T07-00']: { t: 'wo', date: tag(0), at: '07:00', art: 'Running', min: 30 } };
[['a', 'Bankdrücken', 'Push'], ['b', 'Schrägbankdrücken mit Kurzhanteln', 'Push'], ['c', 'Seitheben', 'Push'], ['d', 'Rudern', 'Pull']].forEach(([k, name, day], i) => I['ex-' + k] = { t: 'ex', day, ord: 5 + i, name, kg: 50, start: 50, since: tag(-30), sets: '3', reps: '10', note: '' });
I['ex-a'].kg = 60; I['log-ex-a-' + tag(-5)] = { t: 'log', ex: 'ex-a', date: tag(-5), kg: 60 };
(async () => {
  const b = await chromium.launch({ args: ['--no-proxy-server'] }); let nr = 0;
  for (const [n, o] of [['mac', { viewport: { width: 1440, height: 900 } }], ['iphone', { ...devices['iPhone 14'] }]]) {
    const c = await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'de-DE', serviceWorkers: 'block', reducedMotion: 'reduce', ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => ok('Seitenfehler ' + e.message, false));
    const zu = async v => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(250); return p.innerText('#v'); }, ruhe = () => p.waitForTimeout(250), bild = async x => { await p.evaluate(() => document.querySelector('#toast').hidden = true); await p.screenshot({ path: path.join(tmp, `plan-${n}-${x}.png`) }); }, breit = () => p.evaluate(() => document.querySelector('#m').scrollWidth <= document.querySelector('#m').clientWidth);
    await p.goto(U); await p.click('#sw'); await p.fill('#em', `p${Date.now()}${nr++}@example.com`); await p.fill('#pw', 'ein-Test-Pässwort-1'); await p.click('#lo .p'); await p.waitForSelector('.home'); await p.waitForFunction(() => !/geladen …/.test(document.querySelector('.home').innerText));
    await zu('mehr'); const ein = async d => { await p.setInputFiles('#imp', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'dashboard-v1', items: d })) }); await p.waitForFunction(() => /eingelesen/.test(document.querySelector('#toast').innerText)); await ruhe(); }; await ein(I);
    // Ziele
    let t = await zu('heute'); ok(n + ' Ziele wie bisher', /0 von 4[\s\S]*1 von 1/.test(t) && /Ziel geschafft/.test(t), t);
    await p.click('.wat [data-form=ziele]'); await p.fill('#f-gym', '9'); await p.click('#fo .p'); ok(n + ' unsinniges Ziel abgelehnt', /1 bis 7/.test(await p.innerText('#er'))); await p.fill('#f-gym', '5'); await p.fill('#f-cardio', '2'); await p.fill('#f-l', '3,5'); await bild('ziele'); await p.click('#fo .p'); await ruhe(); t = await p.innerText('#v');
    ok(n + ' eigene Ziele', /0 von 5[\s\S]*1 von 2/.test(t) && /Ziel 3,5 Liter[\s\S]*Noch 1,5 Liter/.test(t), t); ok(n + ' Wasserstand passt zum Ziel', Math.abs(await p.evaluate(() => parseFloat(document.querySelector('.lv').style.top)) - (100 - 2 / 3.5 * 86)) < .1); await p.evaluate(() => document.querySelector('.wat').scrollIntoView({ block: 'center' })); await bild('heute');
    await p.click('.zw'); await p.fill('#f-cardio', '0'); await p.click('#fo .p'); await ruhe(); ok(n + ' Cardio-Ziel ausgeblendet', !/Cardio/.test(await p.innerText('.zw')) && await breit()); ok(n + ' Ziele unter Mehr', /Ziele: 5-mal Gym, 3,5 Liter Wasser/.test(await zu('mehr')));
    await ein({ ziele: { t: 'ziele', gym: 3, cardio: 1, l: 2 } }); ok(n + ' Ziele in der Sicherung', /Ziele: 3-mal Gym, 1-mal Cardio, 2 Liter/.test(await p.innerText('#v')));
    // Cardio und Krafttraining. Tag -1 ohne Uhr, Tag 0 mit einem Lauf der Uhr
    for (const d of [-1, 0]) {
      const setz = async s => { await zu('heute'); await zu('kalender'); if (tag(d).slice(0, 7) !== tag(0).slice(0, 7)) await p.click('[data-mon="-1"]'); const z = `[data-new="${tag(d)}"]`; await p.click(z); await p.click(`#d .pick ~ [data-set="${s}"], #d .pick [data-set="${s}"]`); await ruhe(); return (await p.getAttribute(z, 'aria-label')).split(': ')[1]; };
      const soll = d ? [['Cardio', 'Cardio']] : []; soll.push(['Push', 'Push und Cardio'], ['Pull', 'Pull und Cardio'], ['Cardio', 'Pull'], ['Push', 'Push'], ['Cardio', 'Push und Cardio'], ['Push', 'Cardio'], ['Beine', 'Beine und Cardio'], ['Rest', 'Rest'], ['Cardio', 'Cardio'], ['Push', 'Push und Cardio'], ['', 'nichts eingetragen'], ['Push', 'Push'], ['Cardio', 'Push und Cardio']);
      for (const [s, x] of soll) { const z = await setz(s); ok(`${n} Tag ${d}: ${s || 'entfernen'} ergibt ${x}`, z === x, z); }
      if (!d) { await p.click(`[data-new="${tag(0)}"]`); ok(n + ' beide markiert', await p.locator('.pick [aria-pressed=true]').count() === 2); await bild('tag'); await p.click('[data-close]'); }
    }
    t = await zu('heute'); ok(n + ' beides zählt fürs Wochenziel', /Cardio\s*[12] von 1/.test(t) && /Gym\s*[12] von 3/.test(t), t);
    // Plan: sortieren
    const namen = () => p.evaluate(() => [...document.querySelectorAll('.three .card')].map(c => [...c.querySelectorAll('.ex>b:first-child')].map(x => x.textContent[0]).join(''))); await zu('gym'); await p.click('[data-sort=Push]'); await ruhe(); ok(n + ' Sortieren ragt nicht heraus', await breit()); await bild('sortieren');
    await p.click('[data-ex=ex-c][data-hoch="-1"]'); await p.click('[data-ex=ex-c][data-hoch="-1"]'); ok(n + ' oben angekommen', await p.locator('[data-ex=ex-c][data-hoch="-1"]').isDisabled()); await p.click('[data-ex=ex-a][data-hoch="1"]'); await p.click('[data-sort=""]'); let r = await namen(); ok(n + ' neue Reihenfolge', r[0] === 'SSB' && await p.locator('.ex b').first().innerText() === 'Seitheben', r);
    await p.waitForTimeout(3600); r = await namen(); ok(n + ' Reihenfolge bleibt nach dem Abgleich', r[0] === 'SSB', r); await bild('gym');
    // anderer Trainingstag
    await p.click('[data-id=ex-c]'); await bild('uebung'); await p.selectOption('#f-day', 'Pull'); await p.click('#fo .p'); await ruhe(); r = await namen(); ok(n + ' Übung verschoben, steht hinten', r[0] === 'SB' && r[1] === 'RS', r);
    // Nachtragen
    const kg = async (k, w, d) => { await p.evaluate(k => document.querySelector(`[data-id="${k}"]`).click(), k); await p.fill('#f-kg', w); await p.fill('#f-date', tag(d)); await p.click('#fo .p'); await ruhe(); }, zeile = k => p.evaluate(k => document.querySelector(`[data-id="${k}"] .k`).textContent, k), verlauf = async k => { await p.evaluate(k => document.querySelector(`[data-id="${k}"]`).click(), k); const x = (await p.locator('.past .li b').allInnerTexts()).join('|'); await p.click('[data-close]'); return x; };
    await kg('ex-d', '55', -3); ok(n + ' nachgetragen wird zum aktuellen Gewicht', await zeile('ex-d') === '55 kg'); let v = await verlauf('ex-d'); ok(n + ' Verlauf stimmt', v === '50 → 55 kg|50 kg', v);
    await kg('ex-a', '55', -12); ok(n + ' älterer Nachtrag lässt das aktuelle Gewicht stehen', await zeile('ex-a') === '60 kg' && /aktuell bleiben 60 kg/.test(await p.innerText('#toast'))); v = await verlauf('ex-a'); ok(n + ' Verlauf in richtiger Reihenfolge', v === '55 → 60 kg|50 → 55 kg|50 kg', v);
    await kg('ex-b', '40', -40); ok(n + ' vor Beginn der Übung abgelehnt', /erst seit/.test(await p.innerText('#er'))); await p.click('[data-close]');
    await p.click('.three .sel [data-form=ex][data-new], .three [data-new=Push]'); await p.fill('#f-name', 'Dips'); await p.fill('#f-kg', '10'); await p.fill('#f-date', tag(-7)); await p.click('#fo .p'); await ruhe(); const id = await p.evaluate(() => [...document.querySelectorAll('.ex')].find(e => /Dips/.test(e.textContent)).dataset.id); await kg(id, '15', 0); v = await verlauf(id); ok(n + ' neue Übung mit früherem Beginn', v === '10 → 15 kg|10 kg', v);
    await c.close();
  }
  await b.close();
})().catch(e => { console.log('FAIL', (e.stack || e.message).slice(0, 900)); process.exit(1); });
