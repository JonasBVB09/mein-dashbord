import AppKit
import EventKit
import ServiceManagement

@MainActor final class Modell: ObservableObject {
    @Published var email: String?
    @Published var laeuft = false
    @Published var meldung = ""
    @Published var stand: Date?
    @Published var kalenderErlaubt = false
    @Published var kalenderListe: [(id: String, name: String, konto: String)] = []
    @Published var ohneKalender: Set<String> { didSet { d.set(Array(ohneKalender), forKey: "ohneKalender"); anstossen(3) } }
    @Published var konten: [Konto] = []
    @Published var mailNamen: [String: String] { didSet { d.set(mailNamen, forKey: "mailNamen"); anstossen(3) } }
    @Published var health: Bool { didSet { d.set(health, forKey: "health"); healthInfo = ""; if health { anstossen(1) } } }
    @Published var healthInfo = ""
    @Published var mailProblem = ""
    @Published var autostart = SMAppService.mainApp.status == .enabled

    private let d = UserDefaults.standard, kalender = Kalender()
    private var speicher: Speicher?, warte: Task<Void, Never>?, nochmal = false, mailZuletzt = Date.distantPast

    init() {
        ohneKalender = Set(d.stringArray(forKey: "ohneKalender") ?? [])
        mailNamen = d.dictionary(forKey: "mailNamen") as? [String: String] ?? [:]
        health = d.bool(forKey: "health")
        if let z = Schluesselbund.lesen() { speicher = Speicher(z); email = z.email }
        kalenderNeu()
        let nc = NotificationCenter.default
        nc.addObserver(forName: .EKEventStoreChanged, object: kalender.store, queue: .main) { [weak self] _ in Task { @MainActor in self?.kalenderNeu(); self?.anstossen(5) } }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in Task { @MainActor in self?.anstossen(20) } }
        let t = Timer(timeInterval: 600, repeats: true) { [weak self] _ in Task { @MainActor in self?.anstossen(0) } }
        RunLoop.main.add(t, forMode: .common)
        anstossen(5)
    }

    var fertig: Bool { email != nil && kalenderErlaubt && !mailNamen.isEmpty }

    func kalenderNeu() { kalenderErlaubt = kalender.erlaubt; kalenderListe = kalenderErlaubt ? kalender.liste() : [] }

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

    func abmelden(datenEntfernen: Bool) async {
        if datenEntfernen, let s = speicher {
            do {
                var weg = Kalender.eintraege([]).mapValues { _ in Optional<[String: Any]>.none }
                for k in ["mac-mail", "mac-paket", "mac-geb", "mac-status"] { weg.updateValue(nil, forKey: k) }
                try await s.sichern(weg)
            } catch { meldung = "Nicht entfernt: \(error.localizedDescription)"; return }
        }
        warte?.cancel(); Schluesselbund.loeschen(); MailLeser.vergessen(); speicher = nil; email = nil; stand = nil; meldung = ""
    }

    func kalenderFragen() async {
        let ja = await kalender.fragen(); kalender.store.reset(); kalenderNeu()
        if ja { anstossen(0) } else { Self.einstellungen("Privacy_Calendars") }
    }

    func mailFragen() async {
        mailProblem = "Mail wird gefragt …"
        do { _ = try await MailLeser.bereit(); konten = try await MailLeser.konten(); mailProblem = konten.isEmpty ? "In Apple Mail ist kein Konto eingerichtet." : "" }
        catch MailFehler.erlaubnis { mailProblem = "Schalte „Mail“ unter Dashboard-Helfer ein und versuch es noch einmal."; Self.einstellungen("Privacy_Automation") }
        catch { mailProblem = error.localizedDescription }
    }

    static func einstellungen(_ s: String) { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?\(s)")!) }

    func autostartSetzen(_ an: Bool) {
        do { if an { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } } catch { meldung = "Autostart: \(error.localizedDescription)" }
        autostart = SMAppService.mainApp.status == .enabled
        if an && SMAppService.mainApp.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
    }

    // Kalender alle zehn Minuten. Mail ebenso, solange es offen ist, sonst höchstens stündlich.
    func abgleichen(sofort: Bool = false) async {
        guard let s = speicher else { return }
        if laeuft { nochmal = true; return }
        laeuft = true; defer { laeuft = false; if nochmal { nochmal = false; anstossen(1) } }
        var probleme: [String] = []
        do {
            if kalenderErlaubt {
                var k = Kalender.eintraege(kalender.termine(ohne: ohneKalender))
                k["mac-geb"] = Kalender.geburtstagsEintrag(kalender.geburtstage(ohne: ohneKalender))
                try await s.sichern(k)
            }
            let offen = !NSRunningApplication.runningApplications(withBundleIdentifier: MailLeser.app).isEmpty
            if mailNamen.isEmpty { if mailZuletzt != .distantPast { try await s.sichern(MailLeser.umwandeln([:], namen: [:])) } }
            else if sofort || offen || Date().timeIntervalSince(mailZuletzt) > 3500 {
                do {
                    let gestartet = try await MailLeser.bereit(); defer { if gestartet { MailLeser.beenden() } }
                    let r = try await MailLeser.eintraege(namen: mailNamen)
                    if r.fehler > 0 { probleme.append("Ein Mail-Konto war nicht lesbar.") }
                    try await s.sichern(r.eintraege); mailZuletzt = Date()
                } catch let e as MailFehler { probleme.append(e.localizedDescription) }
            }
            if health {
                do {
                    if let t = try await Gesundheit.lesen() {
                        guard let u = Bundle.main.url(forResource: "health", withExtension: "js") else { throw Fehler.text("Skript fehlt.") }
                        let e = try Gesundheit.eintraege(t, skript: String(contentsOf: u, encoding: .utf8)); try await s.sichern(e); healthInfo = "Health-Datei gelesen, \(e.count) Einträge"
                    } else { healthInfo = "Noch keine Health-Datei vom iPhone gefunden." }
                } catch { healthInfo = error.localizedDescription }
            }
            let jetzt = Date()
            try await s.sichern(["mac-status": ["t": "mac", "at": ISO8601DateFormatter().string(from: jetzt), "kal": kalenderErlaubt, "mail": !mailNamen.isEmpty, "problem": !probleme.isEmpty]])
            stand = jetzt
        } catch { probleme.append(error.localizedDescription) }
        guard speicher === s else { return }
        meldung = probleme.joined(separator: " ")
    }
}
