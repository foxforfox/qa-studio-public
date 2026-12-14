// QA Studio, the Mac side: the qa:// pages and photos.
// Split out of QAStudio.swift in the 2026-11-24 refactor; built together by build.sh.
import Cocoa
import CryptoKit
import Network
import QuickLookThumbnailing
import UniformTypeIdentifiers
import Vision
import WebKit

final class SchemeHandler: NSObject, WKURLSchemeHandler {
    var web = chooseWeb().dir          // the page's files: the app's own, or the newer synced ones
    var served = ""                    // the stamp of what is being served, to notice a newer release later
    // Tasks the page cancelled (thumbnails scrolled away); answering one of those crashes WebKit.
    var stopped = Set<ObjectIdentifier>()
    // Thumbnails already made this run, by path, size and the photo's last-changed stamp.
    let thumbs: NSCache<NSString, NSData> = { let c = NSCache<NSString, NSData>(); c.totalCostLimit = 128 << 20; return c }()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let param = { (name: String) in query.first { $0.name == name }?.value }
        var image: URL?
        if url.path == "/img" || url.path == "/thumb", let f = insideHome(param("path")), imageExt.contains(f.pathExtension.lowercased()) {
            image = f
        }
        if url.path == "/thumb", let image {
            // QuickLook thumbnails: a 300 px preview instead of an 8 MB PNG, cached by the system.
            let size = CGFloat(Double(param("s") ?? "") ?? 300)
            // Keyed on the file's own last-changed time, not the page's idea of it: a photo re-rendered
            // under the same name gets a new thumbnail even before the next scan.
            let key = "\(image.path)|\(Int(size))|\(fileStamp(image))" as NSString
            if let made = thumbs.object(forKey: key) { return answer(task, url, made as Data, "image/jpeg") }
            let req = QLThumbnailGenerator.Request(fileAt: image, size: CGSize(width: size, height: size), scale: 1, representationTypes: .thumbnail)
            QLThumbnailGenerator.shared.generateBestRepresentation(for: req) { rep, _ in
                let data = rep.flatMap { NSBitmapImageRep(cgImage: $0.cgImage).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) }
                DispatchQueue.main.async {
                    if let data { self.thumbs.setObject(data as NSData, forKey: key, cost: data.count) }
                    self.answer(task, url, data, "image/jpeg")
                }
            }
            return
        }
        var file = image
        if url.path != "/img" && url.path != "/thumb" {
            let f = web.appendingPathComponent(url.path == "/" ? "index.html" : String(url.path.dropFirst())).standardizedFileURL
            if f.path.hasPrefix(web.path + "/") { file = f }
        }
        guard let file else { return answer(task, url, nil, "") }
        // Off the main thread: a Dropbox online-only file downloads while it is read.
        DispatchQueue.global(qos: .userInitiated).async {
            let data = try? Data(contentsOf: file)
            let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            DispatchQueue.main.async { self.answer(task, url, data, mime) }
        }
    }

    func answer(_ task: WKURLSchemeTask, _ url: URL, _ data: Data?, _ mime: String) {
        if stopped.remove(ObjectIdentifier(task)) != nil { return }
        guard let data else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!)
            return task.didFinish()
        }
        var headers = ["Content-Type": mime, "Content-Length": "\(data.count)"]
        // A photo address with its last-changed stamp (&m=) never changes what it shows.
        if url.query?.contains("&m=") == true { headers["Cache-Control"] = "max-age=31536000, immutable" }
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { stopped.insert(ObjectIdentifier(task)) }
}
