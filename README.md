# Dashboard

Persönliches Dashboard als Web-App für Mac, iPhone und iPad. Statische Seite ohne Build-Schritt, gehostet über GitHub Pages.

- `app.js` Oberfläche, `style.css` Aussehen, `sync.js` Verschlüsselung und Abgleich über Firebase
- `podcast.js` Podcast-Bereich mit Folgen, Themen, Notizen und Dateien
- `woche.js` Wochenrückblick, `extras.js` Gehaltstag und Wetter (Open-Meteo)
- `config.js` Projektkennung von Firebase (kein Geheimnis)
- `firestore.rules` Zugriffsregeln, müssen in Firebase eingetragen sein
- `vendor/` Firebase JS SDK 13.5.1 (Apache-2.0), `fonts/` Figtree (OFL)

Persönliche Daten gehören nie in dieses Repository. Sicherungsdateien (`dashboard-sicherung-*.json`) sind unverschlüsselt und über `.gitignore` ausgeschlossen.
