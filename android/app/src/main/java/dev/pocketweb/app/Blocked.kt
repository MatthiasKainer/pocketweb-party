package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Sites the owner blocked, newest first. What they send (notes, knocks, follows, hearts) is dropped as it arrives, their posts
 * and waiting notes go, and they are not told. Written by the app, read by the host process too.
 */
internal object Blocked {
    private val hex64 = Regex("[0-9a-f]{64}")
    private fun file(root: File) = File(root, "blocked.json")

    @Synchronized fun list(root: File): JSONArray = try { JSONArray(file(root).readText()) } catch (_: Exception) { JSONArray() }

    private fun any(root: File, test: (JSONObject) -> Boolean) = list(root).let { all -> (0 until all.length()).any { i -> all.optJSONObject(i)?.let(test) == true } }

    fun has(root: File, id: String) = id.isNotEmpty() && any(root) { it.optString("id") == id }

    /** A push carries only the name a site calls itself. */
    fun named(root: File, name: String) = name.isNotEmpty() && any(root) { it.optString("name") == name }

    @Synchronized fun add(root: File, id: String, name: String): Boolean {
        if (!hex64.matches(id)) return false
        remove(root, id)
        val old = list(root)
        val all = JSONArray().put(JSONObject().put("id", id).put("name", name.filter { !it.isISOControl() }.take(40)).put("at", System.currentTimeMillis() / 1000))
        for (i in 0 until old.length()) all.put(old.getJSONObject(i))
        file(root).writeText(all.toString())
        Following.unfollow(root, id)
        Followers.remove(root, id)
        GuestInbox.removeFrom(root, id)
        KnockInbox.removeFrom(root, id)
        return true
    }

    @Synchronized fun remove(root: File, id: String) {
        val old = list(root)
        val kept = JSONArray()
        for (i in 0 until old.length()) old.optJSONObject(i)?.takeIf { it.optString("id") != id }?.let { kept.put(it) }
        file(root).writeText(kept.toString())
    }
}
