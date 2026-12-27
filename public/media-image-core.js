/* Pure local image enhancement kernel; no browser APIs, uploads, or external dependencies. */
export function enhanceImagePixels(base, softened, sharpness = 0, denoise = 0) {
  if (!base || !softened || base.length !== softened.length || base.length % 4 !== 0) {
    throw new TypeError("Expected equally sized RGBA pixel buffers.");
  }
  const sharp = Number.isFinite(Number(sharpness)) ? Math.max(0, Math.min(1, Number(sharpness))) : 0;
  const smooth = Number.isFinite(Number(denoise)) ? Math.max(0, Math.min(1, Number(denoise))) : 0;
  const output = new Uint8ClampedArray(base.length);
  for (let i = 0; i < base.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const original = base[i + channel];
      const low = softened[i + channel];
      const filtered = original * (1 - smooth) + low * smooth;
      output[i + channel] = Math.max(0, Math.min(255, filtered + (filtered - low) * sharp));
    }
    output[i + 3] = base[i + 3];
  }
  return output;
}
