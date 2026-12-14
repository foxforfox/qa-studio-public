// QA Studio: a standalone Mac app (no server, works offline).
// A WKWebView shows web/ from the app bundle at qa://app/. Images are read
// straight from disk through the qa:// scheme (same origin, so the diff canvas
// can read their pixels). The page talks to this file through one message
// handler, "qa", for the to-do state and folder listings.
// Build: ./build.sh (every mac/*.swift; this file starts the app: the window, the menu and the start-up at the end).
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

let home = FileManager.default.homeDirectoryForCurrentUser.standardizedFileURL
let workFolder = home.appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs/QA Studio")
// Saved in the data folder (Setup; iCloud Drive/QA Studio/data unless set), so both Macs see the same lists.
// QA_STATE=/scratch/todos.json points a self-test at a scratch copy (real photos, nothing real saved).
let stateFile = ProcessInfo.processInfo.environment["QA_STATE"].map { URL(fileURLWithPath: $0) }
    ?? dataDir.appendingPathComponent("todos.json")
// QA_DROPBOX=/scratch/dropbox points a self-test at a scratch Dropbox (the tests never touch the real one).
let dropboxRoot = ProcessInfo.processInfo.environment["QA_DROPBOX"].map { URL(fileURLWithPath: $0, isDirectory: true) }
    ?? home.appendingPathComponent("Library/CloudStorage/Dropbox")
// The last scan, kept so the next launch has the photos at once (per Mac, safe to delete).
// A self-test with a scratch Dropbox keeps it beside that, so it never overwrites the real one.
let catalogCache = ProcessInfo.processInfo.environment["QA_DROPBOX"].map { URL(fileURLWithPath: $0).deletingLastPathComponent().appendingPathComponent("catalog.json") }
    ?? home.appendingPathComponent("Library/Caches/io.github.foxforfox.qastudio/catalog.json")
