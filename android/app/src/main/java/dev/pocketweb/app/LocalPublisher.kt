package dev.pocketweb.app

import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * The phone is the origin. Serves signed files already on this device.
 * Nothing is uploaded. A LAN address is not a public DNS name.
 *
 * Binds every interface so a visitor on the same Wi-Fi — or another emulator
 * reached through the host — can open the site. Stops when the owner stops
 * sharing or the process ends.
 */
internal class LocalPublisher(private val root: File, private val onVisit: (String) -> Unit = {}) {
    private val pool = Executors.newCachedThreadPool()
    private var listener: ServerSocket? = null
    private val running = AtomicBoolean(false)
    private val bytesServed = AtomicLong(0)
    private val visitors = ConcurrentHashMap.newKeySet<String>()
    @Volatile private var linkToken: String? = null
    @Volatile private var startedAt = 0L
    @Volatile var localUrl: String? = null
        private set

    fun start(token: String?): String {
        if (running.get() && linkToken == token && localUrl != null) return localUrl!!
        stop()
        require(Served.signed(root)) { I18n.now("lp.signYourWebsiteBefore") }
        val socket = ServerSocket()
        socket.reuseAddress = true
        var bound = false
        var last: Exception? = null
        repeat(6) { attempt ->
            if (bound) return@repeat
            try {
                // An IPv4 wildcard. Binding the string "0.0.0.0" can come out as
                // an IPv6-only socket on Android, which Wi-Fi clients cannot use.
                socket.bind(InetSocketAddress(java.net.InetAddress.getByAddress(byteArrayOf(0, 0, 0, 0)), 8790))
                bound = true
            } catch (e: java.net.BindException) {
                last = e
                try { Thread.sleep(200L * (attempt + 1)) } catch (_: InterruptedException) {}
            }
        }
        if (!bound) {
            socket.close()
            throw IllegalStateException(I18n.now("lp.thisPhoneIsAlready"))
        }
        listener = socket
        linkToken = token?.takeIf { it.isNotEmpty() }
        startedAt = System.currentTimeMillis()
        bytesServed.set(0)
        visitors.clear()
        running.set(true)
        val ip = advertiseIpv4()
        val suffix = if (linkToken == null) "" else "?k=$linkToken"
        localUrl = "http://$ip:8790/$suffix"
        pool.execute {
            try {
                while (running.get() && !socket.isClosed) {
                    val client = socket.accept()
                    pool.execute { respond(client) }
                }
            } catch (_: Exception) {
            }
        }
        return localUrl!!
    }

    fun snapshot(): JSONObject {
        val up = if (startedAt == 0L || !running.get()) 0 else (System.currentTimeMillis() - startedAt) / 1000
        return JSONObject()
            .put("hosting", running.get())
            .put("url", localUrl ?: "")
            .put("visitors", visitors.size)
            .put("bytes_served", bytesServed.get())
            .put("uptime_secs", up)
    }

    private fun advertiseIpv4(): String {
        val interfaces = NetworkInterface.getNetworkInterfaces() ?: return "127.0.0.1"
        var fallback: String? = null
        while (interfaces.hasMoreElements()) {
            val net = interfaces.nextElement()
            if (!net.isUp || net.isLoopback) continue
            val name = net.name
            for (address in net.inetAddresses) {
                if (address !is Inet4Address || address.isLoopbackAddress) continue
                val host = address.hostAddress ?: continue
                if (name.startsWith("wlan") || name.startsWith("wifi")) return host
                if (fallback == null) fallback = host
            }
        }
        return fallback ?: "127.0.0.1"
    }

    fun stop() {
        running.set(false)
        listener?.close()
        listener = null
        localUrl = null
        linkToken = null
        startedAt = 0L
    }

    fun close() {
        stop()
        pool.shutdownNow()
    }

