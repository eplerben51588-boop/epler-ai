/* Pure geometry helpers for local photo crop and rotation. */
export function calculateCenteredCrop(width, height, aspectRatio = null) {
  const w = Number(width), h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new TypeError("Image dimensions must be positive finite numbers.");
  }
  if (aspectRatio == null || aspectRatio === "original") {
    return { x: 0, y: 0, width: w, height: h };
  }
  const ratio = Number(aspectRatio);
  if (!Number.isFinite(ratio) || ratio <= 0) {
    throw new TypeError("Crop aspect ratio must be a positive finite number.");
  }
  const sourceRatio = w / h;
  if (sourceRatio > ratio) {
    const cropWidth = h * ratio;
    return { x: (w - cropWidth) / 2, y: 0, width: cropWidth, height: h };
  }
  const cropHeight = w / ratio;
  return { x: 0, y: (h - cropHeight) / 2, width: w, height: cropHeight };
}
