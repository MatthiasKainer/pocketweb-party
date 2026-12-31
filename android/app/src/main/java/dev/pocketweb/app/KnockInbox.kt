package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.security.SecureRandom

/**
 * Signed knocks the relay handed over: who knocked, and when (`kind` "follow": that site follows this one now; "friend": it put this
 * site in the Friends block on its own; "like": a heart on the post at `post`). The host process adds them and the editor lists and
 * dismisses them, so every change is made under a file lock. An "unfollow" is never kept here: it only takes a name off Followers.
 */
internal object KnockInbox {
    private fun <T> locked(root: File, body: () -> T): T = synchronized(this) {
        RandomAccessFile(File(root, "knocks.lock"), "rw").use { f ->
            val lock = f.channel.lock()
            try { body() } finally { lock.release() }
        }
    }

    private fun read(root: File): JSONArray = try { JSONArray(File(root, "knocks.json").readText()) } catch (_: Exception) { JSONArray() }

    private val hex64 = Regex("[0-9a-f]{64}")
    /** The kinds kept with a knock; a post's address on this site for a heart. */
    private val kinds = setOf("follow", "friend", "like")
    val post = Regex("/pages/post-\\d{1,12}x{0,5}\\.html")

    /** One knock from the relay. Lengths and shapes are checked here again; whatever the relay sent is not trusted. At most 50 are kept, the oldest go first. */
    fun add(root: File, msg: JSONObject): Boolean {
        val name = msg.optString("name")
        if (name.isEmpty() || name.codePointCount(0, name.length) > 40 || name.any { it == '\n' || it == '\r' }) return false
        if (!hex64.matches(msg.optString("from")) || !Hosts.linkAt(msg.optString("host", Hosts.PARTY), msg.optString("link"))) return false
        val kind = msg.optString("kind").takeIf { it in kinds }
        if (kind == "like" && !post.matches(msg.optString("post"))) return false
        return locked(root) {
            val knocks = read(root)
            val now = System.currentTimeMillis() / 1000
            val at = msg.optLong("at")
            val id = ByteArray(8).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
            knocks.put(JSONObject().put("id", id).put("name", name).put("link", msg.optString("link")).put("from", msg.optString("from")).put("at", if (at > 0 && at <= now + 300) at else now)
                .apply { if (kind != null) put("kind", kind); if (kind == "like") put("post", msg.optString("post")) })
            val kept = JSONArray()
            for (i in maxOf(0, knocks.length() - 50) until knocks.length()) kept.put(knocks.getJSONObject(i))
            File(root, "knocks.json").writeText(kept.toString())
            true
        }
    }

    /** Newest first. */
    fun list(root: File): JSONArray = locked(root) {
        val knocks = read(root)
        JSONArray().also { out -> for (i in knocks.length() - 1 downTo 0) out.put(knocks.getJSONObject(i)) }
    }

    /** A site that stopped following: its "follows you" card goes too, if it is still up. */
    fun dropFollow(root: File, from: String) = locked(root) {
        val knocks = read(root)
        val kept = JSONArray()
        for (i in 0 until knocks.length()) knocks.getJSONObject(i).let { k -> if (k.optString("kind") != "follow" || k.optString("from") != from) kept.put(k) }
        File(root, "knocks.json").writeText(kept.toString())
    }

    /** Everything one site sent. */
    fun removeFrom(root: File, from: String) = locked(root) {
        val knocks = read(root)
        val kept = JSONArray()
        for (i in 0 until knocks.length()) knocks.getJSONObject(i).let { k -> if (k.optString("from") != from) kept.put(k) }
        File(root, "knocks.json").writeText(kept.toString())
    }

    /** Removes `id`, or every heart on the same post with it (the dashboard shows the hearts of one post as one card). */
    fun remove(root: File, id: String) = locked(root) {
        val knocks = read(root)
        val gone = (0 until knocks.length()).map { knocks.getJSONObject(it) }.firstOrNull { it.optString("id") == id }
        val post = gone?.takeIf { it.optString("kind") == "like" }?.optString("post")
        val kept = JSONArray()
        for (i in 0 until knocks.length()) knocks.getJSONObject(i).let { k -> if (k.optString("id") != id && (post == null || k.optString("kind") != "like" || k.optString("post") != post)) kept.put(k) }
        File(root, "knocks.json").writeText(kept.toString())
    }
}

/**
 * Hearts on this site's posts, kept for good (the cards go once seen): per post's address, each site once. Written by the host
 * process, read by the app for the counts beside its posts.
 */
internal object Likes {
    private fun file(root: File) = File(root, "likes.json")

    /** One heart; false when that site had given this post one already. At most 200 posts and 500 sites per post are kept. */
    @Synchronized fun add(root: File, knock: JSONObject): Boolean {
        val post = knock.optString("post")
        if (!KnockInbox.post.matches(post)) return false
        val all = list(root)
        val sites = all.optJSONArray(post) ?: JSONArray()
        if ((0 until sites.length()).any { sites.optJSONObject(it)?.optString("from") == knock.optString("from") } || sites.length() >= 500) return false
        sites.put(JSONObject().put("from", knock.optString("from")).put("name", knock.optString("name")).put("at", knock.optLong("at").takeIf { it > 0 } ?: (System.currentTimeMillis() / 1000)))
        all.put(post, sites)
        while (all.length() > 200) all.remove(all.keys().next())
        file(root).writeText(all.toString())
        return true
    }

    @Synchronized fun list(root: File): JSONObject = try { JSONObject(file(root).readText()) } catch (_: Exception) { JSONObject() }

    /** Who gave each post a heart, newest first: the site's name and address, at most thirty per post. */
    fun names(root: File): JSONObject = list(root).let { all -> JSONObject().also { out -> all.keys().forEach { k -> val a = all.optJSONArray(k) ?: JSONArray()
        out.put(k, JSONArray().also { o -> for (i in a.length() - 1 downTo maxOf(0, a.length() - 30)) a.optJSONObject(i)?.let { x -> o.put(JSONObject().put("name", x.optString("name")).put("from", x.optString("from"))) } }) } } }

    /** How many sites gave each post a heart. */
    fun counts(root: File): JSONObject = list(root).let { all -> JSONObject().also { out -> all.keys().forEach { out.put(it, all.optJSONArray(it)?.length() ?: 0) } } }
}

/**
 * The sites that follow this one and chose to say so (a knock of kind "follow"), newest first, one entry per site. A site that
 * said so and stops following says that too (kind "unfollow"), and its name goes quietly. Written by the host process, read by the app.
 */
internal object Followers {
    private fun file(root: File) = File(root, "followers.json")

    @Synchronized fun add(root: File, knock: JSONObject) {
        val from = knock.optString("from")
        val old = list(root)
        val out = JSONArray().put(JSONObject().put("id", from).put("name", knock.optString("name")).put("link", knock.optString("link")).put("at", knock.optLong("at").takeIf { it > 0 } ?: (System.currentTimeMillis() / 1000)))
        for (i in 0 until minOf(old.length(), 499)) old.optJSONObject(i)?.takeIf { it.optString("id") != from }?.let { out.put(it) }
        file(root).writeText(out.toString())
    }

    @Synchronized fun list(root: File): JSONArray = try { JSONArray(file(root).readText()) } catch (_: Exception) { JSONArray() }

    @Synchronized fun remove(root: File, from: String) {
        val old = list(root)
        val out = JSONArray()
        for (i in 0 until old.length()) old.optJSONObject(i)?.takeIf { it.optString("id") != from }?.let { out.put(it) }
        file(root).writeText(out.toString())
    }
}
