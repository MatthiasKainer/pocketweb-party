package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.security.SecureRandom

/**
 * Guestbook notes waiting for the owner. The relay keeps nothing; the host process adds notes
 * and the editor lists and removes them, so every change is made under a file lock.
 */
internal object GuestInbox {
    private fun <T> locked(root: File, body: () -> T): T = synchronized(this) {
        RandomAccessFile(File(root, "guestbook.lock"), "rw").use { f ->
            val lock = f.channel.lock()
            try { body() } finally { lock.release() }
        }
    }

    private fun read(root: File): JSONArray = try { JSONArray(File(root, "guestbook-pending.json").readText()) } catch (_: Exception) { JSONArray() }

    private fun write(root: File, notes: JSONArray) = File(root, "guestbook-pending.json").writeText(notes.toString())

    private val hex64 = Regex("[0-9a-f]{64}")
    private val hex128 = Regex("[0-9a-f]{128}")

    /** A signed note from the relay. Lengths and shapes are checked here again; whatever the relay sent is not trusted, and the engine checks the signature when the owner approves. At most 50 wait. */
    fun add(root: File, msg: JSONObject): Boolean {
        val name = msg.optString("name")
        val text = msg.optString("text")
        if (name.isEmpty() || name.codePointCount(0, name.length) > 40 || name.any { it == '\n' || it == '\r' }) return false
        if (text.isEmpty() || text.codePointCount(0, text.length) > 500 || text.any { it == '\n' || it == '\r' }) return false
        if (!hex64.matches(msg.optString("from")) || !hex64.matches(msg.optString("public_key")) || !hex128.matches(msg.optString("signature")) || !Hosts.linkAt(msg.optString("host", Hosts.PARTY), msg.optString("link"))) return false
        return locked(root) {
            val notes = read(root)
            if (notes.length() >= 50) return@locked false
            // The same signed note sent twice is kept once.
            if ((0 until notes.length()).any { notes.getJSONObject(it).optString("signature") == msg.optString("signature") }) return@locked false
            val id = ByteArray(8).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
            val now = System.currentTimeMillis() / 1000
            val at = msg.optLong("at")
            notes.put(JSONObject().put("id", id).put("name", name).put("text", text).put("at", if (at > 0 && at <= now + 300) at else now)
                .put("from", msg.optString("from")).put("link", msg.optString("link")).put("public_key", msg.optString("public_key"))
                .put("issued", msg.optLong("issued")).put("signature", msg.optString("signature")).put("host", msg.optString("host", Hosts.PARTY))
                // Whether the writer's own site takes notes, as the directory knew it: no Write back to a guestbook that is off.
                .apply { if (msg.has("gb")) put("gb", msg.optBoolean("gb", true)) })
            write(root, notes)
            true
        }
    }

    fun list(root: File): JSONArray = locked(root) { read(root) }

    fun find(root: File, id: String): JSONObject? = locked(root) {
        val notes = read(root)
        (0 until notes.length()).map { notes.getJSONObject(it) }.firstOrNull { it.optString("id") == id }
    }

    fun remove(root: File, id: String) = drop(root, "id", id)

    /** Every waiting note of one site. */
    fun removeFrom(root: File, from: String) = drop(root, "from", from)

    private fun drop(root: File, key: String, value: String) = locked(root) {
        val notes = read(root)
        val kept = JSONArray()
        for (i in 0 until notes.length()) if (notes.getJSONObject(i).optString(key) != value) kept.put(notes.getJSONObject(i))
        write(root, kept)
    }
}
