# EPLER AI — Target Architecture

## Design goals

- Android-first experience, with a responsive web companion.
- One coordinator that plans work and delegates to narrowly scoped specialist services.
- Explicit permission boundaries between reasoning, reading, and taking actions.
- Durable memory that is inspectable, exportable, and user-controlled.
- Online and offline modes with honest capability indicators.
- Every consequential workflow is auditable and recoverable where possible.

## Current implementation

The development branch now contains a broader but still incomplete foundation:

- Browser/PWA chat UI with opt-in browser voice, service-worker shell, Connect Accounts catalog, Media Studio, Permission Center, user-managed Memory Vault, and Mission Commander plan screen.
- Cloudflare Worker chat, media, campaign planning, approval, and permission API routes.
- Android Kotlin WebView shell with an allowlisted app launcher, document picker, share sheet, native speech-recognition/text-to-speech bridge, and user-enabled floating overlay foreground service.
- D1 migration files for media, campaign jobs, approvals, app permissions, connected-account/OAuth-state metadata, user-managed memory, and Mission Commander plan records.
- Unit-tested campaign, media-routing, social-post lifecycle, and fail-closed permission helpers.

External services are not yet live: Cloudflare Access/D1/R2/Queues are not provisioned or activated, provider OAuth/token vaults are not configured, no social/email accounts are connected, media generation is not dispatched, and the Android app has not been physically installed and tested. Memory and Mission Commander APIs require the D1 migrations plus Cloudflare Access configuration; the native overlay and voice paths still need device testing. The development branch must not be described as production-ready.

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

Non-destructive stages may include shake and motion-blur detection, OIS-assisted capture when the selected lens exposes it, multi-frame alignment for burst/source sequences, gyro-assisted correction when motion metadata is available, AI deblur, denoise, exposure/white-balance correction, tone mapping, detail recovery, upscaling, portrait refinement, object cleanup, reflection/glare/shadow correction, and crop/reframe suggestions. For a single still image, estimate blur direction/strength and offer conservative restoration; do not promise perfect recovery of detail lost to severe motion or focus error. Preserve the original and metadata where practical; create an edited derivative with before/after comparison, adjustable strength, undo, and export.

### Video enhancement pipeline

Support full-clip and selected-range stabilization for handheld shake and jitter, horizon leveling, rolling-shutter correction where feasible, adjustable smoothness/crop, temporal denoise, deblur where feasible, color/exposure correction, audio cleanup, captions, upscale and frame interpolation only when model quality and device performance justify them. Use camera/gyro metadata when present and visual motion estimation otherwise. Process in bounded chunks with cancellation, progress, storage checks, and thermal-aware quality settings. Keep the source video untouched and export a stabilized copy; explain when extreme shake, fast subject motion, low light, or severe blur limits results.

### Processing and privacy tiers

1. On-device processing for private, low-latency operations when hardware and model support allow.
2. Optional cloud processing for heavier enhancement only after explicit upload consent, a clear data-handling notice, and any applicable cost disclosure.
3. No silent camera recording, background capture, or automatic cloud upload.
4. Clearly label conventional enhancement separately from generative edits that synthesize or reconstruct image details.

### Limits

AI enhancement cannot recover every detail that was never captured, guarantee authentic reconstruction, or turn digital zoom into true optical detail. High-resolution video enhancement can exceed mobile memory, battery, and thermal budgets; use adaptive resolution, chunking, and export presets.


### Stabilization implementation requirements

- During capture, query per-lens stabilization support and supported recording profiles. CameraX exposes video stabilization capability checks and a video-capture stabilization setting; do not enable a mode that the selected camera/profile does not support.
- On Camera2 devices, inspect reported capture results to verify which stabilization mode actually became active. Some resolutions and frame rates may not support stabilization even when the device advertises it.
- Avoid blindly enabling optical and electronic stabilization together; Android documents that the combination can interact poorly on some devices. Select the supported mode based on the active lens and capture session.
- For existing videos, use a post-processing pipeline that estimates frame-to-frame camera motion, smooths the camera path, warps frames, and crops/reframes the result. Offer strength and crop controls because stronger stabilization generally reduces the usable field of view.
- For photos, distinguish camera-shake blur from subject-motion blur and missed focus. Multi-frame/burst alignment can help only when multiple usable frames exist; single-image AI deblur is an estimate, not guaranteed recovery of true original detail.
- Clearly communicate that no system can guarantee perfect repair of every shaky or blurred image/video. Show a quality/confidence warning when frames are missing, motion is extreme, or reconstruction would invent details.


