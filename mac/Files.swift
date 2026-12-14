// QA Studio, the Mac side: files beside the photos: drawings, the records of how a photo was made, the brief.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// Drawings: what she drew on a photo. One <name>.json (the lines, as fractions of the photo) and one
// <name>.jpg (the photo with the lines on it, for a Claude session to look at) per photo, beside the
// jobs file, so both Macs share them. The name is a hash of the photo's path.
let inkDir = stateFile.deletingLastPathComponent().appendingPathComponent("drawings")
func inkName(_ path: String) -> String {
    SHA256.hash(data: Data(path.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
}
/// The small records kept beside the photos, for "About this photo": what was sent to fal (the prompt that
/// says what is wrong), what a finishing step did, a check's result, an edit request. Only these four file
/// names are ever read, only in the folders asked for, and long ones are cut.
let storyFiles = ["what was sent.txt", "what was done.txt", "checklist.txt", "edit.json"]
func storyNotes(_ dirs: [String]) -> String {
    var out: [[String: Any]] = []
    for raw in dirs.prefix(600) {
        guard let dir = insideHome(raw) else { continue }
        for name in storyFiles {
            let f = dir.appendingPathComponent(name)
            guard let data = FileManager.default.contents(atPath: f.path), !data.isEmpty, data.count < 400_000,
                  let text = String(data: data, encoding: .utf8) else { continue }
            let m = (try? f.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate?.timeIntervalSince1970 ?? 0
            out.append(["dir": raw, "name": name, "text": String(text.prefix(20_000)), "m": Int(m)])
        }
    }
    return (try? JSONSerialization.data(withJSONObject: out)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
}

// ---- The brief: a product pulled out of the window ----
// The page writes the text (web/brief.js); this side keeps it as a file and starts a real drag that carries ONE LINE
// OF TEXT ending in the file's path, not the file: a chat box or a Terminal gets the line typed in, nothing is attached or
// uploaded, and the line itself says to read her notes first. Briefs live per Mac in
// Application Support, never in iCloud or Dropbox; a self-test writes beside its scratch jobs file. One file per
// product: pulling it out again replaces it.
let briefDir = selfTest ? stateFile.deletingLastPathComponent().appendingPathComponent("briefs")
    : home.appendingPathComponent("Library/Application Support/io.github.foxforfox.qastudio/briefs")
func writeBrief(name: String, text: String) throws -> URL {
    let safe = name.components(separatedBy: CharacterSet(charactersIn: "/:\\\n").union(.controlCharacters)).joined(separator: " ").trimmingCharacters(in: .whitespaces)
    guard !safe.isEmpty, !safe.hasPrefix(".") else { throw NSError(domain: "qa", code: 1, userInfo: [NSLocalizedDescriptionKey: "bad brief name"]) }
    try FileManager.default.createDirectory(at: briefDir, withIntermediateDirectories: true)
    let file = briefDir.appendingPathComponent(String(safe.prefix(120)) + ".md")
    try text.write(to: file, atomically: true, encoding: .utf8)
    return file
}

/// Every saved drawing as one JSON array.
func inkList() -> String {
    let files = ((try? FileManager.default.contentsOfDirectory(at: inkDir, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "json" }
    let all = files.compactMap { f -> String? in
        guard let d = try? Data(contentsOf: f), (try? JSONSerialization.jsonObject(with: d)) is [String: Any] else { return nil }
        return String(data: d, encoding: .utf8)
    }
    return "[" + all.joined(separator: ",") + "]"
}
/// Writes a photo's drawing (or removes it when there are no lines left). Returns the marked-up copy's path, "" if none.
func inkSave(_ photo: URL, strokes: [Any], jpeg: Data?) throws -> String {
    let base = inkDir.appendingPathComponent(inkName(photo.path))
    let json = base.appendingPathExtension("json"), picture = base.appendingPathExtension("jpg")
    let fm = FileManager.default
    if strokes.isEmpty {
        try? fm.removeItem(at: json); try? fm.removeItem(at: picture)
        return ""
    }
    try fm.createDirectory(at: inkDir, withIntermediateDirectories: true)
    if let jpeg { try jpeg.write(to: picture, options: .atomic) }
    let marked = fm.fileExists(atPath: picture.path) ? picture.path : ""
    // m + size = the version of the photo drawn on (2026-11-24): a new picture saved later under the same name
    // does not get these lines; the page moves them to the old copy, or keeps them as "on an earlier version".
    let size = ((try? fm.attributesOfItem(atPath: photo.path))?[.size] as? NSNumber)?.intValue ?? 0
    let record: [String: Any] = ["path": photo.path, "strokes": strokes, "marked": marked, "at": Int(Date().timeIntervalSince1970),
                                 "m": fileStamp(photo), "size": size]
    try JSONSerialization.data(withJSONObject: record).write(to: json, options: .atomic)
    return marked
}
/// Files a drawing under another path: the old copy of a photo that was replaced, or "<path>#<version>" for a
/// drawing on a version that is gone. Returns the marked-up copy's new path.
func inkMove(from: String, to: String) throws -> String {
    let fm = FileManager.default
    let old = inkDir.appendingPathComponent(inkName(from)), new = inkDir.appendingPathComponent(inkName(to))
    guard let d = try? Data(contentsOf: old.appendingPathExtension("json")),
          var record = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return "" }
    var marked = ""
    if fm.fileExists(atPath: old.appendingPathExtension("jpg").path) {
        try? fm.removeItem(at: new.appendingPathExtension("jpg"))
        try fm.moveItem(at: old.appendingPathExtension("jpg"), to: new.appendingPathExtension("jpg"))
        marked = new.appendingPathExtension("jpg").path
    }
    record["path"] = to
    record["marked"] = marked
    try JSONSerialization.data(withJSONObject: record).write(to: new.appendingPathExtension("json"), options: .atomic)
    try? fm.removeItem(at: old.appendingPathExtension("json"))
    return marked
}
