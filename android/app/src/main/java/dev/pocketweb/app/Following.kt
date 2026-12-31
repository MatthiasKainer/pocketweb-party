package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * The PocketWeb sites this owner follows (`following.json`) and the last feed read from each
 * (`following-cache.json`, thumbnails in `following-img/`), all app-private. The phone reads a feed
 * at most once in 30 minutes per site (while it serves its own site, and when the Following view
 * opens), or once in 5 minutes when the owner asks with Refresh, because every read costs that site
 * one request of its daily budget. Before reading, the phone asks the directory for each site's version
 * (`/v1/versions`, which costs the sites nothing): a site whose version changed is read at once, one
 * that did not is left alone. `get` fetches a URL and `thumb` shrinks a photo; both
 * are passed in so this stays plain JVM.
 */
internal object Following {
    const val CAP = 100
    const val EVERY = 1800L
    /** The shortest wait when the owner asks with Refresh. */
    const val ASKED = 300L
    /** How often a serving phone asks the directory whether a followed site changed. */
    const val CHECK = 300L
    /** The shortest wait between two reads of one site, even when it changed (a site changing every second is not read every second). */
    const val AGAIN = 15L
    /** How many of a site's newest posts keep their first photo (small, about 30 KB each) for the feed in the app. */
    const val PHOTOS = 6
    /** How many more photos of such a post are kept, for the small ones beside the first. */
    const val STRIP = 3
    private val hex64 = Regex("[0-9a-f]{64}")

    private fun base(root: File, id: String) = Hosts.base(Hosts.of(root, id), id)

    /** Whether a site itself signed a note that it moved (the engine's move-verify). Set by both processes; without it no note is believed. */
    @Volatile var signedMove: (String, JSONObject) -> Boolean = { _, _ -> false }

