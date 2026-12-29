// Wochenrückblick: rechnet nur aus vorhandenen Einträgen (done, kg, ex, log), speichert selbst nichts.
export default function woche({ list, hist, at, weights, ic, esc, nf, top_, iso, add, day, diff, today, df }) {
  const monday = d => iso(add(day(d), -((day(d).getDay() + 6) % 7)));
  let start = null; // Montag der gewählten Woche, null = automatisch
  // Montags gibt es noch nichts zu sehen, deshalb dann die letzte Woche
  const auto = () => { const m = monday(today()); return m === today() ? iso(add(day(m), -7)) : m; };
  const signed = (n, x, unit) => (n > 0 ? '+' : n < 0 ? '−' : '±') + nf(Math.abs(n), x) + unit;
  function data(a) {
    const end = iso(add(day(a), 6)), pre = iso(add(day(a), -1)), prev = iso(add(day(a), -7));
    const done = (x, y) => list('done').filter(d => d.date >= x && d.date <= y).sort((p, q) => p.date < q.date ? -1 : 1);
    const W = weights(), now = W.filter(w => w[0] >= a && w[0] <= end).at(-1), before = W.filter(w => w[0] < a).at(-1);
    // Kraft: nur Übungen, die es vor dieser Woche schon gab, sonst zählt eine neue Übung als Steigerung
    const E = list('ex').filter(e => e.kg != null && e.start != null && e.since).map(e => ({ n: e.name, h: hist(e) })), old = E.filter(e => e.h[0][0] <= pre), sum = d => old.reduce((s, e) => s + at(e.h, d), 0);
    // Übungen, die erst in dieser Woche dazukamen, werden mit ihrem Startwert verglichen
    const moved = E.filter(e => e.h[0][0] <= end).map(e => ({ n: e.n, a: at(e.h, pre), z: at(e.h, end) })).filter(e => e.a !== e.z).sort((p, q) => q.z - q.a - (p.z - p.a));
    return { a, end, done: done(a, end), was: done(prev, pre).length, now, before, prev, moved, power: old.length ? sum(end) - sum(pre) : null, base: old.length ? sum(pre) : null };
  }
  function tiles(d) {
    const n = d.done.length, live = d.end >= today() && d.a <= today(), dn = n - d.was;
    const t = [String(n), n === 1 ? 'Training' : 'Trainings', !d.was && !n ? 'in der Vorwoche auch keins' : dn === 0 ? 'wie in der Vorwoche' : dn > 0 ? `${dn} mehr als in der Vorwoche` : live ? `Vorwoche: ${d.was}` : `${-dn} weniger als in der Vorwoche`];
    const g = d.now ? [nf(d.now[1], 1) + ' kg', 'Gewicht', d.before ? `${signed(Math.round((d.now[1] - d.before[1]) * 10) / 10, 1, ' kg')} ${d.before[0] >= d.prev ? 'zur Vorwoche' : 'seit ' + df(d.before[0], { day: 'numeric', month: 'long' })}` : 'erster Eintrag'] : ['–', 'Gewicht', 'nicht gewogen'];
    const k = d.power != null ? [d.base ? signed(Math.round(d.power / d.base * 1000) / 10, 1, ' %') : '–', 'Kraft', d.power ? signed(d.power, 2, ' kg') + ' zur Vorwoche' : 'wie in der Vorwoche'] : ['–', 'Kraft', 'Vergleich ab nächster Woche'];
    return `<div class="wt">${[t, g, k].map(([v, l, s]) => `<div><div class="s" style="font-weight:650">${l}</div><div class="wv">${v}</div><div class="s m">${s}</div></div>`).join('')}</div>`;
  }
  const span = d => `${df(d.a, { day: 'numeric', month: 'long' })} bis ${df(d.end, { day: 'numeric', month: 'long' })}`;
  function view() {
    const a = start || auto(), d = data(a), last = a >= monday(today());
    return top_('Wochenrückblick', span(d), `<div class="r" style="gap:8px"><button class="btn" data-week="${iso(add(day(a), -7))}" aria-label="Woche zurück" style="padding:0 13px">${ic('chevron-left')}</button><button class="btn" data-week="${iso(add(day(a), 7))}" aria-label="Woche vor" style="padding:0 13px;${last ? 'opacity:.35' : ''}" ${last ? 'disabled' : ''}>${ic('chevron-right')}</button></div>`)
      + `<div class="card solid" style="background:var(--green)">${tiles(d)}</div><div class="cols"><div class="card"><h2 class="hd">Trainings</h2>${d.done.length ? d.done.map(x => `<div class="li r sp"><b>${esc(x.day)}</b><span class="m s">${df(x.date, { weekday: 'long' })}</span></div>`).join('') : '<p class="m">In dieser Woche ist kein Training abgehakt.</p>'}</div>
<div class="card"><h2 class="hd">Gewichte geändert</h2>${d.moved.length ? d.moved.map(x => `<div class="li r sp"><b class="el">${esc(x.n)}</b><span class="nw s"><span class="m">${nf(x.a)} auf</span> <b>${nf(x.z)} kg</b></span></div>`).join('') : '<p class="m">Bei deinen Übungen ist alles gleich geblieben.</p>'}</div></div><p class="note">Der Rückblick füllt sich selbst: aus „Training fertig“, deinen Übungsgewichten und deinem Körpergewicht im Gym-Bereich.</p>`;
  }
  return {
    view, reset: () => { start = null; }, go: d => { start = d > monday(today()) ? null : d; },
    home() { const d = data(auto()); return `<button class="card solid wo" data-go="woche" style="background:var(--paper)"><div class="r sp hd"><div class="r" style="gap:9px">${ic('trending-up')}<h2>${d.end < today() ? 'Letzte Woche' : 'Deine Woche'}</h2></div>${ic('chevron-right')}</div>${tiles(d)}</button>`; }
  };
}
