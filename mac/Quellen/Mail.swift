// Startet das Leseskript für Apple Mail (Skripte/*.js) und gibt dessen Ergebnis zurück
import AppKit

struct Konto: Identifiable, Hashable { var id, name, adresse: String }

enum MailFehler: LocalizedError {
    case erlaubnis, skript(String)
    var errorDescription: String? {
        switch self {
        case .erlaubnis: return "Der Zugriff auf Mail ist nicht erlaubt."
        case .skript(let t): return "Apple Mail ließ sich nicht lesen. \(t)"
        }
    }
}

enum MailLeser {
    static let app = "com.apple.mail"
    private static var merkDatei: URL {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Dashboard-Helfer")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        return d.appendingPathComponent("merk.json")
    }

    static var protokollDatei: URL { merkDatei.deletingLastPathComponent().appendingPathComponent("protokoll.txt") }

    // Nur der letzte Lauf, zum Suchen von Fehlern
    private static func protokoll(_ z: [String]) {
        try? ([Date().formatted(.iso8601)] + z).joined(separator: "\n").write(to: protokollDatei, atomically: true, encoding: .utf8)
    }

    static func vergessen() { try? FileManager.default.removeItem(at: merkDatei) }

    private static func skript(_ ein: [String: Any]) async throws -> [String: Any] {
        let code = try ["paket", "mail"].map { n in
            guard let u = Bundle.main.url(forResource: n, withExtension: "js") else { throw MailFehler.skript("Skript fehlt.") }
            return try String(contentsOf: u, encoding: .utf8)
        }.joined(separator: "\n")
        let arg = String(decoding: try JSONSerialization.data(withJSONObject: ein), as: UTF8.self)
        return try await withCheckedThrowingContinuation { k in
            DispatchQueue.global(qos: .utility).async {
                let p = Process(), aus = Pipe(), err = Pipe()
                p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
                p.arguments = ["-l", "JavaScript", "-e", code, arg]
                p.standardOutput = aus; p.standardError = err; p.standardInput = FileHandle.nullDevice
                do { try p.run() } catch { return k.resume(throwing: error) }
                let ende = DispatchWorkItem { p.terminate() }
                DispatchQueue.global().asyncAfter(deadline: .now() + 240, execute: ende)
                var fehler = Data(); let g = DispatchGroup()
                DispatchQueue.global().async(group: g) { fehler = err.fileHandleForReading.readDataToEndOfFile() }
                let d = aus.fileHandleForReading.readDataToEndOfFile()
                g.wait(); p.waitUntilExit(); ende.cancel()
                // Zeilen mit # sind Zeitangaben und Anzahlen aus mail.js, keine Inhalte
                let zeilen = String(decoding: fehler, as: UTF8.self).split(separator: "\n").map(String.init)
                protokoll(zeilen.filter { $0.hasPrefix("#") } + ["Ende \(p.terminationStatus)"])
                if p.terminationStatus == 0, let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] { return k.resume(returning: j) }
                let t = zeilen.filter { !$0.hasPrefix("#") }.joined(separator: " ")
                k.resume(throwing: t.contains("-1743") || t.lowercased().contains("not authorized") ? MailFehler.erlaubnis : MailFehler.skript(p.terminationReason == .uncaughtSignal ? "Zeitüberschreitung." : String(t.suffix(160))))
            }
        }
    }

    // Öffnet Mail bei Bedarf unsichtbar. Gibt zurück, ob Mail von uns gestartet wurde.
    @MainActor static func bereit() async throws -> Bool {
        if !NSRunningApplication.runningApplications(withBundleIdentifier: app).isEmpty { return false }
        guard let u = NSWorkspace.shared.urlForApplication(withBundleIdentifier: app) else { throw MailFehler.skript("Mail fehlt.") }
        let c = NSWorkspace.OpenConfiguration(); c.activates = false; c.hides = true; c.addsToRecentItems = false
        _ = try await NSWorkspace.shared.openApplication(at: u, configuration: c)
        try await Task.sleep(nanoseconds: 45_000_000_000)
        return true
    }

    @MainActor static func beenden() {
        // Nur schließen, wenn Mail weiter im Hintergrund liegt, also niemand gerade damit arbeitet
        for a in NSRunningApplication.runningApplications(withBundleIdentifier: app) where a.isHidden && !a.isActive { a.terminate() }
    }

    static func konten() async throws -> [Konto] {
        try await skript([:]).liste("konten").map { Konto(id: $0["id"] as? String ?? "", name: $0["name"] as? String ?? "", adresse: ($0["mails"] as? [String])?.first ?? "") }
    }

    // namen: Konto-ID -> Anzeigename in der App
    static func eintraege(namen: [String: String]) async throws -> (eintraege: [String: [String: Any]?], fehler: Int) {
        var ein: [String: Any] = ["konten": Array(namen.keys)]
        if let d = try? Data(contentsOf: merkDatei), let m = try? JSONSerialization.jsonObject(with: d) { ein["merk"] = m }
        let j = try await skript(ein)
        if let m = j["merk"] { let d = try JSONSerialization.data(withJSONObject: m); try d.write(to: merkDatei, options: .atomic); try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: merkDatei.path) }
        return (umwandeln(j, namen: namen), (j["fehler"] as? [Any])?.count ?? 0)
    }

    static func umwandeln(_ j: [String: Any], namen: [String: String]) -> [String: [String: Any]?] {
        let mails: [[String: Any]] = j.liste("mails").prefix(60).map { m in
            var m = m; let k = m["k"] as? String ?? ""
            m["b"] = namen[k] ?? ""; m["k"] = nil
            m["i"] = String(Krypto.name(m["i"] as? String ?? "", Data("mail".utf8)).prefix(12))
            return m
        }
        let p: [[String: Any]] = j.liste("pakete").map { p in var p = p; p["i"] = String(Krypto.name(p["i"] as? String ?? "", Data("paket".utf8)).prefix(12)); return p }
        return ["mac-mail": ["t": "mac", "mails": mails, "boxen": Array(Set(namen.values)).sorted()], "mac-paket": ["t": "mac", "pakete": p]]
    }
}

extension [String: Any] { func liste(_ k: String) -> [[String: Any]] { self[k] as? [[String: Any]] ?? [] } }