    /** One read over https from a public host (Hosts.ok), no redirects, at most `cap` bytes. Null when it failed; else the status and the body (empty unless 200). */
    fun get(url: String, cap: Int): Pair<Int, ByteArray>? {
        if (!url.startsWith("https://") || !Hosts.ok(url.removePrefix("https://").substringBefore('/'))) return null
        return try {
            val conn = URL(url).openConnection() as HttpURLConnection
            try {
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 8000
                conn.readTimeout = 8000
                conn.setRequestProperty("User-Agent", "PocketWeb")
                val code = conn.responseCode
                if (code != 200) return code to ByteArray(0)
                if (conn.contentLengthLong > cap) return null
                val out = ByteArrayOutputStream()
                conn.inputStream.use { input ->
                    val buf = ByteArray(8192)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        if (out.size() > cap) return null
                    }
                }
                200 to out.toByteArray()
            } finally { conn.disconnect() }
        } catch (_: Exception) { null }
    }

    private fun sites(root: File): JSONArray = try { JSONArray(File(root, "following.json").readText()) } catch (_: Exception) { JSONArray() }
    private fun cache(root: File): JSONObject = try { JSONObject(File(root, "following-cache.json").readText()) } catch (_: Exception) { JSONObject() }
    private fun ids(root: File) = sites(root).let { s -> (0 until s.length()).map { s.getJSONObject(it).optString("id") } }
    fun follows(root: File, id: String) = id in ids(root)
    private fun named(root: File, id: String) = sites(root).let { s -> (0 until s.length()).map { s.getJSONObject(it) }.firstOrNull { it.optString("id") == id }?.optString("name").orEmpty() }
    private fun sha(text: String) = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
    private fun thumbFile(root: File, id: String, url: String) = File(File(root, "following-img"), id.take(16) + "-" + sha(url).take(16) + ".jpg")

    /** Sites and their newest posts from the cache alone, newest first. The first twenty posts carry their photo as a small data address, and `strip`: the post's next photos that were kept, the same way. */
    @Synchronized fun view(root: File): JSONObject {
        val all = cache(root)
        val listed = JSONArray()
        val posts = ArrayList<JSONObject>()
        for (id in ids(root)) {
            val c = all.optJSONObject(id) ?: JSONObject()
            // Before its feed was read: the short name it was followed by, else plain words, never part of its address.
            val title = c.optString("title").ifEmpty { named(root, id).ifEmpty { "A site not read yet" } }
            // `short`: the short name it was followed by, for a link to it on this site (Put on my site).
            listed.put(JSONObject().put("id", id).put("title", title).put("away", c.optBoolean("away")).put("seen", c.optLong("ok")).put("short", named(root, id)).put("host", Hosts.of(root, id)))
            val mine = c.optJSONArray("posts") ?: JSONArray()
            for (i in 0 until mine.length()) posts.add(JSONObject(mine.getJSONObject(i).toString()).put("site", id).put("site_title", title).put("away", c.optBoolean("away")).put("seen", c.optLong("ok")))
        }
        // Posts without a date go after dated ones, the site read last first.
        posts.sortWith(compareByDescending<JSONObject> { it.optLong("at") }.thenByDescending { it.optLong("seen") })
        val out = JSONArray()
        posts.take(60).forEachIndexed { i, post ->
            val image = post.optString("image")
            val file = if (i < 20 && image.isNotEmpty()) thumbFile(root, post.getString("site"), image) else null
            post.remove("image")
            val data = { f: File -> "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(f.readBytes()) }
            if (file != null && file.isFile) post.put("photo", data(file))
            val more = post.optJSONArray("images")
            post.remove("images")
            if (i < 20 && more != null) JSONArray((0 until more.length()).map { more.optString(it) }.filter { it != image }.take(STRIP).map { thumbFile(root, post.getString("site"), it) }.filter { it.isFile }.map(data)).takeIf { it.length() > 0 }?.let { post.put("strip", it) }
            out.put(post)
        }
        return JSONObject().put("ok", true).put("sites", listed).put("posts", out)
    }

    private fun mark(root: File, id: String, change: (JSONObject) -> Unit) = synchronized(this) {
        val all = cache(root)
        val entry = all.optJSONObject(id) ?: JSONObject()
        change(entry)
        all.put(id, entry)
        File(root, "following-cache.json").writeText(all.toString())
    }

    private fun asked(host: String, ids: List<String>, get: (String, Int) -> Pair<Int, ByteArray>?): JSONObject? = try {
        get("https://$host/v1/versions?ids=" + ids.take(CAP).joinToString(","), 60_000)?.takeIf { it.first == 200 }?.let { JSONObject(String(it.second, Charsets.UTF_8)) }?.takeIf { it.optJSONObject("versions") != null }
    } catch (_: Exception) { null }
    private fun seen(said: JSONObject, ids: List<String>) = said.getJSONObject("versions").let { all -> ids.filter { all.has(it) }.associateWith { all.optLong(it) } }

    /** The versions of all followed sites, each asked at its own host. A site that moved is followed to where its owner signed that it is. */
    fun versions(root: File, get: (String, Int) -> Pair<Int, ByteArray>?): Map<String, Long>? {
        val out = HashMap<String, Long>(); var any = false; val went = ArrayList<String>()
        for ((host, there) in ids(root).groupBy { Hosts.of(root, it) }) {
            val said = asked(host, there, get) ?: continue
            any = true
            out.putAll(seen(said, there))
            for (id in there) said.optJSONObject("moved")?.optJSONObject(id)?.let { if (moved(root, id, host, it)) went.add(id) }
        }
        for ((host, there) in went.groupBy { Hosts.of(root, it) }) { out.keys.removeAll(there.toSet()); asked(host, there, get)?.let { out.putAll(seen(it, there)) } }
        return if (any || out.isNotEmpty()) out else null
    }

    /** Takes a site's own note that it left `host`. A note as old as the last one taken is not news (it would lead in a circle). */
    fun moved(root: File, id: String, host: String, note: JSONObject): Boolean {
        val to = note.optString("to"); val issued = note.optLong("issued")
        if (note.optString("host") != host || !Hosts.ok(to) || to == host || issued <= (cache(root).optJSONObject(id)?.optLong("moved") ?: 0L) || !signedMove(id, note)) return false
        Hosts.learn(root, id, to, Hosts.Word.SITE)
        // The posts already read are the same ones at the new address, not news.
        mark(root, id) { entry ->
            entry.put("moved", issued).put("v", 0)
            entry.optJSONArray("posts")?.let { p -> (0 until p.length()).map { p.getJSONObject(it) }.forEach { it.put("link", it.optString("link").replaceFirst(Hosts.base(host, id), Hosts.base(to, id))) } }
        }
        synchronized(this) {
            val all = sites(root)
            for (i in 0 until all.length()) all.getJSONObject(i).takeIf { it.optString("id") == id }?.let { if (note.optString("name").isEmpty()) it.remove("name") else it.put("name", note.optString("name")) }
            File(root, "following.json").writeText(all.toString())
        }
        return true
    }

    /** Asks for the versions, then reads what changed or is due. What `refresh` returns. */
    fun check(root: File, now: Long, get: (String, Int) -> Pair<Int, ByteArray>?, thumb: (ByteArray) -> ByteArray?, every: Long = EVERY): JSONObject =
        refresh(root, now, get, thumb, every, if (ids(root).isEmpty()) emptyMap() else versions(root, get))

    /**
     * The title another site gives itself, from its feed (one request to it), kept for a week in `site-titles.json`; a followed
     * site's title comes from what was read already. Empty when it could not be read.
     */
    fun title(root: File, id: String, now: Long, get: (String, Int) -> Pair<Int, ByteArray>?): String {
        if (!hex64.matches(id)) return ""
        cache(root).optJSONObject(id)?.optString("title")?.takeIf { it.isNotEmpty() }?.let { return it }
        val file = File(root, "site-titles.json")
        val kept = synchronized(this) { try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() } }
        kept.optJSONObject(id)?.takeIf { now - it.optLong("at") < 7 * 86400 && (it.optString("title").isNotEmpty() || now - it.optLong("at") < 600) }?.let { return it.optString("title") }
        val got = get(base(root, id) + "feed.xml", FeedParser.MAX_BYTES)
        val title = got?.takeIf { it.first == 200 }?.let { FeedParser.parse(String(it.second, Charsets.UTF_8), base(root, id))?.optString("title") }.orEmpty()
        // A site that is away now is asked again after ten minutes.
        synchronized(this) {
            val all = try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() }
            all.put(id, JSONObject().put("title", title).put("at", now))
            file.writeText(all.toString())
        }
        return title
    }

    /** Reads one feed. Returns the status, or null when the site could not be reached. `version` is kept with what was read. */
    private fun read(root: File, id: String, now: Long, get: (String, Int) -> Pair<Int, ByteArray>?, thumb: (ByteArray) -> ByteArray?, version: Long = 0): Int? {
        mark(root, id) { it.put("tried", now) }
        // With a version the address is new for the directory's edge copy, so a post made a moment ago is in what comes back.
        val got = get(base(root, id) + "feed.xml" + (if (version > 0) "?v=$version" else ""), FeedParser.MAX_BYTES) ?: return null
        when (got.first) {
            503 -> mark(root, id) { it.put("away", true) }
            200 -> {
                val feed = FeedParser.parse(String(got.second, Charsets.UTF_8), base(root, id)) ?: return 0
                // When this phone first saw each post: a post new since the last read is news (`found` = now); on the first read nothing is.
                mark(root, id) { entry ->
                    val before = entry.optJSONArray("posts") ?: JSONArray()
                    val known = (0 until before.length()).associate { before.getJSONObject(it).optString("link") to before.getJSONObject(it).optLong("found") }
                    val posts = feed.getJSONArray("posts")
                    for (i in 0 until posts.length()) posts.getJSONObject(i).let { p -> p.put("found", known[p.optString("link")] ?: if (entry.has("ok")) now else p.optLong("at")) }
                    entry.put("title", feed.optString("title")).put("posts", posts).put("ok", now).put("away", false)
                    if (version > 0) entry.put("v", version)
                }
                // Photos of the six newest posts only, one read each, and only once.
                val wanted = HashSet<String>()
                val posts = feed.getJSONArray("posts")
                for (i in 0 until minOf(PHOTOS, posts.length())) {
                    val post = posts.getJSONObject(i)
                    val image = post.optString("image")
                    if (image.isEmpty()) continue
                    // The first photo, and a few more of a post with several.
                    val more = post.optJSONArray("images").let { a -> (0 until (a?.length() ?: 0)).map { a!!.optString(it) } }.filter { it != image }.take(STRIP)
                    for (url in listOf(image) + more) {
                        val file = thumbFile(root, id, url)
                        wanted.add(file.name)
                        if (file.isFile) continue
                        val small = get(url, 700_000)?.takeIf { it.first == 200 }?.let { thumb(it.second) } ?: continue
                        file.parentFile?.mkdirs()
                        file.writeBytes(small)
                    }
                }
                File(root, "following-img").listFiles { f -> f.name.startsWith(id.take(16) + "-") && f.name !in wanted }?.forEach { it.delete() }
            }
        }
        return got.first
    }

    /**
     * Reads the sites that are due, four at a time, for at most 25 seconds. The rest wait for the next call. With `versions` (from the
     * directory) a site with a version is due when it changed since it was last read (and not read in the last 15 seconds); a site
     * without one, or without `versions`, when its last read is `every` seconds old or more.
     * Besides the view: `checked` (sites read now), `unchanged` (sites the directory says did not change), `away` (of those read,
     * how many were away), `fresh` (posts first seen in this read, newest first) and `next` (seconds until another site is due, 0 when one is).
     */
    fun refresh(root: File, now: Long, get: (String, Int) -> Pair<Int, ByteArray>?, thumb: (ByteArray) -> ByteArray?, every: Long = EVERY, versions: Map<String, Long>? = null): JSONObject {
        val tried = cache(root)
        val known = { id: String -> versions?.get(id)?.takeIf { it > 0 } }
        val since = { id: String -> now - (tried.optJSONObject(id)?.optLong("tried") ?: 0L) }
        val due = ids(root).filter { id -> known(id)?.let { it != tried.optJSONObject(id)?.optLong("v") && since(id) >= AGAIN } ?: (since(id) >= every) }
        val unchanged = ids(root).count { id -> known(id)?.let { it == tried.optJSONObject(id)?.optLong("v") } == true }
        val away = java.util.concurrent.atomic.AtomicInteger()
        if (due.isNotEmpty()) {
            val pool = Executors.newFixedThreadPool(4)
            due.forEach { id -> pool.execute { try { if (read(root, id, now, get, thumb, known(id) ?: 0) == 503) away.incrementAndGet() } catch (_: Exception) {} } }
            pool.shutdown()
            if (!pool.awaitTermination(25, TimeUnit.SECONDS)) pool.shutdownNow()
        }
        val out = view(root)
        val fresh = JSONArray()
        val posts = out.getJSONArray("posts")
        for (i in 0 until posts.length()) posts.getJSONObject(i).takeIf { it.optLong("found") == now && it.optString("site") in due }?.let { fresh.put(it) }
        val after = cache(root)
        val next = ids(root).minOfOrNull { maxOf(0L, every - (now - (after.optJSONObject(it)?.optLong("tried") ?: 0L))) } ?: 0L
        return out.put("checked", due.size).put("unchanged", unchanged).put("away", away.get()).put("fresh", fresh).put("next", next)
    }

    /** Follows a site after reading its feed once. An error is plain words for the owner. */
    fun follow(root: File, id: String, now: Long, get: (String, Int) -> Pair<Int, ByteArray>?, thumb: (ByteArray) -> ByteArray?, name: String = ""): JSONObject {
        if (!hex64.matches(id)) return JSONObject().put("error", I18n.now("fo.thatIsNotA"))
        val here = synchronized(this) { sites(root) }
        if ((0 until here.length()).any { here.getJSONObject(it).optString("id") == id }) return JSONObject().put("error", I18n.now("fo.youAlreadyFollowThat"))
        if (here.length() >= CAP) return JSONObject().put("error", I18n.now("fo.full","n" to CAP))
        synchronized(this) { here.put(JSONObject().put("id", id).also { if (name.isNotEmpty()) it.put("name", name) }); File(root, "following.json").writeText(here.toString()) }
        val status = try { read(root, id, now, get, thumb) } catch (_: Exception) { null }
        // A site that is away is still a site: it is listed, with nothing to read yet.
        if (status != 200 && status != 503) { unfollow(root, id); return JSONObject().put("error", if (status == null) I18n.now("fo.thatSiteCouldNot") else I18n.now("fo.noPocketwebSiteWith")) }
        return view(root).put("followed", id)
    }

    @Synchronized fun unfollow(root: File, id: String): JSONObject {
        val kept = JSONArray()
        val here = sites(root)
        for (i in 0 until here.length()) if (here.getJSONObject(i).optString("id") != id) kept.put(here.getJSONObject(i))
        File(root, "following.json").writeText(kept.toString())
        val all = cache(root)
        all.remove(id)
        File(root, "following-cache.json").writeText(all.toString())
        File(root, "following-img").listFiles { f -> f.name.startsWith(id.take(16) + "-") }?.forEach { it.delete() }
        return view(root)
    }
}
