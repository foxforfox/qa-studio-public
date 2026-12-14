// QA Studio, the Mac side: the bridge: every call the page makes.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let fn = body["fn"] as? String else {
            return replyHandler(nil, "bad message")
        }
        do {
            switch fn {
            case "loadState":
                // {"text": …}, or {"missing": true} on a first run. A file that is there but can't be
                // read (not downloaded from iCloud yet, offline) is an ERROR, never "missing": the page
                // must not start from a blank list and save over the real one.
                let waiting = stateFile.deletingLastPathComponent().appendingPathComponent(".\(stateFile.lastPathComponent).icloud")
                if FileManager.default.fileExists(atPath: waiting.path) { throw err("the jobs file is still coming down from iCloud") }
                guard FileManager.default.fileExists(atPath: stateFile.path) else { return replyHandler(["missing": true], nil) }
                let text = try String(contentsOf: stateFile, encoding: .utf8)
                stateStamp = fileStamp(stateFile)
                replyHandler(["text": text], nil)
            case "saveState":
                guard let json = body["json"] as? String, let data = json.data(using: .utf8),
                      ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any])?["lists"] is [Any] else { throw err("that is not a jobs file") }
                try FileManager.default.createDirectory(at: stateFile.deletingLastPathComponent(), withIntermediateDirectories: true)
                backupState()
                try json.write(to: stateFile, atomically: true, encoding: .utf8)
                stateStamp = fileStamp(stateFile)
                replyHandler(true, nil)
            case "ls":
                let start = FileManager.default.fileExists(atPath: deliveriesRoot.appendingPathComponent("AI_BULK/2026").path) ? deliveriesRoot.appendingPathComponent("AI_BULK/2026") : deliveriesRoot
                replyHandler(try listing(insideHome(body["path"] as? String) ?? start), nil)
            case "catalog":
                // The photos, as one short line per product (the photos themselves stay here: Photos.swift). `cached`: the
                // last scan from disk, at once; otherwise a fresh scan, answered "same" when nothing changed.
                let have = body["have"] as? String, cached = body["cached"] as? Bool == true
                // a page from before this change asks without `summary`: it gets the whole list, as it always did
                if body["summary"] as? Bool != true {
                    if cached { return replyHandler(try? String(contentsOf: catalogCache, encoding: .utf8), nil) }
                    DispatchQueue.global(qos: .userInitiated).async {
                        let scan = scanCatalog()
                        let reply = scan.sig == have ? "{\"same\":true,\"scanned\":\(scan.scanned)}" : scan.json
                        DispatchQueue.main.async { replyHandler(reply, nil) }
                    }
                    return
                }
                Photos.shared.queue.async {
                    let p = Photos.shared
                    if cached {
                        let reply = p.sig.isEmpty && !p.open() ? nil : p.summary()
                        return DispatchQueue.main.async { replyHandler(reply, nil) }
                    }
                    _ = p.rescan()
                    let reply = p.sig.isEmpty ? nil : p.sig == have ? "{\"same\":true,\"scanned\":\(p.scanned)}" : p.summary()
                    DispatchQueue.main.async { replyHandler(reply, nil) }
                }
            case "productFiles":
                let skus = body["skus"] as? [String] ?? []
                Photos.shared.queue.async { let json = Photos.shared.files(skus); DispatchQueue.main.async { replyHandler(json, nil) } }
            case "photoInfo":
                let paths = body["paths"] as? [String] ?? [], copies = body["copies"] as? [[String: Any]] ?? []
                Photos.shared.queue.async { let json = Photos.shared.info(paths, copies: copies); DispatchQueue.main.async { replyHandler(json, nil) } }
            case "folderProducts":
                guard let dir = insideHome(body["dir"] as? String) else { throw err("outside home") }
                Photos.shared.queue.async { let skus = Photos.shared.products(in: dir.path); DispatchQueue.main.async { replyHandler(skus, nil) } }
            case "reveal", "open":
                guard let f = insideHome(body["path"] as? String) else { throw err("outside home") }
                if fn == "reveal" { NSWorkspace.shared.activateFileViewerSelecting([f]) } else { NSWorkspace.shared.open(f) }
                replyHandler(true, nil)
            case "mark":
                guard let f = insideHome(body["path"] as? String), let tag = body["tag"] as? String else { throw err("bad mark") }
                try setTag(f.path, tag, on: body["on"] as? Bool ?? true)
                replyHandler(finderMeta(f.path), nil)
            case "comment":
                guard let f = insideHome(body["path"] as? String) else { throw err("outside home") }
                let viaFinder = try setComment(f.path, body["text"] as? String ?? "")
                replyHandler(["meta": finderMeta(f.path), "viaFinder": viaFinder], nil)
            case "brief", "pullOut":
                guard let name = body["name"] as? String, let text = body["text"] as? String else { throw err("bad brief") }
                let file = try writeBrief(name: name, text: text)
                let say = (body["say"] as? String ?? "").components(separatedBy: .newlines).joined(separator: " ").trimmingCharacters(in: .whitespaces)
                let line = say.isEmpty ? file.path : "\(say) \(file.path)" // one line, the path last: a Terminal must not get a Return
                let dragging = fn == "pullOut" && (NSApp.delegate as? AppDelegate)?.pullOut(file, saying: line) == true
                replyHandler(["path": file.path, "line": line, "dragging": dragging], nil)
            case "story":
                guard let dirs = body["dirs"] as? [String] else { throw err("bad story") }
                DispatchQueue.global(qos: .userInitiated).async {
                    let json = storyNotes(dirs)
                    DispatchQueue.main.async { replyHandler(json, nil) }
                }
            case "poses":
                // { path: "front" | "side" | "back" | "detail" | "" } for photos inside the home folder (poseAngle)
                guard let paths = body["paths"] as? [String] else { throw err("bad poses") }
                DispatchQueue.global(qos: .userInitiated).async {
                    var out: [String: String] = [:]
                    for p in paths.prefix(80) where insideHome(p) != nil { out[p] = poseAngle(p) }
                    DispatchQueue.main.async { replyHandler(out, nil) }
                }
            case "settings":
                replyHandler(settingsForPage(), nil)
            case "saveSettings":
                // the Setup window's Save: checked and written, then the app starts again with them (not in a self-test)
                guard let s = body["settings"] as? [String: Any] else { throw err("bad settings") }
                if let problem = saveSettings(s) { return replyHandler(nil, problem) }
                replyHandler(true, nil)
                if !selfTest {
                    let reopen = Process()
                    reopen.executableURL = URL(fileURLWithPath: "/bin/sh")
                    reopen.arguments = ["-c", "sleep 1.5; open \"$HOME/Applications/QA Studio.app\""]
                    try? reopen.run()
                    NSApp.terminate(nil)
                }
            case "saveKeys":
                // Setup › Keys: saved at once, the menus built again to show them; no restart
                if let problem = saveKeys(body["keys"]) { return replyHandler(nil, problem) }
                NSApp.mainMenu = buildMenu()
                replyHandler(true, nil)
            case "pickFolder":
                // a folder chosen in the Mac's own panel, for the Setup window
                let panel = NSOpenPanel()
                panel.canChooseDirectories = true; panel.canChooseFiles = false; panel.allowsMultipleSelection = false
                panel.canCreateDirectories = true
                panel.prompt = "Use this folder"
                if let at = body["at"] as? String { panel.directoryURL = URL(fileURLWithPath: at, isDirectory: true) }
                panel.begin { r in replyHandler(r == .OK ? panel.url?.path : nil, nil) }
            case "folder":
                guard let dir = body["dir"] as? String else { throw err("bad folder") }
                DispatchQueue.global(qos: .userInitiated).async {
                    let json = try? folderPhotos(dir)
                    DispatchQueue.main.async { json == nil ? replyHandler(nil, "that folder can't be read") : replyHandler(json, nil) }
                }
            case "inkList":
                DispatchQueue.global(qos: .userInitiated).async {
                    let json = inkList()
                    DispatchQueue.main.async { replyHandler(json, nil) }
                }
            case "inkSave":
                guard let photo = insideHome(body["path"] as? String), imageExt.contains(photo.pathExtension.lowercased()),
                      let text = (body["strokes"] as? String)?.data(using: .utf8),
                      let strokes = (try? JSONSerialization.jsonObject(with: text)) as? [Any] else { throw err("bad drawing") }
                let jpeg = (body["jpeg"] as? String).flatMap { $0.isEmpty ? nil : Data(base64Encoded: $0) }
                replyHandler(["marked": try inkSave(photo, strokes: strokes, jpeg: jpeg)], nil)
            case "inkMove":
                guard let from = body["from"] as? String, let to = body["to"] as? String, !from.isEmpty, !to.isEmpty else { throw err("bad move") }
                replyHandler(["marked": try inkMove(from: from, to: to)], nil)
            case "desk":
                DispatchQueue.global(qos: .userInitiated).async {
                    let json = deskCards()
                    DispatchQueue.main.async { replyHandler(json, nil) }
                }
            case "deskSave":
                guard let id = body["id"] as? String, cardName.firstMatch(in: id, range: NSRange(id.startIndex..., in: id)) != nil,
                      let json = body["json"] as? String else { throw err("bad card") }
                try FileManager.default.createDirectory(at: deskDir, withIntermediateDirectories: true)
                try json.write(to: deskDir.appendingPathComponent(id + ".json"), atomically: true, encoding: .utf8)
                replyHandler(true, nil)
            case "openLink":
                guard let text = body["url"] as? String, let link = URL(string: text),
                      linkSchemes.contains(link.scheme?.lowercased() ?? "") else { throw err("not a link QA Studio opens") }
                NSWorkspace.shared.open(link)
                replyHandler(true, nil)
            case "attention":
                // Claude sent something: bounce in the Dock, and come to the front if the card asks.
                if !quietTest { NSApp.requestUserAttention(.informationalRequest) }
                if body["front"] as? Bool == true, !quietTest {
                    NSApp.activate(ignoringOtherApps: true)
                    NSApp.windows.first?.makeKeyAndOrderFront(nil)
                }
                replyHandler(true, nil)
            case "version":
                // What is being served, and whether something newer is waiting (asked at launch and on refocus).
                var info = chooseWeb().info
                let now = chooseWeb().dir
                info["newer"] = now.path != pages.web.path || (pages.served != "" && webStamp(now) != pages.served)
                info["stamp"] = pages.served
                replyHandler(info, nil)
            case "reloadWeb":
                pages.web = chooseWeb().dir
                pages.served = webStamp(pages.web)
                replyHandler(true, nil)
                (NSApp.delegate as? AppDelegate)?.webView.reload()
            case "update":
                // Build the newer app from the synced source, then reopen. Nothing is replaced unless it compiled (build.sh).
                DispatchQueue.global(qos: .userInitiated).async {
                    let build = Process(), out = Pipe()
                    build.executableURL = URL(fileURLWithPath: "/bin/sh")
                    build.arguments = [sourceDir.appendingPathComponent("build.sh").path]
                    build.currentDirectoryURL = sourceDir
                    build.standardOutput = out; build.standardError = out
                    do { try build.run() } catch { return DispatchQueue.main.async { replyHandler(nil, "The update could not start: \(error.localizedDescription)") } }
                    let said = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
                    build.waitUntilExit()
                    DispatchQueue.main.async {
                        guard build.terminationStatus == 0 else { return replyHandler(nil, "The update did not build. \(said.suffix(240))") }
                        replyHandler(true, nil)
                        let reopen = Process()
                        reopen.executableURL = URL(fileURLWithPath: "/bin/sh")
                        reopen.arguments = ["-c", "sleep 1.5; open \"$HOME/Applications/QA Studio.app\""]
                        try? reopen.run()
                        NSApp.terminate(nil)
                    }
                }
            case "spin":
                (NSApp.delegate as? AppDelegate)?.spinRefresh(body["on"] as? Bool ?? false)
                replyHandler(true, nil)
            case "copy":
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(body["text"] as? String ?? "", forType: .string)
                replyHandler(true, nil)
            case "verdicts":
                guard let rows = body["rows"] as? [[String: Any]] else { throw err("bad verdicts") }
                guard outboxFile != nil else { return replyHandler(["queued": 0, "repeated": 0, "outside": 0, "failed": 0], nil) }
                // Hashing reads whole photos (a Dropbox file may have to download first): off the main thread.
                hashQueue.async {
                    let prepared = prepareVerdicts(rows)
                    Studio.shared.queue.async {
                        let added = Studio.shared.add(prepared.items)
                        let reply: [String: Any] = ["queued": added.queued, "repeated": added.repeated, "outside": prepared.outside, "failed": prepared.failed + added.failed]
                        DispatchQueue.main.async { replyHandler(reply, nil) }
                    }
                }
            case "studio":
                // How the outbox stands, for the small line in the sidebar. Off the main thread: the queue may be asking the Keychain.
                Studio.shared.queue.async {
                    let status = Studio.shared.status()
                    DispatchQueue.main.async { replyHandler(status, nil) }
                }
            default:
                throw err("unknown \(fn)")
            }
        } catch {
            replyHandler(nil, error.localizedDescription)
        }
    }

    func err(_ s: String) -> NSError { NSError(domain: "QAStudio", code: 1, userInfo: [NSLocalizedDescriptionKey: s]) }

    func listing(_ dir: URL) throws -> String {
        let keys: [URLResourceKey] = [.isDirectoryKey, .contentModificationDateKey]
        let items = try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles])
        var entries: [[String: Any]] = []
        for u in items.sorted(by: { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }) {
            let v = try? u.resourceValues(forKeys: Set(keys))
            let isDir = v?.isDirectory ?? false
            if !isDir && !imageExt.contains(u.pathExtension.lowercased()) { continue }
            entries.append(["name": u.lastPathComponent, "path": u.path, "dir": isDir,
                            "mtime": v?.contentModificationDate?.timeIntervalSince1970 ?? 0])
        }
        let out: [String: Any] = [
            "path": dir.path,
            "parent": dir.path == home.path ? NSNull() : dir.deletingLastPathComponent().path,
            "entries": entries,
            "roots": photoRoots.map { ["name": $0["name"]!, "path": $0["path"]!] },
        ]
        return String(data: try JSONSerialization.data(withJSONObject: out), encoding: .utf8)!
    }
}

// A link from a chat: qastudio://S9000003 (or several SKUs, or qastudio://open?sku=S…&card=<id>) brings the
// app forward on that product, next to the reference photo. Only SKUs and a card id are read out of the link.
let linkSku = try! NSRegularExpression(pattern: "(?<![A-Za-z0-9])S\\d{6,7}(?!\\d)", options: [.caseInsensitive]) // a link's host may arrive in lower case
func linkRequest(_ url: URL) -> String? {
    let text = url.absoluteString.removingPercentEncoding ?? url.absoluteString
    let skus = linkSku.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap { Range($0.range, in: text).map { String(text[$0]).uppercased() } }
    guard !skus.isEmpty else { return nil }
    let card = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "card" }?.value ?? ""
    let safeCard = cardName.firstMatch(in: card, range: NSRange(card.startIndex..., in: card)) != nil ? card : ""
    guard let d = try? JSONSerialization.data(withJSONObject: ["skus": skus, "card": safeCard]), let json = String(data: d, encoding: .utf8) else { return nil }
    return json
}
