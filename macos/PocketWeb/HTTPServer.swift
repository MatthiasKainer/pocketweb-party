import Darwin
import Foundation

/// Small HTTP server. Headers are read until the blank line, then the body is sent.
/// A browser that keeps the socket open still receives the page.
final class HTTPServer {
    private var fd: Int32 = -1
    private let queue = DispatchQueue(label: "dev.pocketweb.http")
    private var source: DispatchSourceRead?
    private let lock = NSLock()
    var handler: ((String) -> HTTPResponse)?

    struct HTTPResponse {
        var status: Int
        var mime: String
        var body: Data
        var extra: String = ""
    }

    func start(port: UInt16, loopbackOnly: Bool) throws {
        stop()
        let sock = socket(AF_INET, SOCK_STREAM, 0)
        if sock < 0 { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        var yes: Int32 = 1
        setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout.size(ofValue: yes)))
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = port.bigEndian
        addr.sin_addr.s_addr = loopbackOnly ? inet_addr("127.0.0.1") : INADDR_ANY
        let bound = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(sock, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
        }
        if bound != 0 { close(sock); throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EADDRINUSE) }
        if listen(sock, 16) != 0 { close(sock); throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        fd = sock
        let src = DispatchSource.makeReadSource(fileDescriptor: sock, queue: queue)
        src.setEventHandler { [weak self] in self?.acceptOne() }
        src.setCancelHandler { close(sock) }
        source = src
        src.resume()
    }

    func stop() {
        let src = source
        source = nil
        fd = -1
        src?.cancel()
    }

    private func acceptOne() {
        let client = accept(fd, nil, nil)
        if client < 0 { return }
        queue.async { [weak self] in
            self?.serve(client)
        }
    }

    private func serve(_ client: Int32) {
        defer { close(client) }
        var buffer = Data()
        var tmp = [UInt8](repeating: 0, count: 2048)
        let deadline = Date().addingTimeInterval(5)
        while Date() < deadline {
            let n = read(client, &tmp, tmp.count)
            if n <= 0 { break }
            buffer.append(tmp, count: n)
            if buffer.range(of: Data("\r\n\r\n".utf8)) != nil || buffer.count > 16384 { break }
        }
        guard let text = String(data: buffer, encoding: .utf8),
              let line = text.split(separator: "\r\n", omittingEmptySubsequences: false).first else { return }
        let parts = line.split(separator: " ")
        guard parts.count >= 2, parts[0] == "GET" else { return }
        let target = String(parts[1])
        let response = handler?(target) ?? HTTPResponse(status: 404, mime: "text/plain; charset=utf-8", body: Data("Not found".utf8))
        var header = "HTTP/1.1 \(response.status) \(response.status == 200 ? "OK" : "ERROR")\r\n"
        header += "Content-Type: \(response.mime)\r\nContent-Length: \(response.body.count)\r\n"
        header += "Cache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n"
        header += response.extra
        header += "\r\n"
        var out = Data(header.utf8)
        out.append(response.body)
        out.withUnsafeBytes { raw in
            if let base = raw.baseAddress { _ = write(client, base, raw.count) }
        }
        shutdown(client, SHUT_WR)
    }

    static func fileResponse(_ file: URL, rel: String) -> HTTPResponse {
        guard let data = try? Data(contentsOf: file) else {
            return HTTPResponse(status: 404, mime: "text/plain; charset=utf-8", body: Data("Not found".utf8))
        }
        let mime: String
        if rel.hasSuffix(".html") { mime = "text/html; charset=utf-8" }
        else if rel.hasSuffix(".css") { mime = "text/css; charset=utf-8" }
        else if rel.hasSuffix(".js") { mime = "text/javascript; charset=utf-8" }
        else if rel.hasSuffix(".svg") { mime = "image/svg+xml" }
        else if rel.hasSuffix(".jpg") || rel.hasSuffix(".jpeg") { mime = "image/jpeg" }
        else if rel.hasSuffix(".mp4") { mime = "video/mp4" }
        else if rel.hasSuffix(".json") { mime = "application/json; charset=utf-8" }
        else if rel.hasSuffix(".xml") { mime = "application/rss+xml; charset=utf-8" }
        else if rel.hasSuffix(".woff2") { mime = "font/woff2" }
        else { mime = "application/octet-stream" }
        let csp = rel.hasPrefix("app/")
            ? "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:\r\n"
            : "Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'\r\n"
        return HTTPResponse(status: 200, mime: mime, body: data, extra: csp)
    }
}
