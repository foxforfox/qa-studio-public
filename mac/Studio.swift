// QA Studio, the Mac side: her verdicts, queued and sent to the studio.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// ---- Verdicts for the studio ----
// Whenever she sets a verdict, the page sends one row per finished photo of the product. Each row goes into this
// Mac's outbox first (a file that is only ever added to), and a sender posts the waiting rows to the studio.
// Format V1, one JSON object per line:
//   {"v":1,"id":<uuid>,"at":"2026-11-18T19:04:11Z","sku":…,"path":<below the Dropbox root>,"sha256":…,"bytes":…,"status":…,"note":…,"device":<this Mac>}
// Photos outside the Dropbox (iCloud) are skipped: the studio can't see them.
//  · outbox.jsonl: every row this Mac wrote, never changed. outbox.sent: the ids the studio has answered for. A row is
//    waiting until its id is in there, so a crash loses nothing; one between sending and marking only sends the row
//    again, and the studio answers "duplicate". Both live in ~/Library/Application Support/io.github.foxforfox.qastudio/ (per Mac:
//    the iCloud-shared data/ folder would have both Macs writing the same file).
//  · The studio is at the address set in settings.json ("studioURL"; none = off); the token is a Keychain item (service "QA Studio verdicts", account "qa-studio"),
//    read through /usr/bin/security (the tool that created the item, so no prompt appears).
// QA_OUTBOX, QA_STUDIO_URL, QA_STUDIO_TOKEN, QA_STUDIO_RETRY and QA_DEVICE point a self-test at scratch things. A
// self-test with no QA_OUTBOX writes nothing, and one only ever talks to this Mac (127.0.0.1), never to the real studio.
let verdictStatuses: Set<String> = ["good", "needs", "skip", "todo"]
let studioURL = savedSettings["studioURL"] as? String   // none = verdicts stay in the outbox, nothing is sent
let outboxFile: URL? = ProcessInfo.processInfo.environment["QA_OUTBOX"].map { URL(fileURLWithPath: $0) }
    ?? (selfTest ? nil : home.appendingPathComponent("Library/Application Support/io.github.foxforfox.qastudio/outbox.jsonl"))
let sentFile = outboxFile.map { $0.deletingPathExtension().appendingPathExtension("sent") }
let hashQueue = DispatchQueue(label: "qa.verdict.hash", qos: .utility) // one at a time: rows land in the order they were set

/// A photo's path below the Dropbox root, or nil when it is not in the Dropbox.
func dropboxRelative(_ path: String) -> String? {
    let root = deliveriesRoot.resolvingSymlinksInPath().path
    let p = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath().path
    return p.hasPrefix(root + "/") ? String(p.dropFirst(root.count + 1)) : nil
}

/// SHA-256 and size of a file's bytes, read in pieces (photos are big), nil if it can't be read.
func fileDigest(_ path: String) -> (sha: String, bytes: Int)? {
    guard let handle = FileHandle(forReadingAtPath: path) else { return nil }
    defer { try? handle.close() }
    var hasher = SHA256(), bytes = 0
    while true {
        // read(upToCount:) answers nil at the end of the file; a read that fails throws.
        let piece: Data?
        do { piece = try handle.read(upToCount: 1 << 20) } catch { return nil }
        guard let piece, !piece.isEmpty else { break }
        hasher.update(data: piece)
        bytes += piece.count
    }
    return (hasher.finalize().map { String(format: "%02x", $0) }.joined(), bytes)
}

/// A JSON string literal (slashes left alone, so a path stays readable).
func jsonText(_ s: String) -> String {
    (try? JSONSerialization.data(withJSONObject: s, options: [.fragmentsAllowed, .withoutEscapingSlashes])).flatMap { String(data: $0, encoding: .utf8) } ?? "\"\""
}

struct VerdictItem { let sku: String, path: String, sha: String, bytes: Int, status: String, note: String? }

