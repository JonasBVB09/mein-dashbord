// Nur im Testprogramm enthalten (-D TESTLAUF): meldet sich am Emulator an und lädt erfundene Daten hoch
import Foundation

func testlauf() {
    let a = CommandLine.arguments, s = DispatchSemaphore(value: 0); var code: Int32 = 0
    Task.detached {
        do {
            if (try? await Speicher.anmelden(email: a[1], passwort: "falsch-falsch-falsch")) != nil { throw Fehler.text("falsches Passwort angenommen") }
            let z = try await Speicher.anmelden(email: " " + a[1].uppercased(), passwort: a[2]), sp = Speicher(z)
            let h = try Gesundheit.eintraege(String(contentsOfFile: a[3], encoding: .utf8), skript: String(contentsOfFile: a[4], encoding: .utf8))
            guard h.count == 4, h["steps-2026-03-11"] != nil, (try? Gesundheit.eintraege("kaputt", skript: String(contentsOfFile: a[4], encoding: .utf8))) == nil else { throw Fehler.text("Health: \(h.keys.sorted())") }
            try await sp.sichern(h)
            print("OK   Helfer hat hochgeladen")
        } catch { print("FAIL Helfer:", error.localizedDescription); code = 1 }
        s.signal()
    }
    s.wait(); exit(code)
}
