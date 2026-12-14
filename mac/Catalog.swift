// QA Studio, the Mac side: the photo catalogue held here, compact, instead of whole in the page.
// The same code as native/Catalog.swift (checked identical to web/catalog.js on every product, native/tests/catalog.sh); keep the two in step.
import Foundation

enum Kind: UInt8, CaseIterable {
    case ref, final, work, older, scrap
    var word: String { ["ref", "final", "work", "older", "scrap"][Int(rawValue)] }
    var isOurs: Bool { self == .final || self == .work || self == .older }
}

struct Meta: Equatable {
    var tags: [String] = []
    var comment = ""
    var isEmpty: Bool { tags.isEmpty && comment.isEmpty }
    var isFlagged: Bool { tags.contains("Yellow") }
}

struct Photo {
    let dir: Int32
    let name: String
    let modified: Int32
    let kind: Kind
}

struct Root {
    let name: String
    let path: String
    let isDeliveries: Bool   // a delivery folder layout; otherwise a working folder (iCloud)
}

final class Product {
    let sku: String
    var name = "", named: Int32 = 0, given = false
    var photos: [Int32] = []         // newest first
    var dirs: [String] = []          // its folders that carry a tag or a comment
    var last: Int32 = 0              // newest photo that is not a mask or sheet
    var counts = [Int](repeating: 0, count: Kind.allCases.count)
    var tags: [String] = [], flagged = false, notes = 0
    var search = ""
    var views: Views?          // worked out the first time asked (Views.swift); a new scan makes new products
    var current: [Int32]?
    init(sku: String) { self.sku = sku }
}


/// What a scan found, before sorting: the same entries the web app's scan wrote (catalog.json).
struct Found {
    struct File { let path: String; let modified: Int32; var meta: Meta; var sku: String? }   // sku: a new version that names none
    var roots: [Root] = []
    var files: [File] = []
    var dirs: [(path: String, meta: Meta)] = []
}

final class Catalog {
    private(set) var roots: [Root] = []
    private(set) var dirs: [String] = []
    private(set) var photos: [Photo] = []
    private(set) var meta: [Int32: Meta] = [:]     // only photos that have a tag or a comment
    private(set) var dirMeta: [String: Meta] = [:]
    private(set) var products: [Product] = []      // most recently worked on first
    private(set) var bySku: [String: Product] = [:]
    private(set) lazy var byPath: [String: Int32] = Dictionary(uniqueKeysWithValues: photos.indices.map { (path(Int32($0)), Int32($0)) })
    var deliveriesRoot: String { roots.first { $0.isDeliveries }?.path ?? "" }

    func path(_ i: Int32) -> String { let p = photos[Int(i)]; return dirs[Int(p.dir)] + "/" + p.name }
    func dir(_ i: Int32) -> String { dirs[Int(photos[Int(i)].dir)] }
    func kind(_ i: Int32) -> Kind { photos[Int(i)].kind }
    func modified(_ i: Int32) -> Int32 { photos[Int(i)].modified }
    func metaOf(_ i: Int32) -> Meta { meta[i] ?? Meta() }

    // MARK: building (catalog.js buildCatalog)

    init() {}

    init(_ found: Found, names: [String: String] = [:]) {
        roots = found.roots
        var folderAt: [String: Int32] = [:], folders: [Folder] = [], order: [Product] = []
        for f in found.files {
            let cut = f.path.lastIndex(of: "/")!, dir = String(f.path[..<cut]), name = String(f.path[f.path.index(after: cut)...])
            let di: Int32
            if let known = folderAt[dir] { di = known } else {
                di = Int32(dirs.count); folderAt[dir] = di; dirs.append(dir); folders.append(Folder(dir, roots))
            }
            let folder = folders[Int(di)]
            guard let sku = lastSku(name) ?? folder.sku ?? f.sku else { continue }
            // A new version with no S number is ours wherever it is staged: never a reference photo by the rest-of-Dropbox rule.
            let kind = kindOf(f.sku != nil && folder.sure == nil ? Folder.newVersion : folder, name.lowercased())
            let e = bySku[sku] ?? { let n = Product(sku: sku); bySku[sku] = n; order.append(n); return n }()
            let index = Int32(photos.count)
            photos.append(Photo(dir: di, name: name, modified: f.modified, kind: kind))
            if !f.meta.isEmpty { meta[index] = f.meta }
            e.photos.append(index)
            e.counts[Int(kind.rawValue)] += 1
            if kind != .scrap, f.modified > e.last { e.last = f.modified }
            // Product name from a delivered "<SKU> <product> Output" folder; the newest delivery's wins.
            if !folder.product.isEmpty, f.modified >= e.named { e.name = folder.product; e.named = f.modified }
        }
        for d in found.dirs {
            dirMeta[d.path] = d.meta
            if let sku = lastSku(d.path) { bySku[sku]?.dirs.append(d.path) }
        }
        for e in order {
            e.photos = stableSorted(e.photos) { self.modified($0) > self.modified($1) }
            summarise(e)
        }
        products = stableSorted(order) { $0.last > $1.last }
        applyNames(names)
    }

