/* EPLER AI — gated image generation UI. The server enforces owner authentication and explicit no-charge configuration. */
(() => {
  "use strict";
  const prompt = document.getElementById("image-prompt");
  const button = document.getElementById("generate-ai-image");
  const status = document.getElementById("image-generation-status");
  const result = document.getElementById("generated-image-result");
  if (!prompt || !button || !status || !result) return;

  async function checkReadiness() {
    try {
      const response = await fetch("/api/media/capabilities", { headers: { accept: "application/json" } });
      if (!response.ok) throw new Error("Readiness check failed.");
      const data = await response.json();
      button.disabled = data.canGenerateImages !== true;
      status.textContent = data.canGenerateImages === true
        ? "Ready · FLUX.1 schnell · No EPLER AI daily quota; provider limits still apply."
        : "Locked by the free-only safety gate. Image generation has not been activated on this Worker.";
    } catch {
      button.disabled = true;
      status.textContent = "Image-generation readiness could not be verified. Generation remains disabled.";
    }
  }

  button.addEventListener("click", async () => {
    const text = prompt.value.trim();
    if (!text) { status.textContent = "Enter an image description first."; return; }
    if (text.length > 2048) { status.textContent = "Keep the prompt under 2,048 characters."; return; }
    button.disabled = true;
    result.replaceChildren();
    status.textContent = "Generating with the approved free-only image route…";
    try {
      const response = await fetch("/api/media/generate-image", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ prompt: text })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Image generation was not completed.");
      if (typeof data.imageDataUri !== "string" || !data.imageDataUri.startsWith("data:image/jpeg;base64,")) {
        throw new Error("The server returned an invalid image.");
      }
      const image = document.createElement("img");
      image.src = data.imageDataUri;
      image.alt = "AI-generated image";
      image.loading = "eager";
      image.style.cssText = "display:block;width:100%;max-height:560px;object-fit:contain;border-radius:12px;margin-top:12px;background:#081326";
      const download = document.createElement("a");
      download.href = data.imageDataUri;
      download.download = "epler-ai-generated-image.jpg";
      download.className = "linkbtn";
      download.textContent = "Download image";
      download.style.display = "inline-block";
      download.style.marginTop = "10px";
      result.append(image, download);
      status.textContent = "Image generated. Download it to keep a copy; EPLER AI did not store it. Provider/account limits still apply.";
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Image generation failed.";
    } finally {
      await checkReadiness();
    }
  });

  checkReadiness();
})();
