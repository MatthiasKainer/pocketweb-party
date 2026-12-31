import Foundation
import ImageIO
import UniformTypeIdentifiers

/// One outbound socket to the public directory. Photos are reduced before they
/// are sent so a large JPEG does not drop the connection.
final class DirectoryLink: NSObject, URLSessionWebSocketDelegate {
    private let root: URL
    private var record: [String: Any]
    private let resign: () -> [String: Any]?
    private var task: URLSessionWebSocketTask?
    private var session: URLSession?
    private var stopped = false
    private let queue = DispatchQueue(label: "dev.pocketweb.directory")

    init(root: URL, record: [String: Any], resign: @escaping () -> [String: Any]?) {
        self.root = root
        self.record = record
        self.resign = resign
    }

    private var age: Int { Int(Date().timeIntervalSince1970) - (record["issued"] as? Int ?? 0) }

    func start() {
        stopped = false
        dial()
    }

    func stop() {
        stopped = true
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    private func dial() {
        guard !stopped else { return }
        // The directory only takes a record signed in the last ten minutes.
        if age > 300, let fresh = resign() { record = fresh }
        let direct = record["direct"] as? String ?? ""
        let id = direct.split(separator: "/").last.map(String.init) ?? ""
        guard id.count == 64, let url = URL(string: "wss://pocketweb.party/v1/attach?id=\(id)") else { return }
        register()
        let session = URLSession(configuration: .default, delegate: self, delegateQueue: nil)
        self.session = session
        var request = URLRequest(url: url)
        if let data = try? JSONSerialization.data(withJSONObject: signed(record)), let text = String(data: data, encoding: .utf8) {
            request.setValue(text, forHTTPHeaderField: "X-Pocket-Record")
        }
        let task = session.webSocketTask(with: request)
        self.task = task
        task.resume()
        listen()
        pingLater()
    }

    private func register() {
        guard let url = URL(string: "https://pocketweb.party/v1/register"),
              let body = try? JSONSerialization.data(withJSONObject: signed(record)) else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        URLSession.shared.dataTask(with: request).resume()
    }

    private func signed(_ record: [String: Any]) -> [String: Any] {
        [
            "public_key": record["public_key"] as? String ?? "",
            "sequence": record["sequence"] as? Int ?? 0,
            "issued": record["issued"] as? Int ?? 0,
            "expires": record["expires"] as? Int ?? 0,
            "direct": record["direct"] as? String ?? "",
            "onion": record["onion"] as? String ?? "",
            "signature": record["signature"] as? String ?? ""
        ]
    }

    private func listen() {
        task?.receive { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(let message):
                if case .string(let text) = message { self.answer(text) }
                self.listen()
            case .failure:
                self.reconnect()
            }
        }
    }

    private func answer(_ text: String) {
        guard let data = text.data(using: .utf8),
              let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        if (msg["type"] as? String) == "stats", let stats = msg["stats"] as? [String: Any] {
            // Visitor counts from the directory, for the dashboard.
            try? JSONSerialization.data(withJSONObject: stats).write(to: root.appendingPathComponent("stats.json"))
            return
        }
        guard (msg["type"] as? String) == "get" else { return }
        let path = msg["path"] as? String ?? "/"
        let id = msg["id"] as? String ?? ""
        let file = readSite(path)
        var reply: [String: Any] = ["type": "file", "id": id, "status": file.status, "mime": file.mime]
        reply["body"] = file.body.base64EncodedString()
        guard let raw = try? JSONSerialization.data(withJSONObject: reply), let encoded = String(data: raw, encoding: .utf8) else { return }
        task?.send(.string(encoded)) { [weak self] error in
            if error != nil { self?.reconnect() }
        }
    }

    private func readSite(_ path: String) -> (status: Int, mime: String, body: Data) {
        var rel = path == "/" || path.isEmpty ? "index.html" : path
        if rel.hasPrefix("/") { rel.removeFirst() }
        let pattern = #"^[A-Za-z0-9_./-]{1,125}$"#
        if rel.range(of: pattern, options: .regularExpression) == nil || rel.split(separator: "/").contains(where: { $0 == ".." || $0.hasPrefix(".") }) {
            return (404, "text/plain; charset=utf-8", Data("Not found".utf8))
        }
        let file = root.appendingPathComponent("site").appendingPathComponent(rel)
        guard let data = try? Data(contentsOf: file) else {
            return (404, "text/plain; charset=utf-8", Data("Not found".utf8))
        }
        let photo = rel.hasSuffix(".jpg") || rel.hasSuffix(".jpeg")
        let body = photo ? Photos.shrink(data, limit: 320_000) : data
        if body.count > 700_000 {
            return (413, "text/plain; charset=utf-8", Data("This file is too large to relay. It is still on this Mac.".utf8))
        }
        let mime: String
        if rel.hasSuffix(".html") { mime = "text/html; charset=utf-8" }
        else if rel.hasSuffix(".css") { mime = "text/css; charset=utf-8" }
        else if photo { mime = "image/jpeg" }
        else if rel.hasSuffix(".xml") { mime = "application/rss+xml; charset=utf-8" }
        else if rel.hasSuffix(".json") { mime = "application/json" }
        else if rel.hasSuffix(".svg") { mime = "image/svg+xml" }
        else { mime = "application/octet-stream" }
        return (200, mime, body)
    }

    private func pingLater() {
        queue.asyncAfter(deadline: .now() + 50) { [weak self] in
            guard let self, !self.stopped else { return }
            // The listing lasts six hours. Renew it halfway without dropping the socket.
            if self.age > 3 * 3600, let fresh = self.resign() {
                self.record = fresh
                self.register()
            }
            self.task?.sendPing { [weak self] error in
                if error != nil { self?.reconnect(); return }
                self?.pingLater()
            }
        }
    }

    private func reconnect() {
        guard !stopped else { return }
        task?.cancel(with: .goingAway, reason: nil)
        queue.asyncAfter(deadline: .now() + 2) { [weak self] in self?.dial() }
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol `protocol`: String?) {}
    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        reconnect()
    }
}

enum Photos {
    static func shrink(_ data: Data, limit: Int) -> Data {
        if data.count <= limit { return data }
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return data }
        return encode(image, limit: limit) ?? data
    }

    static func saveJPEG(from url: URL, to dest: URL) throws {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            throw NSError(domain: "PocketWeb", code: 1, userInfo: [NSLocalizedDescriptionKey: "This photo could not be read"])
        }
        let scaled = scale(image, maxEdge: 1600)
        guard let data = encode(scaled, limit: 400_000) else {
            throw NSError(domain: "PocketWeb", code: 2, userInfo: [NSLocalizedDescriptionKey: "This photo could not be saved"])
        }
        try data.write(to: dest)
    }

    private static func scale(_ image: CGImage, maxEdge: CGFloat) -> CGImage {
        let w = CGFloat(image.width), h = CGFloat(image.height)
        let scale = min(1, maxEdge / max(w, h))
        let tw = max(1, Int(w * scale)), th = max(1, Int(h * scale))
        if tw == image.width && th == image.height { return image }
        guard let ctx = CGContext(data: nil, width: tw, height: th, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return image }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: tw, height: th))
        return ctx.makeImage() ?? image
    }

    private static func encode(_ image: CGImage, limit: Int) -> Data? {
        var quality: CGFloat = 0.72
        var best: Data?
        while quality >= 0.4 {
            let data = NSMutableData()
            guard let dest = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return best }
            CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            if !CGImageDestinationFinalize(dest) { return best }
            best = data as Data
            if data.length <= limit { return data as Data }
            quality -= 0.12
        }
        return best
    }
}