    /// Names sessions gave (qa_show.py name, the desk's names.json) fill in where no folder names the product.
    func applyNames(_ names: [String: String]) {
        for (sku, name) in names {
            guard let e = bySku[sku], e.name.isEmpty || e.given else { continue }
            e.name = name; e.given = true
            e.search = "\(sku) \(name)".lowercased()
        }
    }

    func summarise(_ e: Product) {
        let metas = e.photos.map(metaOf) + e.dirs.map { dirMeta[$0] ?? Meta() }
        var seen = Set<String>()
        e.tags = metas.flatMap(\.tags).filter { seen.insert($0).inserted }
        e.flagged = e.tags.contains("Yellow")
        e.notes = metas.filter { !$0.comment.isEmpty }.count
        e.search = "\(e.sku) \(e.name)".lowercased()
    }

    /// A flag or note written now: put it in place without a new scan.
    func setMeta(_ path: String, _ m: Meta) {
        if let i = byPath[path] { meta[i] = m.isEmpty ? nil : m } else { dirMeta[path] = m }
        if let e = lastSku(path).flatMap({ bySku[$0] }) {
            if byPath[path] == nil, !e.dirs.contains(path) { e.dirs.append(path) }
            summarise(e)
        }
    }

    /// A photo outside the scan (a stand-in's source photo): added at the end, known by its path from now on.
    func addPhoto(_ path: String, modified: Int32, kind: Kind) -> Int32 {
        let dir = (path as NSString).deletingLastPathComponent
        let di: Int32
        if let at = dirs.firstIndex(of: dir) { di = Int32(at) } else { di = Int32(dirs.count); dirs.append(dir) }
        let i = Int32(photos.count)
        photos.append(Photo(dir: di, name: base(path), modified: modified, kind: kind))
        byPath[path] = i
        return i
    }
    /// A stand-in is found by its key like a product, but never listed with the products.
    func registerStandIn(_ e: Product) { bySku[e.sku] = e }

    func search(_ text: String) -> [Product] {
        var q = text.trimmingCharacters(in: .whitespaces).lowercased()
        if q.first?.isNumber == true { q = "s" + q }
        return q.isEmpty ? products : products.filter { $0.search.contains(q) }
    }
}

/// Swift's sort promises no order for equal elements; the page's (JavaScript's) keeps their order. So does this.
func stableSorted<T>(_ items: [T], by before: (T, T) -> Bool) -> [T] {
    items.enumerated().sorted { before($0.element, $1.element) || (!before($1.element, $0.element) && $0.offset < $1.offset) }.map(\.element)
}

// MARK: - sorting rules (catalog.js; first match wins: masks and sheets, older, finished, reference, then by place)

func re(_ pattern: String, _ options: NSRegularExpression.Options = []) -> NSRegularExpression {
    try! NSRegularExpression(pattern: pattern, options: options)
}
extension NSRegularExpression {
    func test(_ s: String) -> Bool { firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil }
    func replace(_ s: String, _ with: String) -> String {
        stringByReplacingMatches(in: s, range: NSRange(s.startIndex..., in: s), withTemplate: with)
    }
    func group(_ s: String, _ n: Int) -> String? {
        guard let m = firstMatch(in: s, range: NSRange(s.startIndex..., in: s)), let r = Range(m.range(at: n), in: s) else { return nil }
        return String(s[r])
    }
}
private let skuPattern = re("(?<![A-Za-z0-9])S\\d{6,7}(?!\\d)")
/// The last S number in a text (the page's skuOf).
func lastSku(_ s: String) -> String? {
    guard let m = skuPattern.matches(in: s, range: NSRange(s.startIndex..., in: s)).last, let r = Range(m.range, in: s) else { return nil }
    return String(s[r])
}
func base(_ path: String) -> String { path.lastIndex(of: "/").map { String(path[path.index(after: $0)...]) } ?? path }

