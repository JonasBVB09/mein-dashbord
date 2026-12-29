import SwiftUI

struct Ansicht: View {
    @ObservedObject var m: Modell
    @State private var mail = ""
    @State private var passwort = ""
    @State private var fehler = ""
    @State private var beschaeftigt = false
    @State private var trennen = false

    var body: some View {
        Form {
            Section("1. Anmelden") {
                if let e = m.email {
                    HStack { Label(e, systemImage: "checkmark.circle.fill").foregroundStyle(.green); Spacer(); Button("Abmelden") { trennen = true } }
                } else {
                    TextField("E-Mail", text: $mail).textContentType(.username)
                    SecureField("App-Passwort", text: $passwort).textContentType(.password).onSubmit(los)
                    HStack { Text(fehler).foregroundStyle(.red); Spacer(); Button(beschaeftigt ? "Einen Moment …" : "Anmelden", action: los).keyboardShortcut(.defaultAction).disabled(beschaeftigt || mail.isEmpty || passwort.isEmpty) }
                    Text("Dieselben Daten wie in deinem Dashboard. Das Passwort wird nicht gespeichert.").font(.caption).foregroundStyle(.secondary)
                }
            }
            Section("2. Kalender") {
                if m.kalenderErlaubt {
                    ForEach(m.kalenderListe, id: \.id) { k in
                        Toggle(isOn: Binding(get: { !m.ohneKalender.contains(k.id) }, set: { if $0 { m.ohneKalender.remove(k.id) } else { m.ohneKalender.insert(k.id) } })) { Text(k.name); Text(k.konto) }
                    }
                } else {
                    HStack { Text("Termine werden nur gelesen, nie geändert."); Spacer(); Button("Kalender erlauben") { Task { await m.kalenderFragen() } } }
                }
            }
            Section("3. Mail") {
                if m.konten.isEmpty {
                    HStack { Text(m.mailNamen.isEmpty ? "Übertragen werden nur Absender, Betreff und Paketstatus." : "Verbunden: " + m.mailNamen.values.sorted().joined(separator: ", ")); Spacer(); Button(m.mailNamen.isEmpty ? "Mail erlauben" : "Konten ändern") { Task { await m.mailFragen() } } }
                } else {
                    Text("Wähl nur die Postfächer aus, die ins Dashboard sollen.").foregroundStyle(.secondary)
                    ForEach(m.konten) { k in
                        Toggle(isOn: Binding(get: { m.mailNamen[k.id] != nil }, set: { m.mailNamen[k.id] = $0 ? k.name : nil })) { Text(k.name); Text(k.adresse) }
                        if m.mailNamen[k.id] != nil {
                            TextField("Name im Dashboard", text: Binding(get: { m.mailNamen[k.id] ?? "" }, set: { m.mailNamen[k.id] = String($0.prefix(20)) }))
                        }
                    }
                }
                if !m.mailProblem.isEmpty { Text(m.mailProblem).foregroundStyle(.orange) }
            }
            Section("Apple Health (freiwillig)") {
                Toggle("Schritte und Trainings vom iPhone mitnehmen", isOn: $m.health)
                if !m.healthInfo.isEmpty { Text(m.healthInfo).foregroundStyle(.secondary) }
            }
            Section("4. Fertig") {
                Toggle("Beim Anmelden am Mac automatisch starten", isOn: Binding(get: { m.autostart }, set: { m.autostartSetzen($0) }))
                HStack {
                    if m.laeuft { ProgressView().controlSize(.small); Text("Wird abgeglichen …") }
                    else if let s = m.stand { Text("Zuletzt abgeglichen um \(s.formatted(date: .omitted, time: .shortened)) Uhr") }
                    else { Text("Noch nicht abgeglichen") }
                    Spacer(); Button("Jetzt abgleichen") { Task { await m.abgleichen(sofort: true) } }.disabled(m.email == nil || m.laeuft)
                }
                if m.stand != nil && !m.laeuft {
                    HStack { Text("Fertig. Du kannst den Helfer jetzt beenden, beim nächsten Öffnen holt er alles nach.").foregroundStyle(.secondary); Spacer(); Button("Beenden") { NSApp.terminate(nil) } }
                }
                if !m.meldung.isEmpty { Text(m.meldung).foregroundStyle(.orange) }
            }
        }
        .formStyle(.grouped).frame(width: 520, height: 640)
        .confirmationDialog("Vom Dashboard abmelden?", isPresented: $trennen) {
            Button("Abmelden und Termine, Mails und Pakete aus dem Dashboard entfernen", role: .destructive) { Task { await m.abmelden(datenEntfernen: true) } }
            Button("Nur abmelden") { Task { await m.abmelden(datenEntfernen: false) } }
            Button("Abbrechen", role: .cancel) {}
        }
    }

    private func los() {
        guard !beschaeftigt else { return }
        beschaeftigt = true; fehler = ""
        Task { fehler = await m.anmelden(mail, passwort) ?? ""; beschaeftigt = false; if fehler.isEmpty { passwort = "" } }
    }
}