## AI product advertisement video studio (planned)

The media studio should support a complete product-ad workflow, not only a one-click video generator.

### Inputs and creative planning
- Accept a product photo set, user-provided footage, a product URL, or a written brief. Ask for missing factual details rather than inventing them.
- Extract and structure product name, verified features, audience, offer, price and validity dates (when supplied), brand voice, target platform, language, and call to action.
- Produce a creative brief, hook options, script, storyboard, shot list, and estimated duration for user review before expensive generation.

### Production and editing
- Assemble user footage, generated scenes, product cutouts, motion graphics, transitions, titles, captions, voice-over, and licensed or user-provided music.
- Keep the real product recognizable. Do not alter logos, packaging, safety labels, or key product attributes in ways that misrepresent the item.
- Provide a timeline with editable scenes, text, voice, music, timing, and brand styling. Permit regeneration of an individual scene instead of forcing a full rerender.
- Support brand kits and templates, plus localized voice/caption variants and multiple creative versions for controlled A/B testing.
- Export vertical, square, and landscape formats with platform-appropriate dimensions and duration presets. Provide a downloadable final video and project assets.

### Truth, rights, and approval
- Treat product claims, prices, discounts, testimonials, endorsements, certifications, and performance statements as user-supplied facts that need verification or explicit confirmation. Never fabricate reviews, endorsements, test results, scarcity, or guarantees.
- Use only user-owned, licensed, or otherwise authorized logos, footage, music, fonts, and likenesses. Make synthetic scenes, generated voices, and materially altered product depictions identifiable in the project review.
- Present a preview, disclose generation/provider costs where applicable, and require the user's explicit approval before publishing or spending. Creating a draft does not authorize posting an advertisement.
- Keep source assets unchanged, track generated derivatives and provider provenance, and offer deletion/export controls.

### Provider and runtime boundaries
- Use a provider adapter so video/image/audio generation services can be selected based on capability, quality, regional availability, latency, and price. Do not imply that Workers AI alone supplies every generation modality.
- Run long renders as cancellable asynchronous jobs with progress, retry limits, storage quotas, and thermal-aware on-device fallbacks where practical.


### Expanded product-ad studio capabilities

#### 1. Product intake and truth record
- Provide a guided project wizard: choose product/service, campaign goal, target audience, region/language, platform, target duration, tone, and desired deliverables.
- Accept multiple product angles, packaging/label photos, reference videos, a product URL, and a written brief. A URL is only a source to inspect when access is permitted; never assume a page is accessible.
- Build a structured product truth record with source and confirmation status for name, variants, materials/ingredients, dimensions, compatibility, price, availability, warranty, certifications, and product benefits.
- Separate confirmed facts, owner-provided unverified claims, and AI creative suggestions. Only confirmed or explicitly approved claims may appear as factual ad statements.
- Provide a product-reference board and visual consistency checks across scenes. Alert the user if generated frames alter packaging, logo, color, shape, quantity, or other defining details.

#### 2. Strategy and creative direction
- Help define campaign objective (awareness, product education, launch, traffic, lead generation, or conversion), audience, customer problem, differentiators, proof points, offer, and call to action.
- Generate several distinct creative routes and opening hooks, each with a rationale and intended audience. Avoid guaranteeing sales, virality, reach, or conversion.
- Offer reusable formats: studio showcase, cinematic hero film, unboxing, tutorial, feature walkthrough, problem/solution, comparison, seasonal campaign, catalog showcase, and creator/UGC-inspired concept.
- A testimonial format may use only authentic, authorized testimonial material; never synthesize a fake customer or imply a real endorsement that does not exist.

