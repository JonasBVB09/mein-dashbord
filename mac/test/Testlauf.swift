// Nur im Testprogramm enthalten (-D TESTLAUF): meldet sich am Emulator an und lädt erfundene Daten hoch
import Foundation

func testlauf() {
    let a = CommandLine.arguments, s = DispatchSemaphore(value: 0); var code: Int32 = 0
    Task.detached {
        do {
            if (try? await Speicher.anmelden(email: a[1], passwort: "falsch-falsch-falsch")) != nil { throw Fehler.text("falsches Passwort angenommen") }
            let z = try await Speicher.anmelden(email: " " + a[1].uppercased(), passwort: a[2]), sp = Speicher(z), c = Calendar.current
            func um(_ t: Int, _ h: Int, _ m: Int = 0) -> Date { c.date(bySettingHour: h, minute: m, second: 0, of: c.date(byAdding: .day, value: t, to: Date())!)! }
            let T = [Termin(id: "a", titel: "Mac-Termin <b>&", ort: "Büro\nZeile 2", kalender: "Privat", von: um(0, 10), bis: um(0, 11, 30), ganztags: false),
                     Termin(id: "b", titel: "Mac-Überschneidung", ort: "", kalender: "Privat", von: um(0, 11), bis: um(0, 12), ganztags: false),
                     Termin(id: "c", titel: "Mac-Ganztag", ort: "", kalender: "Privat", von: um(0, 0), bis: um(2, 0).addingTimeInterval(-1), ganztags: true)]
            try await sp.sichern(Kalender.eintraege(T))
            for (t, n) in [("Geburtstag von Oma Test", "Oma Test"), ("Alex Muster hat Geburtstag", "Alex Muster"), ("Kim Muster (30. Geburtstag)", "Kim Muster"), ("🎂 Lou", "Lou"), ("Sam's Birthday", "Sam")] {
                guard Kalender.istGeburtstag(t), Kalender.geburtstagName(t) == n else { throw Fehler.text("Geburtstag \(t) -> \(Kalender.geburtstagName(t))") }
            }
            if Kalender.istGeburtstag("Geburtstagsfeier Max") { throw Fehler.text("Feier als Geburtstag erkannt") }
            func g(_ n: String, _ t: Int) -> Termin { Termin(id: n, titel: n, ort: "", kalender: "", von: um(t, 0), bis: um(t, 23), ganztags: true, geburtstag: true) }
            try await sp.sichern(["mac-geb": Kalender.geburtstagsEintrag([g("Geburtstag von Oma Test", -363), g("Geburtstag von Oma Test", 2), g("Alex Muster hat Geburtstag", 100)])])
            let j = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: a[3]))) as! [String: Any]
            try await sp.sichern(MailLeser.umwandeln(j, namen: ["A": "Gmail", "B": "Podcast"]))
            let h = try Gesundheit.eintraege(String(contentsOfFile: a[4], encoding: .utf8), skript: String(contentsOfFile: a[5], encoding: .utf8))
            guard h.count == 4, h["steps-2026-03-11"] != nil, (try? Gesundheit.eintraege("kaputt", skript: String(contentsOfFile: a[5], encoding: .utf8))) == nil else { throw Fehler.text("Health: \(h.keys.sorted())") }
            try await sp.sichern(h)
            try await sp.sichern(["mac-status": ["t": "mac", "at": ISO8601DateFormatter().string(from: Date()), "kal": true, "mail": true, "problem": false]])
            print("OK   Helfer hat hochgeladen")
        } catch { print("FAIL Helfer:", error.localizedDescription); code = 1 }
        s.signal()
    }
    s.wait(); exit(code)
}
