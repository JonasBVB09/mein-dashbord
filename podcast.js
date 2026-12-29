// Podcast-Bereich: Folgen mit Aufnahmetermin, Themen, Aufgaben, Notizen und Dateien.
//
//   folge-<id>       {t:'folge', nr, name, date, time, done}
//   punkt-<id>       {t:'punkt', f:<folge-id>, art:'thema'|'aufgabe', name, done, ord}
//   notiz-<id>       {t:'notiz', f:<folge-id>, text}              <id> ist der hintere Teil der folge-id
//   datei-<id>       {t:'datei', f:<folge-id>, name, mime, size, teile, ord}
//   teil-<id>-<n>    {t:'teil', d}                                Dateiinhalt in Base64-Stücken
//
// Jeder Punkt ist ein eigener Eintrag, damit sich iPhone und Mac bei der Aufnahme nicht gegenseitig überschreiben.
export const TYPES = ['folge', 'notiz', 'punkt', 'datei', 'teil'];
const PART = 70000, MAX = 1.5e6, MAXTEXT = 60000; // die Regeln erlauben höchstens 100.000 Zeichen je Eintrag

export default function podcast({ get, list, save, toast, esc, ic, top_, p2, today, diff, short }) {
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const title = f => 'Folge ' + p2(f.nr), noteId = f => 'notiz-' + f.id.slice(6), folge = id => get(id)?.t === 'folge' ? { id, ...get(id) } : null;
  const points = (f, art) => list('punkt').filter(p => p.f === f.id && p.art === art).sort((a, b) => a.ord - b.ord);
  const files = f => list('datei').filter(d => d.f === f.id).sort((a, b) => a.ord - b.ord);
  const key = f => (f.date || '9999') + (f.time || '99') + String(f.nr).padStart(5, '0');
  const planned = () => list('folge').filter(f => !f.done).sort((a, b) => key(a) < key(b) ? -1 : 1), recorded = () => list('folge').filter(f => f.done).sort((a, b) => b.nr - a.nr);
  const when = f => { if (!f.date) return 'Noch kein Termin'; const n = diff(today(), f.date); return (n === 0 ? 'Heute' : n === 1 ? 'Morgen' : n === -1 ? 'Gestern' : short(f.date)) + (f.time ? `, ${f.time} Uhr` : ''); };
  const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const facts = f => { const t = points(f, 'thema').length, a = points(f, 'aufgabe').filter(p => !p.done).length; return [t ? count(t, 'Thema', 'Themen') : 'Noch keine Themen', a && count(a, 'Aufgabe offen', 'Aufgaben offen')].filter(Boolean).join(', '); };
  const mb = n => n < 1e6 ? Math.max(1, Math.round(n / 1000)) + ' KB' : (n / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';

  // Ansichten
  const card = (f, solid) => `<button class="card ${solid ? 'solid' : ''}" data-go="podcast/${esc(f.id)}" style="${solid ? 'background:var(--teal)' : ''}"><div class="r sp"><span class="big" style="font-size:44px;${solid ? '' : 'color:var(--teal)'}">${p2(f.nr)}</span>${f.done ? `<span class="m s r" style="gap:6px">${ic('check')}Aufgenommen</span>` : ''}</div><div class="pt">${esc(f.name) || title(f)}</div><div class="m">${when(f)}</div><div class="m">${facts(f)}</div></button>`;
  const plus = (what, label) => `<button class="ib" data-pod="${what}" aria-label="${label}">${ic('plus')}</button>`;
  function rows(f, art) {
    const L = points(f, art);
    return L.length ? L.map(p => `<div class="li r ${p.done ? 'on' : ''}" style="padding:4px 0"><button class="r" data-pod="tick" data-id="${esc(p.id)}" aria-pressed="${!!p.done}" aria-label="${esc(p.name)} abhaken" style="min-height:44px"><span class="bx">${p.done ? ic('check') : ''}</span></button><button class="g pw" data-pod="point" data-id="${esc(p.id)}"><b>${esc(p.name)}</b></button></div>`).join('')
      : `<p class="m" style="padding:6px 0 8px">${art === 'thema' ? 'Worüber wollt ihr sprechen? Du kannst auch eine ganze Liste einfügen.' : 'Was ist noch zu tun, zum Beispiel schneiden oder hochladen?'}</p>`;
  }
  function detail(f) {
    const note = get(noteId(f))?.text || '', D = files(f);
    return top_(title(f), [esc(f.name), when(f)].filter(Boolean).join('<br>'), `<div class="r" style="gap:8px"><button class="btn" data-go="podcast" aria-label="Alle Folgen" style="padding:0 13px">${ic('chevron-left')}</button><button class="btn" data-pod="edit" data-id="${esc(f.id)}">Ändern</button></div>`)
      + `<div class="pod"><div class="card solid" style="background:var(--teal)"><div class="r sp hd"><h2>Themen</h2>${plus('thema', 'Themen hinzufügen')}</div>${rows(f, 'thema')}</div>
<div class="card"><div class="r sp hd"><h2>Notizen</h2><button class="btn" data-pod="note" style="min-height:40px">${note ? 'Bearbeiten' : 'Schreiben'}</button></div>${note ? `<div class="pn">${esc(note)}</div>` : '<p class="m">Schreib hier mit oder füge deine Notizen ein. Alles wird beim Tippen gespeichert.</p>'}</div>
<div class="card"><div class="r sp hd"><h2>Aufgaben</h2>${plus('aufgabe', 'Aufgaben hinzufügen')}</div>${rows(f, 'aufgabe')}</div>
<div class="card"><div class="r sp hd"><h2>Dateien</h2><button class="btn" data-pod="upload" style="min-height:40px">Hochladen</button></div>${D.length ? D.map(d => `<div class="li r" style="padding:4px 0"><button class="g" data-pod="file" data-id="${esc(d.id)}" style="min-height:44px"><b class="el" style="display:block">${esc(d.name)}</b><span class="m s">${mb(d.size)}</span></button><button class="ib m" data-pod="rmfile" data-id="${esc(d.id)}" aria-label="${esc(d.name)} löschen" style="margin:0 -10px 0 0">${ic('x')}</button></div>`).join('') : '<p class="m">Fotos und PDFs bleiben hier als Datei. Textdateien kommen direkt in deine Notizen.</p>'}</div></div>
<button class="btn ${f.done ? '' : 'p'}" data-pod="done" style="--b:var(--teal);min-height:54px">${f.done ? 'Doch noch nicht aufgenommen' : ic('check') + 'Folge ist aufgenommen'}</button>`;
  }
  let open = null; // geöffnete Folge
  function view(sub) {
    const f = sub && folge(sub); open = f?.id || null; if (f) return detail(f);
    const P = planned(), R = recorded(), all = P.length + R.length;
    return top_('Podcast', all ? `${count(P.length, 'Folge', 'Folgen')} geplant, ${R.length} aufgenommen` : 'Deine Folgen', `<button class="btn p" data-pod="new" style="--b:var(--teal)">${ic('plus')}Folge</button>`)
      + (P.length ? `<div class="cols">${P.map((x, i) => card(x, !i)).join('')}</div>` : '') + (R.length ? `<h2 style="margin-top:8px">Aufgenommen</h2><div class="cols">${R.map(x => card(x)).join('')}</div>` : '')
      + (all ? '' : `<div class="card"><p class="m">Noch keine Folge angelegt. Tippe oben auf „Folge“, dann kannst du Termin, Themen und Notizen eintragen.</p></div>`);
  }
  function home() {
    const P = planned().slice(0, 2); if (!P.length) return '';
    return `<div class="card solid podh ${P[0].date === today() ? 'now1' : ''}" style="background:var(--teal)"><div class="r sp hd"><div class="r" style="gap:9px">${ic('mic')}<h2>Podcast</h2></div><button class="ib" data-go="podcast" aria-label="Podcast öffnen">${ic('chevron-right')}</button></div><div class="ph">${P.map(f => `<button data-go="podcast/${esc(f.id)}"><div class="el pt" style="margin:0">${title(f)}${f.name ? ': ' + esc(f.name) : ''}</div><div style="font-weight:650">${when(f)}</div><div class="m s">${facts(f)}</div></button>`).join('')}</div></div>`;
  }

  // Eingabefenster, getrennt von dem in app.js
  const box = document.createElement('dialog'); document.body.append(box);
  const $ = s => box.querySelector(s); let submit = null, onClose = null;
  function ask(head, body, ok, { wide, rm, label = 'Speichern' } = {}) {
    box.className = wide ? 'wide' : '';
    box.innerHTML = `<form novalidate><div class="r sp"><h2>${head}</h2><button type="button" class="ib" data-x aria-label="Schließen" style="margin:0 -10px 0 0">${ic('x')}</button></div>${body}<p id="per" role="alert" style="color:var(--coral);font-weight:650;margin-top:12px;min-height:22px"></p><div class="r" style="margin-top:6px">${rm ? '<button type="button" class="btn" data-prm>Löschen</button>' : ''}<button class="btn p g" style="min-height:54px;font-size:17px;--b:var(--teal)">${label}</button></div></form>`;
    submit = ok; box.showModal(); if (rm) $('[data-prm]').onclick = () => { box.close(); rm(); };
  }
  const err = t => { $('#per').textContent = t; }, val = i => $('#' + i).value.trim();
  box.addEventListener('submit', e => { e.preventDefault(); submit?.(); });
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-x]')) box.close(); });
  box.addEventListener('close', () => { onClose?.(); onClose = submit = null; box.innerHTML = ''; });

  function editFolge(id) {
    const f = id && folge(id), all = list('folge').sort((a, b) => b.nr - a.nr), last = all[0];
    // Oft werden mehrere Folgen am selben Tag aufgenommen, deshalb den letzten Termin vorschlagen
    const v = f || { nr: (last?.nr || 0) + 1, name: '', date: last?.date >= today() ? last.date : '', time: last?.time || '' };
    ask(f ? title(f) + ' ändern' : 'Neue Folge', `<div class="two"><label>Nummer<input id="p-nr" inputmode="numeric" autocomplete="off" value="${p2(v.nr)}"></label><label>Uhrzeit<input id="p-time" type="time" value="${esc(v.time)}"></label></div><label>Aufnahme am<input id="p-date" type="date" value="${esc(v.date)}"></label><label>Titel<input id="p-name" autocomplete="off" placeholder="kann auch später kommen" value="${esc(v.name)}"></label>`, () => {
      const nr = +val('p-nr'); if (!Number.isInteger(nr) || nr < 0 || nr > 9999) return err('Bitte gib die Nummer der Folge ein.');
      if (all.some(x => x.nr === nr && x.id !== f?.id)) return err(`Folge ${p2(nr)} gibt es schon.`);
      const to = f?.id || 'folge-' + uid(), n = { ...(f ? get(f.id) : { t: 'folge', done: false }), nr, name: val('p-name'), date: val('p-date'), time: val('p-time') };
      box.close(); save(to, n); toast(`Folge ${p2(nr)} gespeichert`); if (!f) location.hash = 'podcast/' + to;
    }, { rm: f && (() => removeAll([f.id, noteId(f), ...list('punkt').filter(p => p.f === f.id).map(p => p.id), ...files(f).flatMap(fileIds)], title(f) + ' gelöscht', () => { location.hash = 'podcast'; })) });
  }
  const fileIds = d => [d.id, ...Array.from({ length: d.teile }, (_, i) => `teil-${d.id.slice(6)}-${i}`)];
  function removeAll(ids, text, then) {
    const old = ids.filter(get).map(i => [i, get(i)]); then?.(); old.forEach(([i]) => save(i, null));
    toast(text, () => old.reverse().forEach(([i, v]) => save(i, v)));
  }
  function addPoints(art) {
    const f = open;
    ask(art === 'thema' ? 'Themen hinzufügen' : 'Aufgaben hinzufügen', `<label>Eine Zeile je ${art === 'thema' ? 'Thema' : 'Aufgabe'}<textarea id="p-text" rows="6"></textarea></label>`, () => {
      // Aufzählungszeichen aus eingefügten Listen entfernen
      const L = val('p-text').split('\n').map(s => s.replace(/^\s*(?:[-*•◦–]\s+|\d{1,2}[.)]\s+|\[[ x]?\]\s*)+/i, '').trim()).filter(Boolean);
      if (!L.length) return err('Bitte schreib etwas in das Feld.'); if (L.length > 60) return err('Das sind sehr viele Zeilen. Füge langen Text lieber bei den Notizen ein.');
      box.close(); const t = Date.now(); L.forEach((name, i) => save('punkt-' + uid() + i, { t: 'punkt', f, art, name, done: false, ord: t + i }));
    }); $('#p-text').focus();
  }
  function editPoint(id) {
    const p = get(id); if (!p) return;
    ask(p.art === 'thema' ? 'Thema ändern' : 'Aufgabe ändern', `<label>Text<textarea id="p-text" rows="3">${esc(p.name)}</textarea></label>`, () => {
      const name = val('p-text').replace(/\s*\n\s*/g, ' '); if (!name) return err('Bitte schreib etwas in das Feld.');
      box.close(); if (get(id)) save(id, { ...get(id), name });
    }, { rm: () => removeAll([id], 'Gelöscht') });
  }
  const tooLong = t => new TextEncoder().encode(t).length > MAXTEXT;
  function editNote() {
    const f = folge(open), id = noteId(f); let last = get(id)?.text || '', timer;
    ask('Notizen zu ' + title(f), `<textarea id="p-text" class="long" aria-label="Notizen">${esc(last)}</textarea>`, () => { if (store()) box.close(); }, { wide: 1, label: 'Fertig' });
    const el = $('#p-text');
    const store = () => {
      clearTimeout(timer); const text = el.value; if (text === last) return true;
      if (tooLong(text)) { err('Der Text ist zu lang und wird so nicht gespeichert. Kürze ihn oder lade ihn als PDF hoch.'); return false; }
      err(''); last = text; save(id, text.trim() ? { t: 'notiz', f: f.id, text } : null); return true;
    };
    el.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(store, 1200); });
    const hide = () => document.hidden && store(); document.addEventListener('visibilitychange', hide);
    onClose = () => { document.removeEventListener('visibilitychange', hide); if (!store()) toast('Der letzte Stand war zu lang und ist nicht gespeichert'); };
    el.focus(); el.setSelectionRange(el.value.length, el.value.length);
  }

  // Dateien. Das Auswahlfeld liegt außerhalb der Ansicht, weil die sich beim Abgleich neu aufbaut.
  const pick = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true, accept: 'image/*,.pdf,.txt,.md,.markdown,.docx,.pages,.rtf' });
  document.body.append(pick); let target = null;
  pick.addEventListener('change', async () => { const L = [...pick.files], f = target; pick.value = ''; for (const x of L) await upload(f, x).catch(() => toast(`${x.name} ließ sich nicht lesen`)); });
  const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });
  async function shrink(file) { // Fotos so verkleinern, dass Handschrift lesbar bleibt
    const img = await createImageBitmap(file), c = document.createElement('canvas');
    for (const [edge, q] of [[2000, .8], [1800, .65], [1400, .6]]) {
      const k = Math.min(1, edge / Math.max(img.width, img.height)); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q)); if (b && b.size < 9e5) return b;
    }
    throw 0;
  }
  async function upload(fid, file) {
    const f = folge(fid); if (!f) return; let blob = file, name = file.name;
    if (/\.(txt|md|markdown)$/i.test(name) || file.type.startsWith('text/')) {
      if (file.size > MAXTEXT) return toast(name + ' ist zu lang für die Notizen');
      const text = (await file.text()).trim(), old = get(noteId(f))?.text || '', neu = old ? old + '\n\n' + text : text;
      if (!text) return toast(name + ' ist leer'); if (tooLong(neu)) return toast('Zusammen mit deinen Notizen ist das zu lang');
      save(noteId(f), { t: 'notiz', f: fid, text: neu }); return toast('Text steht jetzt in deinen Notizen');
    }
    if (file.type.startsWith('image/')) { blob = await shrink(file); name = name.replace(/\.\w+$/, '') + '.jpg'; }
    if (blob.size > MAX) return toast(`${name} ist zu groß, möglich sind ${mb(MAX)}`);
    const d = await base64(blob), id = uid(), teile = Math.ceil(d.length / PART); if (!teile) return toast(name + ' ist leer');
    for (let i = 0; i < teile; i++) save(`teil-${id}-${i}`, { t: 'teil', d: d.slice(i * PART, (i + 1) * PART) });
    save('datei-' + id, { t: 'datei', f: fid, name, mime: blob.type, size: blob.size, teile, ord: Date.now() }); toast(name + ' hochgeladen');
  }
  async function showFile(id) {
    const d = { id, ...get(id) }, T = fileIds(d).slice(1).map(i => get(i)?.d); if (T.some(x => x == null)) return toast('Die Datei wird noch geladen, versuch es gleich noch einmal');
    const data = T.join('');
    if (d.mime === 'image/jpeg') { ask(esc(d.name), `<img src="data:image/jpeg;base64,${esc(data)}" alt="${esc(d.name)}" style="width:100%;border-radius:14px;margin-top:14px;display:block">`, () => box.close(), { wide: 1, label: 'Schließen' }); return; }
    const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], d.name, { type: d.mime === 'application/pdf' ? d.mime : 'application/octet-stream' });
    // Auf iPhone und iPad übergibt das Teilen-Menü die Datei an eine App, sonst als Download
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    const u = URL.createObjectURL(file), a = Object.assign(document.createElement('a'), { href: u, download: d.name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }

  function click({ pod, id }) {
    if (pod === 'new') editFolge(); else if (pod === 'edit') editFolge(id);
    else if (pod === 'thema' || pod === 'aufgabe') addPoints(pod); else if (pod === 'point') editPoint(id);
    else if (pod === 'tick') { const p = get(id); if (p) save(id, { ...p, done: !p.done }); }
    else if (pod === 'note') editNote(); else if (pod === 'upload') { target = open; pick.click(); }
    else if (pod === 'file') showFile(id); else if (pod === 'rmfile') removeAll(fileIds({ id, ...get(id) }), 'Datei gelöscht');
    else if (pod === 'done') { const p = get(open), i = open; save(i, { ...p, done: !p.done }); toast(p.done ? 'Wieder als geplant markiert' : 'Folge ist aufgenommen', () => save(i, p)); }
  }
  return { view, home, click, summary: () => { const n = planned().length; return n ? count(n, 'Folge', 'Folgen') + ' geplant' : 'Folgen, Themen und Notizen'; } };
}