/// When a file last changed (0 = not there). Asked of the file system each time: a URL's own
/// resourceValues are cached on the URL, so a long-lived URL would keep answering with the first value.
func fileStamp(_ url: URL) -> Double {
    ((try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
}
// The jobs file as this app last read or wrote it. When the file on disk is newer than this, the
// other Mac (or a session) changed it, and the page is told to take it in.
var stateStamp = 0.0

/// Once a day, before the first save, the jobs file is copied to data/backups/ (the last 14 kept).
func backupState() {
    let dir = stateFile.deletingLastPathComponent().appendingPathComponent("backups")
    let day = DateFormatter(); day.dateFormat = "yyyy-MM-dd"
    let copy = dir.appendingPathComponent("todos \(day.string(from: Date())).json")
    let fm = FileManager.default
    guard fm.fileExists(atPath: stateFile.path), !fm.fileExists(atPath: copy.path) else { return }
    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    try? fm.copyItem(at: stateFile, to: copy)
    let old = ((try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [])
        .filter { $0.lastPathComponent.hasPrefix("todos ") }.sorted { $0.lastPathComponent > $1.lastPathComponent }.dropFirst(14)
    old.forEach { try? fm.removeItem(at: $0) }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, NSDraggingSource {
    // The last press or drag of the mouse in the window: a drag out of the window has to start from a mouse event,
    // and the page only asks for it a moment after the gesture.
    var lastMouse: NSEvent?

    /// Starts carrying the brief out of the window as a line of text (what to do + its path), if the button is still
    /// down. False = nothing is being dragged.
    func pullOut(_ file: URL, saying line: String) -> Bool {
        guard NSEvent.pressedMouseButtons & 1 == 1, let event = lastMouse, event.window === window else { return false }
        let item = NSDraggingItem(pasteboardWriter: line as NSString)
        // What follows the pointer: the file's name on a dark label.
        let words = NSAttributedString(string: file.deletingPathExtension().lastPathComponent,
                                       attributes: [.font: NSFont.systemFont(ofSize: 12, weight: .medium), .foregroundColor: NSColor.white])
        let size = NSSize(width: min(words.size().width, 320) + 22, height: 26)
        let label = NSImage(size: size, flipped: false) { rect in
            NSColor(white: 0.12, alpha: 0.94).setFill()
            NSBezierPath(roundedRect: rect, xRadius: 8, yRadius: 8).fill()
            words.draw(with: rect.insetBy(dx: 11, dy: 5), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine])
            return true
        }
        let at = webView.convert(event.locationInWindow, from: nil)
        item.setDraggingFrame(NSRect(x: at.x + 8, y: at.y - size.height / 2, width: size.width, height: size.height), contents: label)
        webView.beginDraggingSession(with: [item], event: event, source: self)
        return true
    }
    func draggingSession(_ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext) -> NSDragOperation { .copy }
    func draggingSession(_ session: NSDraggingSession, endedAt screenPoint: NSPoint, operation: NSDragOperation) {
        fputs("QA_PULL: ended, \(operation.isEmpty ? "not taken" : "taken")\n", stderr)
        webView.evaluateJavaScript("pulledOut(\(!operation.isEmpty))")
    }

    var window: NSWindow!
    var webView: WKWebView!
    var pageLoaded = false
    var waitingLinks: [String] = []   // links that arrived before the page was there

    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls where url.scheme?.lowercased() == "qastudio" {
            if let request = linkRequest(url) { takeLink(request) }
        }
        comeForward()
    }
    /// A link asked for a product (qastudio://S…, or http://localhost:47873/S… through LinkServer).
    func takeLink(_ request: String) { if pageLoaded { openLink(request) } else { waitingLinks.append(request) } }
    func comeForward() {
        guard !quietTest else { return }
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }
    func openLink(_ request: String) { webView.evaluateJavaScript("openFromLink(\(request))") }
    var deskSeen = ""          // the desk as the page last heard of it
    var watching: NSObjectProtocol?

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        // A self-test (QA_STATE set) keeps nothing: its layout and open list never reach the real app's.
        if ProcessInfo.processInfo.environment["QA_STATE"] != nil { config.websiteDataStore = .nonPersistent() }
        // A window behind the others must not have its timers and animations slowed down.
        if quietTest, #available(macOS 14.0, *) { config.preferences.inactiveSchedulingPolicy = .none }
        pages.served = webStamp(pages.web)
        config.setURLSchemeHandler(pages, forURLScheme: "qa")
        config.userContentController.addScriptMessageHandler(Bridge(), contentWorld: .page, name: "qa")
        webView = WKWebView(frame: .zero, configuration: config)
        webView.isInspectable = true
        webView.navigationDelegate = self
        let dark = NSColor(srgbRed: 0x0e / 255, green: 0x0e / 255, blue: 0x10 / 255, alpha: 1) // the page's --bg
        webView.underPageBackgroundColor = dark

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 920),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "QA Studio"
        // The title bar blends into the page: one dark surface, no white flash while it loads.
        window.appearance = NSAppearance(named: .darkAqua)
        window.titlebarAppearsTransparent = true
        window.backgroundColor = dark
        window.minSize = NSSize(width: 760, height: 520)
        window.contentView = webView
        // Refresh lives beside the window's title, not in any column. It asks the page to look at everything again: photos, cards from Claude, the version.
        let refresh = NSButton(image: NSImage(systemSymbolName: "arrow.clockwise", accessibilityDescription: "Refresh") ?? NSImage(),
                               target: self, action: #selector(refreshAll(_:)))
        refresh.isBordered = false
        refresh.contentTintColor = .secondaryLabelColor
        refresh.toolTip = "Refresh: look for new photos and anything Claude sent (⌘R)"
        refresh.setAccessibilityLabel("Refresh")
        refreshButton = refresh
        // It sits right after the title's own text (found in the title bar), so the title stays where macOS puts it.
        // If a future macOS hides that text field, the button goes to the leading edge of the title bar instead.
        func titleText(_ view: NSView?) -> NSTextField? {
            for sub in view?.subviews ?? [] {
                if let field = sub as? NSTextField, field.stringValue == window.title { return field }
                if let found = titleText(sub) { return found }
            }
            return nil
        }
        let bar = window.standardWindowButton(.closeButton)?.superview
        if let bar, let title = titleText(bar) {
            let wide = title.attributedStringValue.size().width
            refresh.translatesAutoresizingMaskIntoConstraints = false
            bar.addSubview(refresh)
            let tight = title.frame.width < wide + 14
            let after = tight ? refresh.leadingAnchor.constraint(equalTo: title.trailingAnchor, constant: 10)
                : title.alignment == .center ? refresh.leadingAnchor.constraint(equalTo: title.centerXAnchor, constant: wide / 2 + 12)
                : refresh.leadingAnchor.constraint(equalTo: title.leadingAnchor, constant: wide + 12)
            NSLayoutConstraint.activate([after, refresh.centerYAnchor.constraint(equalTo: title.centerYAnchor),
                                         refresh.widthAnchor.constraint(equalToConstant: 22), refresh.heightAnchor.constraint(equalToConstant: 20)])
        } else {
            refresh.frame = NSRect(x: 2, y: 4, width: 24, height: 20)
            refresh.autoresizingMask = [.minYMargin, .maxYMargin]
            let holder = NSView(frame: NSRect(x: 0, y: 0, width: 28, height: 28))
            holder.addSubview(refresh)
            let beside = NSTitlebarAccessoryViewController()
            beside.view = holder
            beside.layoutAttribute = .leading
            window.addTitlebarAccessoryViewController(beside)
        }
        window.center()
        window.setFrameAutosaveName("QAStudioMain")
        // QA_SIZE=1440x900 sets the window size for a self-test (not saved).
        if let size = ProcessInfo.processInfo.environment["QA_SIZE"]?.split(separator: "x").compactMap({ Double($0) }), size.count == 2 {
            window.setFrameAutosaveName("")
            window.setContentSize(NSSize(width: size[0], height: size[1]))
        }
        // QA_CORNER=1: a self-test that is watched (a screen recording of its motion, 2026-12-01: a window behind others
        // gets no frames, so nothing in it moves). It floats in the screen's bottom-right corner, above the other windows,
        // but never takes the keyboard or the mouse (the test app stays an accessory that is never activated).
        if quietTest, ProcessInfo.processInfo.environment["QA_CORNER"] != nil, let screen = NSScreen.main {
            let v = screen.visibleFrame
            window.setFrameOrigin(NSPoint(x: v.maxX - window.frame.width - 8, y: v.minY + 8))
            window.level = .floating
            window.orderFrontRegardless()
        } else if quietTest { window.orderBack(nil) } else { window.makeKeyAndOrderFront(nil) }
        // QA_HASH opens a view directly (self-test), e.g. QA_HASH=catalog
        let hash = ProcessInfo.processInfo.environment["QA_HASH"].map { "#" + $0 } ?? ""
        let saved = UserDefaults.standard.double(forKey: "textSize")
        if !selfTest, saved > 0 { webView.pageZoom = CGFloat(saved) }
        webView.load(URLRequest(url: URL(string: "qa://app/index.html" + hash)!))
        if !quietTest { NSApp.activate(ignoringOtherApps: true) }
        watchDesk()
        LinkServer.shared.start { [weak self] request in self?.takeLink(request); self?.comeForward() }
        Studio.shared.queue.async { Studio.shared.kick() } // rows left waiting by the last run
        NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .leftMouseDragged]) { [weak self] event in
            self?.lastMouse = event
            return event
        }
        // Three-finger drag. macOS turns it into an ordinary click-and-drag, so the page can't tell it from a pen stroke. The
        // app counts the fingers resting on the trackpad; a press made with three or more down tells the page
        // (Ink.fingers), and Draw then moves the photo instead of drawing.
        webView.allowedTouchTypes = [.indirect]
        webView.wantsRestingTouches = true
        NSEvent.addLocalMonitorForEvents(matching: [.gesture, .beginGesture, .endGesture, .leftMouseDown, .leftMouseUp]) { [weak self] event in
            guard let self else { return event }
            switch event.type {
            case .leftMouseDown:
                self.webView.evaluateJavaScript("typeof Ink !== 'undefined' && (Ink.fingers = \(self.fingers))")
            case .leftMouseUp:
                self.webView.evaluateJavaScript("typeof Ink !== 'undefined' && (Ink.fingers = 0)")
            default:
                self.fingers = event.touches(matching: .touching, in: self.webView).count
            }
            return event
        }
    }
    var fingers = 0 // fingers on the trackpad now (from its touch events)

    // Self-check: after QA_SNAPSHOT_WAIT seconds (default 3), QA_EVAL=<js> runs that script in the
    // page (async, `return` a value) and prints the result; QA_SNAPSHOT=/path.png saves a picture
    // of the window; then the app quits.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageLoaded = true
        waitingLinks.forEach(openLink); waitingLinks = []
        let env = ProcessInfo.processInfo.environment
        guard env["QA_SNAPSHOT"] != nil || env["QA_EVAL"] != nil else { return }
        let wait = Double(env["QA_SNAPSHOT_WAIT"] ?? "") ?? 3
        let snapshot = {
            guard let out = env["QA_SNAPSHOT"] else { return NSApp.terminate(nil) }
            webView.takeSnapshot(with: nil) { image, _ in
                if let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff) {
                    try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: out))
                }
                NSApp.terminate(nil)
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
            guard let script = env["QA_EVAL"] else { return snapshot() }
            // a self-test looks across every product: their photos are fetched into the page first (since 2026-12-06 the
            // page holds only the products it shows; mac/Photos.swift)
            let js = "if (typeof loadEveryProduct === \"function\") await loadEveryProduct();\n" + script
            webView.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
                print("QA_EVAL:", (try? result.get()).map { "\($0)" } ?? "error \(result)")
                fflush(stdout)
                DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: snapshot)
            }
        }
    }

    // Tells the page when a card arrives on the desk or the jobs file changes (the other Mac, a session), also while the
    // app is in the background, so a card pops up by itself. Since 2026-12-06 the folders are watched (the system says
    // when a file in them is added, removed or renamed), so nothing runs while nothing happens; a look once a minute
    // catches anything a watch could miss (iCloud bringing a file down).
    func watchDesk() {
        let look = { [weak self] in
            guard let self else { return }
            DispatchQueue.global(qos: .utility).async {
                let stamp = deskStamp()
                DispatchQueue.main.async {
                    let jobs = fileStamp(stateFile) // read here, beside the comparison: a save in between can't make it look changed
                    if jobs != 0, stateStamp != 0, jobs != stateStamp {
                        stateStamp = jobs
                        self.webView.evaluateJavaScript("stateChanged()")
                    }
                    guard stamp != self.deskSeen else { return }
                    self.deskSeen = stamp
                    self.webView.evaluateJavaScript("deskChanged()")
                }
            }
        }
        let jobsFile = FileWatch(stateFile, look)
        jobsWatch = jobsFile
        watches = [FolderWatch(deskDir, look), FolderWatch(stateFile.deletingLastPathComponent()) { jobsFile.rearm(); look() }]
        Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { _ in look() }
        look()
    }
    private var watches: [FolderWatch] = []
    private var jobsWatch: FileWatch?

    // Only the app's own page may load: a photo dropped on the window must not replace it.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "qa" ? .allow : .cancel)
    }
    // The page's process died: load it again rather than leave a blank window.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    // While the page loads again (Reload, an update), a link waits for it instead of getting lost.
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { pageLoaded = false }

    // Quitting (or closing the window) first lets the page write what is still waiting: a decision
    // made a moment ago, a note being typed, a reply to Claude. At most 2 s.
    var quitting = false
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard !quitting else { return .terminateNow }
        quitting = true
        var answered = false
        let finish = { if !answered { answered = true; NSApp.reply(toApplicationShouldTerminate: true) } }
        webView.callAsyncJavaScript("return await flushAll()", arguments: [:], in: nil, in: .page) { _ in finish() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: finish)
        return .terminateLater
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    // View menu: the page's own layout functions (web/layout.js).
    @objc func refreshAll(_ sender: Any?) { spinRefresh(true); webView.evaluateJavaScript("refreshAll()") }

    // The ↻ turns while a refresh runs, at least one whole turn, so she sees it happen. The page says when it starts and ends (`spin`); the button is redrawn turned, 60 times a second.
    var refreshButton: NSButton?
    private var spinTimer: Timer?, spinAngle: CGFloat = 0, spinUntil: CGFloat = .infinity
    private lazy var refreshImage = NSImage(systemSymbolName: "arrow.clockwise", accessibilityDescription: "Refresh") ?? NSImage()
    func spinRefresh(_ on: Bool) {
        guard let button = refreshButton else { return }
        if !on { spinUntil = max(360, (spinAngle / 360).rounded(.up) * 360); return }
        spinUntil = .infinity
        if spinTimer != nil { return }
        spinAngle = 0
        let timer = Timer(timeInterval: 1.0 / 60, repeats: true) { [weak self] t in
            guard let self else { return t.invalidate() }
            self.spinAngle += 7.5 // one turn in 0.8 s
            if self.spinAngle >= self.spinUntil {
                t.invalidate(); self.spinTimer = nil; self.spinAngle = 0; button.image = self.refreshImage
                return
            }
            button.image = turned(self.refreshImage, by: self.spinAngle)
        }
        RunLoop.main.add(timer, forMode: .common)
        spinTimer = timer
    }
    @objc func toggleBigView(_ sender: Any?) { webView.evaluateJavaScript("setBigView(!bigView)") }
    @objc func resetLayout(_ sender: Any?) { webView.evaluateJavaScript("resetLayout()") }
    @objc func showHelp(_ sender: Any?) { webView.evaluateJavaScript("showHelp()") }
    // ⌘Z: while drawing it takes back the last line (draw.js
    // menuUndo); anywhere else the usual undo, in the text box being typed in.
    @objc func undoAny(_ sender: Any?) {
        webView.evaluateJavaScript("typeof menuUndo === 'function' && menuUndo()") { r, _ in
            if (r as? Bool) != true { NSApp.sendAction(Selector(("undo:")), to: nil, from: sender) }
        }
    }
    // a menu item that does what a button in the page does (main.js menuAction; its name rides on the item)
    @objc func pageAction(_ sender: NSMenuItem) {
        guard let name = sender.representedObject as? String else { return }
        webView.evaluateJavaScript("typeof menuAction === 'function' && menuAction(\(jsonText(name)))")
    }
    @objc func toggleLists(_ sender: Any?) { webView.evaluateJavaScript("toggleColumn('jobs')") }
    @objc func toggleProducts(_ sender: Any?) { webView.evaluateJavaScript("toggleColumn('products')") }
    @objc func togglePhotoStrip(_ sender: Any?) { webView.evaluateJavaScript("toggleColumn('drawer')") }
    // Text size: the whole page bigger or smaller, remembered per Mac.
    func setTextSize(_ size: CGFloat) {
        webView.pageZoom = min(max(size, 0.7), 1.6)
        if !selfTest { UserDefaults.standard.set(Double(webView.pageZoom), forKey: "textSize") }
    }
    @objc func textBigger(_ sender: Any?) { setTextSize(webView.pageZoom + 0.1) }
    @objc func textSmaller(_ sender: Any?) { setTextSize(webView.pageZoom - 0.1) }
    @objc func textUsual(_ sender: Any?) { setTextSize(1) }
}

