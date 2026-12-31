package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Moves this site to another host without a moment offline. The site is on the phone, so nothing is uploaded: the phone connects to
 * the new host while it stays at the old one, checks that visitors get the site there, and only then tells the old host to send
 * people on. Whatever fails before that leaves everything as it was.
 */
internal class HostMove(
    private val root: File,
    private val id: String,
    private val get: (String, Int) -> Pair<Int, ByteArray>?,
    /** Posts JSON to a host; the status (0: not reached) and the answer. */
    private val post: (String, JSONObject) -> Pair<Int, JSONObject>,
    /** The engine, which holds the key. */
    private val sign: (String, JSONObject) -> JSONObject,
    /** Connects the phone to this address too, beside where it is; whether that worked. */
    private val arrive: (String) -> Boolean,
    private val leave: () -> Unit,
) {
    /** `why` is a key of the app's words when it did not work. */
    data class Done(val why: String = "", val name: String = "", val told: Boolean = true)

    fun go(to: String, name: String, online: Boolean): Done {
        val from = Hosts.here(root)
        if (!Hosts.ok(to) || to == from) return Done("m.host.none")
        val there = Hosts.ask(to, id, get)?.takeIf { it.optString("host") == to } ?: return Done("m.host.none")
        // Never put online for everyone: there is no address to keep.
        if (!online) { Hosts.settle(root, to, there, true); return Done() }
        if (!arrive(Hosts.base(to, id))) { leave(); return Done("m.host.notConnected") }
        // It was here before and left: this host stops sending people away.
        if (there.optJSONObject("site")?.isNull("moved") == false && !tell(to, "", "")) { leave(); return Done("m.host.notConnected") }
        var kept = ""
        if (there.optBoolean("names", true)) {
            if (name.isNotEmpty()) {
                val claim = sign("claim-name", JSONObject().put("name", name).put("host", to))
                if (!claim.has("error") && post("https://$to/v1/name", claim).first == 200) kept = name
            }
            // Not to be had there: the one it may still hold from before, else its long address.
            if (kept.isEmpty()) kept = there.optJSONObject("site")?.optString("name").orEmpty()
        }
        // The owner's own domain is taken there too; it leads here as soon as they point it to this host.
        val domain = Hosts.mine(root).optString("domain")
        val taken = domain.isNotEmpty() && there.optBoolean("domains") && sign("domain-sign", JSONObject().put("host", to).put("domain", domain)).let { !it.has("error") && post("https://$to/v1/domain", it).first == 200 }
        if (get(Hosts.base(to, id), 2_000_000)?.first != 200) { leave(); return Done("m.host.notSeen") }
        // From here on it is at the new host. An old one that cannot be told now is told later (retry).
        val told = tell(from, to, kept)
        Hosts.settle(root, to, there, told)
        Hosts.change(root) { it.put("name", kept).put("domain_taken", taken) }
        return Done("", kept, told)
    }

    private fun tell(host: String, to: String, name: String) = tell(host, to, name, post, sign)

    companion object {
        /** Posts JSON to a public host over https: the status (0: not reached) and the answer. */
        fun post(url: String, body: JSONObject): Pair<Int, JSONObject> = try {
            val c = java.net.URL(url).openConnection() as java.net.HttpURLConnection
            try {
                c.requestMethod = "POST"; c.doOutput = true; c.instanceFollowRedirects = false; c.connectTimeout = 12000; c.readTimeout = 20000
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toString().toByteArray()) }
                val code = c.responseCode
                code to try { JSONObject((c.errorStream ?: c.inputStream).bufferedReader().use { it.readText() }) } catch (_: Exception) { JSONObject() }
            } finally { c.disconnect() }
        } catch (_: Exception) { 0 to JSONObject() }

        private fun tell(host: String, to: String, name: String, post: (String, JSONObject) -> Pair<Int, JSONObject>, sign: (String, JSONObject) -> JSONObject): Boolean {
            val note = sign("move-sign", JSONObject().put("host", host).put("to", to).put("name", name))
            return !note.has("error") && post("https://$host/v1/move", note).first == 200
        }

        /** Hosts this site left that do not know its new address yet: asked again at most every half hour. Whether all know now. */
        fun retry(root: File, now: Long, post: (String, JSONObject) -> Pair<Int, JSONObject>, sign: (String, JSONObject) -> JSONObject): Boolean {
            val all = Hosts.mine(root); val waiting = Hosts.list(all, "pending")
            if (waiting.isEmpty()) return true
            if (now - all.optLong("tried") in 0 until 1800) return false
            val here = Hosts.here(root); val name = all.optString("name")
            val left = waiting.filter { !tell(it, here, name, post, sign) }
            // Only if the site did not move again meanwhile.
            Hosts.change(root) { if (it.optString("host") == here) it.put("pending", JSONArray(left)).put("tried", now) }
            return left.isEmpty()
        }
    }
}
