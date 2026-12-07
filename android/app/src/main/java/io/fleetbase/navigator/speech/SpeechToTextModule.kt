package io.fleetbase.navigator.speech

import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * ShipCode voice typing (mockup 10V): Android's own speech recognizer, Thai by default. Text only, never sends
 * anything by itself. Events on "ShipCodeSpeech": start, partial {text}, final {text}, rms {value}, error {code}, end.
 */
class SpeechToTextModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), RecognitionListener {

    private var recognizer: SpeechRecognizer? = null

    override fun getName(): String = NAME

    private fun emit(type: String, fill: (WritableMap) -> Unit = {}) {
        val map = Arguments.createMap()
        map.putString("type", type)
        fill(map)
        if (reactContext.hasActiveReactInstance()) {
            reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(EVENT, map)
        }
    }

    @ReactMethod
    fun isAvailable(promise: Promise) {
        promise.resolve(SpeechRecognizer.isRecognitionAvailable(reactContext))
    }

    @ReactMethod
    fun start(locale: String) {
        UiThreadUtil.runOnUiThread {
            try {
                recognizer?.destroy()
                val created = SpeechRecognizer.createSpeechRecognizer(reactContext)
                created.setRecognitionListener(this)
                recognizer = created
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L)
                }
                created.startListening(intent)
            } catch (error: Exception) {
                emit("error") { it.putInt("code", -1); it.putString("message", error.message ?: "start failed") }
            }
        }
    }

    @ReactMethod
    fun stop() {
        UiThreadUtil.runOnUiThread { recognizer?.stopListening() }
    }

    @ReactMethod
    fun cancel() {
        UiThreadUtil.runOnUiThread {
            recognizer?.cancel()
            recognizer?.destroy()
            recognizer = null
        }
    }

    // required by NativeEventEmitter
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Double) {}

    override fun invalidate() {
        UiThreadUtil.runOnUiThread {
            recognizer?.destroy()
            recognizer = null
        }
        super.invalidate()
    }

    private fun firstResult(results: Bundle?): String =
        results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""

    override fun onReadyForSpeech(params: Bundle?) = emit("start")
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) = emit("rms") { it.putDouble("value", rmsdB.toDouble()) }
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() = emit("end")
    override fun onError(error: Int) = emit("error") { it.putInt("code", error) }
    override fun onPartialResults(partialResults: Bundle?) = emit("partial") { it.putString("text", firstResult(partialResults)) }
    override fun onResults(results: Bundle?) = emit("final") { it.putString("text", firstResult(results)) }
    override fun onEvent(eventType: Int, params: Bundle?) {}

    companion object {
        const val NAME = "ShipCodeSpeech"
        const val EVENT = "ShipCodeSpeech"
    }
}
