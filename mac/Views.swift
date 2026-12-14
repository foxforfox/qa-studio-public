// QA Studio, the Mac side: which view a photo shows, Now, past views (native/Views.swift, the same code; keep the two in step).
import Foundation

struct View: Equatable {
    let key: String     // groups the versions of one view of ours ("front-pair")
    let angle: String   // the plain side it shows, what a reference photo is matched on
}

final class Views {
    var view: [Int32: View] = [:]
    var versions: [String: [Int32]] = [:]   // key -> ours showing that view, newest first
    var keyOrder: [String] = []             // keys in the order first met (the page's Map order)
    var refs: [Int32] = []                  // the product's reference photos, one per file name, in name order
    var more: [Int32] = []                  // other source photos: likeness, styling, prepared crops
}

struct Block {
    let key: String
    let now: Int32?
    let past: Bool
    let files: [Int32]
}

// "06 Back detail close-up" is not the same view as "04 Detail"; "unstyled front" is not full body.
private let viewRules: [(NSRegularExpression, String, String)] = [
    (re("\\b(back|rear) detail"), "back-detail", "back"),
    (re("construction detail|close ?up|\\bdetail\\b|macro"), "detail", "detail"),
    (re("full body|posed|\\bstyled"), "full", "full"),
    (re("\\b(rear|back)\\b.*pair|pair.*\\b(rear|back)\\b"), "rear-pair", "back"),
    (re("single rear"), "single-rear", "back"),
    (re("\\b(rear|back)\\b"), "back", "back"),
    (re("pair"), "front-pair", "front"),
    (re("profile"), "profile", "side"),
    (re("quarters?\\b|\\bside\\b"), "side", "side"),
    (re("front"), "front", "front"),
]
let viewWord = ["back-detail": "back detail", "detail": "close-up", "full": "full body", "rear-pair": "back, pair", "single-rear": "back, single",
                "back": "back", "front-pair": "front, pair", "profile": "profile", "side": "side", "front": "front"]
private let viewOrder = ["front", "front-pair", "side", "profile", "back", "rear-pair", "single-rear", "detail", "full", "back-detail"]
private let cameraStem = re("s\\d{6,7}_\\d{3,6}")
private let otherSourceDir = re("likeness|\\bmodel\\b|styl(e|ing)|\\w refs? \\w")
private let numberedView = re("^0?([1-9])$")
private let leadingNumber = re("^0?([1-9])\\b")
private let fileExt = re("\\.[a-z]+$"), skuWord = re("s\\d{6,7}(?!\\d)"), dashes = re("[_-]+"), spaces = re("\\s+")
// A strip of views, a side-by-side, an audit, a guide or a preview is not "the" photo of a view.
let stripName = re("views|sheet|grid|strip|collage|contact|compare|\\bvs\\b|\\b\\dx\\b|audit|\\bguides?\\b|preview|previous", .caseInsensitive)
private let stepDir = re("^(before|after|review|qa|audits?|final|framed|extended|white ?(bg|background)|picks|renders?( \\(uncropped\\))?( picks)?|finish \\d{4}-\\d\\d-\\d\\d.*|before .+)$", .caseInsensitive)
private let viewNoise = re("\\b(construction|detail|close|up|macro|full|body|posed|on|model|styled|rear|back|pair|single|profile|quarters?|side|front|three|output|reroll|r\\d+|\\d+)\\b")
private let finalOrAfter = re("^(final|after)$", .caseInsensitive), beforeDir = re("^before", .caseInsensitive)
private let setGap: Int32 = 900   // seconds: folders written this close together are one set

func viewWords(_ path: String) -> String {
    var n = fileExt.replace(base(path).lowercased(), "")
    n = spaces.replace(dashes.replace(skuWord.replace(n, " "), " "), " ")
    return n.trimmingCharacters(in: .whitespaces)
}

func viewOfName(_ path: String) -> View {
    let n = viewWords(path)
    if let rule = viewRules.first(where: { $0.0.test(n) }) { return View(key: rule.1, angle: rule.2) }
    return View(key: numberedView.group(n, 1).map { "no. \($0)" } ?? "", angle: "")
}

func viewRank(_ key: String) -> Int {
    ((viewOrder.firstIndex(of: key).map { $0 + 1 }) ?? 50) * 100 + (Int(key.dropFirst(4)) ?? 0)
}

private func plainName(_ path: String) -> Bool { viewNoise.replace(viewWords(path), " ").trimmingCharacters(in: .whitespaces).isEmpty }

