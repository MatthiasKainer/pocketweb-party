package dev.pocketweb.app

import org.json.JSONObject
import java.io.File

/** What visitors are served: live/, the pages of the last Publish (the engine's earlier.rs), never the working copy in site/
 *  that the editor changes. Photos stay in site/media; only those listed in live/'s signed manifest are served, so a photo
 *  added since the last Publish is not reachable. */
object Served {
    private var listed: Pair<Long, Set<String>> = 0L to emptySet()

    /** The file for `rel` (already checked for shape), or null when visitors may not have it. */
    fun file(root: File, rel: String): File? {
        val live = File(root, "live")
        val media = rel.startsWith("media/")
        if (media && rel !in media(live)) return null
        val base = (if (media) File(root, "site") else live).canonicalFile
        val file = File(base, rel).canonicalFile
        return file.takeIf { it.path.startsWith(base.path + File.separator) }
    }

    fun signed(root: File) = File(root, "live/manifest.json").isFile

    @Synchronized private fun media(live: File): Set<String> {
        val manifest = File(live, "manifest.json")
        val stamp = manifest.lastModified()
        if (stamp != listed.first) listed = stamp to try {
            JSONObject(manifest.readText()).getJSONObject("payload").getJSONObject("files").keys().asSequence().filter { it.startsWith("media/") }.toSet()
        } catch (_: Exception) { emptySet() }
        return listed.second
    }
}
