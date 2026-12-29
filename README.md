# Dashboard

Persönliches Dashboard als Web-App für Mac, iPhone und iPad. Statische Seite ohne Build-Schritt, gehostet über GitHub Pages.

- `app.js` Oberfläche, `style.css` Aussehen, `sync.js` Verschlüsselung und Abgleich über Firebase
- `podcast.js` Podcast-Bereich mit Folgen, Themen, Notizen und Dateien
- `woche.js` Wochenrückblick, `extras.js` Gehaltstag und Wetter (Open-Meteo)
- `aktien.js` Beobachtungsliste mit Kursen von Alpha Vantage und Twelve Data, die Schlüssel trägt der Nutzer in der App ein
- `config.js` Projektkennung von Firebase (kein Geheimnis)
- `firestore.rules` Zugriffsregeln, müssen in Firebase eingetragen sein
- `vendor/` Firebase JS SDK 13.5.1 (Apache-2.0), `fonts/` Figtree (OFL)

Persönliche Daten gehören nie in dieses Repository. Sicherungsdateien (`dashboard-sicherung-*.json`) sind unverschlüsselt und über `.gitignore` ausgeschlossen.

## Mac-Helfer

`mac/` enthält ein kleines Programm für die Menüleiste. Es liest Apple Kalender und Apple Mail (nur lesend), verschlüsselt Termine, Absender, Betreff und Paketstatus auf dem Mac und lädt sie in den eigenen Bereich hoch. Mailtexte und Passwörter werden nicht übertragen. Bauen: `mac/bauen.sh` auf einem Mac, oder automatisch über GitHub Actions. Tests: `node --test mac/test/mail.test.cjs` und `mac/test/pruefen.sh`.

## Fitness aus Apple Health

Eine Web-App darf Apple Health nicht direkt lesen. Ein Kurzbefehl auf dem iPhone schreibt deshalb Schritte und Trainings in eine Textdatei in iCloud Drive, der Mac-Helfer verschlüsselt sie und lädt sie hoch. `health/health.js` liest die Datei (Aufbau siehe Kopf der Datei und `health/beispiel.txt`), auch beim Einlesen von Hand in der App. Tests: `node health/test.cjs` und `TEST="$PWD/health/anzeige.cjs" mac/test/pruefen.sh`.
