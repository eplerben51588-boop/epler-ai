# EPLER AI — Target Architecture

## Design goals

- Android-first experience, with a responsive web companion.
- One coordinator that plans work and delegates to narrowly scoped specialist services.
- Explicit permission boundaries between reasoning, reading, and taking actions.
- Durable memory that is inspectable, exportable, and user-controlled.
- Online and offline modes with honest capability indicators.
- Every consequential workflow is auditable and recoverable where possible.

## Current implementation

The current repository implements only the first web chat foundation:

- Browser UI in `public/`.
- Cloudflare Worker routes in `src/index.ts`.
- Workers AI binding configured in `wrangler.jsonc`.
- Streaming chat responses over Server-Sent Events.

No persistent database, authentication, external tools, Android app, or background job system is wired up yet.

## Target service boundaries

1. **Experience layer** — web companion and native Android app, accessible UI, voice, floating assistant.
2. **Identity and permission layer** — authenticated sessions, device registration, scoped grants, approval receipts.
3. **Coordinator** — interprets goals, creates plans, tracks steps, routes to specialists, verifies results.
4. **Model gateway** — model selection, provider fallbacks, budget controls, structured output validation.
5. **Specialists** — research and fact-checking, software, business, finance, creative production, education, security, QA.
6. **Memory and knowledge** — user-approved profile, project context, searchable knowledge, retention controls, export/import.
7. **Workflow engine** — durable tasks, retries, idempotency, cancellation, progress, audit trail.
8. **Artifact service** — generated files and media with ownership, expiry, download, and deletion controls.
9. **Observability** — redacted logs, error rates, model usage, task traces, quality feedback.

## Cloudflare mapping (proposed, not provisioned)

- Workers: API gateway and service endpoints.
- Workers AI: inference and selected media models.
- D1: structured user settings, tasks, approvals, and memory metadata.
- R2: user-owned generated artifacts and uploaded project files.
- Queues / Workflows: durable asynchronous jobs and retries.
- Durable Objects: per-session coordination or live collaboration where needed.

Provisioning any paid resource requires a separate cost review and explicit approval.

## Core request lifecycle

1. Authenticate the user and resolve the active device/session.
2. Validate request size, shape, permissions, and rate limits.
3. Build a minimal context package from approved memory and project data.
4. Create a plan and label uncertainty or missing evidence.
5. Request approval before any consequential action.
6. Execute through a scoped tool adapter with idempotency protection.
7. Verify the result using the destination system, not model self-report.
8. Store only the approved record and return the artifact or result.

## Android-specific boundary

A true system-wide floating assistant requires a native Android application. A website or PWA cannot silently control other apps. Overlay, microphone, notification, and Accessibility permissions must be requested through Android's normal permission flows and remain revocable by the user.

## Camera and media intelligence (planned)

### Device capability discovery

The native Android companion must query the actual device at runtime through Camera2/CameraX. The phone's marketing specifications are a target reference, not a guarantee that every lens, capture size, frame rate, stabilization mode, RAW format, or manual control is exposed to third-party applications. Build a per-camera capability profile from the device's reported camera IDs, lens facing, focal lengths, sensor pixel arrays, stream configurations, exposure/focus ranges, hardware level, and supported dynamic-range/stabilization modes.

The TECNO CAMON 50 Ultra 5G official product information lists a 50MP main rear camera with a 1/1.56-inch sensor and OIS, a 50MP 3x telephoto camera, an 8MP ultra-wide camera, and a 50MP autofocus front camera. Actual app access must still be verified on the user's exact regional firmware and camera API. Do not claim access to proprietary TECNO camera modes or 60x zoom unless an authorized system interface exposes them.

### Live camera companion

- Use a native CameraX/Camera2 preview session; the browser chat alone cannot control the phone's camera.
- Provide optional, on-screen framing, horizon, focus, exposure, lighting, flicker, motion, and scene guidance.
- Offer lens and zoom suggestions based on the camera currently selected and its supported focal lengths.
- Do not persist preview frames by default. Clearly show when camera analysis is active and provide a prominent stop control.
- Ask separately before saving, recording, or uploading media. Camera and microphone permission must be granted through Android's standard permission UI.

### Photo enhancement pipeline

Non-destructive stages may include denoise, deblur, exposure/white-balance correction, tone mapping, detail recovery, upscaling, portrait refinement, object cleanup, reflection/glare/shadow correction, and crop/reframe suggestions. Preserve the original and metadata where practical; create an edited derivative with before/after comparison, adjustable strength, undo, and export.

### Video enhancement pipeline

Support trim and reframing, stabilization when motion data or frame analysis makes it feasible, temporal denoise, color/exposure correction, audio cleanup, captions, upscale and frame interpolation only when model quality and device performance justify them. Process in bounded chunks with cancellation, progress, storage checks, and thermal-aware quality settings.

### Processing and privacy tiers

1. On-device processing for private, low-latency operations when hardware and model support allow.
2. Optional cloud processing for heavier enhancement only after explicit upload consent, a clear data-handling notice, and any applicable cost disclosure.
3. No silent camera recording, background capture, or automatic cloud upload.
4. Clearly label conventional enhancement separately from generative edits that synthesize or reconstruct image details.

### Limits

AI enhancement cannot recover every detail that was never captured, guarantee authentic reconstruction, or turn digital zoom into true optical detail. High-resolution video enhancement can exceed mobile memory, battery, and thermal budgets; use adaptive resolution, chunking, and export presets.
