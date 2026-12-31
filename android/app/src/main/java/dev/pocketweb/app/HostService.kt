package dev.pocketweb.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import org.json.JSONObject

/**
 * Serves the signed site from this phone and holds a wake lock while publishing.
 * Runs in its own process so the pages stay up if the editor screen is closed.
 */
class HostService : Service() {
    private var wake: PowerManager.WakeLock? = null
    private var publisher: LocalPublisher? = null
    private var directory: DirectoryLink? = null
    /** The link to the host this site is moving to, beside the one it is at. */
    private var arriving: DirectoryLink? = null
    private var servedRoot: String? = null
    private var servedToken: String? = null
    private var reader: Thread? = null
    private external fun nativeCall(root: String, action: String, input: String): String

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.getBooleanExtra("away", false) == true) {
            // Only a note that the away line or the site changed. Without a site being served there is nothing to do; a site
            // served only on Wi-Fi (no directory link) keeps being served.
            val link = directory
            if (link != null) Thread { link.awayChanged() }.start() else if (publisher == null) stopSelf(startId)
            return START_NOT_STICKY
        }
        // Moving to another host (HostMove): connect there too, or let go of it again.
        intent?.getStringExtra("move")?.let { step ->
            arriving?.close(); arriving = null
            val root = servedRoot; val record = intent.getStringExtra("record")
            if (root != null) java.io.File(root, DirectoryLink.ARRIVING).delete()
            if (root != null && step == "arrive" && !record.isNullOrBlank()) arriving = connect(root, record, beside = true).also { it.start() }
            if (publisher == null) stopSelf(startId)
            return START_NOT_STICKY
        }
        val channelId = "pocketweb-host"
        val w = I18n.words(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, w("n.channel.hosting"), NotificationManager.IMPORTANCE_LOW)
            channel.description = w("n.channel.hostingAbout")
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
            .setContentTitle(w("n.hosting.title"))
            .setContentText(w("n.hosting.text"))
            .setSmallIcon(R.drawable.ic_stat_pocket)
            .setOngoing(true)
            // Android may hold it back for ten seconds otherwise; the owner should see at once that the site is served.
            .apply { if (Build.VERSION.SDK_INT >= 31) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE) }
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(7, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(7, notification)
        }
        val pm = getSystemService(POWER_SERVICE) as PowerManager
        wake?.let { if (it.isHeld) it.release() }
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pocketweb:host").apply {
            setReferenceCounted(false)
            @Suppress("WakelockTimeout")
            acquire()
        }
        val saved = readResume()
        val root = intent?.getStringExtra("root")?.takeIf { it.isNotBlank() }
            ?: saved?.optString("root")?.takeIf { it.isNotBlank() }
        // A site taken off the internet keeps its served copy, but nothing serves it until it is put back online.
        if (!root.isNullOrBlank() && java.io.File(root, "taken-down").isFile) { stopSelf(startId); return START_NOT_STICKY }
        if (!root.isNullOrBlank()) {
            val token = intent?.getStringExtra("token")?.takeIf { it.isNotBlank() }
                ?: saved?.optString("token")?.takeIf { it.isNotBlank() }
            val given = intent?.getStringExtra("record")?.takeIf { it.isNotBlank() }
                ?: saved?.optString("record")?.takeIf { it.isNotBlank() }
            val record = given?.let { hereNow(root, it) }
            try {
                val current = publisher
                val same = current != null && servedRoot == root && servedToken == token && current.localUrl != null
                val active = if (same) current else {
                    directory?.close()
                    directory = null
                    current?.close()
                    publisher = null
                    // Visitors get the last published copy (live/); edits since are never signed or served from here. A site
                    // published before that copy existed gets it now (the engine freezes what it served; nothing else is published).
                    nativeCall(root, "served", "{}")
                    LocalPublisher(java.io.File(root)) { KnockService.visit(this, it) }.also {
                        it.start(token)
                        publisher = it
                        servedRoot = root
                        servedToken = token
                    }
                }
                val snap = active.snapshot().put("url", active.localUrl)
                if (!record.isNullOrBlank()) snap.put("public_url", JSONObject(record).optString("direct"))
                java.io.File(root, "host-status.json").writeText(snap.toString())
                if (reader == null) reader = readFollowing(root)
                val at = record?.let { Hosts.of(JSONObject(it).optString("direct")) }
                // The site moved: the link made beside the old one takes its place, so there is no moment without one.
                if (directory != null && at != null && directory?.host != at) { directory?.close(); directory = null }
                if (directory == null && at != null && arriving?.host == at) { directory = arriving?.also { it.settle() }; arriving = null }
                if (!record.isNullOrBlank() && directory == null) directory = connect(root, record).also { it.start() }
                else directory?.let { link -> Thread { link.awayChanged() }.start() } // republished while connected: the new version
            } catch (e: Exception) {
                if (publisher?.localUrl == null) {
                    java.io.File(root).mkdirs()
                    java.io.File(root, "host-status.json").writeText(
                        JSONObject().put("hosting", false).put("error", e.message ?: "Could not host").toString()
                    )
                }
            }
        }
        return START_STICKY
    }

    /** The record as it is, or a new one when the site moved to another host since it was made. */
    private fun hereNow(root: String, record: String): String = try {
        val direct = JSONObject(record).optString("direct"); val here = Hosts.here(java.io.File(root))
        if (Hosts.of(direct) == here) record else advertise(root, Hosts.base(here, direct.substringAfter("/s/").trimEnd('/'))) ?: record
    } catch (_: Exception) { record }
    private fun advertise(root: String, direct: String): String? {
        val fresh = try { JSONObject(nativeCall(root, "advertise", JSONObject().put("direct", direct).put("onion", "").toString())) } catch (_: Exception) { null }
        return if (fresh == null || fresh.has("error")) null else fresh.toString()
    }

    private fun connect(root: String, record: String, beside: Boolean = false) = DirectoryLink(java.io.File(root), record, onGuest = { KnockService.guest(this, it) }, onVisit = { KnockService.visit(this, it) },
            onCallback = { KnockService.callback(this, it) }, onKnock = { KnockService.knocked(this, it) { post -> Weekly.pageTitle(java.io.File(root), post).takeIf { t -> !post.endsWith("/$t.html") }.orEmpty() }; if (it.optString("kind") == "like") hearts(root) }, onBrought = { id, short, first -> KnockService.brought(this, java.io.File(root), id, short, first) }, beside = beside) {
            advertise(root, JSONObject(record).getString("direct"))
        }

    /** A new heart: the served copy is made again from its own plan, so the post and the list of posts show the new count and nothing
     *  else changes for visitors (edits not published yet stay private); then the directory hears the new version. */
    private fun hearts(root: String) {
        try { nativeCall(root, "hearts", "{}") } catch (_: Exception) { return }
        directory?.awayChanged()
    }

    /** While this phone serves, it asks every five minutes which followed sites changed and reads those (others every half hour); a new post is a notification. The week's summary is checked on the same beat. */
    private fun readFollowing(root: String) = Thread({
        Following.signedMove = { id, note -> try { JSONObject(nativeCall(root, "move-verify", JSONObject().put("id", id).put("note", note).toString())).optBoolean("ok") } catch (_: Exception) { false } }
        try {
            Thread.sleep(60_000)
            while (true) {
                val read = Following.check(java.io.File(root), System.currentTimeMillis() / 1000, Following::get, KnockService::thumb)
                val fresh = read.optJSONArray("fresh")
                for (i in 0 until minOf(fresh?.length() ?: 0, 5)) fresh!!.getJSONObject(i).let { KnockService.posted(this, it.optString("site_title"), it.optString("title").ifEmpty { it.optString("text") }) }
                // A host this site left that could not be told where it went is told now.
                HostMove.retry(java.io.File(root), System.currentTimeMillis() / 1000, HostMove::post) { action, spec -> JSONObject(nativeCall(root, action, spec.toString())) }
                // Once a week, what happened (skipped for a week with nothing, and not said with the quiet switch for visits on).
                val dir = java.io.File(root)
                val stats = try { JSONObject(java.io.File(dir, "stats.json").readText()) } catch (_: Exception) { null }
                Weekly.due(dir, stats, System.currentTimeMillis() / 1000, { Weekly.pageTitle(dir, it, I18n.words(this)) }, { Following.title(dir, it, System.currentTimeMillis() / 1000, Following::get) }, I18n.words(this))?.let { if (!java.io.File(dir, "quiet-visits").isFile) KnockService.week(this, it) }
                // In the evening of a day with visitors, one line about it (the same quiet switch as other visit notices).
                val local = java.time.LocalDateTime.now()
                val friend = { id: String -> Following.title(dir, id, System.currentTimeMillis() / 1000, Following::get) }
                if (!java.io.File(dir, "quiet-visits").isFile) Weekly.evening(dir, stats, local.toLocalDate(), local.hour, { Weekly.pageTitle(dir, it, I18n.words(this)) }, { ViewLog.worth(dir, it) && !it.contains("/post-") }, I18n.words(this), friend)?.let { KnockService.today(this, it) }
                // People sent on to friends' sites today, once a day when there are a few (the same quiet switch).
                if (!java.io.File(dir, "quiet-visits").isFile) Weekly.sentToday(dir, stats, local.toLocalDate(), friend, I18n.words(this))?.let { KnockService.sent(this, it) }
                Thread.sleep(Following.CHECK * 1000)
            }
        } catch (_: InterruptedException) {}
    }, "pocketweb-following").also { it.isDaemon = true; it.start() }

    override fun onDestroy() {
        arriving?.close()
        arriving = null
        reader?.interrupt()
        reader = null
        directory?.close()
        directory = null
        publisher?.close()
        publisher = null
        servedRoot = null
        servedToken = null
        wake?.let { if (it.isHeld) it.release() }
        wake = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun readResume(): JSONObject? {
        val file = java.io.File(filesDir, "pocketweb/host-resume.json")
        if (!file.isFile) return null
        return try { JSONObject(file.readText()) } catch (_: Exception) { null }
    }

    companion object { init { System.loadLibrary("pocketweb_mobile_core") } }
}
