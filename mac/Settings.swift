// QA Studio, the Mac side: where things live on this Mac, as the gear's Setup window sets it.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// One small file per Mac and person, ~/Library/Application Support/QA Studio/settings.json (QA_SETTINGS=<file> in the
// tests, so they never touch the real one). No file = the usual folders: ~/Library/CloudStorage/Dropbox and iCloud Drive/QA Studio.
//   roots  [{ name, path, role }]: where the photos are. role "deliveries" = a delivery folder layout (a camera shoot
//          there holds reference photos, an AI session folder holds finished work); "working" = edits, renders, work in
//          progress (iCloud)
//   data   the folder for the jobs file, the desk (cards from Claude) and the drawings; shared between Macs = in iCloud
//   words  { ref, final, scrap, older }: extra folder names the sorting goes by, on top of the built-in ones (catalog.js)
// Read once at start; the Setup window saves and restarts the app (Bridge "saveSettings").
let settingsFile = ProcessInfo.processInfo.environment["QA_SETTINGS"].map { URL(fileURLWithPath: $0) }
    ?? home.appendingPathComponent("Library/Application Support/QA Studio/settings.json")
let savedSettings: [String: Any] = ((try? Data(contentsOf: settingsFile)).flatMap { try? JSONSerialization.jsonObject(with: $0) }) as? [String: Any] ?? [:]
let rootRoles: Set<String> = ["deliveries", "working"]
let defaultRoots: [[String: String]] = [["name": "Dropbox", "path": dropboxRoot.path, "role": "deliveries"],
                                        ["name": "iCloud", "path": workFolder.path, "role": "working"]]
// A self-test with a scratch Dropbox (QA_DROPBOX) always uses that and iCloud, whatever is saved.
let photoRoots: [[String: String]] = {
    if ProcessInfo.processInfo.environment["QA_DROPBOX"] != nil { return defaultRoots }
    let saved = (savedSettings["roots"] as? [[String: String]] ?? []).filter { r in
        guard let p = r["path"], let role = r["role"], rootRoles.contains(role) else { return false }
        var dir: ObjCBool = false
        return FileManager.default.fileExists(atPath: p, isDirectory: &dir) && dir.boolValue
    }
    return saved.isEmpty ? defaultRoots : saved
}()
// The Dropbox the studio's verdicts and the folder picker start from: the first "deliveries" folder.
let deliveriesRoot = URL(fileURLWithPath: photoRoots.first { $0["role"] == "deliveries" }?["path"] ?? dropboxRoot.path, isDirectory: true)
let dataDir = (savedSettings["data"] as? String).map { URL(fileURLWithPath: $0, isDirectory: true) }
    ?? workFolder.appendingPathComponent("data")
let extraWords: [String: [String]] = (savedSettings["words"] as? [String: [String]] ?? [:]).filter { ["ref", "final", "scrap", "older"].contains($0.key) }

// What the Setup window shows: the settings in use, where they come from, and folders that look like a Dropbox or
// iCloud Drive on this Mac, to pick from.
func settingsForPage() -> [String: Any] {
    let fm = FileManager.default
    var found: [[String: String]] = []
    let cloud = home.appendingPathComponent("Library/CloudStorage")
    // plainly "Dropbox" (2026-11-24: the button names no company); a second one "Dropbox 2"
    for name in ((try? fm.contentsOfDirectory(atPath: cloud.path)) ?? []).sorted() where name.lowercased().hasPrefix("dropbox") {
        found.append(["name": found.isEmpty ? "Dropbox" : "Dropbox \(found.count + 1)", "path": cloud.appendingPathComponent(name).path, "role": "deliveries"])
    }
    let drive = home.appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs")
    if fm.fileExists(atPath: drive.path) { found.append(["name": "iCloud Drive", "path": drive.path, "role": "working"]) }
    // what is saved now (after a Save it is what the app uses once it has started again), else what is in use
    let onDisk = ((try? Data(contentsOf: settingsFile)).flatMap { try? JSONSerialization.jsonObject(with: $0) }) as? [String: Any] ?? [:]
    return ["roots": onDisk["roots"] ?? photoRoots, "data": onDisk["data"] ?? dataDir.path, "words": onDisk["words"] ?? extraWords, "keys": onDisk["keys"] ?? [:],
            "file": settingsFile.path, "home": home.path, "saved": !onDisk.isEmpty, "defaults": ["roots": defaultRoots, "data": workFolder.appendingPathComponent("data").path],
            "found": found]
}