#### 3. Script, storyboard, and pre-production
- Draft multiple script lengths and structures appropriate to the chosen platform, including hook, context/problem, product reveal, verified benefits, proof/demo, offer (if confirmed), and CTA.
- Generate a storyboard with per-scene duration, visual description, camera movement, framing, product reference, voice-over, on-screen copy, sound cues, and source/generated asset labels.
- Let the user edit and approve the brief, script, claims, and storyboard before paid or long-running generation.
- Create shot lists for real camera capture when the user wants to film the product themselves; give lens, lighting, framing, background, and movement guidance based only on discovered phone capabilities.

#### 4. Flexible production paths
- **Footage-first:** edit and enhance only user-provided photos and videos.
- **Photo-to-video:** create controlled camera moves, parallax, transitions, and animated graphic layouts from still product images; do not pretend this is real product operation footage.
- **Generative scenes:** create synthetic environments, backgrounds, transitions, and illustrative scenes with explicit labeling and product-reference constraints.
- **Hybrid:** combine authentic product footage with generated backgrounds, titles, graphics, and supporting scenes.
- **Template/catalog:** produce clean product cards, feature callouts, price/offer panels, and repeatable multi-product ads.
- Each generated scene is replaceable and versioned; rerendering one scene should not require rebuilding approved scenes.

#### 5. Timeline, audio, and accessibility
- Use a non-destructive timeline with editable scenes, clips, keyframes, transitions, overlays, masks, captions, voice-over, music, and sound effects.
- Provide voice selection, language, pace, tone, pronunciation hints, and per-line retakes. Use only voices the provider is authorized to offer; do not clone a real person's voice without explicit rights and consent.
- Mix narration/music/effects with ducking and loudness checks. Use only user-owned or appropriately licensed audio.
- Generate synchronized captions, editable subtitle files where supported, high-contrast text, platform safe-area previews, and sound-off comprehensibility checks.
- Include optional audio description and readable typography checks where feasible.

#### 6. Deliverables and localization
- Export platform-ready vertical, square, and landscape cuts using the current platform specifications obtained from maintained presets; keep presets updateable rather than hard-coded forever.
- Produce a campaign pack: master video, short cutdowns, alternate hooks/endings, thumbnails/covers, product stills, caption copy, headline/description options, subtitles, and a posting checklist.
- Adapt translations for local language, audience, units, currency, dates, and cultural context. Never silently convert or invent a price, discount, shipping promise, or promotion validity.
- Keep original language and localized variants linked to the same campaign and product truth record.

#### 7. Review, quality assurance, and versioning
- Run automated checks for unsupported claims, missing disclaimers, malformed captions, spelling, logo/packaging drift, unsafe text placement, audio clipping, black/frozen frames, aspect-ratio errors, and missing assets.
- Provide scene-by-scene preview, compare versions, comment/feedback, approve/reject, and revision history.
- Show clear labels for real footage, conventional edits, generated scenes, generated voices, and generative reconstruction. Provide a user-facing provenance summary.
- Final export requires a user review checklist. Publishing is a separate action and always requires explicit confirmation.

#### 8. Campaign performance loop (optional, later phase)
- If the user connects an authorized analytics account, summarize available campaign metrics and compare creative variants using the actual returned data.
- Suggest experiments and new hooks from observed results, but do not claim causation from weak data or fabricate metrics.
- Keep campaign optimization advisory unless the user separately authorizes a specific change or publish action.

#### 9. Job orchestration, cost, and storage
- Represent each campaign as a durable job graph: intake → fact review → creative options → script/storyboard approval → asset generation → edit/mix → QA → export.
- Make every stage resumable, cancellable, idempotent, and independently retryable. Preserve approved outputs when another stage fails.
- Estimate provider cost, expected render duration, file size, and upload requirements before a cloud job. Require opt-in for paid provider use and explicit consent before uploading private assets.
- Support low-bandwidth/mobile workflows, resumable uploads, draft previews, resolution tiers, storage quotas, and deletion/export of source and derived assets.
- Select generation providers through capability adapters; report when a requested style, language, duration, or output format is unavailable rather than silently substituting a lower-quality result.


## Global billboard and spectacular advertising studio (planned)

