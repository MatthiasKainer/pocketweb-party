package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile

/**
 * Where sites are hosted. A host is a relay anyone can run; this site is at one of them (`host.json`), and other sites may be at
 * others (`site-hosts.json`; one not in it is at pocketweb.party). A site is its key, so its id is the same everywhere.
 */
internal object Hosts {
    const val PARTY = "pocketweb.party"
    val hex64 = Regex("[0-9a-f]{64}")
    val shortName = Regex("[a-z0-9-]{3,32}")
    private val shape = Regex("(?=.*[a-z])[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+")
    private val nowhere = Regex(".*\\.(?:local|internal|localhost|lan|home|arpa|\\d+)")

    /** A public domain name in lowercase: no numeric address, no port, nothing that only exists on a local network (the engine and registry/src/host.js say the same). */
    fun ok(host: String) = host.length <= 120 && shape.matches(host) && !nowhere.matches(host) && host.split('.').all { it.length <= 63 }

    /** What an owner typed or pasted, as a host: "https://Other.example/near" is other.example. Empty when it is none. */
    fun typed(raw: String): String = raw.trim().lowercase().removePrefix("https://").removePrefix("http://").substringBefore('/').substringBefore('?').substringBefore('#').trimEnd('.').removePrefix("www.").takeIf { ok(it) }.orEmpty()

    fun base(host: String, id: String) = "https://$host/s/$id/"
    fun named(host: String, name: String) = "https://$name.$host/"

    /** Whether `link` is a site's address at this very host: its long one or a short name. */
    fun linkAt(host: String, link: String): Boolean = ok(host) && (link.removePrefix("https://$host/s/").let { it != link && it.endsWith("/") && hex64.matches(it.dropLast(1)) } ||
        link.startsWith("https://") && link.endsWith(".$host/") && shortName.matches(link.removePrefix("https://").removeSuffix(".$host/")))

    /** The host of a record or of a site's long address, pocketweb.party when it names none. */
    fun of(link: String) = link.removePrefix("https://").substringBefore('/').takeIf { ok(it) } ?: PARTY

    private fun <T> locked(root: File, body: () -> T): T = synchronized(this) {
        RandomAccessFile(File(root, "hosts.lock"), "rw").use { f -> val lock = f.channel.lock(); try { body() } finally { lock.release() } }
    }
    private fun read(file: File) = try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() }
    private fun write(file: File, text: String) { val next = File(file.path + ".next"); next.writeText(text); if (!next.renameTo(file)) file.writeText(text) }

    // ---- this site ----

    /** `host`, `names` and `push` as it said, `before` (hosts left, newest first), `pending` (of those, the ones not told yet), `domain`, `domain_live`. */
    fun mine(root: File): JSONObject = read(File(root, "host.json"))
    fun here(root: File) = mine(root).optString("host").takeIf { ok(it) } ?: PARTY
    fun change(root: File, body: (JSONObject) -> Unit) = locked(root) { val all = mine(root); body(all); write(File(root, "host.json"), all.toString()) }
    fun list(all: JSONObject, key: String) = all.optJSONArray(key).let { a -> (0 until (a?.length() ?: 0)).map { a!!.optString(it) }.filter { ok(it) } }

    /** This site is at `to` now. The hosts it was at are told so, the last one first; `to` itself is no longer one of them. */
    fun settle(root: File, to: String, info: JSONObject, told: Boolean) = change(root) { all ->
        val from = all.optString("host").takeIf { ok(it) } ?: PARTY
        val before = (listOf(from) + list(all, "before")).filter { it != to }.distinct().take(5)
        val waiting = if (told) before - from else before
        all.put("host", to).put("names", info.optBoolean("names", true)).put("push", info.optBoolean("push")).put("before", JSONArray(before)).put("pending", JSONArray(waiting)).put("domain_live", false)
    }

    /** The site's own domain leads to this very site at its host now, so it is the address to show. */
    fun domainLive(root: File, id: String, get: (String, Int) -> Pair<Int, ByteArray>?): Boolean {
        val domain = mine(root).optString("domain").takeIf { ok(it) } ?: return false
        val said = ask(domain, "", get)
        // Without a connection nothing was learned about the domain.
        if (said == null && ask(here(root), "", get) == null) return mine(root).optBoolean("domain_live")
        val live = said != null && said.optString("host") == here(root) && said.optJSONObject("site")?.optString("id") == id
        change(root) { if (it.optString("domain") == domain) it.put("domain_live", live) }
        return live
    }

    // ---- other sites ----

    fun of(root: File, id: String): String = read(File(root, "site-hosts.json")).optString(id).takeIf { ok(it) } ?: PARTY

    /** Who says where another site is: the site itself or the owner; the host this site is at, handing over a note or a knock; a link anyone can make. */
    enum class Word { SITE, HOST, LINK }

    /** Where another site is. A site this owner follows only changes its host by its own word; a link says it only of a site not known yet. */
    fun learn(root: File, id: String, host: String, by: Word) {
        if (!hex64.matches(id) || !ok(host)) return
        if (by != Word.SITE && Following.follows(root, id)) return
        locked(root) {
            val file = File(root, "site-hosts.json"); val all = read(file)
            if (all.optString(id) == host || by == Word.LINK && all.has(id)) return@locked
            all.put(id, host)
            while (all.length() > 1000) all.remove(all.keys().next())
            write(file, all.toString())
        }
    }

    // ---- what a host says ----

    /** What a host says about itself (/.well-known/pocketweb), and about the site `id` there; null when there is no PocketWeb host at that address. */
    fun ask(host: String, id: String, get: (String, Int) -> Pair<Int, ByteArray>?): JSONObject? {
        val got = get("https://$host/.well-known/pocketweb" + (if (id.isEmpty()) "" else "?site=$id"), 16_384)?.takeIf { it.first == 200 } ?: return null
        return try { JSONObject(String(got.second, Charsets.UTF_8)).takeIf { it.optInt("pocketweb") == 1 && ok(it.optString("host")) } } catch (_: Exception) { null }
    }

    /** What the owner typed as a site to follow: its host, and its id or its short name there. Null when it is no address. */
    fun find(root: File, raw: String, get: (String, Int) -> Pair<Int, ByteArray>?): Found? {
        val text = raw.trim().lowercase().removePrefix("https://").removePrefix("http://")
        if (hex64.matches(text)) return Found(of(root, text), text, "")
        if (shortName.matches(text)) return if (text == "www") null else Found(here(root), "", text)
        val host = text.substringBefore('/').substringBefore('?').substringBefore('#')
        if (!ok(host)) return null
        Regex("/s/([0-9a-f]{64})(?:[/?#].*)?").matchEntire(text.removePrefix(host))?.let { return Found(host, it.groupValues[1], "") }
        if (host.endsWith(".$PARTY")) return host.removeSuffix(".$PARTY").takeIf { it != "www" && shortName.matches(it) }?.let { Found(PARTY, "", it) }
        // A short name at another host or somebody's own domain: the address itself says which site it is.
        val said = ask(host, "", get) ?: return Found(host, "", "")
        val site = said.optJSONObject("site")
        return Found(said.optString("host"), site?.optString("id").orEmpty().takeIf { hex64.matches(it) }.orEmpty(), site?.optString("name").orEmpty().takeIf { shortName.matches(it) }.orEmpty())
    }
    data class Found(val host: String, val id: String, val name: String)
}
