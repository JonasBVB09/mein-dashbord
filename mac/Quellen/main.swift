import AppKit
import SwiftUI

@MainActor final class Start: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var modell: Modell!, zeichen: NSStatusItem!, fenster: NSWindow?

    func applicationDidFinishLaunching(_ n: Notification) {
        // Nur eine Kopie laufen lassen, sonst fragen zwei Helfer gleichzeitig Mail ab
        if let b = Bundle.main.bundleIdentifier, let a = NSRunningApplication.runningApplications(withBundleIdentifier: b).first(where: { $0 != .current }) {
            a.activate(); exit(0)
        }
        modell = Modell()
        zeichen = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        zeichen.button?.image = NSImage(systemSymbolName: "arrow.triangle.2.circlepath", accessibilityDescription: "Dashboard-Helfer")
        let m = NSMenu(); m.delegate = self; zeichen.menu = m
        // Ohne Bearbeiten-Menü funktioniert Einfügen mit Cmd+V in den Feldern nicht
        let haupt = NSMenu(), punkt = NSMenuItem(), b = NSMenu(title: "Bearbeiten"); haupt.addItem(NSMenuItem()); haupt.addItem(punkt); punkt.submenu = b
        b.addItem(withTitle: "Ausschneiden", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        b.addItem(withTitle: "Kopieren", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        b.addItem(withTitle: "Einfügen", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        b.addItem(withTitle: "Alles auswählen", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        b.addItem(withTitle: "Fenster schließen", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.mainMenu = haupt
        // Wer den Helfer von Hand öffnet, soll sehen, wann er fertig ist
        if !modell.fertig || !modell.autostart { zeigen() }
    }

    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool { zeigen(); return true }

    func menuNeedsUpdate(_ m: NSMenu) {
        m.removeAllItems()
        let t = modell.email == nil ? "Nicht angemeldet" : modell.laeuft ? "Wird abgeglichen …" : modell.stand.map { "Stand \($0.formatted(date: .omitted, time: .shortened)) Uhr" } ?? "Noch nicht abgeglichen"
        m.addItem(withTitle: t, action: nil, keyEquivalent: "")
        if !modell.meldung.isEmpty { m.addItem(withTitle: String(modell.meldung.prefix(90)), action: nil, keyEquivalent: "") }
        m.addItem(.separator())
        for (n, a, k) in [("Jetzt abgleichen", #selector(jetzt), "r"), ("Dashboard öffnen", #selector(dashboard), "d"), ("Einstellungen …", #selector(zeigen), ",")] { m.addItem(withTitle: n, action: a, keyEquivalent: k).target = self }
        m.addItem(.separator()); m.addItem(withTitle: "Beenden", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    }

    @objc func jetzt() { Task { await modell.abgleichen(sofort: true) } }
    @objc func dashboard() { NSWorkspace.shared.open(URL(string: "https://jonasbvb09.github.io/mein-dashbord/")!) }
    @objc func zeigen() {
        if fenster == nil {
            let w = NSWindow(contentViewController: NSHostingController(rootView: Ansicht(m: modell)))
            w.title = "Dashboard-Helfer"; w.styleMask = [.titled, .closable, .miniaturizable]; w.isReleasedWhenClosed = false; w.center(); fenster = w
        }
        modell.kalenderNeu(); NSApp.activate(ignoringOtherApps: true); fenster?.makeKeyAndOrderFront(nil)
    }
}

#if TESTLAUF
testlauf()
#else
MainActor.assumeIsolated {
    let start = Start()
    NSApplication.shared.delegate = start
    withExtendedLifetime(start) { NSApplication.shared.run() }
}
#endif
