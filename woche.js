// Wochenrückblick: rechnet nur aus vorhandenen Einträgen (done, kg, ex, log und aus Apple Health steps, wo), speichert selbst nichts.
export default function woche({ list, hist, at, weights, ic, esc, nf, top_, iso, add, day, diff, today, df, art = x => x, klasse }) {
  const monday = d => iso(add(day(d), -((day(d).getDay() + 6) % 7)));
  let start = null; // Montag der gewählten Woche, null = automatisch
  // Montags gibt es noch nichts zu sehen, deshalb dann die letzte Woche
  const auto = () => { const m = monday(today()); return m === today() ? iso(add(day(m), -7)) : m; };
  const signed = (n, x, unit) => (n > 0 ? '+' : n < 0 ? '−' : '±') + nf(Math.abs(n), x) + unit;
  function data(a) {
    const end = iso(add(day(a), 6)), pre = iso(add(day(a), -1)), prev = iso(add(day(a), -7));
    const within = (t, x, y) => list(t).filter(d => d.date >= x && d.date <= y);
    // Eingetragene Trainings und Trainings der Uhr. Dasselbe Training steht oft in beiden: Krafttraining zählt je Tag einmal, ein eingetragenes Cardio ersetzt eins der Uhr.
    // Was klasse() als '' einstuft (Spaziergang, Aufwärmen, abgelehnt), zählt nicht.
    const done = (x, y) => {
      const D = within('done', x, y).filter(d => d.date <= today() && d.day !== 'Rest').flatMap(d => d.cardio ? [d, { ...d, day: 'Cardio' }] : [d]), kraft = new Set(D.filter(d => d.day !== 'Cardio').map(d => d.date)), cardio = new Set(D.filter(d => d.day === 'Cardio').map(d => d.date));
      const extra = within('wo', x, y).sort((p, q) => p.at < q.at ? -1 : 1).filter(w => { const k = klasse(w); return k === 'kraft' ? !kraft.has(w.date) && kraft.add(w.date) : k && !cardio.delete(w.date); });
      return [...D, ...extra.map(w => ({ date: w.date, day: art(w.art) }))].sort((p, q) => p.date < q.date ? -1 : p.date > q.date ? 1 : 0);
    };
    // Schritte je Tag im Schnitt, ohne den noch laufenden Tag
    const walk = (x, y) => { const L = within('steps', x, y).filter(s => s.date < today()); return L.length ? L.reduce((s, e) => s + e.n, 0) / L.length : null; };
    const W = weights(), now = W.filter(w => w[0] >= a && w[0] <= end).at(-1), before = W.filter(w => w[0] < a).at(-1);
    // Kraft: durchschnittliche Steigerung je Übung wie in der Formkurve, nur für Übungen, die es vor dieser Woche schon gab
    const E = list('ex').filter(e => e.kg != null && e.start != null && e.since).map(e => ({ n: e.name, h: hist(e), weg: e.weg })), old = E.filter(e => e.h[0][0] <= pre && !(e.weg <= pre) && at(e.h, pre) > 0);
    // Übungen, die erst in dieser Woche dazukamen, werden mit ihrem Startwert verglichen
    const moved = E.filter(e => e.h[0][0] <= end).map(e => ({ n: e.n, a: at(e.h, pre), z: at(e.h, end) })).filter(e => e.a !== e.z).sort((p, q) => q.z - q.a - (p.z - p.a));
    return { a, end, done: done(a, end), was: done(prev, pre).length, now, before, prev, moved, steps: walk(a, end), stepsWas: walk(prev, pre), power: old.length ? old.reduce((s, e) => s + (at(e.h, end) || at(e.h, pre)) / at(e.h, pre) - 1, 0) / old.length * 100 : null };
  }
  function tiles(d) {
    const n = d.done.length, live = d.end >= today() && d.a <= today(), dn = n - d.was;
    const t = [String(n), n === 1 ? 'Training' : 'Trainings', !d.was && !n ? 'in der Vorwoche auch keins' : dn === 0 ? 'wie in der Vorwoche' : dn > 0 ? `${dn} mehr als in der Vorwoche` : live ? `Vorwoche: ${d.was}` : `${-dn} weniger als in der Vorwoche`];
    const g = d.now ? [nf(d.now[1], 1) + ' kg', 'Gewicht', d.before ? `${signed(Math.round((d.now[1] - d.before[1]) * 10) / 10, 1, ' kg')} ${d.before[0] >= d.prev ? 'zur Vorwoche' : 'seit ' + df(d.before[0], { day: 'numeric', month: 'long' })}` : 'erster Eintrag'] : ['–', 'Gewicht', 'nicht gewogen'];
    const k = d.power != null ? [signed(Math.round(d.power * 10) / 10, 1, ' %'), 'Kraft', d.power ? 'im Schnitt je Übung' : 'wie in der Vorwoche'] : ['–', 'Kraft', 'Vergleich ab nächster Woche'];
    const s = d.steps == null && d.stepsWas == null ? null : [d.steps == null ? '–' : nf(d.steps, 0), 'Schritte am Tag', d.steps == null ? 'noch kein ganzer Tag' : d.stepsWas == null ? 'im Schnitt' : signed(Math.round(d.steps - d.stepsWas), 0, ' zur Vorwoche')];
    return `<div class="wt ${s ? 'four' : ''}">${[t, g, k, s].filter(Boolean).map(([v, l, s]) => `<div><div class="s" style="font-weight:650">${l}</div><div class="wv">${v}</div><div class="s m">${s}</div></div>`).join('')}</div>`;
  }
  const span = d => `${df(d.a, { day: 'numeric', month: 'long' })} bis ${df(d.end, { day: 'numeric', month: 'long' })}`;
  function view() {
    const a = start || auto(), d = data(a), last = a >= monday(today());
    return top_('Wochenrückblick', span(d), `<div class="r" style="gap:8px"><button class="btn" data-week="${iso(add(day(a), -7))}" aria-label="Woche zurück" style="padding:0 13px">${ic('chevron-left')}</button><button class="btn" data-week="${iso(add(day(a), 7))}" aria-label="Woche vor" style="padding:0 13px;${last ? 'opacity:.35' : ''}" ${last ? 'disabled' : ''}>${ic('chevron-right')}</button></div>`)
      + `<div class="card solid" style="background:var(--green)">${tiles(d)}</div><div class="cols"><div class="card"><h2 class="hd">Trainings</h2>${d.done.length ? d.done.map(x => `<div class="li r sp"><b>${esc(x.day)}</b><span class="m s">${df(x.date, { weekday: 'long' })}</span></div>`).join('') : '<p class="m">In dieser Woche ist kein Training eingetragen.</p>'}</div>
<div class="card"><h2 class="hd">Gewichte geändert</h2>${d.moved.length ? d.moved.map(x => `<div class="li r sp"><b class="el">${esc(x.n)}</b><span class="nw s"><span class="m">${nf(x.a)} auf</span> <b>${nf(x.z)} kg</b></span></div>`).join('') : '<p class="m">Bei deinen Übungen ist alles gleich geblieben.</p>'}</div></div><p class="note">Der Rückblick füllt sich selbst: aus deinem Trainingskalender, deinen Übungsgewichten und deinem Körpergewicht.</p>`;
  }
  return {
    // Trainings je Woche für die letzten n Wochen, älteste zuerst
    counts: n => [...Array(n)].map((_, i) => { const a = iso(add(day(monday(today())), -7 * (n - 1 - i))); return { a, n: data(a).done.length }; }),
    view, reset: () => { start = null; }, go: d => { start = d > monday(today()) ? null : d; },
    home() { const d = data(auto()); return `<button class="card solid wo" data-go="woche" style="background:var(--paper)"><div class="r sp hd"><div class="r" style="gap:9px">${ic('chart-column')}<h2>${d.end < today() ? 'Rückblick letzte Woche' : 'Wochenrückblick'}</h2></div>${ic('chevron-right')}</div>${tiles(d)}</button>`; }
  };
}
