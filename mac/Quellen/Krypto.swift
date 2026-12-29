// Gleiche Verschlüsselung wie sync.js in der Web-App
import CommonCrypto
import CryptoKit
import Foundation

enum Krypto {
    static func b64(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func un64(_ s: String) -> Data? {
        let t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        return Data(base64Encoded: t + String(repeating: "=", count: (4 - t.count % 4) % 4))
    }

    static func ableiten(email: String, passwort: String) throws -> (login: String, huelle: SymmetricKey) {
        let salz = Data(SHA256.hash(data: Data("dashboard-v1|\(email)".utf8)))
        let pw = Array(passwort.precomposedStringWithCompatibilityMapping.utf8)
        var haupt = [UInt8](repeating: 0, count: 32)
        let rc = salz.withUnsafeBytes { s in
            pw.withUnsafeBytes { p in
                CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), p.bindMemory(to: CChar.self).baseAddress, pw.count,
                                     s.bindMemory(to: UInt8.self).baseAddress, salz.count,
                                     CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), 600_000, &haupt, 32)
            }
        }
        guard rc == kCCSuccess else { throw Fehler.text("Die Verschlüsselung ist fehlgeschlagen.") }
        func teil(_ info: String) -> SymmetricKey {
            HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: haupt), salt: Data(count: 32), info: Data(info.utf8), outputByteCount: 32)
        }
        return (b64(teil("login").withUnsafeBytes { Data($0) }), teil("wrap"))
    }

    static func versiegeln(_ daten: Data, _ key: SymmetricKey, aad: String) throws -> (iv: String, c: String) {
        let box = try AES.GCM.seal(daten, using: key, authenticating: Data(aad.utf8))
        return (b64(Data(box.nonce)), b64(box.ciphertext + box.tag))
    }

    static func oeffnen(iv: String, c: String, _ key: SymmetricKey, aad: String) throws -> Data {
        guard let i = un64(iv), let d = un64(c), d.count > 16 else { throw Fehler.schluessel }
        let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: i), ciphertext: d.dropLast(16), tag: d.suffix(16))
        return try AES.GCM.open(box, using: key, authenticating: Data(aad.utf8))
    }

    static func name(_ id: String, _ key: Data) -> String {
        b64(Data(HMAC<SHA256>.authenticationCode(for: Data(id.utf8), using: SymmetricKey(data: key))))
    }
}

enum Fehler: LocalizedError {
    case text(String), schluessel, anmeldung, netz
    var errorDescription: String? {
        switch self {
        case .text(let t): return t
        case .schluessel: return "Deine Daten lassen sich mit diesem Passwort nicht öffnen."
        case .anmeldung: return "Bitte melde dich neu an, zum Beispiel nach einer Passwortänderung."
        case .netz: return "Keine Verbindung zum Internet."
        }
    }
}
