package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.security.SecureRandom

/**
 * "Ask for a call back" requests from visitors. They live only in this file on the phone; the relay
 * forgets them once delivered. The host process adds them and the editor lists and deletes them, so
 * every change is made under a file lock.
 */
internal object CallbackInbox {
    /** The kinds of request a site's form can send; anything else is dropped. Keep in step with the relay and the engine. */
    val kinds = setOf("Ask for a call back", "Ask for an appointment", "Work with me", "Book us", "Reserve a table", "Ask about a commission", "Send an enquiry", "RSVP", "Join us", "Order", "Ask for a visit")

    private fun <T> locked(root: File, body: () -> T): T = synchronized(this) {
        RandomAccessFile(File(root, "callbacks.lock"), "rw").use { f ->
            val lock = f.channel.lock()
            try { body() } finally { lock.release() }
        }
    }

    private fun read(root: File): JSONArray = try { JSONArray(File(root, "callbacks.json").readText()) } catch (_: Exception) { JSONArray() }

    private fun clean(text: String, keepBreaks: Boolean) = text.map { if (it.isISOControl() && !(keepBreaks && it == '\n')) ' ' else it }.joinToString("").trim()

    /** One request from the relay. Lengths are checked here again; whatever the relay sent is not trusted. At most 100 are kept, the oldest go first. */
    fun add(root: File, msg: JSONObject): Boolean {
        val name = clean(msg.optString("name"), false)
        val contact = clean(msg.optString("contact"), false)
        val message = clean(msg.optString("message"), true)
        val kind = msg.optString("kind").takeIf { it in kinds }
        if (name.isEmpty() || name.codePointCount(0, name.length) > 40) return false
        if (contact.isEmpty() || contact.codePointCount(0, contact.length) > 80) return false
        if (message.isEmpty() || message.codePointCount(0, message.length) > 500) return false
        return locked(root) {
            val now = System.currentTimeMillis() / 1000
            val at = msg.optLong("at")
            val id = ByteArray(8).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
            val all = read(root)
            all.put(JSONObject().put("id", id).put("name", name).put("contact", contact).put("message", message).put("at", if (at in 1..(now + 300)) at else now).also { if (kind != null) it.put("kind", kind) })
            val kept = JSONArray()
            for (i in maxOf(0, all.length() - 100) until all.length()) kept.put(all.getJSONObject(i))
            File(root, "callbacks.json").writeText(kept.toString())
            true
        }
    }

    fun list(root: File): JSONArray = locked(root) { read(root) }

    fun remove(root: File, id: String) = locked(root) {
        val all = read(root)
        val kept = JSONArray()
        for (i in 0 until all.length()) if (all.getJSONObject(i).optString("id") != id) kept.put(all.getJSONObject(i))
        File(root, "callbacks.json").writeText(kept.toString())
    }
}
