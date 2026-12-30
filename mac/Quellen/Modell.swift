import AppKit
import ServiceManagement

@MainActor final class Modell: ObservableObject {
    @Published var email: String?
    @Published var laeuft = false
    @Published var meldung = ""
    @Published var stand: Date?
    @Published var health: Bool { didSet { d.set(health, forKey: "health"); healthInfo = ""; if health { anstossen(1) } } }
    @Published var healthInfo = ""
    @Published var autostart = SMAppService.mainApp.status == .enabled

    private let d = UserDefaults.standard
    private var speicher: Speicher?, warte: Task<Void, Never>?, nochmal = false

    init() {
        health = d.object(forKey: "health") as? Bool ?? true
        if let z = Schluesselbund.lesen() { speicher = Speicher(z); email = z.email }
        altesEntfernen()
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in Task { @MainActor in self?.anstossen(20) } }
        let t = Timer(timeInterval: 600, repeats: true) { [weak self] _ in Task { @MainActor in self?.anstossen(0) } }
        RunLoop.main.add(t, forMode: .common)
        anstossen(5)
    }

    var fertig: Bool { email != nil && health }

    // Version 1 las auch Kalender und Mail. Ihre Einstellungen und Zwischenspeicher auf dem Mac werden gelöscht.
    private func altesEntfernen() {
        for k in ["ohneKalender", "mailNamen"] { d.removeObject(forKey: k) }
        let ordner = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Dashboard-Helfer")
        try? FileManager.default.removeItem(at: ordner)
    }

    func anstossen(_ sekunden: Double) {
        guard speicher != nil else { return }
        warte?.cancel()
        warte = Task { try? await Task.sleep(nanoseconds: UInt64(sekunden * 1e9)); if !Task.isCancelled { Task { await self.abgleichen() } } }
    }

    func anmelden(_ mail: String, _ passwort: String) async -> String? {
        do {
            let z = try await Speicher.anmelden(email: mail, passwort: passwort)
            try Schluesselbund.schreiben(z); speicher = Speicher(z); email = z.email; meldung = ""; anstossen(0)
            return nil
        } catch { return error.localizedDescription }
    }

    func abmelden() { warte?.cancel(); Schluesselbund.loeschen(); speicher = nil; email = nil; stand = nil; meldung = "" }

    func autostartSetzen(_ an: Bool) {
        do { if an { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } } catch { meldung = "Autostart: \(error.localizedDescription)" }
        autostart = SMAppService.mainApp.status == .enabled
        if an && SMAppService.mainApp.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
    }

    func abgleichen() async {
        guard let s = speicher, health else { return }
        if laeuft { nochmal = true; return }
        laeuft = true; defer { laeuft = false; if nochmal { nochmal = false; anstossen(1) } }
        do {
            guard let t = try await Gesundheit.lesen() else { healthInfo = "Noch keine Health-Datei vom iPhone gefunden."; return }
            guard let u = Bundle.main.url(forResource: "health", withExtension: "js") else { throw Fehler.text("Skript fehlt.") }
            let e = try Gesundheit.eintraege(t, skript: String(contentsOf: u, encoding: .utf8))
            try await s.sichern(e)
            guard speicher === s else { return }
            healthInfo = "Health-Datei gelesen, \(e.count) Einträge"; stand = Date(); meldung = ""
        } catch { if speicher === s { meldung = error.localizedDescription } }
    }
}
