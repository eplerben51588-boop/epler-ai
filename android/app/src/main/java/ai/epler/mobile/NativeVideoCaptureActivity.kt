package ai.epler.mobile

import android.Manifest
import android.content.ContentValues
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.DynamicRange
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.MediaStoreOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Native CameraX capture path. Stabilization is enabled only when CameraX reports
 * support for this camera. The UI reports requested capability, not a guarantee
 * that every OEM pipeline produces identical results.
 */
class NativeVideoCaptureActivity : ComponentActivity() {
    companion object {
        private const val PERMISSIONS_REQUEST = 6201
    }

    private lateinit var previewView: PreviewView
    private lateinit var status: TextView
    private lateinit var recordButton: Button
    private var videoCapture: VideoCapture<Recorder>? = null
    private var activeRecording: Recording? = null
    private var stabilizationSupported = false
    private var lastOutputUri: Uri? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildUi()
        if (hasRequiredPermissions()) startCamera()
        else requestPermissions(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO), PERMISSIONS_REQUEST)
    }

    private fun buildUi() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(20, 28, 20, 24)
            setBackgroundColor(0xFF101820.toInt())
        }
        previewView = PreviewView(this).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
        status = TextView(this).apply {
            text = "Preparing native camera…"
            textSize = 15f
            setTextColor(0xFFFFFFFF.toInt())
            gravity = Gravity.CENTER
            setPadding(8, 16, 8, 16)
        }
        recordButton = Button(this).apply {
            text = "Start stabilized recording"
            isEnabled = false
            setOnClickListener { if (activeRecording == null) startRecording() else stopRecording() }
        }
        val closeButton = Button(this).apply {
            text = "Close"
            setOnClickListener { finish() }
        }
        root.addView(previewView)
        root.addView(status)
        root.addView(recordButton, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root.addView(closeButton, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        setContentView(root)
    }

    private fun hasRequiredPermissions(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    @Deprecated("Deprecated in Android API")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == PERMISSIONS_REQUEST && hasRequiredPermissions()) startCamera()
        else {
            status.text = "Camera and microphone permissions are required for native video capture."
            recordButton.isEnabled = false
        }
    }

    private fun startCamera() {
        status.text = "Checking camera stabilization support…"
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            try {
                val provider = providerFuture.get()
                val selector = CameraSelector.DEFAULT_BACK_CAMERA
                val cameraInfo = provider.getCameraInfo(selector)
                val capabilities = Recorder.getVideoCapabilities(cameraInfo)
                stabilizationSupported = capabilities.isStabilizationSupported
                val supportedQualities = capabilities.getSupportedQualities(DynamicRange.SDR)
                val selectedQuality = listOf(Quality.FHD, Quality.HD, Quality.SD)
                    .firstOrNull { supportedQualities.contains(it) }
                    ?: Quality.HIGHEST
                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(selectedQuality))
                    .build()
                val captureBuilder = VideoCapture.Builder(recorder)
                if (stabilizationSupported) captureBuilder.setVideoStabilizationEnabled(true)
                videoCapture = captureBuilder.build()
                val preview = Preview.Builder().build().also {
                    it.setSurfaceProvider(previewView.surfaceProvider)
                }
                provider.unbindAll()
                provider.bindToLifecycle(this, selector, preview, videoCapture)
                status.text = if (stabilizationSupported) {
                    "CameraX reports video stabilization supported. Stabilization requested for capture at ${selectedQuality}. Output saves to your gallery."
                } else {
                    "This camera does not report CameraX video stabilization support. Recording will use normal capture."
                }
                recordButton.text = if (stabilizationSupported) "Start stabilized recording" else "Start recording"
                recordButton.isEnabled = true
            } catch (error: Exception) {
                status.text = "Camera could not start: ${error.message ?: "unknown error"}"
                recordButton.isEnabled = false
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun startRecording() {
        val capture = videoCapture ?: return
        val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, "EPLER_Stabilized_${stamp}.mp4")
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            if (Build.VERSION.SDK_INT >= 29) put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/EPLER AI")
        }
        val output = MediaStoreOutputOptions.Builder(contentResolver, MediaStore.Video.Media.EXTERNAL_CONTENT_URI)
            .setContentValues(values)
            .build()
        try {
            activeRecording = capture.output.prepareRecording(this, output)
                .withAudioEnabled()
                .start(ContextCompat.getMainExecutor(this)) { event ->
                    when (event) {
                        is VideoRecordEvent.Start -> {
                            recordButton.text = "Stop recording"
                            status.text = if (stabilizationSupported) "Recording with CameraX stabilization requested…" else "Recording without electronic stabilization…"
                        }
                        is VideoRecordEvent.Finalize -> {
                            activeRecording = null
                            if (!event.hasError()) {
                                lastOutputUri = event.outputResults.outputUri
                                status.text = "Saved video to your gallery. Stabilization supported: ${stabilizationSupported}."
                                recordButton.text = "Record another video"
                                setResult(RESULT_OK, intentForResult())
                            } else {
                                status.text = "Recording failed (code ${event.error})."
                                recordButton.text = "Try recording again"
                            }
                        }
                    }
                }
        } catch (error: Exception) {
            activeRecording = null
            status.text = "Could not start recording: ${error.message ?: "unknown error"}"
        }
    }

    private fun stopRecording() {
        recordButton.isEnabled = false
        activeRecording?.stop()
        recordButton.isEnabled = true
        recordButton.text = "Finalizing…"
    }

    private fun intentForResult() = android.content.Intent().apply {
        putExtra("video_uri", lastOutputUri?.toString().orEmpty())
        putExtra("stabilization_supported", stabilizationSupported)
        putExtra("stabilization_requested", stabilizationSupported)
    }

    override fun onDestroy() {
        activeRecording?.stop()
        activeRecording = null
        super.onDestroy()
    }
}
