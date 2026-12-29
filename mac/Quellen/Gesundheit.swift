// Nimmt die Health-Datei mit, die ein iPhone-Kurzbefehl in iCloud Drive ablegt. Ausgewertet wird sie von health/health.js.
import Foundation
import JavaScriptCore

enum Gesundheit {
    static let datei = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents/dashboard-health.txt")

    // nil, wenn es die Datei noch nicht gibt. Der koordinierte Zugriff lädt sie bei Bedarf erst aus iCloud.
    static func lesen() async throws -> String? {
        try await withCheckedThrowingContinuation { k in
            DispatchQueue.global(qos: .utility).async {
                var problem: NSError?, r: Result<String?, Error> = .success(nil)
                let c = NSFileCoordinator(), ende = DispatchWorkItem { c.cancel() }
                DispatchQueue.global().asyncAfter(deadline: .now() + 60, execute: ende)
                c.coordinate(readingItemAt: datei, options: .withoutChanges, error: &problem) { u in r = Result { try String(contentsOf: u, encoding: .utf8) } }
                ende.cancel()
                if let e = problem { r = .failure(e) }
                if case .failure(let e as NSError) = r, e.code == NSFileReadNoSuchFileError || e.code == NSFileNoSuchFileError { r = .success(nil) }
                k.resume(with: r)
            }
        }
    }

    static func eintraege(_ text: String, skript: String) throws -> [String: [String: Any]?] {
        guard let js = JSContext() else { throw Fehler.text("Die Health-Datei ließ sich nicht auswerten.") }
        js.evaluateScript(skript)
        let s = js.evaluateScript("(t => JSON.stringify(parse(t)))")?.call(withArguments: [text])
        if let e = js.exception { throw Fehler.text(e.objectForKeyedSubscript("message")?.toString() ?? "Die Health-Datei ist nicht lesbar.") }
        guard let d = s?.toString()?.data(using: .utf8), let j = try JSONSerialization.jsonObject(with: d) as? [String: [String: Any]] else { throw Fehler.text("Die Health-Datei ist nicht lesbar.") }
        return j.filter { $0.key.hasPrefix("steps-") || $0.key.hasPrefix("wo-") }.mapValues { $0 }
    }
}
