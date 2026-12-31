package dev.pocketweb.voice

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * Call on the main thread, with RECORD_AUDIO permission already granted.
 * Deliberately refuses online-only speech recognition.
 */
class OnDeviceDictation(
    context: Context,
    private val onTranscribed: (String) -> Unit,
    private val onError: (String) -> Unit,
) : RecognitionListener {
    private val recognizer: SpeechRecognizer

    init {
        check(Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
              SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
            "Offline speech recognition is unavailable on this Android device"
        }
        recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        recognizer.setRecognitionListener(this)
    }

    fun start() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                     RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        recognizer.startListening(intent)
    }

    fun release() = recognizer.destroy()
    override fun onResults(results: Bundle?) {
        val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            ?.firstOrNull()
        if (transcript.isNullOrBlank()) onError("Nothing recognized")
        else onTranscribed(transcript)
    }
    override fun onError(error: Int) = onError("Speech recognition failed: $error")
    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onPartialResults(partialResults: Bundle?) {}
    override fun onEvent(eventType: Int, params: Bundle?) {}
}