extension Catalog {
    func views(_ e: Product) -> Views {
        if let v = e.views { return v }
        let v = Views()
        var stems: [String: String] = [:], refsByName: [String: Int32] = [:], refOrder: [Int32] = []
        // A photo of ours named by number alone ("S9000002 01") shows the view that number has in the sets named in
        // full ("01 Front"): an older version of that view, not a view of its own. Newest naming decides.
        var byNumber: [String: View] = [:]
        for f in e.photos {
            let view = viewOfName(path(f))
            v.view[f] = view
            if kind(f).isOurs, let number = leadingNumber.group(viewWords(path(f)), 1), !view.key.isEmpty, !view.key.hasPrefix("no. "),
               byNumber[number] == nil { byNumber[number] = view }
        }
        for f in e.photos {
            var view = v.view[f]!
            let stem = cameraStem.group(base(path(f)).lowercased(), 0)
            if kind(f).isOurs, view.key.hasPrefix("no. "), let named = byNumber[String(view.key.dropFirst(4))] { view = named; v.view[f] = named }
            // A prepared crop named after its camera file and its side tells the side of the camera file itself.
            if let stem, !view.angle.isEmpty, stems[stem] == nil { stems[stem] = view.angle }
            if kind(f).isOurs, !view.key.isEmpty {
                if v.versions[view.key] == nil { v.keyOrder.append(view.key) }
                v.versions[view.key, default: []].append(f)
            }
            let name = base(path(f)).lowercased()
            if kind(f) == .ref, refsByName[name] == nil { refsByName[name] = f; refOrder.append(f) }
        }
        for f in refOrder {
            let view = v.view[f]!
            if view.angle.isEmpty, let stem = cameraStem.group(base(path(f)).lowercased(), 0), let angle = stems[stem] { v.view[f] = View(key: view.key, angle: angle) }
        }
        let all = stableSorted(refOrder) { base(path($0)).compare(base(path($1)), options: [.numeric], locale: .current) == .orderedAscending }
        let camera = all.filter { cameraFile.test(base(path($0)).lowercased()) }
        let plain = all.filter { !otherSourceDir.test(base(dir($0)).lowercased()) }
        let main = Set(camera.count > 1 ? camera : plain.isEmpty ? all : plain)
        v.refs = all.filter(main.contains)
        v.more = all.filter { !main.contains($0) }
        e.views = v
        return v
    }

    func viewOf(_ e: Product?, _ i: Int32) -> View { e.flatMap { views($0).view[i] } ?? viewOfName(path(i)) }

    private func isFinished(_ f: Int32) -> Bool { kind(f) == .final || dir(f).hasSuffix("/final") }

    /// The views of ours as they stand now, one photo per view: the newest finished set, whole and nothing else, plus
    /// any view remade after it. No finished set yet: the newest set, then the newest photo of every other view.
    func currentViews(_ e: Product?) -> [Int32] {
        guard let e else { return [] }
        if let c = e.current { return c }
        let view = views(e).view
        let key = { (f: Int32) in view[f]!.key }
        let ours = e.photos.filter { (kind($0) == .final || kind($0) == .work) && !key($0).isEmpty && !stripName.test(base(path($0))) }
        let dbx = deliveriesRoot
        let score = { (fs: [Int32]) -> [Int] in
            [Set(fs.map(key)).count, !dbx.isEmpty && self.path(fs[0]).hasPrefix(dbx + "/") ? 1 : 0, self.isFinished(fs[0]) ? 1 : 0, Int(self.modified(fs[0]))]
        }
        let newestSet = { (files: [Int32]) -> [Int32] in
            guard let first = files.first else { return [] }
            var groups: [Int32: [Int32]] = [:], order: [Int32] = []
            for f in files {
                let d = self.photos[Int(f)].dir
                if groups[d] == nil { order.append(d) }
                groups[d, default: []].append(f)
            }
            let near = order.map { groups[$0]! }.filter { self.modified(first) - self.modified($0[0]) < setGap }
            return stableSorted(near) { score($1).lexicographicallyPrecedes(score($0)) }.first ?? []
        }
        let finished = ours.filter(isFinished), set = newestSet(finished)
        let later = set.isEmpty ? ours : ours.filter { modified($0) > modified(finished[0]) + setGap }
        var byKey: [String: Int32] = [:], keys: [String] = []
        for f in newestSet(later) + later + set where byKey[key(f)] == nil { byKey[key(f)] = f; keys.append(key(f)) }
        let current = stableSorted(keys) { viewRank($0) < viewRank($1) }.map { byKey[$0]! }
        e.current = current
        return current
    }

    /// Views of ours that are not in the current set: the newest photo of each. Never Now: "past views".
    func retiredViews(_ e: Product?) -> [Int32] {
        guard let e else { return [] }
        let v = views(e), now = Set(currentViews(e).map { v.view[$0]!.key })
        return stableSorted(v.keyOrder.filter { !now.contains($0) }) { viewRank($0) < viewRank($1) }.map { v.versions[$0]![0] }
    }

    /// Earlier versions of the same view as one of ours, newest first; a copy made at the same moment counts once.
    func olderVersions(_ e: Product?, _ i: Int32) -> [Int32] {
        guard let e else { return [] }
        let key = viewOf(e, i).key
        guard !key.isEmpty, kind(i).isOurs, let all = views(e).versions[key] else { return [] }
        var seen: Set<Int32> = [modified(i)]
        return all.filter { modified($0) < modified(i) && seen.insert(modified($0)).inserted }
    }

