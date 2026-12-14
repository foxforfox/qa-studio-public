// QA Studio, the Mac side: the desk: the cards Claude sends over; which photos the page may read.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// The desk: one small JSON card per thing Claude sends over (qa_show.py writes them, the page
// writes the answer back into the same file). In iCloud, so a session on one Mac reaches the app
// on the other. QA_DESK=/scratch/desk points a self-test somewhere else.
let deskDir = ProcessInfo.processInfo.environment["QA_DESK"].map { URL(fileURLWithPath: $0, isDirectory: true) }
    ?? dataDir.appendingPathComponent("desk")
let cardName = try! NSRegularExpression(pattern: "^[A-Za-z0-9_-]{1,80}$")
let linkSchemes: Set<String> = ["https", "claude", "claude-cli"] // the only links the page may open

func deskFiles() -> [URL] {
    ((try? FileManager.default.contentsOfDirectory(at: deskDir, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [])
        .filter { $0.pathExtension == "json" }
}
/// Every card as one JSON array; a file that is not a JSON object is left out.
func deskCards() -> String {
    let cards = deskFiles().compactMap { f -> String? in
        // A card's id must be its file's name (letters, digits, - and _): the page builds selectors
        // from it and the tool builds paths from it, so nothing else is let in.
        let stem = f.deletingPathExtension().lastPathComponent
        guard cardName.firstMatch(in: stem, range: NSRange(stem.startIndex..., in: stem)) != nil,
              let d = try? Data(contentsOf: f), let card = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
              card["id"] as? String == stem else { return nil }
        return String(data: d, encoding: .utf8)
    }
    return "[" + cards.joined(separator: ",") + "]"
}
/// Changes whenever a card is added, removed or rewritten.
func deskStamp() -> String {
    deskFiles().map { "\($0.lastPathComponent)@\((try? $0.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate?.timeIntervalSince1970 ?? 0)" }
        .sorted().joined(separator: "|")
}
let imageExt: Set<String> = ["png", "jpg", "jpeg", "webp", "tif", "tiff", "gif", "heic"]

/// A path under the home folder, or nil. Everything the page asks for goes through this.
func insideHome(_ raw: String?) -> URL? {
    guard let raw, !raw.isEmpty else { return nil }
    let url = URL(fileURLWithPath: (raw as NSString).expandingTildeInPath).standardizedFileURL.resolvingSymlinksInPath()
    let h = home.resolvingSymlinksInPath().path
    return url.path == h || url.path.hasPrefix(h + "/") ? url : nil
}