    private fun respond(socket: Socket) {
        socket.use {
            try {
                it.soTimeout = 5000
                val reader = it.getInputStream().bufferedReader()
                val line = reader.readLine()?.split(" ") ?: return
                if (line.size < 2 || line[0] != "GET" && line[0] != "HEAD") return
                val raw = line[1]
                val requestPath = raw.substringBefore('?')
                val query = raw.substringAfter('?', "")
                var range: String? = null
                // Stop at the blank line. A browser keeps the socket open waiting
                // for the page; reading past the headers blocks, times out, and
                // the phone closes without sending anything (ERR_EMPTY_RESPONSE).
                for (n in 0 until 50) {
                    val header = reader.readLine() ?: break
                    if (header.isEmpty()) break
                    if (header.startsWith("Range:", ignoreCase = true)) range = header.substringAfter(':').trim()
                }
                val required = linkToken
                if (required != null && queryParam(query, "k") != required) {
                    val body = "This link needs its key.".toByteArray()
                    it.getOutputStream().write(
                        ("HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n").toByteArray() + body
                    )
                    return
                }
                val rel = if (requestPath == "/" || requestPath.isEmpty()) "index.html" else requestPath.removePrefix("/")
                if (!rel.matches(Regex("[A-Za-z0-9_./-]{1,125}")) ||
                    rel.split('/').any { part -> part == ".." || part.startsWith(".") }
                ) return
                val file = Served.file(root, rel)
                if (file == null || !file.isFile || file.length() > 100_000_000L) {
                    // A page address the site does not have: the engine's "Not found" page in the site's look.
                    val page = if (!rel.substringAfterLast('/').contains('.') || rel.endsWith(".html")) Served.file(root, "404.html")?.takeIf { f -> f.isFile } else null
                    val missing = page?.readBytes() ?: "Not found".toByteArray()
                    val kind = if (page != null) "Content-Type: text/html; charset=utf-8\r\n" else ""
                    it.getOutputStream().write(
                        ("HTTP/1.1 404 Not Found\r\n${kind}Content-Length: ${missing.size}\r\nConnection: close\r\n\r\n").toByteArray() + missing
                    )
                    return
                }
                val mime = when {
                    rel.endsWith(".html") -> "text/html; charset=utf-8"
                    rel.endsWith(".css") -> "text/css; charset=utf-8"
                    rel.endsWith(".js") -> "text/javascript; charset=utf-8"
                    rel.endsWith(".jpg") -> "image/jpeg"
                    rel.endsWith(".mp4") -> "video/mp4"
                    rel.endsWith(".json") -> "application/json"
                    rel.endsWith(".xml") -> "application/xml"
                    else -> "application/octet-stream"
                }
                val size = file.length()
                var from = 0L
                var to = size - 1
                var partial = false
                if (range != null && range!!.startsWith("bytes=") && size > 0) {
                    val pair = range!!.substringAfter("bytes=").substringBefore(',').split('-', limit = 2)
                    if (pair.size == 2 && pair[0].isNotEmpty()) {
                        val start = pair[0].toLongOrNull()
                        val end = if (pair[1].isEmpty()) size - 1 else pair[1].toLongOrNull()
                        if (start != null && end != null && start >= 0 && start < size && end >= start) {
                            from = start
                            to = end.coerceAtMost(size - 1)
                            partial = true
                        }
                    }
                }
                val length = (to - from + 1).coerceAtLeast(0)
                val header = "HTTP/1.1 " + (if (partial) "206 Partial Content" else "200 OK") +
                    "\r\nContent-Type: $mime\r\nContent-Length: $length\r\nAccept-Ranges: bytes" +
                    (if (partial) "\r\nContent-Range: bytes $from-$to/$size" else "") +
                    "\r\nCache-Control: no-store\r\nConnection: close" +
                    "\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; media-src 'self'; img-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://open.spotify.com\r\n\r\n"
                val out = it.getOutputStream()
                out.write(header.toByteArray())
                if (line[0] != "HEAD" && length > 0) RandomAccessFile(file, "r").use { data ->
                    data.seek(from)
                    var left = length
                    val buf = ByteArray(65536)
                    while (left > 0) {
                        val n = data.read(buf, 0, minOf(left, buf.size.toLong()).toInt())
                        if (n < 0) break
                        out.write(buf, 0, n)
                        left -= n
                    }
                }
                out.flush()
                try { it.shutdownOutput() } catch (_: Exception) {}
                bytesServed.addAndGet(length)
                if (rel.endsWith(".html")) visitors.add(it.inetAddress.hostAddress ?: "visitor")
                if (line[0] == "GET" && !partial && ViewLog.isPage(requestPath)) {
                    val title = ViewLog.titleOf(file.inputStream().use { data -> val head = ByteArray(4000); String(head, 0, maxOf(0, data.read(head)), Charsets.UTF_8) })
                    // Over Wi-Fi every view counts as a reader: no visitor is told apart here.
                    val path = "/" + rel.removeSuffix("index.html")
                    ViewLog.record(root, path, title)
                    if (!File(root, "quiet-visits").isFile && ViewLog.notice(root, path, ViewLog.worth(root, path))) onVisit(Weekly.pageTitle(root, path))
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun queryParam(query: String, name: String): String? {
        for (part in query.split('&')) {
            val key = part.substringBefore('=')
            if (key == name) {
                return URLDecoder.decode(part.substringAfter('='), "UTF-8")
            }
        }
        return null
    }
}
