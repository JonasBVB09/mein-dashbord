// Gehaltstag und Wetter. Tag und Ort stehen verschlüsselt in den Einträgen `gehalt` {t, tag} und `ort` {t, name, lat, lon}.
const p2 = n => String(n).padStart(2, '0');
// Fällt der Tag auf ein Wochenende, kommt das Geld am Freitag davor. Kurze Monate zählen bis zum letzten Tag.
export function payday(y, m, tag) {
  const d = new Date(y, m, Math.min(tag, new Date(y, m + 1, 0).getDate())), w = d.getDay(), back = w === 6 ? 1 : w === 0 ? 2 : 0;
  d.setDate(d.getDate() - back); return { date: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, back };
}
export function paydays(tag, from, n) {
  const [y, m] = from.split('-').map(Number), out = [];
  for (let i = -1; out.length < n; i++) { const x = payday(y, m + i, tag); if (x.date >= from) out.push(x); }
  return out;
}

// Wetter von Open-Meteo. Gesendet werden nur die auf etwa einen Kilometer gerundeten Koordinaten.
const CODE = c => c <= 1 ? ['sun', c ? 'Meist sonnig' : 'Klar'] : c === 2 ? ['cloud-sun', 'Leicht bewölkt'] : c === 3 ? ['cloud', 'Bedeckt'] : c <= 48 ? ['cloud', 'Nebel'] : c <= 57 ? ['cloud-rain', 'Nieselregen'] : c <= 67 ? ['cloud-rain', 'Regen'] : c <= 77 ? ['cloud-snow', 'Schnee'] : c <= 82 ? ['cloud-rain', 'Schauer'] : c <= 86 ? ['cloud-snow', 'Schneeschauer'] : ['cloud-lightning', 'Gewitter'];
const json = async u => { const r = await fetch(u, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw 0; return r.json(); };
export async function places(q) {
  const j = await json('https://geocoding-api.open-meteo.com/v1/search?count=5&language=de&name=' + encodeURIComponent(q));
  return (j.results || []).map(x => ({ name: x.name, more: [x.admin1, x.country].filter(Boolean).join(', '), lat: Math.round(x.latitude * 100) / 100, lon: Math.round(x.longitude * 100) / 100 }));
}
let W = null, tried = 0, key = '';
export function weather(ort, changed) { // liefert den letzten Stand und lädt im Hintergrund nach
  if (!ort) return null; const k = ort.lat + ',' + ort.lon; if (k !== key) { key = k; W = null; tried = 0; }
  if (Date.now() - tried > (W ? 18e5 : 3e5)) {
    tried = Date.now();
    json(`https://api.open-meteo.com/v1/forecast?latitude=${+ort.lat}&longitude=${+ort.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`)
      .then(j => { if (k !== key) return; const [icon, text] = CODE(j.current.weather_code), r = Math.round; W = { at: Date.now(), icon, text, now: r(j.current.temperature_2m), hi: r(j.daily.temperature_2m_max[0]), lo: r(j.daily.temperature_2m_min[0]), rain: r(j.daily.precipitation_probability_max[0] ?? 0) }; changed(); }).catch(() => {});
  }
  return W && Date.now() - W.at < 108e5 ? W : null; // nach drei Stunden ohne Netz lieber nichts zeigen
}
