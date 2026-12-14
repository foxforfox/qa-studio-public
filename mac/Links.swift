// QA Studio, the Mac side: links a chat can open (http://localhost:47873/S…).
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

// ---- Links a chat can open: http://localhost:47873/S9000003 ----
// The Claude desktop app stopped handing qastudio:// links to
// macOS, but it does open localhost links. So the app listens on this Mac only (both loopback addresses), takes
// `GET /S…` and nothing else, opens the product exactly as the qastudio:// link does, and answers with a one-line
// page. A self-test listens only when QA_LINK_PORT names a port. qa_show.py `link` writes these links.
let linkPort: UInt16 = ProcessInfo.processInfo.environment["QA_LINK_PORT"].flatMap { UInt16($0) } ?? (selfTest ? 0 : 47873)
final class LinkServer {
    static let shared = LinkServer()
    private var listeners: [NWListener] = []
    func start(open: @escaping (String) -> Void) {
        guard linkPort > 0, let port = NWEndpoint.Port(rawValue: linkPort) else { return }
        for host in [NWEndpoint.Host.ipv4(.loopback), NWEndpoint.Host.ipv6(.loopback)] {
            let params = NWParameters.tcp
            params.requiredLocalEndpoint = .hostPort(host: host, port: port)
            params.allowLocalEndpointReuse = true
            guard let listener = try? NWListener(using: params) else { continue }
            listener.newConnectionHandler = { connection in
                connection.start(queue: .main)
                connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { data, _, _, _ in
                    let (status, words) = Self.answer(String(decoding: data ?? Data(), as: UTF8.self), open: open)
                    let page = "<!doctype html><meta charset=utf-8><title>QA Studio</title><body style=\"margin:0;background:#0e0e10;color:#e8e8ec;font:15px -apple-system,sans-serif;display:grid;place-items:center;height:100vh\"><p>\(words)</p>"
                    let reply = "HTTP/1.1 \(status)\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: \(page.utf8.count)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n\(page)"
                    connection.send(content: reply.data(using: .utf8), completion: .contentProcessed { _ in connection.cancel() })
                }
            }
            listener.start(queue: .main)
            listeners.append(listener)
        }
    }
    /// Only `GET /S9000003` (several: `/S…,S…`; a card: `?card=<id>`), asked of localhost itself (a page elsewhere
    /// that points a name at 127.0.0.1 is refused). Returns the status line and the words for the page.
    static func answer(_ request: String, open: (String) -> Void) -> (String, String) {
        let lines = request.components(separatedBy: "\r\n"), first = lines.first?.split(separator: " ") ?? []
        let host = lines.first { $0.lowercased().hasPrefix("host:") }?.dropFirst(5).trimmingCharacters(in: .whitespaces).lowercased() ?? ""
        guard first.count >= 2, first[0] == "GET", ["localhost:\(linkPort)", "127.0.0.1:\(linkPort)", "[::1]:\(linkPort)"].contains(host),
              first[1].hasPrefix("/S") || first[1].hasPrefix("/s"), let url = URL(string: "qastudio://" + first[1].dropFirst()), let link = linkRequest(url)
        else { return ("404 Not Found", "This is not a QA Studio link.") }
        open(link)
        let skus = (try? JSONSerialization.jsonObject(with: Data(link.utf8)) as? [String: Any])?["skus"] as? [String] ?? []
        return ("200 OK", "\(skus.joined(separator: ", ")) is open in QA Studio. You can close this.")
    }
}
