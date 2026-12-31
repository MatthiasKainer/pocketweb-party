package dev.pocketweb.voice

import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Android reference adapter, not a standalone APK.
 * Requires ML Kit GenAI Prompt API and a compatible Gemini Nano/AICore phone.
 * The native app supplies a microphone transcription; the Rust engine is
 * already running in a local service, with its edit secret kept outside the LLM.
 */
class GeminiNanoAdapter {
    companion object {
        const val EDIT_PROTOCOL = "pocketweb.edit.v1"
        private val INSTRUCTIONS = """
            You are the editor for a small personal website.
            Return ONE compact JSON object only, without markdown or commentary.
            Keys: schema (always "pocketweb.edit.v1"), optional site_title (string),
            optional theme ({background,foreground,accent,font}), optional pages
            (array of {slug,title?,paragraphs?,append_paragraphs?}).
            Color values must be "#RRGGBB". font must be serif, sans or mono.
            Slug: lowercase ascii letters, digits or hyphen, <=48 chars.
            Paragraphs are plain text only, not HTML or code.
            For existing pages, append_paragraphs may add text with slug only.
            For a color change, theme may contain just the changed property.
            Change only pages mentioned in the user's request. Do not delete.
            Prefer 1-3 short paragraphs per page. Maximum 20 pages.
            Example: {"schema":"pocketweb.edit.v1","site_title":"My Garden",
            "pages":[{"slug":"tomatoes","title":"My Tomatoes","paragraphs":["My first harvest."]}]}
        """.trimIndent()
    }

    suspend fun planFromTranscript(transcript: String): String {
        require(transcript.isNotBlank() && transcript.length <= 2500)
        val model = Generation.getClient()
        try {
            // A downloadable or unsupported model needs UI/download handling;
            // never silently fall back to a remote model.
            check(model.checkStatus() == FeatureStatus.AVAILABLE) {
                "Gemini Nano is unavailable or not downloaded on this phone"
            }
            val prompt = "$INSTRUCTIONS\n\nUser dictation:\n$transcript"
            val output = model.generateContent(prompt)
                .candidates.firstOrNull()?.text
                ?: error("Gemini Nano returned no output")
            val json = JSONObject(output) // reject markdown fences/non-JSON
            require(json.optString("schema") == EDIT_PROTOCOL)
            return json.toString()
        } finally {
            model.close()
        }
    }

    suspend fun applyToLocalPreview(json: String, localSecret: String): String =
        withContext(Dispatchers.IO) {
            require(localSecret.matches(Regex("[0-9a-fA-F]{64}")))
            val connection = URL("http://127.0.0.1:8788/_pocketweb/draft")
                .openConnection() as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.connectTimeout = 3000
                connection.readTimeout = 10000
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.setRequestProperty("x-pocketweb-token", localSecret)
                connection.outputStream.use { out ->
                    out.write(json.toByteArray(Charsets.UTF_8))
                }
                val response = connection.responseCode
                val message = (if (response in 200..299) connection.inputStream
                               else connection.errorStream)
                    ?.bufferedReader()?.use { it.readText() } ?: ""
                require(response == 200) { "Rust rejected edit: $response $message" }
                message
            } finally {
                connection.disconnect()
            }
        }
}
