// QA Studio, the Mac side: Finder tags and comments; scanning the photo folders.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// ---- Finder tags and comments ----
// Stored as extended attributes, the same format Finder and tag scripts use:
// tags = binary plist list of "Name\n<colour number>", comment = binary plist string.
// Meanings: Yellow = come back to it, a FILE's comment = the change to make.
let tagsAttr = "com.apple.metadata:_kMDItemUserTags"
let commentAttr = "com.apple.metadata:kMDItemFinderComment"
let tagColour = ["Gray": 1, "Green": 2, "Purple": 3, "Blue": 4, "Yellow": 5, "Red": 6, "Orange": 7]

func readAttr(_ path: String, _ name: String) -> Any? {
    let n = getxattr(path, name, nil, 0, 0, 0)
    guard n > 0 else { return nil }
    var buf = [UInt8](repeating: 0, count: n)
    guard getxattr(path, name, &buf, n, 0, 0) == n else { return nil }
    return try? PropertyListSerialization.propertyList(from: Data(buf), format: nil)
}

func writeAttr(_ path: String, _ name: String, _ value: Any?) throws {
    guard let value else { removexattr(path, name, 0); return }
    let data = try PropertyListSerialization.data(fromPropertyList: value, format: .binary, options: 0)
    let r = data.withUnsafeBytes { setxattr(path, name, $0.baseAddress, data.count, 0, 0) }
    if r != 0 { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
}

let tagName = { (raw: String) in String(raw.split(separator: "\n", omittingEmptySubsequences: false).first ?? "") }

/// {"t": ["Yellow"], "c": "comment"}, with empty parts left out.
func finderMeta(_ path: String) -> [String: Any] {
    var m: [String: Any] = [:]
    let tags = (readAttr(path, tagsAttr) as? [String] ?? []).map(tagName).filter { !$0.isEmpty }
    if !tags.isEmpty { m["t"] = tags }
    if let c = readAttr(path, commentAttr) as? String, !c.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { m["c"] = c }
    return m
}

/// Adds or removes one tag and keeps the others.
func setTag(_ path: String, _ tag: String, on: Bool) throws {
    var tags = (readAttr(path, tagsAttr) as? [String] ?? []).filter { tagName($0) != tag }
    if on { tags.append(tagColour[tag].map { "\(tag)\n\($0)" } ?? tag) }
    try writeAttr(path, tagsAttr, tags.isEmpty ? nil : tags)
}

/// Finder comment through Finder itself, so Get Info shows it.
/// If Finder can't be asked (Automation not allowed), the attribute alone is written: returns false.
func setComment(_ path: String, _ text: String) throws -> Bool {
    let lit = { (s: String) in "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
        .replacingOccurrences(of: "\n", with: "\" & linefeed & \"") + "\"" }
    var error: NSDictionary?
    NSAppleScript(source: "tell application \"Finder\" to set comment of (POSIX file \(lit(path)) as alias) to \(lit(text))")?
        .executeAndReturnError(&error)
    if error == nil { return true }
    try writeAttr(path, commentAttr, text.isEmpty ? nil : text)
    return false
}

/// Every image under Dropbox and iCloud whose path names a SKU (S + 6 or 7 digits), plus new
/// versions that name none (see below),
/// with its Finder tags and comment, plus every SKU folder that carries a tag or comment.
/// The page sorts the images into references, delivered and work.
/// `sig` names the result: two scans that found the same things have the same sig, so the page
/// can be told "same" and redraw nothing.
func scanCatalog() -> (sig: String, scanned: Int, json: String) {
    let sku = try! NSRegularExpression(pattern: "(?<![A-Za-z0-9])S\\d{6,7}(?!\\d)")
    let keys: [URLResourceKey] = [.contentModificationDateKey, .isDirectoryKey]
    let started = Date()
    var files: [[String: Any]] = [], dirs: [[String: Any]] = []
    let outputDir = try! NSRegularExpression(pattern: "^S\\d{6,7} .+ Output$", options: [.caseInsensitive])
    var loose: [String: [(String, Int)]] = [:]     // folder -> its images whose path names no SKU
    var holds: [String: Set<String>] = [:]         // folder -> the SKUs its own files and folders are named for
    var delivered: [String: Set<String>] = [:]     // SKU -> file names in its Output folders
    // realpath, not Foundation's tidying (which drops /private): the same form the walk returns.
    // the photo folders in Setup (Settings.swift): Dropbox and iCloud unless set otherwise
    let roots = photoRoots.map { r in realpath(r["path"]!, nil).map { p in defer { free(p) }; return String(cString: p) } ?? r["path"]! }
    for root in roots.map({ URL(fileURLWithPath: $0, isDirectory: true) }) {
        guard let walk = FileManager.default.enumerator(at: root, includingPropertiesForKeys: keys,
                                                       options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { continue }
        for case let u as URL in walk {
            let p = u.path
            let v = try? u.resourceValues(forKeys: Set(keys))
            let isDir = v?.isDirectory ?? false
            guard isDir || imageExt.contains(u.pathExtension.lowercased()) else { continue }
            let modified = Int(v?.contentModificationDate?.timeIntervalSince1970 ?? 0)
            guard sku.firstMatch(in: p, range: NSRange(p.startIndex..., in: p)) != nil else {
                if !isDir { loose[u.deletingLastPathComponent().path, default: []].append((p, modified)) }
                continue
            }
            var entry = finderMeta(p)
            if isDir {
                if !entry.isEmpty { entry["p"] = p; dirs.append(entry) }
                continue
            }
            entry["p"] = p
            entry["m"] = modified
            files.append(entry)
            // What "new versions with no S number" below goes by: the folder this product's own folder sits in,
            // and the names its delivered photos carry.
            let parts = String(p.dropFirst(root.path.count + 1)).components(separatedBy: "/")
            guard let at = parts.firstIndex(where: { sku.firstMatch(in: $0, range: NSRange($0.startIndex..., in: $0)) != nil }),
                  let last = sku.matches(in: p, range: NSRange(p.startIndex..., in: p)).last, let r = Range(last.range, in: p) else { continue }
            let named = sku.matches(in: parts[at], range: NSRange(parts[at].startIndex..., in: parts[at])).last!
            holds[root.path + parts[..<at].map { "/" + $0 }.joined(), default: []].insert(String(parts[at][Range(named.range, in: parts[at])!]))
            if parts.count > 1, outputDir.firstMatch(in: parts[parts.count - 2], range: NSRange(parts[parts.count - 2].startIndex..., in: parts[parts.count - 2])) != nil {
                delivered[String(p[r]), default: []].insert(parts[parts.count - 1].lowercased())
            }
        }
    }
    // New versions that carry no S number.
    // A folder of such photos belongs to a product when the nearest folder above it that holds any product
    // holds only that one, and one of its photos has the same file name as a delivered photo of that product
    // (delivered = in an "S… <name> Output" folder, in Dropbox or iCloud). The whole folder then counts: "s" = the SKU.
    var adopted: [[String: Any]] = []
    for (dir, photos) in loose {
        var above = dir
        while !roots.contains(above), above.count > 1, holds[above] == nil { above = (above as NSString).deletingLastPathComponent }
        guard let only = holds[above], only.count == 1, let s = only.first, let names = delivered[s],
              photos.contains(where: { names.contains(($0.0 as NSString).lastPathComponent.lowercased()) }) else { continue }
        for (p, modified) in photos {
            var entry = finderMeta(p)
            entry["p"] = p; entry["m"] = modified; entry["s"] = s
            adopted.append(entry)
        }
    }
    // `loose` is a dictionary: sorted, so the same findings always come in the same order (and keep one sig)
    files += adopted.sorted { ($0["p"] as! String) < ($1["p"] as! String) }
    let found: [String: Any] = ["roots": zip(photoRoots, roots).map { ["name": $0["name"]!, "path": $1, "role": $0["role"]!] },
                                "files": files, "dirs": dirs]
    // Sorted keys: the same findings always give the same text, and so the same sig.
    let body = try! JSONSerialization.data(withJSONObject: found, options: [.sortedKeys])
    let sig = SHA256.hash(data: body).prefix(8).map { String(format: "%02x", $0) }.joined()
    let scanned = Int(Date().timeIntervalSince1970)
    let head = "{\"sig\":\"\(sig)\",\"scanned\":\(scanned),\"seconds\":\(Date().timeIntervalSince(started)),\"body\":"
    return (sig, scanned, head + String(data: body, encoding: .utf8)! + "}")
}

/// Every image under ONE folder, with the same entries as the catalogue. For a card from Claude whose photos
/// name no SKU (a promo, an editorial): its folder stands in for the product, so the page can show the other
/// photos beside the ones that were sent. Only a folder strictly inside Dropbox or iCloud is walked,
/// never one of the two roots, and at most 3,000 images ("more" says there were more). Read-only.
func folderPhotos(_ raw: String) throws -> String {
    let real = { (path: String) in realpath(path, nil).map { p in defer { free(p) }; return String(cString: p) } ?? path }
    guard let asked = insideHome(raw) else { throw NSError(domain: "QA", code: 1, userInfo: [NSLocalizedDescriptionKey: "outside home"]) }
    let dir = real(asked.path)
    guard photoRoots.map({ real($0["path"]!) }).contains(where: { dir.hasPrefix($0 + "/") }) else {
        throw NSError(domain: "QA", code: 1, userInfo: [NSLocalizedDescriptionKey: "not a folder inside one of the photo folders (Setup)"])
    }
    let keys: [URLResourceKey] = [.contentModificationDateKey, .isDirectoryKey]
    var files: [[String: Any]] = [], dirs: [[String: Any]] = [], more = false
    if let walk = FileManager.default.enumerator(at: URL(fileURLWithPath: dir, isDirectory: true), includingPropertiesForKeys: keys,
                                                 options: [.skipsHiddenFiles, .skipsPackageDescendants]) {
        for case let u as URL in walk {
            let v = try? u.resourceValues(forKeys: Set(keys))
            let isDir = v?.isDirectory ?? false
            guard isDir || imageExt.contains(u.pathExtension.lowercased()) else { continue }
            var entry = finderMeta(u.path)
            if isDir {
                if !entry.isEmpty { entry["p"] = u.path; dirs.append(entry) }
                continue
            }
            if files.count >= 3000 { more = true; break }
            entry["p"] = u.path
            entry["m"] = Int(v?.contentModificationDate?.timeIntervalSince1970 ?? 0)
            files.append(entry)
        }
    }
    let found: [String: Any] = ["dir": dir, "files": files, "dirs": dirs, "more": more]
    return String(data: try JSONSerialization.data(withJSONObject: found, options: [.sortedKeys]), encoding: .utf8)!
}

let pages = SchemeHandler()