    /// The dock's "By view" tab: each view of the current set (its photo now, then its older versions), then photos of
    /// ours whose names say no view, then the past views (every photo of each, a same-moment copy once).
    func viewBlocks(_ e: Product?) -> [Block] {
        guard let e else { return [] }
        let v = views(e), key = { (f: Int32) in v.view[f]!.key }
        let once = { (fs: [Int32]) -> [Int32] in var seen = Set<Int32>(); return fs.filter { seen.insert(self.modified($0)).inserted } }
        let unnamed = e.photos.filter { kind($0).isOurs && key($0).isEmpty && !stripName.test(base(path($0))) }
        return currentViews(e).map { Block(key: key($0), now: $0, past: false, files: [$0] + olderVersions(e, $0)) }
            + (unnamed.isEmpty ? [] : [Block(key: "", now: nil, past: false, files: unnamed)])
            + retiredViews(e).map { Block(key: key($0), now: nil, past: true, files: once(v.versions[key($0)]!)) }
    }

    /// The steps of one piece of work fold out of its result. A piece = one folder once step folders (before, after,
    /// review, final, framed, white bg, picks, finish <date>) are taken off its path.
    func foldEdits(_ files: [Int32], now: Int32? = nil) -> [(main: Int32, edits: [Int32])] {
        func workOf(_ f: Int32) -> String {
            var d = dir(f)
            while stepDir.test(base(d)), let cut = d.lastIndex(of: "/"), cut > d.startIndex { d = String(d[..<cut]) }
            return d
        }
        var pieces: [String: [Int32]] = [:], order: [String] = []
        for f in files {
            let w = workOf(f)
            if pieces[w] == nil { order.append(w) }
            pieces[w, default: []].append(f)
        }
        let folded = order.map { w -> (main: Int32, edits: [Int32]) in
            let fs = pieces[w]!
            let head = fs.first { $0 == now } ?? fs.first { finalOrAfter.test(base(dir($0))) && plainName(path($0)) }
                ?? fs.first { plainName(path($0)) && !beforeDir.test(base(dir($0))) } ?? fs[0]
            return (head, fs.filter { $0 != head })
        }
        return stableSorted(folded) { a, b in
            let an = a.main == now, bn = b.main == now
            return an != bn ? an : modified(a.main) > modified(b.main)
        }
    }

    /// The newest photo of a kind, passing over strips and sheets when there is anything else.
    func newestOf(_ e: Product?, _ k: Kind) -> Int32? {
        guard let e else { return nil }
        let of = e.photos.filter { kind($0) == k }
        return of.first { !stripName.test(base(path($0))) } ?? of.first
    }
    func newestOurs(_ e: Product?) -> Int32? { currentViews(e).first ?? newestOf(e, .final) ?? newestOf(e, .work) }
    func coverPhoto(_ e: Product?) -> Int32? { newestOurs(e) ?? newestOf(e, .ref) }
    func refPhotos(_ e: Product?) -> [Int32] { e.map { views($0).refs } ?? [] }
    func otherSources(_ e: Product?) -> [Int32] { e.map { views($0).more } ?? [] }

    /// The reference photo of the same side as one of ours; nil when the names (and the poses read from the pictures) don't say.
    func refForAngle(_ e: Product?, _ i: Int32, poses: [String: String] = [:]) -> Int32? {
        let near = ["full": ["full", "front"], "detail": ["detail", "front"], "front": ["front", "full"], "side": ["side"], "back": ["back"]]
        let angleOf = { (f: Int32) -> String in let a = self.viewOf(e, f).angle; return a.isEmpty ? poses[self.path(f)] ?? "" : a }
        let angle = angleOf(i), want = near[angle] ?? (angle.isEmpty ? [] : [angle]), refs = refPhotos(e)
        for a in want { if let hit = refs.first(where: { angleOf($0) == a }) { return hit } }
        return nil
    }
}

extension Catalog {
    /// The photos a verdict is sent to the studio for: the newest delivered Output folder's finished photos in Dropbox
    /// (else the newest folder of finished ones there). web/verdicts.js verdictPhotos.
    func verdictPhotos(_ e: Product?) -> [Int32] {
        guard let e, !deliveriesRoot.isEmpty else { return [] }
        let outputOf = { (f: Int32) -> String in
            let parts = self.dir(f).components(separatedBy: "/")
            guard let i = parts.firstIndex(where: { outputDir.test($0) }) else { return "" }
            return parts[...i].joined(separator: "/")
        }
        let finals = e.photos.filter { kind($0) == .final && path($0).hasPrefix(deliveriesRoot + "/") }
        let delivered = finals.filter { !outputOf($0).isEmpty }
        let pool = delivered.isEmpty ? finals : delivered
        guard let first = pool.first else { return [] }
        let folder = outputOf(first).isEmpty ? dir(first) : outputOf(first)
        return pool.filter { (outputOf($0).isEmpty ? dir($0) : outputOf($0)) == folder }
    }
}
