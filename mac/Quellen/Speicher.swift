// Anmeldung und verschlüsseltes Hochladen. Schreibt nur Einträge mit den Anfängen "mac-", "steps-" und "wo-", löscht nur "mac-" und liest nur die Schlüsselhülle.
import CryptoKit
import Foundation
import Security

// Liegt im Schlüsselbund des Macs. Das App-Passwort wird nirgends gespeichert.
struct Zugang: Codable { var uid, email, refresh: String; var schluessel: Data }

enum Schluesselbund {
    private static let basis: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Dashboard-Helfer", kSecAttrAccount as String: "zugang"]

    static func lesen() -> Zugang? {
        var r: CFTypeRef?
        guard SecItemCopyMatching(basis.merging([kSecReturnData as String: true]) { $1 } as CFDictionary, &r) == errSecSuccess, let d = r as? Data else { return nil }
        return try? JSONDecoder().decode(Zugang.self, from: d)
    }

    static func schreiben(_ z: Zugang) throws {
        let d = try JSONEncoder().encode(z)
        var rc = SecItemUpdate(basis as CFDictionary, [kSecValueData as String: d] as CFDictionary)
        if rc == errSecItemNotFound { rc = SecItemAdd(basis.merging([kSecValueData as String: d]) { $1 } as CFDictionary, nil) }
        guard rc == errSecSuccess else { throw Fehler.text("Der Schlüsselbund hat das Speichern abgelehnt (\(rc)).") }
    }

    static func loeschen() { SecItemDelete(basis as CFDictionary) }
}

final class Speicher {
    static let projekt = "mein-dashboard-be046", apiKey = "AIzaSyDPiczItbxBjRr93gRKd69fh_1dvMA-TQQ" // wie config.js, keine Geheimnisse
    #if TESTLAUF
    static let auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com", token = "http://127.0.0.1:9099/securetoken.googleapis.com", db = "http://127.0.0.1:8080"
    #else
    static let auth = "https://identitytoolkit.googleapis.com", token = "https://securetoken.googleapis.com", db = "https://firestore.googleapis.com"
    #endif
    static var pfad: String { "projects/\(projekt)/databases/(default)/documents" }

    let zugang: Zugang
    private var id = "", bis = Date.distantPast
    private var zuletzt: [String: Data] = [:]
    init(_ z: Zugang) { zugang = z }

