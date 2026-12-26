/* EPLER AI free local video composer.
 * Renders the current storyboard and optional local reference images in this browser.
 * It does not call an AI video provider, upload source files, or publish content.
 */
(() => {
  "use strict";
  const start = document.getElementById("render-local-video");
  const status = document.getElementById("local-video-status");
  const preview = document.getElementById("local-video-preview");
  const download = document.getElementById("download-local-video");
  const assets = document.getElementById("assets");
  if (!start || !status || !preview || !download || !assets) return;

  let outputUrl = null;
  let WIDTH = 720;
  let HEIGHT = 1280;
  const FPS = 24;
  let SCENE_SECONDS = 3;
  const formatSelect = document.getElementById("local-video-format");
  const durationSelect = document.getElementById("local-video-scene-duration");

  function wrapText(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? line + " " + word : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = candidate;
    }
    if (line) lines.push(line);
    return lines;
  }

  async function loadImages() {
    const images = [];
    // Keep generated scene frames first so scene index maps to its own generated frame.
    const generated = Array.from(document.querySelectorAll("#generated-scene-images img"));
    for (const element of generated) {
      try {
        const response = await fetch(element.src);
        if (!response.ok) continue;
        images.push(await createImageBitmap(await response.blob()));
      } catch {
        // A generated scene that cannot be decoded is skipped.
      }
    }
    const files = Array.from(assets.files || []).filter(file => file.type.startsWith("image/"));
    for (const file of files) {
      try {
        images.push(await createImageBitmap(file));
      } catch {
        // An unsupported or malformed local image is skipped; it is never uploaded.
      }
    }
    return images;
  }

  function drawCover(ctx, image, zoom, progress) {
    const scale = Math.max(WIDTH / image.width, HEIGHT / image.height) * zoom;
    const w = image.width * scale;
    const h = image.height * scale;
    const drift = (progress - 0.5) * Math.min(WIDTH, HEIGHT) * 0.045;
    ctx.drawImage(image, (WIDTH - w) / 2 - drift, (HEIGHT - h) / 2 + drift * 0.45, w, h);
  }

  function drawScene(ctx, scene, index, images, progress) {
    const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    gradient.addColorStop(0, "#101b32");
    gradient.addColorStop(1, "#243d57");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const image = images.length ? images[index % images.length] : null;
    if (image) {
      ctx.save();
      drawCover(ctx, image, 1.015 + progress * 0.055, progress);
      ctx.restore();
    }

    const shade = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    shade.addColorStop(0, "rgba(5,10,20,.30)");
    shade.addColorStop(.42, "rgba(5,10,20,.55)");
    shade.addColorStop(1, "rgba(5,10,20,.88)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "#a9d9ff";
    ctx.font = "600 24px system-ui, sans-serif";
    ctx.fillText("EPLER AI  ·  CREATIVE STUDIO", 52, 92);

    const title = scene.title || "Campaign scene";
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 54px system-ui, sans-serif";
    const titleLines = wrapText(ctx, title, WIDTH - 104).slice(0, 3);
    let y = Math.round(HEIGHT * 0.48) - (titleLines.length - 1) * 34;
    for (const line of titleLines) {
      ctx.fillText(line, 52, y);
      y += 68;
    }

    const copy = scene.copy || scene.visual || "";
    ctx.fillStyle = "#e8eef7";
    ctx.font = "400 32px system-ui, sans-serif";
    const copyLines = wrapText(ctx, copy, WIDTH - 104).slice(0, 6);
    y += 30;
    for (const line of copyLines) {
      ctx.fillText(line, 52, y);
      y += 48;
    }

    ctx.fillStyle = "rgba(255,255,255,.78)";
    ctx.font = "500 20px system-ui, sans-serif";
    ctx.fillText("SCENE " + (index + 1) + " / " + scene.total, 52, HEIGHT - 72);
  }

  function readScenes() {
    return Array.from(document.querySelectorAll("#storyboard article.scene")).map((article, index) => {
      const fields = Array.from(article.querySelectorAll("textarea"));
      const heading = article.querySelector("strong");
      return {
        title: heading ? heading.textContent.trim() : "Scene " + (index + 1),
        visual: fields[0] ? fields[0].value.trim() : "",
        copy: fields[1] ? fields[1].value.trim() : ""
      };
    }).filter(scene => scene.title || scene.visual || scene.copy);
  }

  function waitFrame() {
    return new Promise(resolve => requestAnimationFrame(resolve));
  }

  async function render() {
    if (!("MediaRecorder" in window) || !HTMLCanvasElement.prototype.captureStream) {
      status.textContent = "This browser does not support local video export. Try the latest Chrome on Android.";
      return;
    }
    const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      status.textContent = "This browser has no supported WebM recording format.";
      return;
    }
    const format = formatSelect ? formatSelect.value : "vertical";
    if (format === "landscape") { WIDTH = 1280; HEIGHT = 720; }
    else if (format === "square") { WIDTH = 720; HEIGHT = 720; }
    else { WIDTH = 720; HEIGHT = 1280; }
    const seconds = durationSelect ? Number(durationSelect.value) : 3;
    SCENE_SECONDS = Number.isFinite(seconds) ? Math.min(8, Math.max(2, seconds)) : 3;
    const scenes = readScenes();
    if (!scenes.length) {
      status.textContent = "Create the campaign storyboard first, then render it here.";
      return;
    }

    start.disabled = true;
    download.disabled = true;
    status.textContent = "Preparing your local images and storyboard…";
    let images = [];
    let stream = null;
    let recorder = null;
    let stopped = null;
    try {
      images = await loadImages();
      const canvas = document.createElement("canvas");
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas rendering is unavailable.");

      stream = canvas.captureStream(FPS);
      const chunks = [];
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
      recorder.addEventListener("dataavailable", event => {
        if (event.data && event.data.size) chunks.push(event.data);
      });
      stopped = new Promise((resolve, reject) => {
        recorder.addEventListener("stop", resolve, { once: true });
        recorder.addEventListener("error", () => reject(new Error("The browser could not encode this video.")), { once: true });
      });

      recorder.start(1000);
      for (let index = 0; index < scenes.length; index++) {
        const scene = { ...scenes[index], total: scenes.length };
        const startAt = performance.now();
        const duration = SCENE_SECONDS * 1000;
        while (performance.now() - startAt < duration) {
          const progress = Math.min(1, (performance.now() - startAt) / duration);
          drawScene(ctx, scene, index, images, progress);
          status.textContent = "Rendering scene " + (index + 1) + " of " + scenes.length + "…";
          await waitFrame();
        }
      }
      recorder.stop();
      await stopped;

      const blob = new Blob(chunks, { type: mimeType });
      if (!blob.size) throw new Error("The browser returned an empty video file.");
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputUrl = URL.createObjectURL(blob);
      preview.src = outputUrl;
      preview.hidden = false;
      download.disabled = false;
      download.onclick = () => {
        const anchor = document.createElement("a");
        anchor.href = outputUrl;
        anchor.download = "epler-ai-campaign-video.webm";
        anchor.rel = "noopener";
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
      };
      status.textContent = "Local " + format + " video ready · " + scenes.length + " scenes · " +
        (scenes.length * SCENE_SECONDS) + " seconds · " + Math.round(blob.size / 1024) +
        " KB. Nothing was uploaded or published. This is storyboard animation, not AI text-to-video.";
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Local video rendering failed.";
    } finally {
      // Release camera-independent recording resources on both success and failure.
      // This matters on Android, where a failed render can otherwise retain a canvas
      // capture track and decoded image bitmaps until the page is closed.
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
          if (stopped) await stopped.catch(() => {});
        } catch {
          // Cleanup must not hide the original rendering error.
        }
      }
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
      }
      for (const image of images) {
        try { image.close(); } catch { /* already released */ }
      }
      start.disabled = false;
    }
  }

  start.addEventListener("click", render);
  window.addEventListener("beforeunload", () => {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
  });
})();
