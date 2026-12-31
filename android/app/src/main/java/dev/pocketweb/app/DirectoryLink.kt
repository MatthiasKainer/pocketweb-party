package dev.pocketweb.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.security.SecureRandom
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Keeps this phone in the public directory and answers visitor reads over one
 * outbound socket. Page bytes are sent only when someone asks. Protocol pings
 * keep the path open; Cloudflare answers them without running the Worker.
 * If a ping is not answered, the socket is dead and this dials again.
 * The directory is the host the record names. `beside`: connected in addition while the site moves, its state in a file of its own.
 */
internal class DirectoryLink(
    private val root: File,
    initialRecord: String,
    private val onGuest: (JSONObject) -> Unit = {},
    private val onVisit: (String) -> Unit = {},
    private val onCallback: (JSONObject) -> Unit = {},
    private val onKnock: (JSONObject) -> Unit = {},
    private val onBrought: (String, String, Boolean) -> Unit = { _, _, _ -> },
    beside: Boolean = false,
    private val resign: () -> String?,
) {
    val host = Hosts.of(try { JSONObject(initialRecord).optString("direct") } catch (_: Exception) { "" })
    @Volatile private var status = File(root, if (beside) ARRIVING else "host-status.json")
    @Volatile private var recordText = initialRecord
    @Volatile private var stop = false
    @Volatile private var live: OutputStream? = null
    @Volatile private var awaySent: String? = null
    private var socket: SSLSocket? = null
    private var thread: Thread? = null

    fun start() {
        thread = Thread({
            while (!stop) {
                try {
                    // The directory only takes a record signed in the last ten minutes.
                    if (age(JSONObject(recordText)) > 300) resign()?.let { recordText = it }
                    val record = JSONObject(recordText)
                    note(JSONObject().put("public_url", record.optString("direct")).put("registry", "listing"))
                    when (post(record)) {
                        201, 200 -> {
                            note(JSONObject().put("registry", "listed"))
                            serve(record)
                        }
                        409 -> resign()?.let { recordText = it }
                        422 -> {
                            note(JSONObject().put("registry", "rejected"))
                            resign()?.let { recordText = it }
                            sleepQuiet(15_000)
                        }
                        else -> sleepQuiet(2_000)
                    }
                } catch (_: Exception) {
                    note(JSONObject().put("registry", "retrying"))
                    sleepQuiet(2_000)
                }
            }
        }, "pocketweb-directory").also { it.isDaemon = true; it.start() }
    }

    /** The site is at this host now: what this link knows goes where the app looks. */
    fun settle() {
        val known = try { JSONObject(status.readText()) } catch (_: Exception) { JSONObject() }
        status.delete()
        status = File(root, "host-status.json")
        note(known)
    }

    fun close() {
        stop = true
        // Taken off the internet: the directory hears it as the last word, so visitors are not asked to knock. Off the main thread.
        val out = live
        if (out != null && File(root, "taken-down").isFile) Thread { try { sendAway(out) } catch (_: Exception) {}; try { socket?.close() } catch (_: Exception) {} }.start()
        else try { socket?.close() } catch (_: Exception) {}
        thread?.interrupt()
    }

    private fun post(record: JSONObject): Int {
        val body = signed(record)
        val conn = URL("https://$host/v1/register").openConnection() as HttpURLConnection
        return try {
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.connectTimeout = 12000
            conn.readTimeout = 12000
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toString().toByteArray()) }
            conn.responseCode
        } finally { conn.disconnect() }
    }

    private fun serve(record: JSONObject) {
        val id = record.getString("direct").substringAfter("/s/").trimEnd('/')
        val factory = SSLSocketFactory.getDefault() as SSLSocketFactory
        val link = factory.createSocket(host, 443) as SSLSocket
        socket = link
        try {
            // A plain TLS socket does not check whose certificate it was shown; this does.
            link.sslParameters = link.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
            link.startHandshake()
            link.soTimeout = 50_000
            val out = link.outputStream
            val input = link.inputStream
            val key = ByteArray(16).also { SecureRandom().nextBytes(it) }
            val nonce = Base64.encodeToString(key, Base64.NO_WRAP)
            val req = "GET /v1/attach?id=$id HTTP/1.1\r\nHost: $host\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: $nonce\r\nSec-WebSocket-Version: 13\r\nX-Pocket-Record: ${signed(record)}\r\n\r\n"
            out.write(req.toByteArray())
            out.flush()
            val status = readHttpHead(input)
            if (!status.contains("101")) throw IllegalStateException("Directory did not accept the phone")
            // When: what waited for the phone comes right after, so the app says nothing is waiting only a moment later.
            note(JSONObject().put("registry", "connected").put("connected_at", System.currentTimeMillis()))
            var awaitingPong = false
            var pushSent = ""
            awaySent = null
            live = out
            while (!stop) {
                // Where a knock should go while this phone is away.
                // Only pocketweb.party can use this phone's push address (it belongs to the app's own Firebase project), so no other host is given it.
                val push = if (host != Hosts.PARTY) "" else try { File(root, "push-token").readText() } catch (_: Exception) { "" }
                if (push != pushSent) {
                    sendText(out, JSONObject().put("type", "push").put("token", push).toString())
                    pushSent = push
                }
                // What the owner shows while away, sent on each connect and whenever it changes.
                sendAway(out)
                // The listing lasts six hours. Renew it halfway without dropping the socket.
                if (age(JSONObject(recordText)) > 3 * 3600) {
                    resign()?.let { recordText = it }
                    try { post(JSONObject(recordText)) } catch (_: Exception) {}
                }
                val incoming = try {
                    readIncoming(input, out)
                } catch (_: SocketTimeoutException) {
                    // A quiet socket is normal. A ping that never comes back means
                    // the carrier dropped the path and this end must dial again.
                    if (awaitingPong) break
                    try { sendPing(out) } catch (_: Exception) { break }
                    awaitingPong = true
                    continue
                }
                when (incoming) {
                    is Incoming.Closed -> break
                    is Incoming.Pong -> awaitingPong = false
                    is Incoming.Text -> {
                        awaitingPong = false
                        val msg = try { JSONObject(incoming.value) } catch (_: Exception) { continue }
                        if (msg.optString("type") == "stats") {
                            // Visitor counts from the directory, for the dashboard. A site credited since the last count is news.
                            val before = try { JSONObject(File(root, "stats.json").readText()) } catch (_: Exception) { null }
                            val after = msg.optJSONObject("stats") ?: JSONObject()
                            try { File(root, "stats.json").writeText(after.toString()) } catch (_: Exception) {}
                            newlyBrought(before, after)?.let { Weekly.note(root, "brought"); onBrought(it.first, it.second, it.third) }
                            continue
                        }
                        if (msg.optString("type") == "knocks") {
                            // Who knocked while this phone was away, or just now.
                            val list = msg.optJSONArray("list")
                            for (i in 0 until minOf(list?.length() ?: 0, 20)) list?.optJSONObject(i)?.let {
                                if (Blocked.has(root, it.optString("from"))) return@let
                                Hosts.learn(root, it.optString("from"), host, Hosts.Word.HOST)
                                it.put("host", host)
                                // An unfollow only takes a name off the list of followers, quietly.
                                if (it.optString("kind") == "unfollow") { if (Regex("[0-9a-f]{64}").matches(it.optString("from"))) { Followers.remove(root, it.optString("from")); KnockInbox.dropFollow(root, it.optString("from")) }; return@let }
                                // A second heart from the same site on the same post is not news again.
                                if (it.optString("kind") == "like" && !Likes.add(root, it)) return@let
                                if (!KnockInbox.add(root, it)) return@let
                                if (it.optString("kind") == "follow") { Followers.add(root, it); Weekly.note(root, "follow") }
                                if (it.optString("kind") == "like") Weekly.note(root, "like")
                                onKnock(it)
                            }
                            continue
                        }
                        if (msg.optString("type") == "callbacks") {
                            // Requests from visitors, kept only on this phone. The notification names the newest and counts the rest.
                            val list = msg.optJSONArray("list")
                            for (i in 0 until minOf(list?.length() ?: 0, 20)) list?.optJSONObject(i)?.let { if (CallbackInbox.add(root, it)) { Weekly.note(root, "callback"); onCallback(it) } }
                            continue
                        }
                        if (msg.optString("type") == "guest") {
                            // A visitor's note waits for the owner.
                            Hosts.learn(root, msg.optString("from"), host, Hosts.Word.HOST)
                            if (!Blocked.has(root, msg.optString("from")) && GuestInbox.add(root, msg.put("host", host))) { Weekly.note(root, "guest"); onGuest(msg) }
                            continue
                        }
                        if (msg.optString("type") == "read") {
                            // A page a visitor opened, as the directory counted it (its edge copy included, the owner's own views and robots
                            // left out): "right now", and `first` when that visitor opened this page for the first time today.
                            viewed(msg.optString("path"), msg.optBoolean("first"))
                            continue
                        }
                        if (msg.optString("type") != "get") continue
                        val answer = readSite(msg.optString("path"), if (msg.has("start")) msg.optLong("start") else -1L, msg.optLong("length"))
                        answer.put("type", "file").put("id", msg.optString("id"))
                        try { sendText(out, answer.toString()) } catch (_: Exception) { break }
                    }
                }
            }
        } finally {
            try { link.close() } catch (_: Exception) {}
            if (socket === link) socket = null
            if (!stop) note(JSONObject().put("registry", "retrying"))
        }
    }

    /** An address the site does not have: the engine's "Not found" page in the site's look (a page address only), else plain words. */
    private fun notFound(rel: String): JSONObject {
        val page = if (!rel.substringAfterLast('/').contains('.') || rel.endsWith(".html")) Served.file(root, "404.html")?.takeIf { it.isFile } else null
        return if (page != null) JSONObject().put("status", 404).put("mime", "text/html; charset=utf-8").put("body", b64(page.readBytes()))
        else JSONObject().put("status", 404).put("mime", "text/plain; charset=utf-8").put("body", b64("Not found".toByteArray()))
    }

    private fun readSite(path: String, start: Long = -1L, length: Long = 0L): JSONObject {
        val rel = if (path.isBlank() || path == "/") "index.html" else path.removePrefix("/")
        val bad = !rel.matches(Regex("[A-Za-z0-9_./-]{1,125}")) || rel.split('/').any { it == ".." || it.startsWith(".") }
        if (bad) return JSONObject().put("status", 404).put("mime", "text/plain; charset=utf-8").put("body", b64("Not found".toByteArray()))
        val file = Served.file(root, rel) ?: return notFound(rel)
        // A slice of a video: only those bytes are read, never the whole file.
        if (start >= 0 && rel.endsWith(".mp4") && file.isFile) {
            val total = file.length()
            if (start >= total || length <= 0) return JSONObject().put("status", 416).put("total", total)
            val slice = ByteArray(minOf(length, total - start, 524_288L).toInt())
            java.io.RandomAccessFile(file, "r").use { it.seek(start); it.readFully(slice) }
            return JSONObject().put("status", 206).put("mime", "video/mp4").put("body", b64(slice)).put("total", total)
        }
        val photo = rel.endsWith(".jpg") || rel.endsWith(".jpeg")
        val cap = if (photo) 12_000_000L else 1_000_000L
        if (!file.isFile || file.length() > cap) {
            if (!file.isFile) return notFound(rel)
            val message = "This file is too large to relay. It is still on this phone."
            return JSONObject().put("status", if (file.isFile) 413 else 404).put("mime", "text/plain; charset=utf-8").put("body", b64(message.toByteArray()))
        }
        val bytes = if (photo) shrunk(rel, file) else file.readBytes()
        if (bytes.size > 700_000) {
            val message = "This file is too large to relay. It is still on this phone.".toByteArray()
            return JSONObject().put("status", 413).put("mime", "text/plain; charset=utf-8").put("body", b64(message))
        }
        val mime = when {
            rel.endsWith(".html") -> "text/html; charset=utf-8"
            rel.endsWith(".css") -> "text/css; charset=utf-8"
            rel.endsWith(".js") -> "text/javascript; charset=utf-8"
            rel.endsWith(".jpg") || rel.endsWith(".jpeg") -> "image/jpeg"
            rel.endsWith(".svg") -> "image/svg+xml"
            rel.endsWith(".mp4") -> "video/mp4"
            rel.endsWith(".json") -> "application/json"
            rel.endsWith(".xml") -> "application/rss+xml; charset=utf-8"
            rel.endsWith(".woff2") -> "font/woff2"
            else -> "application/octet-stream"
        }
        return JSONObject().put("status", 200).put("mime", mime).put("body", b64(bytes))
    }

    /** A page a visitor read. A post or the request page read by someone new today may be said (ViewLog.notice), by its name in the site. */
    private fun viewed(path: String, first: Boolean) {
        val page = if (path.isBlank()) "/" else path.take(125)
        if (!ViewLog.isPage(page)) return
        val title = Weekly.pageTitle(root, page)
        try {
            ViewLog.record(root, page, title)
            if (first && !File(root, "quiet-visits").isFile && ViewLog.notice(root, page, ViewLog.worth(root, page))) onVisit(title)
        } catch (_: Exception) {}
    }

    private fun signed(record: JSONObject) = JSONObject()
        .put("public_key", record.getString("public_key"))
        .put("sequence", record.getLong("sequence"))
        .put("issued", record.getLong("issued"))
        .put("expires", record.getLong("expires"))
        .put("direct", record.getString("direct"))
        .put("onion", record.optString("onion"))
        .put("signature", record.getString("signature"))

    private fun note(extra: JSONObject) {
        val file = status
        val cur = if (file.isFile) try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() } else JSONObject()
        for (key in extra.keys()) cur.put(key, extra.get(key))
        file.writeText(cur.toString())
    }

    private fun age(record: JSONObject) = System.currentTimeMillis() / 1000 - record.optLong("issued")

    /** Shrinking a large photo takes seconds, so each one is done once and kept. */
    private fun shrunk(rel: String, file: File): ByteArray {
        val name = rel.replace('/', '_')
        val dir = File(root, "relay-cache").apply { mkdirs() }
        val kept = File(dir, "$name-${file.lastModified()}-${file.length()}")
        if (kept.isFile) return kept.readBytes()
        val bytes = shrinkJpeg(file.readBytes(), 320_000)
        dir.listFiles { f -> f.name.startsWith("$name-") }?.forEach { it.delete() }
        kept.writeBytes(bytes)
        return bytes
    }

    private fun sleepQuiet(ms: Long) { try { Thread.sleep(ms) } catch (_: InterruptedException) {} }
    private fun b64(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)

    private fun shrinkJpeg(raw: ByteArray, limit: Int): ByteArray {
        if (raw.size <= limit) return raw
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return raw
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 1400) sample *= 2
        val bitmap = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: return raw
        try {
            var quality = 72
            var best = raw
            while (quality >= 40) {
                val out = ByteArrayOutputStream()
                if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)) break
                best = out.toByteArray()
                if (best.size <= limit) return best
                quality -= 12
            }
            return best
        } finally { bitmap.recycle() }
    }

    private fun readHttpHead(input: InputStream): String {
        val buf = ByteArrayOutputStream()
        while (true) {
            val b = input.read()
            if (b < 0) break
            buf.write(b)
            val text = buf.toString(Charsets.ISO_8859_1.name())
            if (text.contains("\r\n\r\n")) return text
            if (buf.size() > 8192) break
        }
        return buf.toString(Charsets.ISO_8859_1.name())
    }

    // What the owner shows while away (and `down` once the site was taken off the internet), and the site's version (when its plan, pages or signature last changed, in
    // milliseconds), so the directory keeps no stale copy of a page. Sent only when either differs from what the directory has.
    private fun sendAway(out: OutputStream) {
        val away = try { File(root, "away.json").readText() } catch (_: Exception) { "" }
        // The served copy's version: edits not published yet do not change what visitors get.
        val site = listOf("live/manifest.json", "live/.plan.json", "sequence").maxOf { File(root, it).lastModified() }
        val down = File(root, "taken-down").isFile
        val now = "$site\n$away\n$down"
        if (now == awaySent) return
        val shown = try { JSONObject(away) } catch (_: Exception) { JSONObject() }
        sendText(out, JSONObject().put("type", "status").put("line", shown.optString("line")).put("open", shown.optBoolean("open")).put("hours", shown.optString("hours")).put("site", site)
            .put("guestbook", hasGuestbook(root)).put("card", card(root)).apply { if (down) put("down", true) }.toString())
        awaySent = now
    }

    // The owner just changed it, or the site: tell the directory now, since the app may close a moment later.
    fun awayChanged() { try { live?.let { sendAway(it) } } catch (_: Exception) {} }

    @Synchronized private fun sendText(out: OutputStream, text: String) {
        val data = text.toByteArray(Charsets.UTF_8)
        val mask = ByteArray(4).also { SecureRandom().nextBytes(it) }
        val header = ByteArrayOutputStream()
        header.write(0x81)
        when {
            data.size < 126 -> header.write(0x80 or data.size)
            data.size <= 65535 -> {
                header.write(0x80 or 126)
                header.write(data.size shr 8)
                header.write(data.size and 0xff)
            }
            data.size <= 1_000_000 -> {
                header.write(0x80 or 127)
                val len = data.size.toLong()
                for (shift in intArrayOf(56, 48, 40, 32, 24, 16, 8, 0)) {
                    header.write(((len shr shift) and 0xff).toInt())
                }
            }
            else -> throw IllegalArgumentException("Directory message is too large")
        }
        header.write(mask)
        val masked = ByteArray(data.size) { i -> (data[i].toInt() xor mask[i % 4].toInt()).toByte() }
        out.write(header.toByteArray())
        out.write(masked)
        out.flush()
    }

    @Synchronized private fun sendPing(out: OutputStream) {
        val mask = ByteArray(4).also { SecureRandom().nextBytes(it) }
        out.write(byteArrayOf(0x89.toByte(), 0x80.toByte()))
        out.write(mask)
        out.flush()
    }

    private fun readIncoming(input: InputStream, out: OutputStream): Incoming {
        while (true) {
            val b0 = input.read(); if (b0 < 0) return Incoming.Closed
            val b1 = input.read(); if (b1 < 0) return Incoming.Closed
            val opcode = b0 and 0x0f
            var len = b1 and 0x7f
            if (len == 126) {
                val hi = input.read(); val lo = input.read()
                if (hi < 0 || lo < 0) return Incoming.Closed
                len = (hi shl 8) or lo
            } else if (len == 127) return Incoming.Closed
            if (len > 1_500_000) return Incoming.Closed
            val payload = ByteArray(len)
            var got = 0
            while (got < len) {
                val n = input.read(payload, got, len - got)
                if (n < 0) return Incoming.Closed
                got += n
            }
            when (opcode) {
                0x1 -> return Incoming.Text(String(payload, Charsets.UTF_8))
                0x8 -> return Incoming.Closed
                0xA -> return Incoming.Pong
                0x9 -> {
                    val pong = ByteArrayOutputStream()
                    pong.write(0x8A)
                    pong.write(0x80 or payload.size)
                    val mask = ByteArray(4).also { SecureRandom().nextBytes(it) }
                    pong.write(mask)
                    synchronized(this) {
                        out.write(pong.toByteArray())
                        out.write(ByteArray(payload.size) { i -> (payload[i].toInt() xor mask[i % 4].toInt()).toByte() })
                        out.flush()
                    }
                }
            }
        }
    }

    private sealed class Incoming {
        data class Text(val value: String) : Incoming()
        data object Pong : Incoming()
        data object Closed : Incoming()
    }
    companion object {
        const val ARRIVING = "host-arriving.json"
        /** Whether the published plan has a guestbook page; the directory then refuses notes for a site without one, so a writer is told. */
        fun hasGuestbook(root: File): Boolean = try {
            val pages = JSONObject(File(root, "live/.plan.json").readText()).optJSONArray("pages")
            (0 until (pages?.length() ?: 0)).any { pages!!.optJSONObject(it)?.optString("slug") == "guestbook" }
        } catch (_: Exception) { true }

        /**
         * What the directory shows of the site while its phone is away, the site is off, or after a request: the site's title and the sign before it, the
         * background, text and accent colours of its look, the named font style of its headings and text, up to three ways to reach the
         * owner that the published pages link (call, WhatsApp, email) with the words of their buttons, the page with its request form,
         * the kind of request, the owner's name for it and its date question, and whether it asks for a day, and its top photo (only for link previews). Read from the published files,
         * so examples the pages leave out are left out here too. The directory checks every field again.
         */
        fun card(root: File): JSONObject {
            val out = JSONObject()
            // What visitors get: the served copy (live/), not the pages being edited.
            val read = { name: String -> try { File(root, name).readText() } catch (_: Exception) { "" } }
            val plan = try { JSONObject(read("live/.plan.json")) } catch (_: Exception) { JSONObject() }
            plan.optString("title").trim().take(60).let { if (it.isNotEmpty()) out.put("title", it) }
            // The home page's own colours (a body rule in its sheet) before the look's.
            val own = Regex("body\\{([^}]*)\\}").findAll(read("live/pages/home.css")).joinToString(";") { it.groupValues[1] }
            val look = Regex(":root\\{([^}]*)\\}").find(read("live/style.css"))?.groupValues?.get(1).orEmpty()
            fun colour(name: String, base: String) = (Regex("--pw-$name:(#[0-9a-fA-F]{6})\\b").findAll(own).lastOrNull() ?: Regex("--$base:(#[0-9a-fA-F]{6})\\b").find(look))?.groupValues?.get(1)?.lowercase()
            colour("page-background", "bg")?.let { out.put("bg", it) }
            colour("page-color", "ink")?.let { out.put("ink", it) }
            colour("accent-color", "accent")?.let { out.put("accent", it) }
            val home = read("live/index.html")
            // The font styles by name only (the engine's: serif, sans, mono, classic, display, handwritten, technical): the home page's,
            // else the site's, else the look's heading font; the engine's defaults are serif headings and sans text (mono in "terminal").
            val design = plan.optJSONObject("design") ?: JSONObject()
            val homeStyles = plan.optJSONArray("pages")?.let { p -> (0 until p.length()).mapNotNull { p.optJSONObject(it) }.firstOrNull { it.optString("slug") == "home" } }?.optJSONObject("styles")
            fun font(key: String) = listOfNotNull(homeStyles?.optString(key), design.optJSONObject("styles")?.optString(key)).firstOrNull { it.isNotEmpty() }
            if (home.isNotEmpty()) {
                out.put("head", font("heading.font") ?: design.optString("font").ifEmpty { "serif" })
                out.put("text", font("text.font") ?: if (home.contains("data-layout=\"terminal\"")) "mono" else "sans")
            }
            // Home first, then the pages its menu links, as visitors find them.
            val pages = listOf("/" to home) + Regex("href=\"/pages/([a-z0-9-]+)\\.html\"").findAll(home).map { it.groupValues[1] }.distinct().map { "/pages/$it.html" to read("live/pages/$it.html") }
            // Each way with the words of its first button ("Email the chair, Ann Hale"), tags dropped and entities read.
            val ways = linkedMapOf<String, String>()
            for ((_, html) in pages) for (m in Regex("<a [^>]*href=\"(tel:\\+?[0-9]+|https://wa\\.me/[0-9]+|mailto:[^\"]+)\"[^>]*>(.*?)</a>").findAll(html)) ways.putIfAbsent(m.groupValues[1].replace("&amp;", "&"), unescape(m.groupValues[2].replace(Regex("<[^>]*>"), "")).trim().take(60))
            val contact = org.json.JSONArray()
            for ((way, label) in ways.entries.take(3)) contact.put(when {
                way.startsWith("tel:") -> JSONObject().put("kind", "call").put("to", way.removePrefix("tel:"))
                way.startsWith("mailto:") -> JSONObject().put("kind", "email").put("to", way.removePrefix("mailto:"))
                else -> JSONObject().put("kind", "whatsapp").put("to", way.removePrefix("https://wa.me/"))
            }.apply { if (label.isNotEmpty()) put("label", label) })
            if (contact.length() > 0) out.put("contact", contact)
            pages.firstOrNull { it.second.contains("action=\"/callback\"") }?.let { (path, html) ->
                out.put("form", path)
                val form = html.substringAfter("action=\"/callback\"").substringBefore("</form>")
                Regex("name=\"kind\" value=\"([^\"]+)\"").find(form)?.let { out.put("ask", unescape(it.groupValues[1])) }
                if (form.contains("name=\"date\"")) out.put("date", true)
                // The owner's name for the request ("Get a quote") and words for its date question ("Needed by"): the plan's row of that
                // page's first request form, [kind, name?, date question?], for the kind the page shows. A table keeps its own day question.
                val slug = if (path == "/") "home" else path.removePrefix("/pages/").removeSuffix(".html")
                val page = plan.optJSONArray("pages")?.let { p -> (0 until p.length()).mapNotNull { p.optJSONObject(it) }.firstOrNull { it.optString("slug") == slug } }
                val row = page?.optJSONArray("sections")?.let { s -> (0 until s.length()).mapNotNull { s.optJSONObject(it) }.firstOrNull { it.optString("kind") == "callback" } }?.optJSONArray("rows")?.optJSONArray(0)
                if (row != null && row.optString(0) == out.optString("ask")) {
                    row.optString(1).trim().take(40).let { if (it.isNotEmpty()) out.put("ask_name", it) }
                    if (row.optString(0) != "Reserve a table") row.optString(2).trim().take(40).let { if (it.isNotEmpty()) out.put("ask_date", it) }
                }
            }
            // The sign before the name as the pages show it: the owner's, none when they removed it, else the engine's default.
            if (out.has("title")) (if (plan.isNull("mark")) "✳" else plan.optString("mark").trim()).let { if (it.isNotEmpty() && it.codePointCount(0, it.length) <= 12) out.put("mark", it) }
            plan.optString("cover").takeIf { Regex("^media/[A-Za-z0-9-]+\\.jpg$").matches(it) && it.length <= 80 }?.let { out.put("cover", it) }
            // The site's language (plan.lang, "de" of "de-AT"), so the relay's pages that stand in for it speak it. None: English.
            plan.optString("lang").substringBefore('-').lowercase().takeIf { Regex("^[a-z]{2,3}$").matches(it) }?.let { out.put("lang", it) }
            return out
        }

        private fun unescape(t: String) = t.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&amp;", "&")

        /** A site credited this one since the last count: its address, its short name (empty without one), and whether it is the first friend. */
        fun newlyBrought(before: JSONObject?, after: JSONObject): Triple<String, String, Boolean>? {
            val was = before?.optJSONObject("budget") ?: return null
            val now = after.optJSONObject("budget") ?: return null
            if (now.optInt("brought") <= was.optInt("brought")) return null
            val known = was.optJSONArray("sites").let { s -> (0 until (s?.length() ?: 0)).map { s!!.optJSONObject(it)?.optString("id") }.toSet() }
            val site = now.optJSONArray("sites")?.let { s -> (0 until s.length()).mapNotNull { s.optJSONObject(it) }.firstOrNull { it.optString("id") !in known } }
            val name = site?.optString("link")?.let { Regex("^https://([a-z0-9-]{3,32})\\.[a-z0-9.-]+/$").find(it)?.groupValues?.get(1) }.orEmpty()
            return Triple(site?.optString("id").orEmpty(), name, was.optInt("brought") == 0)
        }
    }
}
