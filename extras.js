// Wetter. Der Ort steht verschlüsselt im Eintrag `ort` {t, name, lat, lon}.
// Wetter von Open-Meteo. Gesendet werden nur die auf etwa einen Kilometer gerundeten Koordinaten.
const CODE = c => c <= 1 ? ['sun', c ? 'Meist sonnig' : 'Klar'] : c === 2 ? ['cloud-sun', 'Leicht bewölkt'] : c === 3 ? ['cloud', 'Bedeckt'] : c <= 48 ? ['cloud', 'Nebel'] : c <= 57 ? ['cloud-rain', 'Nieselregen'] : c <= 67 ? ['cloud-rain', 'Regen'] : c <= 77 ? ['cloud-snow', 'Schnee'] : c <= 82 ? ['cloud-rain', 'Schauer'] : c <= 86 ? ['cloud-snow', 'Schneeschauer'] : ['cloud-lightning', 'Gewitter'];
const json = async u => { const r = await fetch(u, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw 0; return r.json(); };
export async function places(q) {
  const j = await json('https://geocoding-api.open-meteo.com/v1/search?count=5&language=de&name=' + encodeURIComponent(q));
  return (j.results || []).map(x => ({ name: x.name, more: [x.admin1, x.country].filter(Boolean).join(', '), lat: Math.round(x.latitude * 100) / 100, lon: Math.round(x.longitude * 100) / 100 }));
}
let W = null, tried = 0, key = '', failed = false;
export const retry = () => { tried = 0; failed = false; };
// Liefert {data, failed}: den letzten Stand und ob der letzte Abruf gescheitert ist. Lädt im Hintergrund nach.
export function weather(ort, changed) {
  const k = ort.lat + ',' + ort.lon; if (k !== key) { key = k; W = null; retry(); }
  if (Date.now() - tried > (W && !failed ? 18e5 : 12e4)) {
    tried = Date.now();
    json(`https://api.open-meteo.com/v1/forecast?latitude=${+ort.lat}&longitude=${+ort.lon}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=4`)
      .then(j => {
        if (k !== key) return; const [icon, text] = CODE(j.current.weather_code), r = Math.round, D = j.daily;
        const T = D.time.map((date, i) => ({ date, icon: CODE(D.weather_code[i])[0], hi: r(D.temperature_2m_max[i]), lo: r(D.temperature_2m_min[i]), rain: r(D.precipitation_probability_max[i] ?? 0) }));
        W = { at: Date.now(), icon, text, now: r(j.current.temperature_2m), hi: T[0].hi, lo: T[0].lo, rain: T[0].rain, next: T.slice(1) }; failed = false; changed();
      }).catch(() => { if (k === key) { failed = true; changed(); } });
  }
  return { data: W && Date.now() - W.at < 108e5 ? W : null, failed }; // nach drei Stunden ohne Netz lieber nichts zeigen
}