// Checks what the Setup window sends and writes it. Every folder must exist inside the home folder; the data folder
// is made if it is missing. Returns the error to show, or nil.
func saveSettings(_ s: [String: Any]) -> String? {
    let fm = FileManager.default
    guard let roots = s["roots"] as? [[String: String]], !roots.isEmpty else { return "Add at least one folder with photos." }
    for r in roots {
        guard let p = r["path"], insideHome(p) != nil else { return "\(r["path"] ?? "A folder") is not in your home folder." }
        var dir: ObjCBool = false
        guard fm.fileExists(atPath: p, isDirectory: &dir), dir.boolValue else { return "\(p) is not a folder on this Mac." }
        guard let role = r["role"], rootRoles.contains(role) else { return "Say what \((p as NSString).lastPathComponent) holds." }
    }
    guard let data = s["data"] as? String, insideHome(data) != nil else { return "The data folder must be in your home folder." }
    do { try fm.createDirectory(atPath: data, withIntermediateDirectories: true) } catch { return "The data folder can't be made: \(error.localizedDescription)" }
    let words = (s["words"] as? [String: [String]] ?? [:]).mapValues { $0.map { $0.trimmingCharacters(in: .whitespaces).lowercased() }.filter { !$0.isEmpty } }
    let out: [String: Any] = ["roots": roots.map { ["name": $0["name"] ?? ($0["path"]! as NSString).lastPathComponent, "path": $0["path"]!, "role": $0["role"]!] },
                              "data": data, "words": words, "keys": cleanKeys(s["keys"]) ?? savedKeys()]
    do {
        try fm.createDirectory(at: settingsFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONSerialization.data(withJSONObject: out, options: [.prettyPrinted, .sortedKeys]).write(to: settingsFile, options: .atomic)
    } catch { return "The settings can't be saved: \(error.localizedDescription)" }
    return nil
}

// The keys she set in Setup › Keys: { action: one character }, only the ones she changed; the page uses them (main.js KEY_DEFAULTS) and
// the menus show them (shownKey). Saved without a restart: the menus are built again at once.
func cleanKeys(_ raw: Any?) -> [String: String]? {
    guard let keys = raw as? [String: String] else { return nil }
    return keys.filter { $0.key.range(of: "^[A-Za-z]{1,20}$", options: .regularExpression) != nil && $0.value.count == 1 }.mapValues { $0.lowercased() }
}
func savedKeys() -> [String: String] {
    let onDisk = ((try? Data(contentsOf: settingsFile)).flatMap { try? JSONSerialization.jsonObject(with: $0) }) as? [String: Any] ?? [:]
    return cleanKeys(onDisk["keys"]) ?? [:]
}
func saveKeys(_ raw: Any?) -> String? {
    guard let keys = cleanKeys(raw) else { return "Those keys can't be saved." }
    var onDisk = ((try? Data(contentsOf: settingsFile)).flatMap { try? JSONSerialization.jsonObject(with: $0) }) as? [String: Any] ?? [:]
    onDisk["keys"] = keys
    do {
        try FileManager.default.createDirectory(at: settingsFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONSerialization.data(withJSONObject: onDisk, options: [.prettyPrinted, .sortedKeys]).write(to: settingsFile, options: .atomic)
    } catch { return "The keys can't be saved: \(error.localizedDescription)" }
    return nil
}
// A key as the menus show it: hers if she set one, else the usual.
func shownKey(_ action: String, _ usual: String) -> String { savedKeys()[action].map { $0.uppercased() } ?? usual }
