// QA Studio, the Mac side: the photos, kept here. The page used to receive
// every photo (43,534, an 8.5 MB list) and keep all of it, ~113 MB of the app's 249 MB. Now this side keeps them compact
// (Catalog.swift) and the page gets a short line per product (summary) and the photos of a product when it needs them
// (productFiles). The sorting is the page's own rules, ported line for line and checked on every product.
import Foundation
import CryptoKit

/// Every image under the photo folders whose path names a SKU, plus new versions that name none, with tags and comments;
/// plus every SKU folder with a tag or comment. The walk is scanCatalog's (Finder.swift), returning plain values.
func scanPhotos() -> Found {
    let keys: [URLResourceKey] = [.contentModificationDateKey, .isDirectoryKey]
    let meta = { (p: String) -> Meta in let m = finderMeta(p); return Meta(tags: m["t"] as? [String] ?? [], comment: m["c"] as? String ?? "") }
    var found = Found()
    found.roots = photoRoots.map { r in
        Root(name: r["name"] ?? "", path: realpath(r["path"]!, nil).map { p in defer { free(p) }; return String(cString: p) } ?? r["path"]!, isDeliveries: r["role"] == "deliveries")
    }
    var loose: [String: [(String, Int32)]] = [:], holds: [String: Set<String>] = [:], delivered: [String: Set<String>] = [:]
    for root in found.roots {
        guard let walk = FileManager.default.enumerator(at: URL(fileURLWithPath: root.path, isDirectory: true), includingPropertiesForKeys: keys,
                                                       options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { continue }
        for case let u as URL in walk {
            let p = u.path, v = try? u.resourceValues(forKeys: Set(keys)), isDir = v?.isDirectory ?? false
            guard isDir || imageExt.contains(u.pathExtension.lowercased()) else { continue }
            let modified = Int32(v?.contentModificationDate?.timeIntervalSince1970 ?? 0)
            guard let sku = lastSku(p) else {
                if !isDir { loose[(p as NSString).deletingLastPathComponent, default: []].append((p, modified)) }
                continue
            }
            let m = meta(p)
            if isDir { if !m.isEmpty { found.dirs.append((p, m)) }; continue }
            found.files.append(.init(path: p, modified: modified, meta: m, sku: nil))
            let parts = String(p.dropFirst(root.path.count + 1)).components(separatedBy: "/")
            guard let at = parts.firstIndex(where: { lastSku($0) != nil }) else { continue }
            holds[root.path + parts[..<at].map { "/" + $0 }.joined(), default: []].insert(lastSku(parts[at])!)
            if parts.count > 1, outputDir.test(parts[parts.count - 2]) { delivered[sku, default: []].insert(parts[parts.count - 1].lowercased()) }
        }
    }
    // new versions that carry no S number: a folder of them belongs to the one product the folder above holds (Finder.swift)
    let rootPaths = Set(found.roots.map(\.path))
    var adopted: [Found.File] = []
    for (dir, photos) in loose {
        var above = dir
        while !rootPaths.contains(above), above.count > 1, holds[above] == nil { above = (above as NSString).deletingLastPathComponent }
        guard let only = holds[above], only.count == 1, let s = only.first, let names = delivered[s],
              photos.contains(where: { names.contains(base($0.0).lowercased()) }) else { continue }
        adopted += photos.map { .init(path: $0.0, modified: $0.1, meta: meta($0.0), sku: s) }
    }
    found.files += adopted.sorted { $0.path < $1.path }
    return found
}

// ---- The scan runs in a helper: this same program started with --scan <file> walks the folders, sorts the photos (the
// catalogue's rules) and writes the answers the page will ask for into one file, then exits; all it took goes with it. The app
// reads that file straight from disk (mapped, so its pages never count against the app) and keeps only a small index.
// The file: one JSON header line {sig, scanned, seconds, summary: [start, length], products: {SKU: [start, length]}},
// then the summary (one short line per product, newest first) and each product's photos, as the page wants them.
let photoFile = catalogCache.deletingPathExtension().appendingPathExtension("photos")

/// The answers for the page, worked out once by the helper.
func writePhotoFile(_ found: Found, scanned: Int, seconds: Double, to url: URL) throws {
    let c = Catalog(found)
    var h = SHA256()
    for f in found.files { h.update(data: Data("\(f.path)|\(f.modified)|\(f.meta.tags.joined(separator: ","))|\(f.meta.comment)|\(f.sku ?? "")\n".utf8)) }
    for d in found.dirs { h.update(data: Data("D\(d.path)|\(d.meta.tags.joined(separator: ","))|\(d.meta.comment)\n".utf8)) }
    let sig = h.finalize().prefix(8).map { String(format: "%02x", $0) }.joined()
    let json = { (o: Any) in (try? JSONSerialization.data(withJSONObject: o, options: [.withoutEscapingSlashes])) ?? Data("null".utf8) }
    let roots = c.roots.map { ["name": $0.name, "path": $0.path, "role": $0.isDeliveries ? "deliveries" : "working"] }
    let products: [[String: Any]] = c.products.map { e in
        var o: [String: Any] = ["sku": e.sku, "name": e.name, "named": Int(e.named), "last": Int(e.last),
                                "counts": Dictionary(uniqueKeysWithValues: Kind.allCases.map { ($0.word, e.counts[Int($0.rawValue)]) })]
        if !e.tags.isEmpty { o["tags"] = e.tags }
        if e.notes > 0 { o["notes"] = e.notes }
        if let cover = c.coverPhoto(e) { o["cover"] = c.path(cover); o["coverM"] = Int(c.modified(cover)) }
        return o
    }
    let dirs: [[String: Any]] = c.dirMeta.map { p, m in var o: [String: Any] = ["p": p]; if !m.tags.isEmpty { o["t"] = m.tags }; if !m.comment.isEmpty { o["c"] = m.comment }; return o }
    var body = Data(), index: [String: [Int]] = [:]
    let summary = json(["sig": sig, "scanned": scanned, "seconds": seconds, "body": ["roots": roots, "products": products, "dirs": dirs, "photos": c.photos.count]])
    body.append(summary)
    for e in c.products {
        let files: [[String: Any]] = e.photos.map { i in
            var d: [String: Any] = ["p": c.path(i), "m": Int(c.modified(i)), "kind": c.kind(i).word]
            let m = c.metaOf(i)
            if !m.tags.isEmpty { d["t"] = m.tags }
            if !m.comment.isEmpty { d["c"] = m.comment }
            return d
        }
        let blob = json(files)
        index[e.sku] = [body.count, blob.count]
        body.append(blob)
    }
    var head = json(["sig": sig, "scanned": scanned, "seconds": seconds, "summary": [0, summary.count], "products": index])
    head.append(Data("\n".utf8))
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try (head + body).write(to: url, options: .atomic)
}

/// What the page asks for, read from the helper's file. Everything runs on `queue`, one thing at a time.
final class Photos {
    static let shared = Photos()
    let queue = DispatchQueue(label: "qa.photos", qos: .userInitiated)
    private var data = Data(), start = 0
    private var index: [String: [Int]] = [:]
    private var summaryRange = 0..<0
    private(set) var sig = "", scanned = 0

    /// Reads the file the helper wrote (mapped from disk, not copied). False if there is none or it can't be read.
    @discardableResult func open() -> Bool {
        guard let d = try? Data(contentsOf: photoFile, options: .alwaysMapped), let nl = d.firstIndex(of: 10),
              let head = (try? JSONSerialization.jsonObject(with: d[d.startIndex..<nl])) as? [String: Any],
              let s = head["summary"] as? [Int], s.count == 2, let products = head["products"] as? [String: [Int]] else { return false }
        data = d; start = nl + 1; index = products
        summaryRange = (start + s[0])..<(start + s[0] + s[1])
        sig = head["sig"] as? String ?? ""; scanned = head["scanned"] as? Int ?? 0
        return true
    }

    /// Scans in the helper (this program with --scan), then reads what it wrote. False if the helper failed.
    func rescan() -> Bool {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
        task.arguments = ["--scan", photoFile.path]
        task.standardOutput = FileHandle.nullDevice; task.standardError = FileHandle.nullDevice
        do { try task.run() } catch { return false }
        task.waitUntilExit()
        return task.terminationStatus == 0 && open()
    }

    private func text(_ r: Range<Int>) -> String { String(decoding: data[r], as: UTF8.self) }
    private func blob(_ sku: String) -> Range<Int>? { index[sku].map { (start + $0[0])..<(start + $0[0] + $0[1]) } }
    private func filesOf(_ sku: String) -> [[String: Any]] { blob(sku).flatMap { (try? JSONSerialization.jsonObject(with: data[$0])) as? [[String: Any]] } ?? [] }

    /// One short line per product, most recently worked on first, plus the tagged folders and the roots.
    func summary() -> String { summaryRange.isEmpty ? "null" : text(summaryRange) }

    /// The photos of some products, as the page's catalogue entries: {SKU: [{p, m, t, c, kind}, …]}, each newest first.
    func files(_ skus: [String]) -> String {
        let parts = skus.prefix(400).compactMap { sku in blob(sku).map { "\"\(sku)\":\(text($0))" } }
        return "{" + parts.joined(separator: ",") + "}"
    }

    /// For photos anywhere (a drawing's photo): when each last changed; and, for a name and a time, the copy of it that was
    /// kept elsewhere (Alternatives) — what drawings need to follow a replaced photo.
    func info(_ paths: [String], copies: [[String: Any]]) -> String {
        var known: [String: Any] = [:]
        for p in paths.prefix(2000) {
            guard let sku = lastSku(p), let f = filesOf(sku).first(where: { $0["p"] as? String == p }) else { continue }
            known[p] = ["m": f["m"] ?? 0, "kind": f["kind"] ?? "", "sku": sku]
        }
        var found: [String] = []
        for q in copies.prefix(500) {
            let name = q["name"] as? String ?? "", m = (q["m"] as? NSNumber)?.doubleValue ?? 0, not = q["not"] as? String ?? ""
            let needle = Data("/\(name)\"".utf8)
            var hit = ""
            for (sku, _) in index where hit.isEmpty {
                guard let r = blob(sku), data[r].range(of: needle) != nil else { continue }
                hit = filesOf(sku).first { f in let p = f["p"] as? String ?? ""; return base(p) == name && p != not && abs(((f["m"] as? NSNumber)?.doubleValue ?? 0) - m) <= 1 }?["p"] as? String ?? ""
            }
            found.append(hit)
        }
        return (try? JSONSerialization.data(withJSONObject: ["known": known, "copies": found])).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
    }

    /// The products with a photo in a folder (a job linked to a folder gets them all).
    func products(in dir: String) -> [String] {
        let needle = Data("\"p\":\"\(dir.hasSuffix("/") ? dir : dir + "/")".utf8)
        return index.keys.filter { sku in blob(sku).map { data[$0].range(of: needle) != nil } ?? false }.sorted()
    }
}

/// Calls back on the main thread, 0.2 s after the last event, when anything in a folder is added, removed or renamed (iCloud
/// and the tools replace files by renaming, which a folder watch sees). Nothing runs while nothing happens.
final class FolderWatch {
    private let source: DispatchSourceFileSystemObject?
    private var pending: DispatchWorkItem?
    init(_ dir: URL, _ changed: @escaping () -> Void) {
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let fd = open(dir.path, O_EVTONLY)
        guard fd >= 0 else { source = nil; return }
        let s = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: [.write, .rename, .delete, .extend, .attrib], queue: .main)
        source = s
        s.setEventHandler { [weak self] in
            self?.pending?.cancel()
            let work = DispatchWorkItem(block: changed)
            self?.pending = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2, execute: work)
        }
        s.setCancelHandler { close(fd) }
        s.resume()
    }
    deinit { source?.cancel() }
}

/// Calls back when a file's contents change, also when it is written in place (a folder watch only sees files replaced by
/// renaming). Replaced by renaming, the file is a new one: the watch follows the name (`rearm`).
final class FileWatch {
    private let url: URL, changed: () -> Void
    private var source: DispatchSourceFileSystemObject?
    private var pending: DispatchWorkItem?
    init(_ url: URL, _ changed: @escaping () -> Void) { self.url = url; self.changed = changed; rearm() }
    func rearm() {
        source?.cancel(); source = nil
        let fd = open(url.path, O_EVTONLY)
        guard fd >= 0 else { return }
        let s = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: [.write, .extend, .delete, .rename, .attrib], queue: .main)
        s.setEventHandler { [weak self] in
            guard let self else { return }
            if !s.data.intersection([.delete, .rename]).isEmpty { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.rearm() } }
            self.pending?.cancel()
            let work = DispatchWorkItem(block: self.changed)
            self.pending = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2, execute: work)
        }
        s.setCancelHandler { close(fd) }
        source = s
        s.resume()
    }
    deinit { source?.cancel() }
}