### Creative styles and placement concepts
- Include Japan-inspired urban digital billboard concepts, such as dense city-screen compositions, high-energy motion typography, playful character/product reveals, polished minimal product films, and anamorphic-style forced-perspective illusions.
- Include Dubai/UAE-inspired premium landmark-scale campaigns: luxury product films, architectural-scale LED screen concepts, refined metallic/glass lighting, dramatic night-city visuals, premium mall and airport screen creative, and high-impact launch reveals.
- Offer additional global OOH formats: roadside digital billboards, transit and station panels, shopping-center screens, storefront displays, building wraps, event/stadium screens, elevator/lobby displays, and airport media.
- Treat Japan and Dubai as selectable creative directions, not rigid cultural templates. Let the user choose mood, audience, language, placement, and local references; avoid stereotypes and culturally insensitive imagery.

### Billboard-first composition and motion
- Generate wide-format and ultra-wide layouts from the display owner's exact pixel dimensions and aspect ratio; do not assume all billboards share one standard size.
- Use short, high-impact copy, strong product silhouette, clear logo hierarchy, high contrast, large typography, and readable calls to action appropriate to viewing distance and dwell time.
- Create loopable motion sequences with clear opening, product reveal, one or two verified benefits, brand close, and optional QR/URL where the placement allows scanning safely.
- Provide static fallback frames and silent-first versions because many outdoor displays do not carry audio.
- Preview the creative inside a simulated display mockup with adjustable screen geometry, perspective, viewing distance, and ambient-light conditions.

### 3D anamorphic and spectacular effects
- Offer forced-perspective scene planning, virtual camera position, screen-boundary masking, depth layers, shadows, lighting, and motion paths for anamorphic-style content.
- Clearly label these as perspective-dependent illusions. A standard flat screen does not become physically 3D; the effect depends on the actual screen geometry and a suitable viewer position.
- Provide a preview from the intended viewing point and a separate flat master export for the display operator.

### Localization and technical delivery
- Store placement specifications per screen: pixel resolution, aspect ratio, codec/container, frame rate, duration/loop rules, audio policy, maximum file size, color-space requirements, brightness limits, and delivery deadline.
- Validate each export against the media owner's supplied technical specification; never assume a platform or city has one universal billboard format.
- Support language and typography checks for Japanese, Arabic, English, Filipino, and other selected locales, including right-to-left layout where required.
- Validate local claims, prices, currency, dates, disclaimers, permissions, and QR destination before final approval.
- Generate a coordinated campaign family: landmark billboard master, alternate billboard cuts, mall/airport screens, retail displays, social cutdowns, and mobile vertical versions.
- Require user approval of the creative and display-owner approval of technical specs. Creating a mockup does not mean the media placement is booked or the advertisement is published.


## Flexible-duration AI social video campaigns (planned)

A campaign orchestrator should accept any requested duration: a number of days, weeks, calendar months, or years (for example 3 days, 1 week, 6 months, or 1 year), optionally bounded by explicit start and end dates. It creates three distinct video slots per calendar day by default and calculates the exact total from the actual inclusive date range, respecting calendar month lengths, leap years, and the owner's timezone. For example, 3 days produces 9 videos and 7 days produces 21. A supplied niche (such as food) guides the entire campaign; if none is supplied, propose a broad general niche, audience, and content pillars for owner approval. When no niche is supplied, the creative planner proposes a general niche, audience, and content pillars for owner approval. The scheduler stores timezone-aware posting slots and creates platform-specific renditions for connected Facebook, TikTok, Threads, and Instagram accounts where their official APIs permit the requested action.

Represent each daily video as a durable job graph: brief → script/storyboard → generation → quality review → owner approval → platform rendition → scheduled → publish → platform verification → temporary-file cleanup. Each platform delivery is tracked independently because account eligibility, API permissions, formats, and publishing availability differ. Use idempotency keys, platform post IDs, bounded retries, cancellation, and explicit failed states.

Before production, show the exact date range and duration, niche, calculated 3-per-day quantity, destination accounts, schedule, provider costs, and storage implications. Require explicit approval before paid generation and bulk publishing. After a confirmed successful post, optional cleanup may delete only EPLER AI's temporary local working copy; preserve user originals and keep recoverable copies for failed or unverified posts. Retain minimal campaign metadata and publishing receipts. The full workflow is planned; generation, social integrations, scheduling, and phone cleanup are not currently implemented.