private let scrapDir = re("^(masks?|region|_contact_sheets|debug|tmp)$|^qa\\b")
// ecomm CLI working files under sources/: specs and previews, studio_refs crop sets.
private let cliDir = re("^(cli|preview\\b.*|refs (anchor|views|\\w+)|painted check\\b.*)$")
private let olderDir = re("alternatives and older edits|superseded|previous (version|crop)|^before$|^unused$|^_staging")
private let refDir = re("^(\\d+ )?(sources?|originals?( \\(.*\\))?|_?_?originals|__r3_ad_originals|references?|refs?|reshoot references|raw|_refgen)$|^s\\d{6,7} source|size refs|style reference|brand official")
private let aiSession = re("(^|[/_ ])(ai|gen)([/_ ]|$)")
private let aiBulk = re("^ai_bulk(/|$)")
// File names: masks, sheets, comparisons, anchor crops of our own render, studio_refs sheets.
private let scrapName = re("mask|sheet|contact|comparison|^anchor (head|above)|^refs ")
// A camera file is a reference photo wherever it sits: "S9000007_0123.jpg" or "S9000009_F_R_Shoot_…_0235.jpg".
let cameraFile = re("^s\\d{6,7}_(\\d{3,6}|f_r_.*)\\.jpe?g$")
// Our own crops kept among the sources (an anchor crop, a painted detail, a comparison) are masks and sheets.
private let oursInSources = re("\\banchor\\b|\\bpainted\\b|compare|stand-in")
let outputDir = re("^S\\d{6,7} (.+?) Output$", .caseInsensitive)
private func isFinalDir(_ d: String) -> Bool { d == "generated" || d.hasPrefix("completed") || d.hasSuffix(" output") }

/// What a folder says about the photos in it, worked out once per folder: `sure` when the folder alone decides,
/// else `rest` unless the file name decides. Only the part below its root counts, so the home path can't match a rule.
struct Folder {
    let sku: String?
    let sure: Kind?
    let rest: Kind
    let product: String   // from a delivered "<SKU> <product> Output" folder

    static let newVersion = Folder(sku: nil, sure: nil, rest: .work, product: "")

    init(sku: String?, sure: Kind?, rest: Kind, product: String) {
        self.sku = sku; self.sure = sure; self.rest = rest; self.product = product
    }

    init(_ dir: String, _ roots: [Root]) {
        let root = roots.first { !$0.path.isEmpty && (dir + "/").hasPrefix($0.path + "/") }
        let parts = String(dir.dropFirst((root?.path.count ?? 0) + 1)).lowercased().components(separatedBy: "/")
        let words = extraWords
        let extra = { (kind: String, d: String) in words[kind]?.contains(d) == true }
        sku = lastSku(dir)
        sure = parts.contains(where: { scrapDir.test($0) || cliDir.test($0) || extra("scrap", $0) }) || parts.last == "work" ? .scrap
            : parts.contains(where: { olderDir.test($0) || extra("older", $0) }) ? .older
            : parts.contains(where: { isFinalDir($0) || extra("final", $0) }) ? .final
            : parts.contains(where: { refDir.test($0) || extra("ref", $0) }) ? .ref : nil
        // Rest of Dropbox (ECOMM, older flat AI_BULK months, PDP): the camera shoots are references; AI or "GEN"
        // session folders are finished AI sets. Rest of iCloud: in progress.
        rest = root?.isDeliveries != true ? .work : aiSession.test(aiBulk.replace(parts.joined(separator: "/"), "")) ? .final : .ref
        product = dir.components(separatedBy: "/").lazy.compactMap { outputDir.group($0, 1) }.first ?? ""
    }
}

func kindOf(_ folder: Folder, _ lowerName: String) -> Kind {
    let kind: Kind = folder.sure == .scrap || scrapName.test(lowerName) ? .scrap
        : folder.sure ?? (cameraFile.test(lowerName) ? .ref : folder.rest)
    return kind == .ref && oursInSources.test(lowerName) ? .scrap : kind
}
