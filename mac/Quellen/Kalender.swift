// Liest Apple Kalender. Es gibt hier absichtlich keinen Code, der Termine ändert.
import EventKit
import Foundation

struct Termin { var id, titel, ort, kalender: String; var von, bis: Date; var ganztags: Bool }

final class Kalender {
    let store = EKEventStore()
    static let zurueck = 1, voraus = 6 // Monate

    var erlaubt: Bool { EKEventStore.authorizationStatus(for: .event) == .fullAccess }
    func fragen() async -> Bool { (try? await store.requestFullAccessToEvents()) ?? false }

    func liste() -> [(id: String, name: String, konto: String)] {
        store.calendars(for: .event).map { ($0.calendarIdentifier, $0.title, $0.source?.title ?? "") }
            .sorted { ($0.konto, $0.name) < ($1.konto, $1.name) }
    }

    func termine(ohne: Set<String>, jetzt: Date = Date()) -> [Termin] {
        let c = Calendar.current, m = c.dateInterval(of: .month, for: jetzt)!.start
        let kal = store.calendars(for: .event).filter { !ohne.contains($0.calendarIdentifier) }
        if kal.isEmpty { return [] }
        let p = store.predicateForEvents(withStart: c.date(byAdding: .month, value: -Self.zurueck, to: m)!, end: c.date(byAdding: .month, value: Self.voraus, to: m)!, calendars: kal)
        return store.events(matching: p).compactMap { e in
            if e.status == .canceled || e.attendees?.contains(where: { $0.isCurrentUser && $0.participantStatus == .declined }) == true { return nil }
            return Termin(id: e.calendarItemIdentifier, titel: e.title ?? "", ort: e.location ?? "", kalender: e.calendar.title, von: e.startDate, bis: e.endDate, ganztags: e.isAllDay)
        }
    }

    // Ein Eintrag je Monat: {t:'mac', ev:[{i, a, z, g, n, o, k}]}, Zeiten in der Ortszeit des Macs
    static func eintraege(_ termine: [Termin], jetzt: Date = Date(), zone: TimeZone = .current) -> [String: [String: Any]?] {
        var c = Calendar(identifier: .gregorian); c.timeZone = zone
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.calendar = c; f.timeZone = zone
        func s(_ d: Date, _ m: String) -> String { f.dateFormat = m; return f.string(from: d) }
        let mitte = c.dateInterval(of: .month, for: jetzt)!.start.addingTimeInterval(14 * 86400)
        let monate = (-zurueck..<voraus).map { s(c.date(byAdding: .month, value: $0, to: mitte)!, "yyyy-MM") }
        var r = Dictionary(uniqueKeysWithValues: monate.map { ($0, [[String: Any]]()) })
        for t in termine.sorted(by: { ($0.von, $0.titel, $0.id) < ($1.von, $1.titel, $1.id) }) {
            let m = max(s(t.von, "yyyy-MM"), monate[0]); guard (r[m]?.count ?? 999) < 350 else { continue }
            var e: [String: Any] = ["n": String(t.titel.prefix(100)), "k": String(t.kalender.prefix(40)), "i": String(Krypto.b64(Data(t.id.utf8)).suffix(8))]
            let ort = t.ort.split(whereSeparator: \.isNewline).first.map(String.init) ?? ""
            if !ort.isEmpty { e["o"] = String(ort.prefix(60)) }
            if t.ganztags { e["g"] = 1; e["a"] = s(t.von, "yyyy-MM-dd"); e["z"] = s(max(t.von, t.bis.addingTimeInterval(-1)), "yyyy-MM-dd") }
            else { e["a"] = s(t.von, "yyyy-MM-dd'T'HH:mm"); e["z"] = s(t.bis, "yyyy-MM-dd'T'HH:mm") }
            r[m]!.append(e)
        }
        var aus: [String: [String: Any]?] = [:]
        for (m, ev) in r { aus["mac-kal-\(m)"] = ["t": "mac", "ev": ev] }
        for n in (zurueck + 1)...(zurueck + 3) { aus.updateValue(nil, forKey: "mac-kal-" + s(c.date(byAdding: .month, value: -n, to: mitte)!, "yyyy-MM")) }
        return aus
    }
}
