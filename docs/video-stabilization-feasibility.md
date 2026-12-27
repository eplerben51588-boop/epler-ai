# EPLER AI video stabilization feasibility

## Current browser editor boundary

The Media Studio browser editor processes a selected local video by drawing decoded frames to a canvas and recording the result with MediaRecorder. This path can crop, reframe, apply spatial color/sharpening filters, burn captions, and mix audio. A browser file input does not expose reliable per-frame camera gyro metadata or Camera2 capture-result metadata for an already-recorded file. The current browser pipeline therefore must not label a fixed crop or spatial filter as stabilization.

## Recommended free-first implementation

### 1. Stabilize during native Android capture

Use AndroidX CameraX VideoCapture and query Recorder.getVideoCapabilities(cameraInfo).isStabilizationSupported() for the active camera and recording configuration. Enable VideoCapture.Builder.setVideoStabilizationEnabled(true) only when supported. Report the actual capability for each camera/lens and selected profile; do not assume the device model's marketing specifications map to every camera stream.

Official reference: https://developer.android.com/media/camera/camerax/video-capture

### 2. Verify the mode actually took effect

For a Camera2-backed implementation, inspect CaptureResult.CONTROL_VIDEO_STABILIZATION_MODE and relevant capture metadata rather than treating a requested mode as proof. Android documents that initialization may take several frames and that not every resolution/frame-rate combination supports stabilization. The documented guaranteed envelope for a MediaRecorder/MediaCodec output is at or below 1920×1080 and 30 fps when the device reports support. Avoid blindly enabling OIS and EIS together because Android warns that the combination can interact poorly.

Official reference: https://developer.android.com/reference/android/hardware/camera2/CaptureResult#CONTROL_VIDEO_STABILIZATION_MODE

### 3. Post-capture stabilization (later phase)

For imported videos, a genuine post-capture stabilizer requires frame-to-frame motion estimation (feature tracking or optical flow), robust camera-path smoothing, border-aware crop/warp, and optional gyro-assisted motion estimation when trusted sensor metadata is available. It must preserve audio timing, handle variable frame rate, expose crop/smoothness controls, allow cancellation, and keep the original untouched. Severe blur, rolling shutter, parallax, and missing image regions cannot be fully reconstructed by simple 2D warping.

This is a separate native/GPU or carefully bounded offline processing project, not a safe claim for the current canvas editor.

## Current Media Studio behavior

- Selectable original, 9:16, 1:1, and 16:9 reframing.
- 720p, 1080p, or source-size target; output is capped at 1920 pixels.
- 24/30 fps and standard/high bitrate choices.
- Local browser processing; no provider upload.
- Stabilization remains explicitly unavailable in this editor until a real motion-estimation or native CameraX implementation is present and tested on physical devices.

## Acceptance checks for future stabilization

- Capability probe for each physical camera/lens and capture profile.
- Verify stabilization active from capture metadata, not only a UI toggle.
- Compare stabilized and unstabilized sample clips with measured crop and motion metrics.
- Test 1080p30 and lower profiles across thermal/battery conditions.
- Confirm audio/video sync, orientation, metadata, cancellation, and original-file preservation.
- Physical TECNO device testing is required before claiming device support.
