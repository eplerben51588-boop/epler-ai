# EPLER AI — Development Roadmap

This roadmap is intentionally staged. A phase is not complete until its code is implemented, tested, and documented. Production deployment is a separate owner-approved release decision.

## Phase 0 — Stabilize the web foundation

- [x] Replace the retired Workers AI model identifier with a currently documented model.
- [x] Validate chat payload shape, message roles, body size, and message count.
- [x] Keep system instructions server-owned.
- [x] Add a basic API health route.
- [x] Remove unsafe HTML insertion from chat rendering.
- [x] Rebrand the browser UI and improve small-screen layout.
- [ ] Run TypeScript checks and Worker dry-run.
- [ ] Add automated tests for validation and streaming behavior.
- [ ] Verify model inference against the configured Cloudflare account.

## Phase 1 — Secure application foundation

- [ ] Authentication and session management.
- [ ] Per-user and per-IP rate limiting with privacy-conscious controls.
- [ ] Structured request/response schemas and versioned API.
- [ ] Redacted audit events and operational health metrics.
- [ ] Error classification, retries, timeouts, and cancellation.
- [ ] Secrets and environment configuration review.

## Phase 2 — Mission Commander

- [ ] Goal decomposition and task plans.
- [ ] Durable task state, progress, retries, and cancellation.
- [ ] Approval checkpoints for consequential actions.
- [ ] Result verification and clear failure reporting.
- [ ] User-visible task history and downloadable reports.

## Phase 3 — Memory and knowledge

- [ ] Opt-in profile and project memory.
- [ ] Memory inspection, correction, export, and deletion.
- [ ] Source-linked knowledge retrieval.
- [ ] Context compression and conflict handling.
- [ ] Retention and provider data-flow controls.

## Phase 4 — Specialist capabilities

- [ ] Research and fact-check specialist.
- [ ] Software engineering and QA specialist.
- [ ] Business and operations specialist.
- [ ] Finance and market-analysis specialist with evidence and risk labels.
- [ ] Creative and document-production specialist.
- [ ] Education and science/research specialist.
- [ ] Specialist evaluation, cost controls, and quality monitoring.

## Phase 5 — Native Android companion

- [ ] Kotlin Android app and secure device pairing.
- [ ] Voice input and spoken responses.
- [ ] User-controlled floating overlay.
- [ ] Explicitly permissioned accessibility workflows.
- [ ] Local settings, notifications, and file sharing.
- [ ] Offline capability discovery and model/resource limits.

## Phase 6 — Camera, media studio, and integrations

- [ ] User-owned file and artifact library with preview, export, download, and deletion controls.
- [ ] Photo enhancement: denoise, deblur, exposure and white-balance correction, HDR/tone recovery, upscaling, detail recovery, portrait refinement, background/object cleanup, glare/reflection/shadow removal, and batch workflows.
- [ ] Video enhancement: stabilization, denoise, deblur where feasible, exposure/color correction, HDR-aware processing where supported, upscaling, frame-rate conversion/interpolation where supported, trimming, reframing, captions, and audio cleanup.
- [ ] Non-destructive editing with original preservation, before/after comparison, adjustable strength, undo, and export-quality controls.
- [ ] Camera companion mode with live preview, framing/composition guides, horizon and level cues, exposure/focus guidance, lighting/flicker warnings, lens/zoom recommendations, and scene-aware capture suggestions.
- [ ] Camera controls only where the Android Camera2/CameraX device reports support; query actual capabilities at runtime rather than assuming every sensor, resolution, frame rate, or manual control is available.
- [ ] Support the device's rear 50MP main camera with OIS, 50MP 3x telephoto, 8MP ultra-wide, and 50MP autofocus front camera when exposed by Android camera APIs.
- [ ] Camera mode presets and capture profiles that respect device thermal, storage, battery, and processing limits.
- [ ] On-device processing for privacy and responsiveness where practical; optional cloud enhancement only after clear upload/consent and cost disclosure.
- [ ] Live camera analysis must be opt-in, visibly active, and stoppable immediately; never silently record or upload frames.
- [ ] Image, audio, video, and document workflows through approved providers.
- [ ] Import/export for project data.
- [ ] Connected services with least-privilege permissions.
- [ ] Multi-device synchronization and conflict resolution.

## Phase 7 — Native camera intelligence and creative tools

- [ ] Native Android camera module using CameraX/Camera2 with a capability probe for each physical camera and stream combination.
- [ ] Real-time preview analysis for composition, focus, exposure, motion, and scene guidance without saving frames by default.
- [ ] High-quality photo pipeline with RAW/DNG capture only if supported by the selected camera and device firmware.
- [ ] Video capture profiles selected from actual supported output sizes, codecs, frame rates, stabilization modes, and dynamic-range profiles.
- [ ] Media enhancement pipeline with GPU/NNAPI acceleration where compatible, memory-aware tiling, thermal throttling, and cancellation.
- [ ] AI-assisted editing timeline with keyframes, subject tracking, masks, and reversible adjustments.
- [ ] Transparent quality labels: native capture, computational enhancement, generative reconstruction, and synthetic content must be distinguishable.
- [ ] Export presets for social platforms, messaging, archival quality, and storage-saving copies.

## Release gate

Before any production release: pass type checks, automated tests, security review, API smoke tests, mobile usability checks where applicable, and an explicit owner approval. No deployment is authorized by this roadmap.