/// The page's rows [{sku, path, status, note}] with the file's hash and size, and how many were left out.
func prepareVerdicts(_ rows: [[String: Any]]) -> (items: [VerdictItem], outside: Int, failed: Int) {
    var items: [VerdictItem] = [], outside = 0, failed = 0
    for row in rows {
        guard let sku = row["sku"] as? String, let path = row["path"] as? String,
              let status = row["status"] as? String, verdictStatuses.contains(status) else { failed += 1; continue }
        guard let relative = dropboxRelative(path) else { outside += 1; continue }
        guard let digest = fileDigest(path) else { failed += 1; continue } // not downloaded from Dropbox yet, say
        let note = (row["note"] as? String).map { String($0.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2000)) }.flatMap { $0.isEmpty ? nil : $0 }
        items.append(VerdictItem(sku: sku, path: relative, sha: digest.sha, bytes: digest.bytes, status: status, note: note))
    }
    return (items, outside, failed)
}

/// The studio's address for verdicts, or nil when this run may not send (a self-test only talks to its own stub).
func studioEndpoint() -> URL? {
    let env = ProcessInfo.processInfo.environment
    guard let text = env["QA_STUDIO_URL"] ?? (selfTest ? nil : studioURL), let base = URL(string: text), let host = base.host else { return nil }
    if selfTest, host != "127.0.0.1", host != "localhost" { return nil }
    return base.appendingPathComponent("api/qa/verdicts")
}

/// The token, or nil when there is none on this Mac. Asked each time it is needed, so adding it takes effect without a restart.
func studioToken() -> String? {
    let env = ProcessInfo.processInfo.environment
    if let t = env["QA_STUDIO_TOKEN"] { return t.isEmpty ? nil : t }
    if selfTest { return nil } // a self-test never reads the real Keychain
    let tool = Process(), out = Pipe(), done = DispatchSemaphore(value: 0)
    tool.executableURL = URL(fileURLWithPath: "/usr/bin/security")
    tool.arguments = ["find-generic-password", "-s", "QA Studio verdicts", "-a", "qa-studio", "-w"]
    tool.standardOutput = out; tool.standardError = FileHandle.nullDevice
    tool.terminationHandler = { _ in done.signal() }
    do { try tool.run() } catch { return nil }
    if done.wait(timeout: .now() + 10) == .timedOut { tool.terminate(); return nil }
    let text = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines)
    return tool.terminationStatus == 0 && text?.isEmpty == false ? text : nil
}

/// Which Mac wrote a row: the computer's name.
let deviceName = ProcessInfo.processInfo.environment["QA_DEVICE"] ?? Host.current().localizedName ?? ProcessInfo.processInfo.hostName

/// The outbox and its sender. Everything here runs on `queue`, one thing at a time.
final class Studio {
    static let shared = Studio()
    let queue = DispatchQueue(label: "qa.studio", qos: .utility)
    var loaded = false
    var waiting: [(id: String, line: String)] = []   // rows the studio has not answered for yet, oldest first
    var last: [String: String] = [:]                 // sha256 -> "status|note" of this Mac's newest row for the photo
    var state = "idle"      // idle, sending, retry (offline or a server error), auth (token refused), notoken, off
    var answered = 0        // rows the studio answered for since the app started
    var busy = false
    var rejected: String?   // the token the studio refused: not tried again until the token changes
    var timer: DispatchWorkItem?
    let firstDelay = Double(ProcessInfo.processInfo.environment["QA_STUDIO_RETRY"] ?? "") ?? 30
    lazy var delay = firstDelay
    let session = URLSession(configuration: .ephemeral)

