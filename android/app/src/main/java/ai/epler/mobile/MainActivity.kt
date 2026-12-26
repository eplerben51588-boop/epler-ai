package ai.epler.mobile

import android.app.Activity
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import org.json.JSONObject
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.content.Intent
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.net.Uri
import android.view.ViewGroup
import android.widget.FrameLayout
import com.google.firebase.messaging.FirebaseMessaging

class MainActivity : Activity() {
    companion object {
        const val ACTION_PUSH_TOKEN_UPDATED = "ai.epler.mobile.PUSH_TOKEN_UPDATED"
    }
    private lateinit var webView: WebView
    private var pendingFileChooser: android.webkit.ValueCallback<Array<Uri>>? = null
    private var textToSpeech: TextToSpeech? = null
    private val trustedOrigin = Uri.parse(BuildConfig.EPLER_AI_URL)
    private val pushPermissionRequest = 4109
    private val pushTokenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: android.content.Context?, intent: Intent?) {
            val token = intent?.getStringExtra("token") ?: return
            if (token.isNotBlank() && isTrustedPage()) publishPushResult(token)
        }
    }
    private val appPackages = mapOf(
        "gmail" to "com.google.android.gm",
        "facebook" to "com.facebook.katana",
        "instagram" to "com.instagram.android",
        "threads" to "com.instagram.barcelona",
        "tiktok" to "com.zhiliaoapp.musically",
        "whatsapp" to "com.whatsapp",
        "telegram" to "org.telegram.messenger"
    )

    private fun isTrustedPage(): Boolean {
        val uri = Uri.parse(webView.url ?: return false)
        return uri.scheme == trustedOrigin.scheme && uri.host == trustedOrigin.host && uri.port == trustedOrigin.port
    }

    @Volatile private var activeSpeechUtteranceId: String? = null

    private fun publishNativeSpeechState(state: String, utteranceId: String) {
        if (!::webView.isInitialized) return
        runOnUiThread {
            // Completion events are also sent after the native active ID is cleared;
            // the web client rejects stale IDs if a newer utterance has already started.
            if (isTrustedPage() && (state == "idle" || activeSpeechUtteranceId == utteranceId)) {
                webView.evaluateJavascript(
                    "window.eplerNativeSpeechState && window.eplerNativeSpeechState(" +
                        JSONObject.quote(state) + "," + JSONObject.quote(utteranceId) + ")",
                    null
                )
            }
        }
    }

    private fun publishNativeSpeechProgress(start: Int, end: Int, utteranceId: String) {
        if (!::webView.isInitialized || start < 0 || end < start) return
        runOnUiThread {
            if (isTrustedPage() && activeSpeechUtteranceId == utteranceId) {
                webView.evaluateJavascript(
                    "window.eplerNativeSpeechProgress && window.eplerNativeSpeechProgress($start,$end," +
                        JSONObject.quote(utteranceId) + ")",
                    null
                )
            }
        }
    }
    private fun publishPushResult(token: String?, error: String? = null) {
        if (!::webView.isInitialized) return
        val script = "window.eplerNativePushToken && window.eplerNativePushToken(" +
            JSONObject.quote(token ?: "") + "," + JSONObject.quote(error ?: "") + ")"
        runOnUiThread {
            // A token request can finish after navigation. Never expose the device token
            // to a page outside the configured EPLER AI origin.
            if (isTrustedPage()) webView.evaluateJavascript(script, null)
        }
    }

    private fun fetchPushToken() {
        val app = EplerFirebase.app(this)
        if (app == null) {
            publishPushResult(null, "Firebase is not configured for this Android build yet.")
            return
        }
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token ->
                getSharedPreferences("epler-push", MODE_PRIVATE).edit().putString("fcm_token", token).apply()
                publishPushResult(token)
            }
            .addOnFailureListener { publishPushResult(null, "Could not register this device with Firebase.") }
    }

    private fun requestPushRegistration() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), pushPermissionRequest)
        } else {
            fetchPushToken()
        }
    }

    private fun openExternalUri(uri: Uri): Boolean {
        if (uri.scheme !in setOf("https", "mailto", "tel")) return false
        return try {
            val intent = Intent(Intent.ACTION_VIEW, uri)
            if (intent.resolveActivity(packageManager) == null) false
            else {
                startActivity(intent)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    inner class EplerBridge {
        @JavascriptInterface
        fun openApp(appId: String): Boolean {
            if (!isTrustedPage()) return false
            val packageName = appPackages[appId.lowercase()] ?: return false
            val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return false
            return try {
                startActivity(launch)
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun shareText(text: String): Boolean {
            if (!isTrustedPage() || text.length > 10000) return false
            return try {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, text)
                }
                startActivity(Intent.createChooser(intent, "Share with"))
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun getStoredPushToken(): String? {
            if (!isTrustedPage()) return null
            return getSharedPreferences("epler-push", MODE_PRIVATE).getString("fcm_token", null)
        }

        @JavascriptInterface
        fun clearStoredPushToken(): Boolean {
            if (!isTrustedPage()) return false
            getSharedPreferences("epler-push", MODE_PRIVATE).edit().remove("fcm_token").apply()
            return true
        }

        @JavascriptInterface
        fun requestMarketAlertPush(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread { requestPushRegistration() }
            return true
        }

        @JavascriptInterface
        fun startVoiceInput(): Boolean {
            if (!isTrustedPage()) return false
            return try {
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to EPLER AI")
                }
                startActivityForResult(intent, voiceRequest)
                true
            } catch (_: Exception) { false }
        }

        @JavascriptInterface
        fun speak(text: String, utteranceId: String): Boolean {
            if (!isTrustedPage() || text.isBlank() || text.length > 4000 ||
                utteranceId.isBlank() || utteranceId.length > 64) return false
            return try {
                val engine = textToSpeech ?: return false
                activeSpeechUtteranceId = utteranceId
                val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
                if (result == TextToSpeech.ERROR && activeSpeechUtteranceId == utteranceId) {
                    activeSpeechUtteranceId = null
                }
                result != TextToSpeech.ERROR
            } catch (_: Exception) {
                if (activeSpeechUtteranceId == utteranceId) activeSpeechUtteranceId = null
                false
            }
        }

        @JavascriptInterface
        fun stopSpeech(): Boolean {
            if (!isTrustedPage()) return false
            // Invalidate first so delayed callbacks cannot reset a newer utterance.
            activeSpeechUtteranceId = null
            textToSpeech?.stop()
            return true
        }

        @JavascriptInterface
        fun enableFloatingAssistant(): Boolean {
            if (!isTrustedPage()) return false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this@MainActivity)) {
                return try {
                    getSharedPreferences("epler-assistant", MODE_PRIVATE).edit()
                        .putBoolean("pending_overlay_start", true).apply()
                    startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
                    false
                } catch (_: Exception) { false }
            }
            return try {
                startService(Intent(this@MainActivity, FloatingAssistantService::class.java))
                true
            } catch (_: Exception) { false }
        }

        @JavascriptInterface
        fun stopFloatingAssistant(): Boolean {
            if (!isTrustedPage()) return false
            return stopService(Intent(this@MainActivity, FloatingAssistantService::class.java))
        }
    }

    private val filePicker = 4107
    private val voiceRequest = 4108

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pushFilter = IntentFilter(ACTION_PUSH_TOKEN_UPDATED)
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(pushTokenReceiver, pushFilter, android.content.Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(pushTokenReceiver, pushFilter)
        }
        textToSpeech = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) {
                textToSpeech?.let { engine ->
                    engine.language = Locale.getDefault()
                    // Prefer a locally available voice explicitly labelled male when the
                    // installed engine exposes one. Otherwise use its normal device voice.
                    val preferredVoice = engine.voices
                        ?.filter { it.locale.language == Locale.getDefault().language }
                        ?.firstOrNull { it.name.contains("male", ignoreCase = true) }
                    if (preferredVoice != null) engine.voice = preferredVoice
                    engine.setPitch(0.92f)
                    engine.setSpeechRate(0.96f)
                    engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {
                            utteranceId?.let { publishNativeSpeechState("speaking", it) }
                        }
                        override fun onRangeStart(utteranceId: String?, start: Int, end: Int, frame: Int) {
                            utteranceId?.let { publishNativeSpeechProgress(start, end, it) }
                        }
                        override fun onDone(utteranceId: String?) {
                            utteranceId?.let {
                                if (activeSpeechUtteranceId == it) {
                                    activeSpeechUtteranceId = null
                                    publishNativeSpeechState("idle", it)
                                }
                            }
                        }
                        override fun onStop(utteranceId: String?, interrupted: Boolean) {
                            utteranceId?.let {
                                if (activeSpeechUtteranceId == it) {
                                    activeSpeechUtteranceId = null
                                    publishNativeSpeechState("idle", it)
                                }
                            }
                        }
                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) {
                            utteranceId?.let {
                                if (activeSpeechUtteranceId == it) {
                                    activeSpeechUtteranceId = null
                                    publishNativeSpeechState("idle", it)
                                }
                            }
                        }
                    })
                }
            }
        }
        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.safeBrowsingEnabled = true
            addJavascriptInterface(EplerBridge(), "EplerNative")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (uri.scheme == trustedOrigin.scheme && uri.host == trustedOrigin.host && uri.port == trustedOrigin.port) return false
                    openExternalUri(uri)
                    return true
                }

                override fun onPageFinished(view: WebView, url: String) {
                    super.onPageFinished(view, url)
                    if (isTrustedPage()) {
                        val token = getSharedPreferences("epler-push", MODE_PRIVATE).getString("fcm_token", null)
                        if (!token.isNullOrBlank()) publishPushResult(token)
                    }
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView,
                    filePathCallback: android.webkit.ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams
                ): Boolean {
                    pendingFileChooser?.onReceiveValue(null)
                    pendingFileChooser = filePathCallback
                    return try {
                        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                        }
                        startActivityForResult(intent, filePicker)
                        true
                    } catch (_: Exception) {
                        pendingFileChooser = null
                        false
                    }
                }
            }
        }
        setContentView(webView)
        if (savedInstanceState == null) webView.loadUrl(BuildConfig.EPLER_AI_URL)
        else webView.restoreState(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            Settings.canDrawOverlays(this)) {
            val preferences = getSharedPreferences("epler-assistant", MODE_PRIVATE)
            if (preferences.getBoolean("pending_overlay_start", false)) {
                // The owner explicitly requested the floating assistant before opening
                // Android Settings. Start it automatically after permission is granted.
                preferences.edit().remove("pending_overlay_start").apply()
                try {
                    startService(Intent(this, FloatingAssistantService::class.java))
                } catch (_: Exception) {
                    // Keep the app usable if Android restricts foreground service startup.
                }
            }
        }
    }

    @Deprecated("Deprecated in Android API")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == pushPermissionRequest) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) fetchPushToken()
            else publishPushResult(null, "Android notification permission was not granted.")
        }
    }

    @Deprecated("Deprecated in Android API")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == voiceRequest) {
            val transcript = if (resultCode == RESULT_OK && data != null) {
                data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            } else null
            if (::webView.isInitialized && isTrustedPage()) {
                if (!transcript.isNullOrBlank()) {
                    // Speech recognition can return after the WebView has navigated.
                    // Keep recognized private speech scoped to the trusted app origin.
                    webView.evaluateJavascript("window.eplerNativeVoiceResult && window.eplerNativeVoiceResult(" + JSONObject.quote(transcript) + ")", null)
                } else {
                    webView.evaluateJavascript("window.eplerNativeVoiceCancelled && window.eplerNativeVoiceCancelled()", null)
                }
            }
        } else if (requestCode == filePicker) {
            val results = if (resultCode == RESULT_OK && data != null) {
                val clip = data.clipData
                when {
                    clip != null -> Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
                    data.data != null -> arrayOf(data.data!!)
                    else -> null
                }
            } else null
            pendingFileChooser?.onReceiveValue(results)
            pendingFileChooser = null
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else super.onBackPressed()
    }

    override fun onDestroy() {
        try { unregisterReceiver(pushTokenReceiver) } catch (_: IllegalArgumentException) { }
        pendingFileChooser?.onReceiveValue(null)
        pendingFileChooser = null
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        textToSpeech = null
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.removeJavascriptInterface("EplerNative")
            webView.destroy()
        }
        super.onDestroy()
    }
}