    private static func ruf(_ url: String, _ body: [String: Any]?, bearer: String? = nil) async throws -> (Int, [String: Any]) {
        guard let u = URL(string: url) else { throw Fehler.text("Ungültige Adresse") }
        var r = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        if let b = body { r.httpMethod = "POST"; r.httpBody = try JSONSerialization.data(withJSONObject: b); r.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if let t = bearer { r.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        do {
            let (d, a) = try await URLSession.shared.data(for: r)
            return ((a as? HTTPURLResponse)?.statusCode ?? 0, (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:])
        } catch is URLError { throw Fehler.netz }
    }

    static func anmelden(email roh: String, passwort: String) async throws -> Zugang {
        let email = roh.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let k = try await Task.detached(priority: .userInitiated) { try Krypto.ableiten(email: email, passwort: passwort) }.value
        let (rc, j) = try await ruf("\(auth)/v1/accounts:signInWithPassword?key=\(apiKey)", ["email": email, "password": k.login, "returnSecureToken": true])
        guard rc == 200, let uid = j["localId"] as? String, let tok = j["idToken"] as? String, let ref = j["refreshToken"] as? String else {
            let m = (j["error"] as? [String: Any])?["message"] as? String ?? ""
            if m.hasPrefix("TOO_MANY") { throw Fehler.text("Zu viele Versuche. Warte ein paar Minuten.") }
            throw Fehler.text(rc == 400 ? "E-Mail oder Passwort stimmt nicht." : "Die Anmeldung hat nicht geklappt (\(rc)).")
        }
        // "next" gilt, falls eine Passwortänderung in der Web-App mittendrin abgebrochen ist
        for n in ["key", "next"] {
            let (rc, d) = try await ruf("\(db)/v1/\(pfad)/users/\(uid)/meta/\(n)", nil, bearer: tok)
            guard rc == 200 || rc == 404 else { throw Fehler.text("Der Speicher antwortet nicht (\(rc)).") }
            let f = d["fields"] as? [String: [String: Any]]
            if let iv = f?["iv"]?["stringValue"] as? String, let c = f?["c"]?["stringValue"] as? String,
               let roh = try? Krypto.oeffnen(iv: iv, c: c, k.huelle, aad: "\(uid)/key"), roh.count == 64 {
                return Zugang(uid: uid, email: email, refresh: ref, schluessel: roh)
            }
        }
        throw Fehler.schluessel
    }

    private func ausweis() async throws -> String {
        if bis > Date() { return id }
        let (rc, j) = try await Self.ruf("\(Self.token)/v1/token?key=\(Self.apiKey)", ["grant_type": "refresh_token", "refresh_token": zugang.refresh])
        guard rc == 200, let t = j["id_token"] as? String else {
            if rc == 400 || rc == 401 || rc == 403 { throw Fehler.anmeldung }
            throw Fehler.text("Der Speicher antwortet nicht (\(rc)).")
        }
        id = t; bis = Date().addingTimeInterval((Double(j["expires_in"] as? String ?? "") ?? 3600) - 300)
        return t
    }

    private func dok(_ o: String) -> String { "\(Self.pfad)/users/\(zugang.uid)/d/\(o)" }

    // Lädt nur hoch, was sich seit dem letzten Mal geändert hat. nil löscht einen Eintrag.
    func sichern(_ eintraege: [String: [String: Any]?]) async throws {
        var w: [[String: Any]] = [], neu: [String: Data] = [:]
        for (name, wert) in eintraege {
            precondition(name.hasPrefix("mac-") || wert != nil && (name.hasPrefix("steps-") || name.hasPrefix("wo-")))
            let o = Krypto.name(name, zugang.schluessel.suffix(32))
            guard let v = wert else {
                if zuletzt[name] != Data() { w.append(["delete": dok(o)]); neu[name] = Data() }
                continue
            }
            var klar = try JSONSerialization.data(withJSONObject: ["id": name, "v": v], options: [.sortedKeys, .withoutEscapingSlashes])
            let probe = Data(SHA256.hash(data: klar))
            if zuletzt[name] == probe { continue }
            klar.append(Data(repeating: 32, count: (256 - klar.count % 256) % 256))
            let s = try Krypto.versiegeln(klar, SymmetricKey(data: zugang.schluessel.prefix(32)), aad: "\(zugang.uid)/\(o)")
            guard s.c.count < 100_000 else { throw Fehler.text("Zu viele Einträge auf einmal (\(name)).") }
            w.append(["update": ["name": dok(o), "fields": ["v": ["integerValue": "1"], "iv": ["stringValue": s.iv], "c": ["stringValue": s.c]]],
                      "updateTransforms": [["fieldPath": "at", "setToServerValue": "REQUEST_TIME"]]])
            neu[name] = probe
        }
        if w.isEmpty { return }
        for i in stride(from: 0, to: w.count, by: 100) { try await senden(Array(w[i..<min(i + 100, w.count)])) }
        zuletzt.merge(neu) { $1 }
    }

    private func senden(_ w: [[String: Any]]) async throws {
        let (rc, j) = try await Self.ruf("\(Self.db)/v1/\(Self.pfad):commit", ["writes": w], bearer: try await ausweis())
        if rc == 401 { bis = .distantPast }
        guard rc == 200 else { throw Fehler.text("Hochladen abgelehnt (\(rc) \((j["error"] as? [String: Any])?["status"] as? String ?? "")).") }
    }
}