    /// Reads the outbox and the sent ids once. A last line cut short by a crash is ignored (and ended, so the next row starts clean).
    func load() {
        guard !loaded, let outbox = outboxFile, let sentPath = sentFile else { return }
        loaded = true
        let sent = Set(((try? String(contentsOf: sentPath, encoding: .utf8)) ?? "").split(separator: "\n").map(String.init))
        let text = (try? String(contentsOf: outbox, encoding: .utf8)) ?? ""
        for line in text.split(separator: "\n") {
            guard let o = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any], let id = o["id"] as? String else { continue }
            if let sha = o["sha256"] as? String, let status = o["status"] as? String { last[sha] = "\(status)|\(o["note"] as? String ?? "")" }
            if !sent.contains(id) { waiting.append((id, String(line))) }
        }
        if !text.isEmpty, !text.hasSuffix("\n") { append("\n", to: outbox) }
    }

    /// One write on a file opened for append, then flushed: a line is never split, and is on disk before anyone is told.
    @discardableResult func append(_ text: String, to url: URL) -> Bool {
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let fd = open(url.path, O_WRONLY | O_APPEND | O_CREAT, 0o644)
        guard fd >= 0 else { return false }
        defer { close(fd) }
        let bytes = Array(text.utf8)
        return write(fd, bytes, bytes.count) == bytes.count && fsync(fd) == 0
    }

    /// Puts the page's verdicts in the outbox. A row identical to this Mac's newest for that photo is not written again.
    func add(_ items: [VerdictItem]) -> (queued: Int, repeated: Int, failed: Int) {
        load()
        guard let outbox = outboxFile else { return (0, 0, items.count) }
        let at = ISO8601DateFormatter().string(from: Date()) // UTC, whole seconds: 2026-11-18T19:04:11Z
        var queued = 0, repeated = 0, failed = 0
        for item in items {
            let state = "\(item.status)|\(item.note ?? "")"
            if last[item.sha] == state { repeated += 1; continue }
            let id = UUID().uuidString.lowercased()
            let line = "{\"v\":1,\"id\":\"\(id)\",\"at\":\"\(at)\",\"sku\":\(jsonText(item.sku)),\"path\":\(jsonText(item.path)),\"sha256\":\"\(item.sha)\","
                + "\"bytes\":\(item.bytes),\"status\":\"\(item.status)\",\"note\":\(item.note.map(jsonText) ?? "null"),\"device\":\(jsonText(deviceName))}"
            if append(line + "\n", to: outbox) { last[item.sha] = state; waiting.append((id, line)); queued += 1 } else { failed += 1 }
        }
        if queued > 0, state != "retry" { kick() } // while backing off, the timer decides when to try again
        return (queued, repeated, failed)
    }

    /// Sends the next batch if there is one and sending is possible.
    func kick() {
        load()
        guard !busy else { return }
        guard !waiting.isEmpty else { state = "idle"; return }
        guard let url = studioEndpoint() else { state = "off"; return }
        guard let token = studioToken() else { state = "notoken"; later(60); return } // looks again in a minute: she may add it
        if token == rejected { state = "auth"; later(60); return }                    // the network is not touched until the token changes
        rejected = nil
        busy = true; state = "sending"
        let batch = Array(waiting.prefix(200))
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(("{\"rows\":[" + batch.map { $0.line }.joined(separator: ",") + "]}").utf8)
        session.dataTask(with: request) { data, response, error in
            self.queue.async { self.answer(batch.map { $0.id }, token, data, response as? HTTPURLResponse, error) }
        }.resume()
    }

    func later(_ seconds: Double) {
        timer?.cancel()
        let item = DispatchWorkItem { self.timer = nil; self.kick() }
        timer = item
        queue.asyncAfter(deadline: .now() + seconds, execute: item)
    }
    /// Offline or a server error: try again after 30 s, then 60 s, doubling to 15 minutes.
    func backOff() {
        state = "retry"
        later(delay)
        delay = min(delay * 2, 900)
    }

    func answer(_ ids: [String], _ token: String, _ data: Data?, _ response: HTTPURLResponse?, _ error: Error?) {
        busy = false
        guard error == nil, let response else { return backOff() }
        if response.statusCode == 401 || response.statusCode == 403 { rejected = token; state = "auth"; later(60); return }
        guard response.statusCode == 200, let data, let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let results = body["results"] as? [[String: Any]] else { return backOff() }
        // Whatever the answer for a row (applied, stale, held, duplicate), the studio has it: it is done. A row it calls
        // invalid never will be accepted: said once here, then dropped.
        let asked = Set(ids)
        let done = results.compactMap { r -> String? in
            guard let id = r["id"] as? String, asked.contains(id) else { return nil }
            if r["outcome"] as? String == "invalid" { fputs("QA_STUDIO: the studio refused row \(id): \(r["reason"] ?? "no reason given")\n", stderr) }
            return id
        }
        guard !done.isEmpty, let sentPath = sentFile, append(done.map { $0 + "\n" }.joined(), to: sentPath) else { return backOff() }
        let gone = Set(done)
        waiting.removeAll { gone.contains($0.id) }
        answered += done.count
        delay = firstDelay
        kick() // the next batch, if more than 200 were waiting; else idle
    }

    func status() -> [String: Any] { load(); return ["waiting": waiting.count, "state": state, "answered": answered] }
}
