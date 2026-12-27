import { getWebmTrackTypes } from "./media-webm-core.js";

const button = document.getElementById("run-media-self-test");
const status = document.getElementById("media-self-test-status");
const details = document.getElementById("media-self-test-details");
const report = (message, extra = "") => { status.textContent = message; details.textContent = extra; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const eventOrError = (target, successEvent, failureEvent, timeoutMs = 8000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => finish(new Error("Timed out waiting for " + successEvent + ".")), timeoutMs);
  const finish = error => {
    clearTimeout(timer); target.removeEventListener(successEvent, onSuccess); target.removeEventListener(failureEvent, onFailure);
    error ? reject(error) : resolve();
  };
  const onSuccess = () => finish();
  const onFailure = () => finish(new Error("Media element failed while waiting for " + successEvent + "."));
  target.addEventListener(successEvent, onSuccess, { once: true });
  target.addEventListener(failureEvent, onFailure, { once: true });
});

button?.addEventListener("click", async () => {
  button.disabled = true;
  report("Checking canvas capture, Web Audio, MediaRecorder, and WebM playback…");
  let canvasStream = null, stream = null, recorder = null, audioContext = null, oscillator = null, objectUrl = null;
  const playback = document.createElement("video");
  playback.muted = true; playback.playsInline = true; playback.style.position = "fixed";
  playback.style.width = "1px"; playback.style.height = "1px"; playback.style.opacity = "0";
  document.body.append(playback);
  const startedAt = performance.now();
  try {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      throw new Error("This browser does not support canvas capture and MediaRecorder.");
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("Web Audio is unavailable; an audio-track test cannot run.");
    const mime = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus"]
      .find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) throw new Error("This browser cannot record WebM with Opus audio. No silent fallback was used.");

    const canvas = document.createElement("canvas");
    canvas.width = 480; canvas.height = 270;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D context is unavailable.");
    canvasStream = canvas.captureStream(24);
    audioContext = new AudioContextClass();
    await audioContext.resume();
    const destination = audioContext.createMediaStreamDestination();
    oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine"; oscillator.frequency.value = 440; gain.gain.value = 0.08;
    oscillator.connect(gain); gain.connect(destination);
    destination.stream.getAudioTracks().forEach(track => canvasStream.addTrack(track));
    stream = canvasStream;
    if (stream.getVideoTracks().length !== 1 || stream.getAudioTracks().length !== 1) {
      throw new Error("The synthetic recording stream did not contain exactly one video and one audio track.");
    }

    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 900000, audioBitsPerSecond: 64000 });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    const stopped = new Promise((resolve, reject) => {
      recorder.addEventListener("stop", resolve, { once: true });
      recorder.addEventListener("error", () => reject(new Error("MediaRecorder raised an encoding error.")), { once: true });
    });
    recorder.start(250);
    oscillator.start();
    const durationMs = 2600, frameStart = performance.now();
    await new Promise(resolve => {
      const draw = now => {
        const progress = Math.min(1, (now - frameStart) / durationMs);
        ctx.fillStyle = "#101827"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#55c5ff"; ctx.fillRect(24 + progress * 330, 90, 90, 90);
        ctx.fillStyle = "#fff"; ctx.font = "20px sans-serif"; ctx.fillText("EPLER AI media self-test", 24, 42);
        ctx.fillText((progress * 100).toFixed(0) + "%", 24, 225);
        if (progress < 1) requestAnimationFrame(draw); else resolve();
      };
      requestAnimationFrame(draw);
    });
    recorder.stop();
    await stopped;
    oscillator.stop(); oscillator = null;
    const blob = new Blob(chunks, { type: recorder.mimeType || mime });
    if (blob.size < 2048) throw new Error("The recorded WebM output is unexpectedly small.");
    const trackTypes = getWebmTrackTypes(await blob.arrayBuffer());
    if (!trackTypes.includes(1) || !trackTypes.includes(2)) {
      throw new Error("The encoded WebM is missing a required track. Found track types: " + trackTypes.join(", "));
    }

    objectUrl = URL.createObjectURL(blob);
    playback.src = objectUrl;
    playback.load();
    await eventOrError(playback, "loadeddata", "error", 10000);
    if (!playback.videoWidth || !playback.videoHeight) throw new Error("The recorded video decoded without valid frame dimensions.");
    await playback.play();
    await wait(250);
    playback.pause();
    const duration = Number.isFinite(playback.duration) ? playback.duration.toFixed(2) + "s" : "duration metadata unavailable";
    const elapsed = Math.round(performance.now() - startedAt);
    const heap = performance.memory?.usedJSHeapSize;
    const heapText = heap ? "Approx. JS heap: " + Math.round(heap / 1048576) + " MB. " : "";
    report("PASS — WebM encoded and played with both audio and video tracks.",
      "MIME: " + (recorder.mimeType || mime) + " · Tracks: video + Opus audio · Size: " + Math.round(blob.size / 1024) +
      " KB · Playback: " + playback.videoWidth + "×" + playback.videoHeight + ", " + duration +
      " · Test time: " + elapsed + " ms · " + heapText + "No upload or network media provider was used.");
  } catch (error) {
    report("FAIL — " + (error instanceof Error ? error.message : "Media self-test failed."),
      "This result applies to this browser/device only. Try updating Android System WebView/Chrome and ensure audio playback permission is available.");
  } finally {
    try { if (recorder && recorder.state !== "inactive") recorder.stop(); } catch {}
    try { oscillator?.stop(); } catch {}
    if (stream) stream.getTracks().forEach(track => track.stop());
    if (canvasStream && canvasStream !== stream) canvasStream.getTracks().forEach(track => track.stop());
    try { if (audioContext && audioContext.state !== "closed") await audioContext.close(); } catch {}
    playback.pause(); playback.removeAttribute("src"); playback.load(); playback.remove();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    button.disabled = false;
  }
});
