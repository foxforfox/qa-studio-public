// QA Studio, the Mac side: staying up to date: which copy of the page to show, Reload and Update, the refresh symbol.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// ---- Staying up to date without the Terminal ----
// An icon turned clockwise about its centre (the spinning refresh button). Still a template, so it keeps its tint.
func turned(_ image: NSImage, by degrees: CGFloat) -> NSImage {
    let size = image.size
    let out = NSImage(size: size, flipped: false) { rect in
        let t = NSAffineTransform()
        t.translateX(by: size.width / 2, yBy: size.height / 2)
        t.rotate(byDegrees: -degrees)
        t.translateX(by: -size.width / 2, yBy: -size.height / 2)
        t.concat()
        image.draw(in: rect)
        return true
    }
    out.isTemplate = image.isTemplate
    return out
}

// The source folder (iCloud, both Macs) carries release.json, written by release.sh only after every
// test passed: { "api": the level of this file the page needs, "web": a stamp of the web/ folder }.
//  · same api, newer web   → the app serves the page straight from the synced web/ folder: page changes
//    arrive on the other Mac by themselves (the stamp must match, so a half-synced folder is never used);
//  · higher api            → this file changed too: the page offers "Update", which runs build.sh here
//    and reopens the app.
// Raise apiLevel whenever the page starts needing something new from this file.
let apiLevel = 20 // 20: the photos stay in the Mac app (Photos.swift: summary, productFiles, photoInfo, folderProducts); 19: View › Compact Header (⌘4)
// The folder the app was built from (build.sh writes it into the app), so Update works from any copy of the source.
let sourceDir = (Bundle.main.object(forInfoDictionaryKey: "QASourceDir") as? String).map { URL(fileURLWithPath: $0, isDirectory: true) }
    ?? workFolder
let bundledWeb = Bundle.main.resourceURL!.appendingPathComponent("web")
let selfTest = ProcessInfo.processInfo.environment["QA_STATE"] != nil   // tests always run the app's own page
// A self-test stays out of the way: no Dock
// icon, never activated, its window opened behind every other window. QA_FRONT=1 brings it forward as before
// (tests/pull.sh drives it with the real mouse).
let quietTest = selfTest && ProcessInfo.processInfo.environment["QA_FRONT"] == nil

/// A stamp of a folder of page files: changes when any file's name or bytes change. (release.sh makes the same one.)
func webStamp(_ dir: URL) -> String {
    let files = ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [])
        .filter { !$0.lastPathComponent.hasPrefix(".") }.sorted { $0.lastPathComponent < $1.lastPathComponent }
    var all = ""
    for f in files {
        guard let d = try? Data(contentsOf: f) else { continue }
        all += f.lastPathComponent + "\n" + SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() + "\n"
    }
    return SHA256.hash(data: Data(all.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
}
func release() -> (api: Int, web: String)? {
    guard let d = try? Data(contentsOf: sourceDir.appendingPathComponent("release.json")),
          let r = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
          let api = r["api"] as? Int, let web = r["web"] as? String else { return nil }
    return (api, web)
}
/// The folder the page is served from right now, and what the page should offer.
func chooseWeb() -> (dir: URL, info: [String: Any]) {
    var info: [String: Any] = ["api": apiLevel, "web": "app", "update": false]
    guard !selfTest, let r = release() else { return (bundledWeb, info) }
    if r.api > apiLevel { info["update"] = true; return (bundledWeb, info) }
    let synced = sourceDir.appendingPathComponent("web")
    if r.api == apiLevel, r.web != webStamp(bundledWeb), r.web == webStamp(synced) { info["web"] = "synced"; return (synced, info) }
    return (bundledWeb, info)
}
