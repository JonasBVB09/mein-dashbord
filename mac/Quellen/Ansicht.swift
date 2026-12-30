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
            Section("2. Apple Health") {
                Toggle("Schritte und Trainings vom iPhone mitnehmen", isOn: $m.health)
                if !m.healthInfo.isEmpty { Text(m.healthInfo).foregroundStyle(.secondary) }
            }
            Section("3. Fertig") {
                Toggle("Beim Anmelden am Mac automatisch starten", isOn: Binding(get: { m.autostart }, set: { m.autostartSetzen($0) }))
                HStack {
                    if m.laeuft { ProgressView().controlSize(.small); Text("Wird abgeglichen …") }
                    else if let s = m.stand { Text("Zuletzt abgeglichen um \(s.formatted(date: .omitted, time: .shortened)) Uhr") }
                    else { Text("Noch nicht abgeglichen") }
                    Spacer(); Button("Jetzt abgleichen") { Task { await m.abgleichen() } }.disabled(m.email == nil || m.laeuft)
                }
                if m.stand != nil && !m.laeuft {
                    HStack { Text("Fertig. Du kannst den Helfer jetzt beenden, beim nächsten Öffnen holt er alles nach.").foregroundStyle(.secondary); Spacer(); Button("Beenden") { NSApp.terminate(nil) } }
                }
                if !m.meldung.isEmpty { Text(m.meldung).foregroundStyle(.orange) }
            }
        }
        .formStyle(.grouped).frame(width: 520, height: 440)
        .confirmationDialog("Vom Dashboard abmelden?", isPresented: $trennen) {
            Button("Abmelden") { m.abmelden() }
            Button("Abbrechen", role: .cancel) {}
        }
    }

    private func los() {
        guard !beschaeftigt else { return }
        beschaeftigt = true; fehler = ""
        Task { fehler = await m.anmelden(mail, passwort) ?? ""; beschaeftigt = false; if fehler.isEmpty { passwort = "" } }
    }
}
