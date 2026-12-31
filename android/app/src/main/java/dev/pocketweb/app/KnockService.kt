package dev.pocketweb.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.io.File

/**
 * What the owner is told while the app is closed: knocks (a push while the site is away, or over the
 * phone's own link while it serves), guestbook notes, requests, a site crediting this one and posts
 * of followed sites, sites that follow this one and say so, and once a week what happened. One notification per kind lists
 * what is waiting (each person with the newest words) until the owner dealt with it in the app; tapping it opens the app at
 * that item. While the app is on screen the same news comes as a banner in the app instead. While the site is
 * away, the directory sends a push with no more than who or what kind (a note's words and a visitor's
 * details never go through the push service); the item itself comes when the app connects.
 */
class KnockService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = save(this, token)

    override fun onMessageReceived(message: RemoteMessage) {
        // A signed knock or note carries the name its site calls itself; a visitor's knock carries nothing.
        val name = message.data["name"].orEmpty().take(40).filter { it != '\n' && it != '\r' }
        if (Blocked.named(File(filesDir, "pocketweb"), name)) return
        val w = I18n.words(this)
        when (message.data["type"]) {
            "knock" -> if (name.isEmpty()) event(this, "knock", w("n.knockAway.title"), w("n.knockAway.text"), knock = true, always = true) { w("n.knock.many", "n" to it) }
                else if (message.data["kind"] == "follow") event(this, "follow", w("n.follow.title", "name" to name), w("n.follow.textPush"), who = name, pushed = true) { w("n.follow.many", "n" to it) }
                else if (message.data["kind"] == "friend") friendNotice(this, name, pushed = true)
                else if (message.data["kind"] == "like") event(this, "like", w("n.like.titlePush", "name" to name), w("n.like.textPush"), who = name, pushed = true) { w("n.like.many", "n" to it) }
                else event(this, "knock", w("n.knock.title", "name" to name), w("n.knock.textPush"), knock = true, who = name, pushed = true) { w("n.knock.many", "n" to it) }
            "guest" -> event(this, "guest", w("n.guest.title", "name" to name.ifEmpty { w("n.someone") }), w("n.guest.textPush"), who = name, pushed = true) { w("n.guest.many", "n" to it) }
            // A site taken offline gets its requests when it is back online: the notification says so.
            "callback" -> event(this, "callback", w("n.callback.titlePush", "kind" to requestName(this, message.data["kind"].orEmpty())), w(if (File(File(filesDir, "pocketweb"), "taken-down").isFile) "n.callback.textOffline" else "n.callback.textPush"), pushed = true) { w("n.callback.many", "n" to it) }
            // On this service's own thread: Android may end the process once this returns, so a thread started here could be lost.
            "brought" -> broughtNow(this, java.io.File(filesDir, "pocketweb"), message.data["site"].orEmpty(), "", pushed = true)
        }
    }

    companion object {
        private val ids = mapOf("knock" to 8, "guest" to 9, "visit" to 10, "callback" to 11, "brought" to 12, "post" to 13, "follow" to 14, "week" to 15, "today" to 16, "like" to 17, "friend" to 18, "sent" to 19)

        /** The app's screen listens for this while it is open: the news is shown there as a banner. */
        const val LIVE = "dev.pocketweb.app.NEWS"

        private fun foreground(context: Context): Boolean {
            val app = context.getSystemService(android.app.ActivityManager::class.java)
            return app.runningAppProcesses.orEmpty().any { it.processName == context.packageName && it.importance <= android.app.ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND }
        }

        private fun noticeFile(context: Context) = File(File(context.filesDir, "pocketweb").apply { mkdirs() }, "notices.json")

        /**
         * How many of this kind are waiting since the owner last dealt with them, counting this one, and one line per item (newest
         * first, at most six): who, and their words where there are any. An item announced by push (`pushed`) comes again when the
         * app connects: that second time it is not counted again, and its line replaces the push's shorter one.
         */
        fun tally(file: File, kind: String, line: String, pushed: Boolean): Pair<Int, List<String>> = synchronized(this) {
            val all = try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() }
            val early = all.optInt("$kind:pushed")
            val again = !pushed && early > 0
            val n = all.optInt(kind) + if (again) 0 else 1
            val had = all.optJSONArray("$kind:lines").let { a -> (0 until (a?.length() ?: 0)).mapNotNull { a!!.optJSONObject(it) } }.toMutableList()
            // The oldest line a push left is the one this item fills in.
            if (again) had.indexOfLast { it.optBoolean("p") }.takeIf { it >= 0 }?.let { had.removeAt(it) }
            val lines = (listOf(JSONObject().put("t", line).put("p", pushed)) + had).take(6)
            all.put(kind, n).put("$kind:lines", org.json.JSONArray(lines)).put("$kind:pushed", if (pushed) early + 1 else maxOf(0, early - 1))
            file.writeText(all.toString())
            n to lines.map { it.optString("t") }
        }

        /** What a notification of `n` items says under its title: every line, and how many more there are beyond six. */
        fun body(n: Int, lines: List<String>, w: I18n.Words = I18n.words("en")): String = (lines + if (n > lines.size) listOf(w("n.andMore", "n" to n - lines.size)) else emptyList()).joinToString("\n")

        /** Kinds with items announced by push that have not reached the phone yet: the app says they are on their way. */
        fun announced(context: Context): JSONObject = synchronized(this) {
            val all = try { JSONObject(noticeFile(context).readText()) } catch (_: Exception) { JSONObject() }
            JSONObject().also { out -> ids.keys.forEach { k -> all.optInt("$k:pushed").takeIf { it > 0 }?.let { out.put(k, it) } } }
        }

        /**
         * One event. While the app is on screen it comes as a banner there (the app then reads the new item at once); otherwise
         * as a notification (`always`: a notification in any case). With more than one waiting, the title counts them and the
         * text has a line for each: `line` is this one's (who, and their words), the title when not given.
         */
        private fun event(context: Context, kind: String, title: String, text: String, knock: Boolean = false, always: Boolean = false, who: String = "", pushed: Boolean = false, line: String = "", quiet: Boolean = false, many: (Int) -> String) {
            val (n, lines) = tally(noticeFile(context), kind, line.ifEmpty { who.ifEmpty { title } }, pushed)
            val shown = Triple(if (n > 1) many(n) else title, if (n > 1) body(n, lines, I18n.words(context)) else text, knock)
            if (!always && foreground(context)) {
                // Kept, so that it is put in the notification shade if the app goes away before the owner dealt with it (later).
                later(context, kind, shown)
                context.sendBroadcast(Intent(LIVE).setPackage(context.packageName).putExtra("kind", kind).putExtra("title", title).putExtra("text", text))
                return
            }
            show(context, ids.getValue(kind), shown.first, shown.second, knock, kind, quiet)
        }

        /** What a banner said, per kind, until the dashboard showed that kind (seen) or the app went away (later). */
        private fun later(context: Context, kind: String, shown: Triple<String, String, Boolean>) = synchronized(this) {
            val file = noticeFile(context)
            val all = try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() }
            file.writeText(all.put("$kind:banner", JSONObject().put("title", shown.first).put("text", shown.second).put("knock", shown.third)).toString())
        }

        /**
         * The app left the screen: news that only came as a banner and was not dealt with since goes into the notification shade
         * now, as it would have with the app closed (only once: it is not kept for the next time).
         */
        fun later(context: Context) {
            val waiting = synchronized(this) {
                val file = noticeFile(context)
                val all = try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() }
                val out = ids.keys.mapNotNull { k -> all.optJSONObject("$k:banner")?.let { k to it } }
                out.forEach { all.remove("${it.first}:banner") }
                file.writeText(all.toString())
                out
            }
            for ((kind, b) in waiting) show(context, ids.getValue(kind), b.optString("title"), b.optString("text"), b.optBoolean("knock"), kind)
        }

        private fun show(context: Context, id: Int, title: String, text: String, knock: Boolean, open: String, quiet: Boolean = open == "sent") {
            val manager = context.getSystemService(NotificationManager::class.java)
            val w = I18n.words(context)
            val channel = NotificationChannel("pocketweb-knock", w("n.channel.visitors"), NotificationManager.IMPORTANCE_DEFAULT)
            channel.description = w("n.channel.visitorsAbout")
            manager.createNotificationChannel(channel)
            // A quiet line (people sent on to friends): in the shade and on the lock screen, without a sound or a buzz.
            val channelId = if (quiet) "pocketweb-quiet".also { manager.createNotificationChannel(NotificationChannel(it, w("n.channel.quiet"), NotificationManager.IMPORTANCE_LOW).apply { description = w("n.channel.quietAbout") }) } else "pocketweb-knock"
            val tap = PendingIntent.getActivity(
                context, id,
                Intent(context, MainActivity::class.java).putExtra("knock", knock).putExtra("open", open)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            manager.notify(
                id,
                Notification.Builder(context, channelId)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setStyle(Notification.BigTextStyle().bigText(text))
                    .setSmallIcon(R.drawable.ic_stat_pocket)
                    .setContentIntent(tap)
                    .setAutoCancel(true)
                    .build(),
            )
        }

        /** The owner saw these kinds on the dashboard: their notifications go and the counts start again. */
        fun seen(context: Context, kinds: Collection<String>) = synchronized(this) {
            val manager = context.getSystemService(NotificationManager::class.java)
            val file = noticeFile(context)
            val all = try { JSONObject(file.readText()) } catch (_: Exception) { JSONObject() }
            for (kind in kinds) { ids[kind]?.let { manager.cancel(it) }; all.remove(kind); all.remove("$kind:lines"); all.remove("$kind:pushed"); all.remove("$kind:banner") }
            file.writeText(all.toString())
        }

        /** A guestbook note waits for approval. Without the notification permission Android drops it. */
        fun guest(context: Context, msg: JSONObject) = I18n.words(context).let { w -> event(context, "guest", w("n.guest.title", "name" to msg.optString("name").ifEmpty { w("n.someone") }),
            w("n.guest.text", "words" to msg.optString("text").take(140)), who = msg.optString("name"),
            line = w("n.guest.line", "name" to msg.optString("name").ifEmpty { w("n.someone") }, "words" to msg.optString("text").take(80))) { w("n.guest.many", "n" to it) } }

        /** Someone new today is reading a post or the request page (ViewLog.notice: at most three a day), merged into one notification. */
        fun visit(context: Context, title: String) = I18n.words(context).let { w -> event(context, "visit", w("n.visit.title", "page" to title.ifEmpty { w("n.yourSite") }), w("n.visit.text"),
            line = w("n.visit.line", "page" to title.ifEmpty { w("n.yourSite") })) { w("n.visit.many") } }

        /** What a request is called: the owner's own name for that form ("Book a valet"), else by its kind. Keep in step with
         *  requestName in app.js. */
        fun requestName(context: Context, kind: String): String = ownRequestName(context, kind) ?: requestName(kind, I18n.words(context))
        private fun ownRequestName(context: Context, kind: String): String? = runCatching {
            val pages = JSONObject(File(File(context.filesDir, "pocketweb"), "last-plan.json").readText()).optJSONArray("pages") ?: return null
            for (p in 0 until pages.length()) {
                val sections = pages.optJSONObject(p)?.optJSONArray("sections") ?: continue
                for (s in 0 until sections.length()) {
                    val row = sections.optJSONObject(s)?.takeIf { it.optString("kind") == "callback" }?.optJSONArray("rows")?.optJSONArray(0) ?: continue
                    if (row.optString(0) == kind && row.optString(1).isNotBlank()) return row.optString(1)
                }
            }
            null
        }.getOrNull()
        fun requestName(kind: String, w: I18n.Words = I18n.words("en")) = w(when (kind) {
            "Work with me" -> "req.work"; "Book us" -> "req.book"; "Reserve a table" -> "req.table"
            "Ask about a commission" -> "req.commission"; "Send an enquiry" -> "req.enquiry"; "RSVP" -> "req.rsvp"
            "Join us" -> "req.join"; "Order" -> "req.order"; "Ask for a visit" -> "req.visit"; "Ask for an appointment" -> "req.appointment"
            else -> "req.callback"
        })

        /** A visitor sent a request (call back, booking, order…) through the site's form. */
        fun callback(context: Context, msg: JSONObject) = I18n.words(context).let { w -> event(context, "callback", w("n.callback.title", "kind" to requestName(context, msg.optString("kind")), "name" to msg.optString("name")),
            callbackText(msg, w), who = msg.optString("name"),
            line = msg.optString("name") + contactPart(msg) + ": " + dated(msg.optString("message"), w).replace('\n', ' ').take(90)) { w("n.callback.many", "n" to it) } }

        /** The customer's number or address first, so it can be read off the lock screen, then what they wrote. */
        fun callbackText(msg: JSONObject, w: I18n.Words = I18n.words("en")): String = msg.optString("contact").trim().take(60).let { c -> (if (c.isEmpty()) "" else "$c\n") + dated(msg.optString("message"), w).take(160) }
        private fun contactPart(msg: JSONObject) = msg.optString("contact").trim().take(40).let { if (it.isEmpty()) "" else " ($it)" }

        /** The day a form asked for ("Day: 2026-12-14", written by the relay; "Tag:" on a German site) as people say it: "Day: Mon 14 Dec 2026", in the app's language. */
        fun dated(message: String, w: I18n.Words = I18n.words("en")): String = Regex("(?:Day|Tag): (\\d{4}-\\d{2}-\\d{2})").replace(message) { m ->
            try { w("n.day", "day" to java.time.LocalDate.parse(m.groupValues[1]).format(java.time.format.DateTimeFormatter.ofPattern(w("n.dayPattern"), w.locale))) } catch (_: Exception) { m.value }
        }

        /**
         * Another site knocked while this phone serves, or said that it follows this one now (`kind` "follow"), put this one on its
         * own site ("friend"), or gave one of its posts a heart ("like"; `post` named by its title in the site, `postTitle`).
         */
        fun knocked(context: Context, msg: JSONObject, postTitle: (String) -> String = { "" }) = I18n.words(context).let { w -> when (msg.optString("kind")) {
            "follow" -> event(context, "follow", w("n.follow.title", "name" to msg.optString("name")),
                w("n.follow.text"), who = msg.optString("name")) { w("n.follow.many", "n" to it) }
            "friend" -> friendNotice(context, msg.optString("name"))
            "like" -> postTitle(msg.optString("post")).let { t ->
                val what = if (t.isEmpty()) w("n.like.onePost") else w("n.like.yourPost", "post" to FeedParser.cut(t, 40))
                event(context, "like", w("n.like.title", "name" to msg.optString("name"), "what" to what), w("n.like.text"), who = msg.optString("name"),
                    line = msg.optString("name") + ": " + what) { w("n.like.many", "n" to it) }
            }
            else -> event(context, "knock", w("n.knock.title", "name" to msg.optString("name")),
                w("n.knock.text"), who = msg.optString("name")) { w("n.knock.many", "n" to it) }
        } }

        /** Another site put this one in the Friends block on its home page. */
        fun friendNotice(context: Context, name: String, pushed: Boolean = false) = I18n.words(context).let { w -> event(context, "friend", w("n.friend.title", "name" to name),
            w("n.friend.text"), who = name, pushed = pushed) { w("n.friend.many", "n" to it) } }

        /** Once a week while the phone serves: what happened (Weekly.due). Not with the quiet switch for visits on. */
        fun week(context: Context, text: String) = I18n.words(context).let { w -> event(context, "week", w("n.week.title"), text, line = text) { w("n.week.title") } }

        /**
         * A new site (`id`, its short name `short` if any) said this one showed it PocketWeb. It is named by the title it gives itself,
         * read from its feed, so this runs on its own thread. `first`: the first friend (kept for callers; the words are the same).
         */
        fun brought(context: Context, root: java.io.File, id: String, short: String, first: Boolean, pushed: Boolean = false) = Thread { broughtNow(context, root, id, short, pushed) }.start()

        /** The same, on the caller's thread (the push service's, which Android keeps alive until it returns). */
        fun broughtNow(context: Context, root: java.io.File, id: String, short: String, pushed: Boolean) {
            val who = Following.title(root, id, System.currentTimeMillis() / 1000, Following::get).ifEmpty { short }.take(40)
            val w = I18n.words(context)
            event(context, "brought", w("n.brought.title", "name" to who.ifEmpty { w("n.aFriend") }),
                w("n.brought.text"),
                who = who, pushed = pushed) { w("n.brought.many", "n" to it) }
        }

        /** In the evening of a day with visitors (Weekly.evening): one line, at most once a day. */
        fun today(context: Context, text: String) = I18n.words(context).let { w -> event(context, "today", w("n.today.title"), text, line = text) { w("n.today.title") } }

        /** People went from this site to friends' sites today (Weekly.sentToday): one quiet line, at most once a day. */
        fun sent(context: Context, text: String) = I18n.words(context).let { w -> event(context, "sent", w("n.sent.title"), text, line = text, quiet = true) { w("n.sent.title") } }

        /** A followed site posted. */
        fun posted(context: Context, site: String, title: String) = I18n.words(context).let { w -> event(context, "post", w("n.post.title", "site" to site), title, line = "$site: $title".take(100)) { w("n.post.many", "n" to it) } }

        /** A photo from a followed site, small enough to keep and to hand to the screen as a data address. */
        fun thumb(raw: ByteArray): ByteArray? {
            val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
            android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            var sample = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 480) sample *= 2
            val bitmap = android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.size, android.graphics.BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
            return try { java.io.ByteArrayOutputStream().also { bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 70, it) }.toByteArray() } finally { bitmap.recycle() }
        }

        /** The host process reads this file and passes the token to the directory. */
        fun save(context: Context, token: String) {
            val dir = File(context.filesDir, "pocketweb").apply { mkdirs() }
            File(dir, "push-token").writeText(token)
        }
    }
}