// A menu item for a button in the page, with the page's own key shown at the right.
// The key is only shown: the page handles it (main.js keydown), so typing in a box never fires a menu item and no key
// is done twice. Items with ⌘ keep a real key equivalent.
func pageItem(_ title: String, _ name: String, key: String = "", command: String = "") -> NSMenuItem {
    let item = NSMenuItem(title: title, action: #selector(AppDelegate.pageAction(_:)), keyEquivalent: command)
    item.representedObject = name
    if !key.isEmpty {
        let style = NSMutableParagraphStyle()
        style.tabStops = [NSTextTab(textAlignment: .right, location: 250)]
        let font = NSFont.menuFont(ofSize: 0)
        let text = NSMutableAttributedString(string: "\(title)\t", attributes: [.font: font, .paragraphStyle: style])
        text.append(NSAttributedString(string: key, attributes: [.font: font, .paragraphStyle: style, .foregroundColor: NSColor.secondaryLabelColor]))
        item.attributedTitle = text
    }
    return item
}
func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
    let top = NSMenuItem(), menu = NSMenu(title: title)
    items.forEach { menu.addItem($0) }
    top.submenu = menu
    return top
}

func buildMenu() -> NSMenu {
    let main = NSMenu()
    let appItem = NSMenuItem(); main.addItem(appItem)
    let appMenu = NSMenu()
    appMenu.addItem(pageItem("Setup…", "setup", command: ","))
    appMenu.addItem(.separator())
    appMenu.addItem(withTitle: "Quit QA Studio", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appItem.submenu = appMenu
    // Without an Edit menu, Cmd+C/V/Z do nothing inside text fields.
    let editItem = NSMenuItem(); main.addItem(editItem)
    let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Undo", action: #selector(AppDelegate.undoAny(_:)), keyEquivalent: "z") // ⌘Z: a drawn line while drawing, else the usual
    edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
    edit.addItem(.separator())
    edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    editItem.submenu = edit
    main.insertItem(submenu("File", [
        pageItem("Show in Finder", "reveal"), pageItem("Open in Preview", "open"), pageItem("Copy the SKU", "copySku"),
        .separator(), pageItem("Flag the Photo", "flag", key: shownKey("flag", "F")), pageItem("Write a Note", "note"),
        pageItem("About This Photo", "story"),
    ]), at: 1)
    let viewItem = NSMenuItem(); main.addItem(viewItem)
    let view = NSMenu(title: "View")
    view.addItem(withTitle: "Big View", action: #selector(AppDelegate.toggleBigView(_:)), keyEquivalent: "b")
    view.addItem(withTitle: "Show or Hide the Lists", action: #selector(AppDelegate.toggleLists(_:)), keyEquivalent: "1")
    view.addItem(withTitle: "Show or Hide the Products", action: #selector(AppDelegate.toggleProducts(_:)), keyEquivalent: "2")
    view.addItem(withTitle: "Show or Hide the Photo Strip", action: #selector(AppDelegate.togglePhotoStrip(_:)), keyEquivalent: "3")
    view.addItem(pageItem("Compact Layout", "headSize", command: "4")) // everything smaller, more room for the photos (2026-11-30)
    view.addItem(withTitle: "Usual Layout", action: #selector(AppDelegate.resetLayout(_:)), keyEquivalent: "")
    view.addItem(.separator())
    for item in [pageItem("Side by Side", "side", key: shownKey("side", "1")), pageItem("Slider", "swipe", key: shownKey("swipe", "2")), pageItem("See-through", "onion", key: shownKey("onion", "3")),
                 pageItem("Blink", "flicker", key: shownKey("flicker", "4")), pageItem("Differences", "diff", key: shownKey("diff", "5")), .separator(),
                 pageItem("Fit", "fit", key: "double-click"), pageItem("Real Pixels (100%)", "actual"), .separator(),
                 pageItem("Time Machine", "history", key: shownKey("history", "H")), pageItem("Older Version", "older", key: "↑"), pageItem("Newer Version", "newer", key: "↓"),
                 pageItem("Back to the Newest", "newest", key: shownKey("newest", "U")), .separator()] { view.addItem(item) }
    view.addItem(withTitle: "Bigger Text", action: #selector(AppDelegate.textBigger(_:)), keyEquivalent: "+")
    view.addItem(withTitle: "Smaller Text", action: #selector(AppDelegate.textSmaller(_:)), keyEquivalent: "-")
    view.addItem(withTitle: "Usual Text Size", action: #selector(AppDelegate.textUsual(_:)), keyEquivalent: "0")
    view.addItem(.separator())
    view.addItem(withTitle: "Refresh", action: #selector(AppDelegate.refreshAll(_:)), keyEquivalent: "r")
    view.addItem(withTitle: "Reload the Page", action: #selector(WKWebView.reload(_:)), keyEquivalent: "R")
    viewItem.submenu = view
    main.addItem(submenu("Photo", [
        pageItem("Looks Good", "good", key: shownKey("good", "G")), pageItem("Needs Work", "needs", key: shownKey("needs", "N")), pageItem("Skip", "skip"), .separator(),
        pageItem("Send to Claude", "send", key: "Return in the reply"), pageItem("Dismiss the Card", "dismiss"), .separator(),
        pageItem("Next Product", "nextItem", key: shownKey("nextItem", "J") + "  ↓"), pageItem("Previous Product", "prevItem", key: shownKey("prevItem", "K") + "  ↑"),
        pageItem("Next Photo", "nextPhoto", key: "→"), pageItem("Previous Photo", "prevPhoto", key: "←"),
        pageItem("Next Reference Photo", "nextRef", key: "⇧→"), pageItem("Previous Reference Photo", "prevRef", key: "⇧←"),
        pageItem("Auto: Left Follows the Right", "auto"), .separator(),
        pageItem("Reference Photo Back on the Left", "leftBack", key: "✕ on its name"), pageItem("The Usual Photo Back on the Right", "rightBack", key: "✕ on its name"),
    ]))
    main.addItem(submenu("Markup", [
        pageItem("Draw", "draw", key: shownKey("draw", "D")),
        pageItem("Red Pen", "pen0"), pageItem("Yellow Pen", "pen1"), pageItem("Green Pen", "pen2"), pageItem("Purple Pen", "pen3"), .separator(),
        pageItem("Undo the Last Line", "undoLine", key: "⌘Z"), pageItem("Clear the Drawing", "clear"), pageItem("Hide or Show the Drawings", "hideInk"),
        pageItem("Done Drawing", "draw", key: "Esc"), .separator(),
        pageItem("Line Up the Left Photo", "adjust", key: "click its name"), pageItem("Reset the Lining Up", "adjustReset"),
    ]))
    main.addItem(submenu("Help", [pageItem("Quick Tour", "tour"), pageItem("Explain as I Hover", "hoverHelp"), .separator(),
                                  pageItem("How to Use QA Studio", "help", key: shownKey("help", "?"), command: "/"), pageItem("Setup…", "setup", key: "⌘,")]))
    return main
}

// (here, after every setting above is set up) --scan <file>: the helper that walks the photo folders for the app and writes the photo file (Photos.swift), then exits
if let i = CommandLine.arguments.firstIndex(of: "--scan"), i + 1 < CommandLine.arguments.count {
    let started = Date(), found = scanPhotos()
    do { try writePhotoFile(found, scanned: Int(Date().timeIntervalSince1970), seconds: Date().timeIntervalSince(started), to: URL(fileURLWithPath: CommandLine.arguments[i + 1])) } catch { exit(1) }
    exit(0)
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(quietTest ? .accessory : .regular)
app.mainMenu = buildMenu()
app.run()
