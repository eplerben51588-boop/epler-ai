package ai.epler.mobile

import android.app.Activity
import android.app.NotificationManager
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
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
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
    private val nativeMicPermissionRequest = 4110
    private val nativeVideoCaptureRequest = 4111
    private var pendingOnDeviceLanguage: String? = null
    private var onDeviceRecognizer: SpeechRecognizer? = null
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

    private fun isTrustedOrigin(uri: Uri): Boolean {
        // The JavaScript bridge is privileged. Never trust an HTTP origin,
        // credential-bearing URL, or an origin different from the configured HTTPS host.
        return trustedOrigin.scheme == "https" &&
            !trustedOrigin.host.isNullOrBlank() &&
            trustedOrigin.userInfo == null &&
            uri.scheme == "https" &&
            uri.userInfo == null &&
            !uri.host.isNullOrBlank() &&
            uri.host == trustedOrigin.host &&
            uri.port == trustedOrigin.port
    }

    private fun isTrustedPage(): Boolean {
        val uri = Uri.parse(webView.url ?: return false)
        return isTrustedOrigin(uri)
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
    private fun publishNativeTranscriptionState(state: String, detail: String = "") {
        if (!::webView.isInitialized) return
        runOnUiThread {
            if (isTrustedPage()) {
                webView.evaluateJavascript(
                    "window.eplerNativeTranscriptionState && window.eplerNativeTranscriptionState(" +
                        JSONObject.quote(state) + "," + JSONObject.quote(detail) + ")",
                    null
                )
            }
        }
    }

    private fun publishNativeTranscriptionPartial(text: String) {
        if (!::webView.isInitialized) return
        runOnUiThread {
            if (isTrustedPage()) {
                webView.evaluateJavascript(
                    "window.eplerNativeTranscriptionPartial && window.eplerNativeTranscriptionPartial(" +
                        JSONObject.quote(text) + ")",
                    null
                )
            }
        }
    }

    private fun publishNativeTranscriptionResult(text: String) {
        if (!::webView.isInitialized || text.isBlank()) return
        runOnUiThread {
            if (isTrustedPage()) {
                webView.evaluateJavascript(
                    "window.eplerNativeTranscriptionResult && window.eplerNativeTranscriptionResult(" +
                        JSONObject.quote(text) + ")",
                    null
                )
            }
        }
    }

    private fun startOnDeviceRecognition(languageTag: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            publishNativeTranscriptionState("unavailable", "This Android device does not provide an on-device speech recognition service.")
            return
        }
        try {
            onDeviceRecognizer?.destroy()
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            onDeviceRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    publishNativeTranscriptionState("listening", "On-device recognizer is listening. Audio is processed by Android's local recognition service.")
                }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {
                    publishNativeTranscriptionState("processing", "Finishing local transcription…")
                }
                override fun onError(error: Int) {
                    onDeviceRecognizer?.destroy()
                    onDeviceRecognizer = null
                    publishNativeTranscriptionState("error", when (error) {
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required."
                        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "This on-device recognizer does not support the selected language."
                        SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "The selected offline language pack is not installed or available."
                        SpeechRecognizer.ERROR_NO_MATCH -> "No clear speech was recognized. Try again."
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech was detected. Try again."
                        else -> "On-device recognition failed (code " + error + "). No network recognizer fallback was used."
                    })
                }
                override fun onResults(results: Bundle?) {
                    val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (transcript.isNotBlank()) publishNativeTranscriptionResult(transcript)
                    onDeviceRecognizer?.destroy()
                    onDeviceRecognizer = null
                    publishNativeTranscriptionState("complete", if (transcript.isBlank()) "No speech was recognized." else "Offline transcription finished. Review the text and estimated caption timing.")
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val transcript = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (transcript.isNotBlank()) publishNativeTranscriptionPartial(transcript)
                }
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to EPLER AI offline")
            }
            recognizer.startListening(intent)
        } catch (error: Exception) {
            onDeviceRecognizer?.destroy()
            onDeviceRecognizer = null
            publishNativeTranscriptionState("error", "Could not start the on-device recognizer: " + (error.message ?: "unknown error"))
        }
    }

    private fun stopOnDeviceRecognition() {
        val recognizer = onDeviceRecognizer
        onDeviceRecognizer = null
        try { recognizer?.cancel() } catch (_: Exception) { }
        try { recognizer?.destroy() } catch (_: Exception) { }
        publishNativeTranscriptionState("stopped", "On-device transcription stopped.")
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

    private fun cancelActiveMarketAlerts() {
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        manager.activeNotifications
            .filter { it.notification.channelId == "epler-market-opportunities" }
            .forEach { manager.cancel(it.tag, it.id) }
    }

    private fun flushPendingServerPushUnregister() {
        val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
        val token = preferences.getString("pending_server_unregister_token", null) ?: return
        if (token.isBlank() || !::webView.isInitialized || !isTrustedPage()) return
        val quotedToken = JSONObject.quote(token)
        val script = "(function(){fetch('/api/market-alerts/push-token',{method:'DELETE',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({token:" +
            quotedToken + "})}).then(function(response){if(response.ok&&window.EplerNative&&window.EplerNative.confirmPushTokenUnregistered){window.EplerNative.confirmPushTokenUnregistered(" +
            quotedToken + ");}}).catch(function(){});})()"
        webView.evaluateJavascript(script, null)
    }

    private fun disableLocalMarketAlerts(unregisterServer: Boolean = false) {
        val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
        val token = preferences.getString("fcm_token", null)
        preferences.edit().apply {
            if (unregisterServer && !token.isNullOrBlank()) {
                putString("pending_server_unregister_token", token)
            }
            putBoolean("push_enabled", false)
            remove("push_enable_pending")
            remove("fcm_token")
            apply()
        }
        cancelActiveMarketAlerts()
        if (EplerFirebase.app(this) != null) {
            FirebaseMessaging.getInstance().deleteToken()
        }
        flushPendingServerPushUnregister()
    }

    private fun fetchPushToken() {
        val app = EplerFirebase.app(this)
        if (app == null) {
            publishPushResult(null, "Firebase is not configured for this Android build yet.")
            return
        }
        val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
        if (!preferences.getBoolean("push_enabled", false)) {
            publishPushResult(null, "Market alerts are not enabled on this device.")
            return
        }
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token ->
                // Sign-out or opt-out may have happened while the token request was in flight.
                if (preferences.getBoolean("push_enabled", false)) {
                    preferences.edit().putString("fcm_token", token).apply()
                    publishPushResult(token)
                }
            }
            .addOnFailureListener { publishPushResult(null, "Could not register this device with Firebase.") }
    }

    private fun requestPushRegistration() {
        val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            // Keep registration disabled until Android has explicitly granted the
            // notification permission. A token refresh during the prompt must not
            // silently register a device the user has not approved.
            preferences.edit().putBoolean("push_enable_pending", true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), pushPermissionRequest)
        } else {
            preferences.edit().putBoolean("push_enabled", true)
                .remove("push_enable_pending").apply()
            fetchPushToken()
        }
    }

    private fun openExternalUri(uri: Uri): Boolean {
        // Keep external intents deliberately narrow. Reject oversized or control-
        // character URLs, credential-bearing HTTPS links, and malformed contact links.
        val raw = uri.toString()
        if (raw.length > 2048 || raw.any { it.code < 0x20 || it.code == 0x7f }) return false
        val safe = when (uri.scheme?.lowercase()) {
            "https" -> !uri.host.isNullOrBlank() && uri.userInfo == null &&
                uri.port in -1..65535 && uri.encodedPath?.startsWith("//") != true
            "mailto", "tel" -> uri.encodedAuthority == null &&
                !uri.schemeSpecificPart.isNullOrBlank() &&
                uri.schemeSpecificPart.length <= 512
            else -> false
        }
        if (!safe) return false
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
            // Disable first so a racing token callback or onNewToken event cannot
            // silently re-register this device after sign-out or opt-out.
            disableLocalMarketAlerts()
            return true
        }

        @JavascriptInterface
        fun confirmPushTokenUnregistered(token: String): Boolean {
            if (!isTrustedPage() || token.isBlank()) return false
            val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
            if (preferences.getString("pending_server_unregister_token", null) != token) return false
            preferences.edit().remove("pending_server_unregister_token").apply()
            return true
        }

        @JavascriptInterface
        fun requestMarketAlertPush(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread { requestPushRegistration() }
            return true
        }

        @JavascriptInterface
        fun isOnDeviceSpeechRecognitionAvailable(): Boolean {
            return isTrustedPage() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(this@MainActivity)
        }

        @JavascriptInterface
        fun startOnDeviceTranscription(languageTag: String): Boolean {
            if (!isTrustedPage() || languageTag.isBlank() || languageTag.length > 35) return false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(this@MainActivity)) {
                publishNativeTranscriptionState("unavailable", "Android on-device speech recognition is unavailable. No network fallback is enabled.")
                return false
            }
            runOnUiThread {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingOnDeviceLanguage = languageTag
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), nativeMicPermissionRequest)
                } else {
                    startOnDeviceRecognition(languageTag)
                }
            }
            return true
        }

        @JavascriptInterface
        fun stopOnDeviceTranscription(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread {
                pendingOnDeviceLanguage = null
                stopOnDeviceRecognition()
            }
            return true
        }

        @JavascriptInterface
        fun startNativeVideoCapture(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread {
                try {
                    startActivityForResult(Intent(this@MainActivity, NativeVideoCaptureActivity::class.java), nativeVideoCaptureRequest)
                } catch (_: Exception) {
                    if (::webView.isInitialized && isTrustedPage()) {
                        webView.evaluateJavascript("window.eplerNativeVideoCaptureResult && window.eplerNativeVideoCaptureResult('',false,false)", null)
                    }
                }
            }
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
        if (!isTrustedOrigin(trustedOrigin)) {
            finish()
            return
        }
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
                    if (isTrustedOrigin(uri)) return false
                    // Do not let third-party frames load into the privileged WebView.
                    // Only top-level external navigation may leave through Android.
                    if (request.isForMainFrame) openExternalUri(uri)
                    return true
                }

                override fun onPageFinished(view: WebView, url: String) {
                    super.onPageFinished(view, url)
                    if (isTrustedPage()) {
                        flushPendingServerPushUnregister()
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
                    // Native document selection is exposed only to the trusted EPLER page.
                    if (!isTrustedPage() || view !== webView) {
                        filePathCallback.onReceiveValue(null)
                        return true
                    }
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
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
            if (preferences.getBoolean("push_enabled", false)) {
                disableLocalMarketAlerts(unregisterServer = true)
                publishPushResult(null, "Android notification permission was revoked. Market alerts are disabled.")
            }
        }
        flushPendingServerPushUnregister()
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
            val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED &&
                preferences.getBoolean("push_enable_pending", false)) {
                preferences.edit().putBoolean("push_enabled", true)
                    .remove("push_enable_pending").apply()
                fetchPushToken()
            } else {
                disableLocalMarketAlerts()
                publishPushResult(null, "Android notification permission was not granted.")
            }
        } else if (requestCode == nativeMicPermissionRequest) {
            val languageTag = pendingOnDeviceLanguage
            pendingOnDeviceLanguage = null
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED && languageTag != null) {
                startOnDeviceRecognition(languageTag)
            } else {
                publishNativeTranscriptionState("error", "Microphone permission was denied. Offline transcription did not start.")
            }
        }
    }

    @Deprecated("Deprecated in Android API")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == nativeVideoCaptureRequest) {
            if (::webView.isInitialized && isTrustedPage()) {
                val uri = if (resultCode == RESULT_OK) data?.getStringExtra("video_uri").orEmpty() else ""
                val supported = resultCode == RESULT_OK && data?.getBooleanExtra("stabilization_supported", false) == true
                val requested = resultCode == RESULT_OK && data?.getBooleanExtra("stabilization_requested", false) == true
                webView.evaluateJavascript(
                    "window.eplerNativeVideoCaptureResult && window.eplerNativeVideoCaptureResult(" +
                        JSONObject.quote(uri) + "," + supported + "," + requested + ")",
                    null
                )
            }
        } else if (requestCode == voiceRequest) {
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
            val selected = if (resultCode == RESULT_OK && data != null && isTrustedPage()) {
                val clip = data.clipData
                when {
                    clip != null -> Array(clip.itemCount.coerceAtMost(10)) { i -> clip.getItemAt(i).uri }
                    data.data != null -> arrayOf(data.data!!)
                    else -> emptyArray()
                }
            } else emptyArray()
            // Only system content URIs are handed to the WebView; cap multi-select.
            val results = selected.filter { it.scheme == "content" }.take(10)
                .toTypedArray().takeIf { it.isNotEmpty() }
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
        stopOnDeviceRecognition()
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
        getSharedPreferences("epler-push", MODE_PRIVATE).edit()
            .putBoolean("push_enabled", false)
            .remove("push_enable_pending")
            .remove("fcm_token")
            .apply()
        cancelActiveMarketAlerts()
        if (EplerFirebase.app(this) != null) {
            FirebaseMessaging.getInstance().deleteToken()
        }
    }

    private fun fetchPushToken() {
        val app = EplerFirebase.app(this)
        if (app == null) {
            publishPushResult(null, "Firebase is not configured for this Android build yet.")
            return
        }
        val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
        if (!preferences.getBoolean("push_enabled", false)) {
            publishPushResult(null, "Market alerts are not enabled on this device.")
            return
        }
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token ->
                // Sign-out or opt-out may have happened while the token request was in flight.
                if (preferences.getBoolean("push_enabled", false)) {
                    preferences.edit().putString("fcm_token", token).apply()
                    publishPushResult(token)
                }
            }
            .addOnFailureListener { publishPushResult(null, "Could not register this device with Firebase.") }
    }

    private fun requestPushRegistration() {
        val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            // Keep registration disabled until Android has explicitly granted the
            // notification permission. A token refresh during the prompt must not
            // silently register a device the user has not approved.
            preferences.edit().putBoolean("push_enable_pending", true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), pushPermissionRequest)
        } else {
            preferences.edit().putBoolean("push_enabled", true)
                .remove("push_enable_pending").apply()
            fetchPushToken()
        }
    }

    private fun openExternalUri(uri: Uri): Boolean {
        // Keep external intents deliberately narrow. Reject oversized or control-
        // character URLs, credential-bearing HTTPS links, and malformed contact links.
        val raw = uri.toString()
        if (raw.length > 2048 || raw.any { it.code < 0x20 || it.code == 0x7f }) return false
        val safe = when (uri.scheme?.lowercase()) {
            "https" -> !uri.host.isNullOrBlank() && uri.userInfo == null &&
                uri.port in -1..65535 && uri.encodedPath?.startsWith("//") != true
            "mailto", "tel" -> uri.encodedAuthority == null &&
                !uri.schemeSpecificPart.isNullOrBlank() &&
                uri.schemeSpecificPart.length <= 512
            else -> false
        }
        if (!safe) return false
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
            // Disable first so a racing token callback or onNewToken event cannot
            // silently re-register this device after sign-out or opt-out.
            disableLocalMarketAlerts()
            return true
        }

        @JavascriptInterface
        fun requestMarketAlertPush(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread { requestPushRegistration() }
            return true
        }

        @JavascriptInterface
        fun isOnDeviceSpeechRecognitionAvailable(): Boolean {
            return isTrustedPage() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(this@MainActivity)
        }

        @JavascriptInterface
        fun startOnDeviceTranscription(languageTag: String): Boolean {
            if (!isTrustedPage() || languageTag.isBlank() || languageTag.length > 35) return false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(this@MainActivity)) {
                publishNativeTranscriptionState("unavailable", "Android on-device speech recognition is unavailable. No network fallback is enabled.")
                return false
            }
            runOnUiThread {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingOnDeviceLanguage = languageTag
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), nativeMicPermissionRequest)
                } else {
                    startOnDeviceRecognition(languageTag)
                }
            }
            return true
        }

        @JavascriptInterface
        fun stopOnDeviceTranscription(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread {
                pendingOnDeviceLanguage = null
                stopOnDeviceRecognition()
            }
            return true
        }

        @JavascriptInterface
        fun startNativeVideoCapture(): Boolean {
            if (!isTrustedPage()) return false
            runOnUiThread {
                try {
                    startActivityForResult(Intent(this@MainActivity, NativeVideoCaptureActivity::class.java), nativeVideoCaptureRequest)
                } catch (_: Exception) {
                    if (::webView.isInitialized && isTrustedPage()) {
                        webView.evaluateJavascript("window.eplerNativeVideoCaptureResult && window.eplerNativeVideoCaptureResult('',false,false)", null)
                    }
                }
            }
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
        if (!isTrustedOrigin(trustedOrigin)) {
            finish()
            return
        }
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
                    if (isTrustedOrigin(uri)) return false
                    // Do not let third-party frames load into the privileged WebView.
                    // Only top-level external navigation may leave through Android.
                    if (request.isForMainFrame) openExternalUri(uri)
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
                    // Native document selection is exposed only to the trusted EPLER page.
                    if (!isTrustedPage() || view !== webView) {
                        filePathCallback.onReceiveValue(null)
                        return true
                    }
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
            val preferences = getSharedPreferences("epler-push", MODE_PRIVATE)
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED &&
                preferences.getBoolean("push_enable_pending", false)) {
                preferences.edit().putBoolean("push_enabled", true)
                    .remove("push_enable_pending").apply()
                fetchPushToken()
            } else {
                disableLocalMarketAlerts()
                publishPushResult(null, "Android notification permission was not granted.")
            }
        } else if (requestCode == nativeMicPermissionRequest) {
            val languageTag = pendingOnDeviceLanguage
            pendingOnDeviceLanguage = null
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED && languageTag != null) {
                startOnDeviceRecognition(languageTag)
            } else {
                publishNativeTranscriptionState("error", "Microphone permission was denied. Offline transcription did not start.")
            }
        }
    }

    @Deprecated("Deprecated in Android API")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == nativeVideoCaptureRequest) {
            if (::webView.isInitialized && isTrustedPage()) {
                val uri = if (resultCode == RESULT_OK) data?.getStringExtra("video_uri").orEmpty() else ""
                val supported = resultCode == RESULT_OK && data?.getBooleanExtra("stabilization_supported", false) == true
                val requested = resultCode == RESULT_OK && data?.getBooleanExtra("stabilization_requested", false) == true
                webView.evaluateJavascript(
                    "window.eplerNativeVideoCaptureResult && window.eplerNativeVideoCaptureResult(" +
                        JSONObject.quote(uri) + "," + supported + "," + requested + ")",
                    null
                )
            }
        } else if (requestCode == voiceRequest) {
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
            val selected = if (resultCode == RESULT_OK && data != null && isTrustedPage()) {
                val clip = data.clipData
                when {
                    clip != null -> Array(clip.itemCount.coerceAtMost(10)) { i -> clip.getItemAt(i).uri }
                    data.data != null -> arrayOf(data.data!!)
                    else -> emptyArray()
                }
            } else emptyArray()
            // Only system content URIs are handed to the WebView; cap multi-select.
            val results = selected.filter { it.scheme == "content" }.take(10)
                .toTypedArray().takeIf { it.isNotEmpty() }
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
        stopOnDeviceRecognition()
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