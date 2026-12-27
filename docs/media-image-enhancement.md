# Local image enhancement kernel

EPLER AI Media Studio applies its basic image cleanup in the browser. The pure
`public/media-image-core.js` module performs the per-pixel blend used by the
existing softened-image workflow:

- **Denoise** blends each RGB channel toward the locally generated softened
  pixel buffer.
- **Sharpen** adds a bounded high-frequency residual after denoising.
- Alpha values are copied unchanged.
- Control values are clamped to the inclusive range 0–1 and output values to
  0–255.

The module has no network, storage, browser, or server dependencies. Image
pixels remain in the browser; this kernel does not upload images or provide
cloud AI restoration. It is a basic spatial filter, not motion stabilization,
temporal denoising, deblurring, or generative reconstruction.

The Vitest suite in `tests/media-image-core.test.ts` covers neutral settings,
sharpening, smoothing, clamping, alpha preservation, and malformed input.
