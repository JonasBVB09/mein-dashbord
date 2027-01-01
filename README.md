# Gym-Dashboard

Trainingsplan, Trainingskalender, Verlauf, Wasser sowie Schritte und Trainings aus Apple Health, dazu das Wetter. Web-App für Mac, iPhone und iPad. Statische Seite ohne Build-Schritt, gehostet über GitHub Pages.

- `app.js` Oberfläche, `style.css` Aussehen, `sync.js` Verschlüsselung und Abgleich über Firebase
- `motion.js`, `motion.css` Animationen und die Bilanz nach einem Training, ohne Bibliothek
- `woche.js` Wochenrückblick und Trainings je Woche, `extras.js` Wetter (Open-Meteo)
- `config.js` Projektkennung von Firebase (kein Geheimnis)
- `firestore.rules` Zugriffsregeln, müssen in Firebase eingetragen sein
- `vendor/` Firebase JS SDK 13.5.1 (Apache-2.0), `fonts/` Figtree (OFL)

Persönliche Daten gehören nie in dieses Repository. Sicherungsdateien (`dashboard-sicherung-*.json`) sind unverschlüsselt und über `.gitignore` ausgeschlossen.

## Mac-Helfer

`mac/` enthält ein kleines Programm für die Menüleiste. Es liest nur die Health-Datei aus iCloud Drive, verschlüsselt Schritte und Trainings auf dem Mac und lädt sie in den eigenen Bereich hoch. Auf Kalender und Mail greift es seit Version 2 nicht mehr zu, und die Web-App löscht alte Einträge davon (`mac-…`, `gelesen`, `mailfilter`) aus dem Speicher, ebenso alle Einträge aus Events, To-dos, Gehalt, Podcast und Aktien (`ALT` in `app.js`). Bauen: `mac/bauen.sh` auf einem Mac, oder automatisch über GitHub Actions. Test: `mac/test/pruefen.sh`.

## Fitness aus Apple Health

Eine Web-App darf Apple Health nicht direkt lesen. Ein Kurzbefehl auf dem iPhone schreibt deshalb Schritte und Trainings in eine Textdatei in iCloud Drive, der Mac-Helfer verschlüsselt sie und lädt sie hoch. `health/health.js` liest die Datei (Aufbau siehe Kopf der Datei und `health/beispiel.txt`), auch beim Einlesen von Hand in der App. Tests: `node health/test.cjs` und `TEST="$PWD/health/anzeige.cjs" mac/test/pruefen.sh`.

## Alltagstest

`TEST="$PWD/mac/test/alltag.cjs" mac/test/pruefen.sh` prüft unter anderem den Tageswechsel bei offener App, Tipps vor dem Laden der Daten, Zielgewicht, Cardio neben einem Trainingstag und die Beschriftung der Formkurve.

## Ziele und Plan

Trainings je Woche und Liter Wasser am Tag stehen in `ziele`. Cardio neben Push, Pull oder Beine steht als `cardio: true` im Eintrag `done-<Datum>`. Die Reihenfolge der Übungen steht in `ord`, nachgetragene Gewichte sind gewöhnliche `log`-Einträge mit früherem Datum. Test: `TEST="$PWD/mac/test/plan.cjs" mac/test/pruefen.sh`.

## Formkurve und Trainings der Uhr

Kraft ist in der Formkurve der Durchschnitt der Steigerung je Übung in Prozent. Entfernte Übungen bleiben mit `weg: <Datum>` gespeichert, damit die Kurve nicht springt. Trainings der Uhr ordnet `klasse()` in `app.js` ein: Cardio ab zehn Minuten steht von allein im Kalender, Krafttraining und unbekannte Arten fragt die App ab, Spaziergänge zählen nicht. Antworten stehen in `uhr-<Datum>T<hh-mm>`. Test: `TEST="$PWD/mac/test/uhr.cjs" mac/test/pruefen.sh`.
