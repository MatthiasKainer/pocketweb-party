package dev.pocketweb.app

import android.app.Activity
import android.app.AlertDialog
import android.app.Dialog
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.WindowManager
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.ScrollView
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.text.InputType
import android.widget.EditText
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.util.UUID
import java.util.concurrent.Executors

/**
 * WYSIWYG edit controls are Android-native; the HTML page itself remains plain HTML.
 * All writes are validated by the Rust engine. Media is copied into private app storage
 * through a user-approved system document picker, never from unrestricted phone storage.
 */
internal class VisualEditor(
    private val activity: Activity,
    private val root: File,
    private val plan: () -> JSONObject?,
    private val callRust: (String, String, (JSONObject) -> Unit) -> Unit,
    private val refresh: () -> Unit,
    private val feedback: (String) -> Unit,
    private val errorFeedback: (String) -> Unit
) {
    private val worker = Executors.newSingleThreadExecutor()
    private var pending: String? = null
    private var pendingVideo = false
    private var pendingMultiple = false
    private var pendingSlug = ""
    private var pendingKind = ""
    private var pendingInsertAt: Int? = null
    private var pendingPageSnapshot: String? = null
    private var importing = false

    private data class SectionRef(val slug: String, val index: Int, val label: String)

    fun handleUrl(uri: Uri): Boolean {
        return when (uri.path) {
        "/__edit" -> {
            editText(uri.getQueryParameter("field") ?: "")
            true
        }
        "/__section" -> {
            val slug = uri.getQueryParameter("slug") ?: return false
            val index = uri.getQueryParameter("index")?.toIntOrNull() ?: return false
            sectionMenu(slug, index)
            true
        }
        else -> false
        }
    }

    fun requestMedia(video: Boolean, multiple: Boolean = false, slug: String = "", kind: String = "", insertAt: Int? = null, field: String = "") {
        if (pending != null || importing) { message(I18n.now("v.aMediaImportIs")); return }
        // A photo or video for one existing section ("slug:section:N:image"), from that section's own button.
        if (Regex("[a-z0-9-]+:section:[0-9]+:(image|video)").matches(field) || field == "site:cover") { pickMedia(field, video); return }
        // More photos for a section's gallery ("slug:section:N:images"): several at once, added to the ones there.
        if (Regex("[a-z0-9-]+:section:[0-9]+:images").matches(field)) { pickMedia(field, false, true); return }
        // Every shell add carries a page and insertion slot. Insert a new media
        // block there; never ask which existing section to overwrite.
        if (slug.isNotBlank()) {
            val pages = plan()?.optJSONArray("pages")
            val page = (0 until (pages?.length() ?: 0)).mapNotNull { pages?.optJSONObject(it) }.firstOrNull { it.optString("slug") == slug }
            if (page == null) { message(I18n.now("v.thisPageIsNo")); return }
            val count = page.optJSONArray("sections")?.length() ?: 0
            val at = insertAt ?: count
            if (at !in 0..count) { message(I18n.now("v.thisInsertionPositionIs")); return }
            val contentCount = (0 until count).count { page.optJSONArray("sections")?.optJSONObject(it)?.optString("kind") != "collection" }
            if (contentCount >= 5) { message(I18n.now("v.maximumFiveContentSections")); return }
            pickMedia("", video, multiple || kind == "gallery", slug, at, page.toString())
            return
        }
        // Legacy native menu only; the WebView always supplies the target.
        if (multiple || kind == "gallery") {
            val first = pages().firstOrNull()?.first
            if (first == null) { message(I18n.now("v.openAPageBefore")); return }
            requestMedia(video, multiple, first, kind, insertAt)
        } else chooseMedia(video)
    }

    /** Small sheet matching the Create screen's cream/forest/apricot style. */
    fun showInsertMenu() {
        val dark=(activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES
        val cream=if(dark)Color.rgb(16,28,23) else Color.rgb(247,242,232)
        val card=if(dark)Color.rgb(26,43,34) else Color.rgb(255,253,248)
        val foreground=if(dark)Color.rgb(247,242,232) else Color.rgb(22,61,46)
        val peach=Color.rgb(226,135,90)
        val density=activity.resources.displayMetrics.density
        fun dp(n:Int)=(n*density).toInt()
        fun shape(c:Int,r:Int)=GradientDrawable().apply{setColor(c);cornerRadius=dp(r).toFloat()}
        val sheet=Dialog(activity)
        val root=LinearLayout(activity).apply{
            orientation=LinearLayout.VERTICAL
            setPadding(dp(18),dp(22),dp(18),dp(22))
            background=shape(cream,30)
        }
        val title=TextView(activity).apply{
            text=I18n.now("v.addToYourSite");textSize=27f
            setTextColor(foreground)
            setTypeface(android.graphics.Typeface.SERIF,android.graphics.Typeface.BOLD)
        }
        root.addView(title)
        root.addView(TextView(activity).apply{
            text=I18n.now("v.chooseWhatToInsert")
            textSize=13f;setTextColor(foreground)
            setPadding(0,dp(7),0,dp(21))
        })
        val items=listOf(
            Triple("▤","Page",I18n.now("v.createAnotherPage")),
            Triple("▣","Section",I18n.now("v.addMoreContent")),
            Triple("▧","Photo",I18n.now("v.fromYourGallery")),
            Triple("▷","Video",I18n.now("v.aLocalMpClip"))
        )
        for(pair in items.chunked(2)){
            val row=LinearLayout(activity).apply{orientation=LinearLayout.HORIZONTAL}
            pair.forEachIndexed{pos,item->
                val tile=LinearLayout(activity).apply{
                    orientation=LinearLayout.VERTICAL
                    background=shape(card,20)
                    setPadding(dp(17),dp(15),dp(12),dp(16))
                    setOnClickListener{
                        sheet.dismiss()
                        when(item.second){
                            "Page"->addPage()
                            "Section"->choosePageForSection()
                            "Photo"->chooseMedia(false)
                            "Video"->chooseMedia(true)
                        }
                    }
                }
                tile.addView(TextView(activity).apply{
                    text=item.first;textSize=28f
                    setTextColor(if(pos==1)peach else foreground)
                    setPadding(0,0,0,dp(11))
                })
                tile.addView(TextView(activity).apply{
                    text=item.second;textSize=17f
                    setTextColor(foreground)
                    setTypeface(null,android.graphics.Typeface.BOLD)
                })
                tile.addView(TextView(activity).apply{
                    text=item.third;textSize=12f;setTextColor(foreground)
                    setPadding(0,dp(5),0,0)
                })
                row.addView(tile,LinearLayout.LayoutParams(0,dp(135),1f).apply{
                    if(pos==1)leftMargin=dp(11)
                })
            }
            root.addView(row,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(11)})
        }
        root.addView(TextView(activity).apply{
            text="Or describe what to add in the prompt below."
            textSize=13f;gravity=Gravity.CENTER
            setTextColor(foreground);setPadding(0,dp(12),0,0)
        })
        sheet.setContentView(ScrollView(activity).apply{addView(root)})
        sheet.window?.setBackgroundDrawableResource(android.R.color.transparent)
        sheet.window?.setGravity(Gravity.BOTTOM)
        sheet.show()
        sheet.window?.setBackgroundDrawableResource(android.R.color.transparent)
        sheet.window?.setGravity(Gravity.BOTTOM)
        sheet.window?.setLayout(WindowManager.LayoutParams.MATCH_PARENT,WindowManager.LayoutParams.WRAP_CONTENT)
    }

    private fun message(value: String) {
        errorFeedback(value)
    }

    private fun pages(): List<Pair<String, String>> {
        val result = mutableListOf<Pair<String, String>>()
        val items = plan()?.optJSONArray("pages") ?: return result
        for (i in 0 until items.length()) {
            val item = items.optJSONObject(i) ?: continue
            result.add(item.optString("slug") to item.optString("title"))
        }
        return result
    }

    private fun sections(): List<SectionRef> {
        val result = mutableListOf<SectionRef>()
        val items = plan()?.optJSONArray("pages") ?: return result
        for (i in 0 until items.length()) {
            val page = items.optJSONObject(i) ?: continue
            val sections = page.optJSONArray("sections") ?: continue
            for (j in 0 until sections.length()) {
                val name = sections.optJSONObject(j)?.optString("title").orEmpty()
                result.add(SectionRef(page.optString("slug"), j, page.optString("title") + " · " + name))
            }
        }
        return result
    }

    private fun addPage() {
        if (plan() == null) { message("Build your first website before adding pages."); return }
        val input = EditText(activity).apply { hint = "Page name, e.g. Contact" }
        AlertDialog.Builder(activity).setTitle("New page").setView(input)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Add") { _, _ ->
                structure("add-page", "", 0, input.text.toString().trim())
            }.show()
    }

    private fun choosePageForSection() {
        val options = pages()
        if (options.isEmpty()) { message("Create a website first."); return }
        AlertDialog.Builder(activity).setTitle("Add section to")
            .setItems(options.map { it.second }.toTypedArray()) { _, index ->
                structure("add-section", options[index].first, 0)
            }.show()
    }

    private fun sectionMenu(slug: String, index: Int) {
        val found = sections().firstOrNull { it.slug == slug && it.index == index }
        if (found == null) { message("Section no longer exists."); return }
        val options = arrayOf(
            "Edit heading", "Edit text", "Move up", "Move down", "Add another section",
            "Add or replace photo", "Add or replace video", "Remove photo", "Remove video",
            "Delete section"
        )
        AlertDialog.Builder(activity).setTitle(found.label)
            .setItems(options) { _, choice ->
                when (choice) {
                    0 -> editText("$slug:section:$index:title")
                    1 -> editText("$slug:section:$index:text")
                    2 -> structure("up", slug, index)
                    3 -> structure("down", slug, index)
                    4 -> structure("add-section", slug, index)
                    5 -> pickMedia("$slug:section:$index:image", false)
                    6 -> pickMedia("$slug:section:$index:video", true)
                    7 -> updateField("$slug:section:$index:image", "")
                    8 -> updateField("$slug:section:$index:video", "")
                    9 -> AlertDialog.Builder(activity).setMessage("Delete this section?")
                        .setNegativeButton("Cancel", null)
                        .setPositiveButton("Delete") { _, _ -> structure("delete-section", slug, index) }
                        .show()
                }
            }.show()
    }

    private fun structure(action: String, slug: String, index: Int, title: String = "", kind: String = "", images: List<String> = emptyList()) {
        val payload = JSONObject().put("action", action).put("slug", slug)
            .put("index", index).put("title", title).put("kind", kind)
        if (images.isNotEmpty()) {
            val list = org.json.JSONArray()
            images.forEach { list.put(it) }
            payload.put("images", list)
        }
        callRust("structure", payload.toString()) { response ->
            if (response.optBoolean("ok")) refresh()
            else message(response.optString("error", "Could not change section"))
        }
    }

    private fun lookup(field: String): String? {
        val document = plan() ?: return null
        if (field == "site:title") return document.optString("title")
        val pieces = field.split(':')
        val slug = pieces.firstOrNull() ?: return null
        val pageArray = document.optJSONArray("pages") ?: return null
        for (i in 0 until pageArray.length()) {
            val page = pageArray.optJSONObject(i) ?: continue
            if (page.optString("slug") != slug) continue
            if (pieces.size == 2 && pieces[1] in listOf("heading", "intro")) {
                return page.optString(pieces[1])
            }
            if (pieces.size == 4 && pieces[1] == "section") {
                val number = pieces[2].toIntOrNull() ?: return null
                val section = page.optJSONArray("sections")?.optJSONObject(number) ?: return null
                return section.optString(pieces[3])
            }
        }
        return null
    }

    private fun editText(field: String) {
        if (!Regex("[a-z0-9:_-]{1,110}").matches(field)) return
        val current = lookup(field) ?: return
        val input = EditText(activity).apply {
            setText(current)
            minLines = 3
            maxLines = 9
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            setPadding(30, 18, 30, 18)
        }
        AlertDialog.Builder(activity).setTitle("Edit text").setView(input)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save") { _, _ -> updateField(field, input.text.toString()) }
            .show()
    }

    private fun updateField(field: String, value: String) {
        val edit = JSONObject().put("field", field).put("value", value)
        callRust("inline", edit.toString()) { response ->
            if (response.optBoolean("ok")) refresh()
            else message(response.optString("error", "Edit failed"))
        }
    }

    private fun chooseMedia(video: Boolean, slug: String = "") {
        val options = sections().filter { slug.isBlank() || it.slug == slug }
        if (options.isEmpty()) { message("Add a section to this page before attaching media."); return }
        if (options.size == 1) {
            val target = options.first()
            pickMedia(target.slug + ":section:" + target.index + ":" + (if (video) "video" else "image"), video)
            return
        }
        AlertDialog.Builder(activity).setTitle(if (video) "Add video to section" else "Add photo to section")
            .setItems(options.map { it.label }.toTypedArray()) { _, index ->
                val target = options[index]
                pickMedia(target.slug + ":section:" + target.index + ":" + (if (video) "video" else "image"), video)
            }.show()
    }

    private fun pickMedia(field: String, video: Boolean, multiple: Boolean = false, slug: String = "", insertAt: Int? = null, snapshot: String? = null, post: Boolean = false) {
        if (pending != null || importing) { message(I18n.now("v.aMediaImportIs")); return }
        pending = if (insertAt != null) "insert" else if (multiple && field.isEmpty()) "gallery" else field
        pendingVideo = video
        pendingMultiple = multiple
        pendingSlug = slug
        pendingKind = if (multiple) "gallery" else ""
        pendingInsertAt = insertAt
        pendingPageSnapshot = snapshot
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (post) "*/*" else if (video) "video/*" else "image/*"
            if (post) putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*"))
            if (multiple) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        try {
            @Suppress("DEPRECATION")
            activity.startActivityForResult(intent, if (video) 222 else 221)
        } catch (e: Exception) {
            pending = null
            message(I18n.now("v.picker", "why" to e.message.orEmpty()))
        }
    }

    /** Called with the imported photos of a new post, ready for a caption. */
    var onPost: (List<String>) -> Unit = {}
    private var pendingPost = false

    fun requestPost() {
        pickMedia("", false, true, post = true)
        pendingPost = pending != null
    }

    /** Photos and at most one video for a post, from the picker or from another app's Share. */
    /** The app's own words for what went wrong; Android's ("… has no access to content://…") say nothing to the owner. */
    private fun told(e: Exception): String = when (e) {
        is IllegalStateException, is IllegalArgumentException -> e.message
        else -> null
    } ?: I18n.now("v.importFailed")
    fun importPost(uris: List<Uri>) {
        if (importing) { message(I18n.now("v.aMediaImportIs")); return }
        val clips = uris.filter { activity.contentResolver.getType(it)?.startsWith("video/") == true }
        if (clips.size > 1) { message(I18n.now("v.chooseOnlyOneVideo")); return }
        importing = true
        feedback(if (clips.isNotEmpty()) I18n.now("v.importingVideo") else I18n.now("v.preparingPhotos", "n" to uris.size))
        worker.execute {
            val media = File(root, "site/media")
            val paths = mutableListOf<String>()
            var issue: String? = null
            try {
                media.mkdirs()
                for (uri in uris.take(12)) {
                    val video = uri in clips
                    val file = File(media, UUID.randomUUID().toString().replace("-", "") + if (video) ".mp4" else ".jpg")
                    try {
                        if (video) copyMp4(uri, file, 25_000_000L) else saveJpeg(uri, file)
                        paths.add("media/" + file.name)
                    } catch (e: Exception) {
                        file.delete()
                        issue = told(e)
                        break
                    }
                }
            } catch (e: Exception) { issue = told(e) }
            activity.runOnUiThread {
                importing = false
                if (issue != null || paths.isEmpty()) {
                    paths.forEach { File(root, "site/" + it).delete() }
                    message(issue ?: I18n.now("v.noPhotosOrVideo"))
                } else onPost(paths)
            }
        }
    }

    fun onActivityResult(code: Int, resultCode: Int, data: Intent?) {
        if (code != 221 && code != 222) return
        val field = pending ?: return
        pending = null
        val post = pendingPost
        pendingPost = false
        if (resultCode != Activity.RESULT_OK) return
        val uris = mutableListOf<Uri>()
        val clip = data?.clipData
        if (clip != null) {
            for (i in 0 until minOf(clip.itemCount, 12)) clip.getItemAt(i)?.uri?.let { uris.add(it) }
        }
        if (uris.isEmpty()) data?.data?.let { uris.add(it) }
        if (uris.isEmpty()) return
        if (post) { importPost(uris); return }
        val video = pendingVideo
        val gallery = pendingMultiple || pendingKind == "gallery"
        val slug = pendingSlug
        val insertion = pendingInsertAt
        val snapshot = pendingPageSnapshot
        importing = true
        feedback(if (video) I18n.now("v.importingVideo") else if (gallery) I18n.now("v.preparingPhotos", "n" to uris.size) else I18n.now("v.preparingPhoto"))
        worker.execute {
            val media = File(root, "site/media")
            val paths = mutableListOf<String>()
            var issue: String? = null
            try {
                media.mkdirs()
                for (uri in uris) {
                    val file = File(media, UUID.randomUUID().toString().replace("-", "") + if (video) ".mp4" else ".jpg")
                    try {
                        if (video) copyMp4(uri, file) else saveJpeg(uri, file)
                        paths.add("media/" + file.name)
                    } catch (e: Exception) {
                        file.delete()
                        issue = told(e)
                        break
                    }
                }
            } catch (e: Exception) { issue = told(e) }
            activity.runOnUiThread {
                if (issue != null || paths.isEmpty()) {
                    importing = false
                    paths.forEach { File(root, "site/" + it).delete() }
                    message(issue ?: I18n.now("v.noMediaCouldBe"))
                    return@runOnUiThread
                }
                val payload: JSONObject
                val action: String
                if (insertion != null) {
                    val pages = plan()?.optJSONArray("pages")
                    val page = (0 until (pages?.length() ?: 0)).mapNotNull { pages?.optJSONObject(it) }.firstOrNull { it.optString("slug") == slug }
                    if (page == null || page.toString() != snapshot) {
                        importing = false
                        paths.forEach { File(root, "site/" + it).delete() }
                        message(I18n.now("v.theTargetPageChanged"))
                        return@runOnUiThread
                    }
                    val title = if (gallery) "Gallery" else if (video) "Video" else "Photo"
                    action = "structure"
                    payload = JSONObject().put("action", "add-section").put("slug", slug)
                        .put("insert_at", insertion).put("title", title).put("kind", if (gallery) "gallery" else "text")
                    if (video) payload.put("video", paths.first())
                    else payload.put("images", org.json.JSONArray(paths))
                } else {
                    action = "inline"
                    payload = JSONObject().put("field", field).put("value", if (field.endsWith(":images")) paths.joinToString("\n") else paths.first())
                }
                callRust(action, payload.toString()) { response ->
                    importing = false
                    if (response.optBoolean("ok")) {
                        refresh()
                        feedback(if (video) I18n.now("v.addedVideo") else if (paths.size == 1) I18n.now("v.addedPhoto") else I18n.now("v.addedPhotos", "n" to paths.size))
                    } else message(response.optString("error", I18n.now("v.couldNotInsertMedia")))
                }
            }
        }
    }

    // The relay carries a video in slices (DirectoryLink.readSite), so a post video may be 25 MB.
    private fun copyMp4(uri: Uri, destination: File, limit: Long = 80_000_000L) {
        var length = 0L
        val input = activity.contentResolver.openInputStream(uri) ?: error(I18n.now("v.unableToOpenSelected"))
        input.use { source ->
            destination.outputStream().use { output ->
                val buffer = ByteArray(65536)
                while (true) {
                    val n = source.read(buffer)
                    if (n < 0) break
                    length += n
                    if (length > limit) error(if (limit < 80_000_000L) I18n.now("v.videoOver", "mb" to limit / 1_000_000) else I18n.now("v.videoExceedsMbChoose"))
                    output.write(buffer, 0, n)
                }
            }
        }
        val prefix = ByteArray(12)
        val count = FileInputStream(destination).use { it.read(prefix) }
        if (count < 12 || String(prefix, 4, 4, Charsets.US_ASCII) != "ftyp") {
            error(I18n.now("v.thisFileIsNot"))
        }
    }

    private fun saveJpeg(uri: Uri, destination: File) {
        val image: Bitmap = if (Build.VERSION.SDK_INT >= 28) {
            val source = ImageDecoder.createSource(activity.contentResolver, uri)
            ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val longEdge = maxOf(info.size.width, info.size.height)
                if (longEdge > 2000) {
                    val scale = 2000f / longEdge
                    decoder.setTargetSize(
                        maxOf(1, (info.size.width * scale).toInt()),
                        maxOf(1, (info.size.height * scale).toInt())
                    )
                }
            }
        } else {
            val measure = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            activity.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, measure) }
            var sample = 1
            while (maxOf(measure.outWidth, measure.outHeight) / sample > 2000) sample *= 2
            val decode = BitmapFactory.Options().apply { inSampleSize = sample }
            activity.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, decode) }
                ?: error(I18n.now("v.unableToDecodeThis"))
        }
        try {
            destination.outputStream().use { stream ->
                if (!image.compress(Bitmap.CompressFormat.JPEG, 85, stream)) error(I18n.now("v.cannotEncodeJpeg"))
            }
        } finally { image.recycle() }
        if (destination.length() > 12_000_000L) error(I18n.now("v.thePhotoIsToo"))
    }

    fun close() { worker.shutdownNow() }
}
