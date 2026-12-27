# EPLER AI — Development Roadmap

This roadmap is intentionally staged. A phase is not complete until its code is implemented, tested, and documented. Production deployment is a separate owner-approved release decision.

## Cost-constrained infrastructure decision (2026-12-25)

- [x] Keep the existing D1 database and applied migrations as the current metadata store.
- [x] Do not require a payment card, paid Cloudflare plan, or paid add-on as a prerequisite for continued development.
- [x] Replace Cloudflare Access as the mandatory owner-authentication dependency in the development code with EPLER-owned first-owner authentication and server-side sessions. Production use remains blocked pending secret configuration, deployment approval, safe recovery design, and security integration tests.
- [ ] Keep R2 optional. Use device-local storage for temporary phone media in the initial release; introduce a cloud object-storage adapter only after a no-card option, its limits, privacy, and export path have been verified.
- [ ] Keep large media uploads and paid generation disabled until storage, quotas, retention, and explicit cost approval are implemented.

Cloudflare Access and R2 activation were blocked by a dashboard payment-card requirement in the owner's account. This is an account-plan constraint, not a reason to stop work on the application. Do not ask the owner to add a card or upgrade solely to unblock development. D1 provisioning does not mean private APIs are authenticated or that R2 exists. No production deployment is authorized by this decision.

## Phase 0 — Stabilize the web foundation

- [x] Replace the retired Workers AI model identifier with a currently documented model.
- [x] Validate chat payload shape, message roles, body size, and message count.
- [x] Keep system instructions server-owned.
- [x] Add a basic API health route.
- [x] Remove unsafe HTML insertion from chat rendering.
- [x] Rebrand the browser UI and improve small-screen layout.
- [x] Run TypeScript checks and Worker dry-run in GitHub Actions.
- [x] Add automated authentication route/session lifecycle coverage for first-owner bootstrap, PBKDF2 password storage, secure session cookies, authenticated session lookup, login, password change, and revocation of prior sessions (verified in CI run `51993008784`).
- [ ] Add deeper tests for remaining authentication validation edge cases and chat streaming behavior.
- [ ] Verify model inference against the configured Cloudflare account.

## Phase 1 — Secure application foundation

- [x] First-owner authentication, PBKDF2 password hashing, secure server-side sessions, logout, and owner-scoped session checks in development code (not deployed).
- [x] Authenticated password change with current-password verification and revocation of other active sessions (not deployed).
- [ ] Safe owner account recovery and email verification; no recovery backdoor.
- [x] Add owner-controlled active-session inventory and per-session revocation; current session is clearly identified and cannot be revoked from another-session controls (development branch; CI verification pending).
- [x] Atomic per-IP and per-account sign-in limits plus first-owner bootstrap throttling (hashed identifiers, 15-minute windows; development branch only, deployed D1 integration pending).
- [ ] Structured request/response schemas and versioned API.
- [ ] Redacted audit events and operational health metrics.
- [ ] Error classification, retries, timeouts, and cancellation.
- [x] Remove the unused Cloudflare test-pool dependency, update Wrangler and Vitest, refresh the lockfile, and reach zero reported npm audit advisories in CI (verified 2026-12-26).
- [ ] Secrets and environment configuration review.

## Phase 2 — Mission Commander

- [x] Owner-scoped Mission Commander plan records with AI-assisted draft generation, user review/editing, bounded steps, listing, and cancellation (no autonomous execution yet).
- [ ] Durable task state, progress, retries, and cancellation.
- [ ] Approval checkpoints for consequential actions.
- [ ] Result verification and clear failure reporting.
- [ ] User-visible task history and downloadable reports.

## Phase 3 — Memory and knowledge

- [x] Opt-in owner-scoped profile, preference, project, and note memory API with explicit save/list/delete and JSON export (D1 provisioned; EPLER owner-session authentication is implemented in the development branch but not deployed).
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

## Phase 5 — Browser and native mobile apps

- [x] Add installable PWA manifest, app icon, and standalone mobile display mode.
- [x] Add a minimal offline application shell; API responses and private user data are never cached.
- [ ] Verify install and offline-shell behavior against the deployed HTTPS browser app.
- [x] Create a minimal Kotlin Android WebView companion source project with no bundled AI model.
- [ ] Install and test the Android app on the owner's physical device; add secure sign-in and device pairing. CI now builds the debug APK, installs it on an Android 35 emulator, launches `ai.epler.mobile/.MainActivity`, verifies its process remains alive with no fatal crash, and uploads smoke evidence (verified in run `51992036782` and repeated in run `51993008784`). Physical TECNO installation, notification permission behavior, token registration, and end-to-end push delivery remain unverified.
- [x] Browser voice input/spoken replies and native Android speech-recognition/text-to-speech bridge (physical-device verification pending).
- [x] Handle offline chat explicitly: detect browser offline state, preserve unsent composer text, explain that the message was not sent, and recheck API/session status when connectivity returns; stop chat requests after a 60-second timeout and restore failed message text for retry (browser syntax, Worker validation, tests, and dependency audit passed in CI run #708; Android APK build was still running at documentation time).
- [x] Preserve up to 20 recent successful chat messages in tab-scoped sessionStorage, restore them only after an authenticated session check, clear them on sign-out detection or Clear conversation, and never cache chat content in the service worker. Storage failure does not block chat; browser-session continuity is not cloud sync or long-term backup.
- [x] Scope delayed Android voice-recognition and Firebase token callbacks to the trusted EPLER AI WebView origin, preventing callback results from being injected into a page after navigation (Android CI verification pending).
- [x] User-initiated native Android floating bubble with OS overlay permission, drag, launch, and close controls; resume the pending start automatically when the owner returns from Android Settings after granting overlay access (physical-device verification pending).
- [x] Add an animated male-presenting CSS 3D-style companion portrait as the initial visual prototype (superseded by the rigged character below).
- [x] Build an original procedural rigged 3D male companion using a bundled local Three.js runtime and a licensed skeleton hierarchy, with custom body/clothing geometry, expressive eyes/brows, blinking, state-driven gestures, and speech-responsive mouth animation. Speech mouth movement is an estimated visual approximation, not phoneme-accurate visemes; target-device rendering, battery, and thermal benchmarks remain pending.
- [ ] Explicitly permissioned accessibility workflows.
- [ ] Local settings, notifications, and file sharing.
- [ ] Offline capability discovery and model/resource limits.

## Phase 6 — Camera, media studio, and integrations

- [ ] User-owned file and artifact library with preview, export, download, and deletion controls.
- [ ] Photo enhancement and shake repair: detect camera shake and motion blur; apply supported OIS/EIS at capture, multi-frame alignment when burst/source frames are available, gyro-assisted correction where sensor data exists, deblur and detail recovery, denoise, exposure and white-balance correction, HDR/tone recovery, upscaling, portrait refinement, background/object cleanup, glare/reflection/shadow removal, and batch workflows. Offer strength controls and warn when blur cannot be reliably reconstructed.
- [ ] Video shake repair: analyze motion across frames and stabilize handheld footage using supported CameraX/Camera2 hardware stabilization during capture and post-capture gyro/visual-motion stabilization; correct rolling-shutter/jitter where feasible, with adjustable crop/smoothness and horizon leveling. Preserve the original and warn when severe motion, blur, or missing detail cannot be fully repaired.
- [ ] Video enhancement: temporal denoise, deblur where feasible, exposure/color correction, HDR-aware processing where supported, upscaling, frame-rate conversion/interpolation where supported, trimming, reframing, captions, and audio cleanup.
- [ ] Non-destructive editing with original preservation, before/after comparison, adjustable strength, undo, and export-quality controls.
- [ ] Camera companion mode with live preview, framing/composition guides, horizon and level cues, exposure/focus guidance, lighting/flicker warnings, lens/zoom recommendations, and scene-aware capture suggestions.
- [ ] Camera controls only where the Android Camera2/CameraX device reports support; query actual capabilities at runtime rather than assuming every sensor, resolution, frame rate, or manual control is available.
- [ ] Support the device's rear 50MP main camera with OIS, 50MP 3x telephoto, 8MP ultra-wide, and 50MP autofocus front camera when exposed by Android camera APIs.
- [ ] Camera mode presets and capture profiles that respect device thermal, storage, battery, and processing limits.
- [ ] On-device processing for privacy and responsiveness where practical; optional cloud enhancement only after clear upload/consent and cost disclosure.
- [ ] Live camera analysis must be opt-in, visibly active, and stoppable immediately; never silently record or upload frames.
- [x] Campaign planning MVP: responsive product-ad brief form, creative style/format/language/duration selection, scene-by-scene storyboard draft, local image/video previews, provider-readiness indicator, and downloadable JSON project plus Markdown production brief.
- [x] Media capability API contract: expose honest image/video/audio provider availability without claiming rendering is enabled.
- [x] Implement the fail-closed private media API boundary: EPLER owner-session verification, owner-scoped D1 metadata, optional private R2 object operations, MIME/signature checks, and asset list/download/delete routes.
- [x] Provision D1 database `epler-ai-db`, apply migrations 0001–0012, and add the `MEDIA_DB` binding to the development Wrangler config (not deployed).
- [ ] Configure optional private object storage through a no-card provider and test the private upload lifecycle before exposing upload controls.
- [x] Add D1 schema for owner-scoped media render jobs, status lifecycle, and idempotency keys.
- [ ] Implement the Queue/Workflow consumer, job API, real provider adapter, cost/consent gate, and verified generated output.
- [ ] Connect authorized image/video/audio generation providers and render actual media assets; the current MVP does not render video.
- [x] Add a pure capability-aware video provider routing planner for fal.ai, Runway, and Replicate, with ranked alternatives, preference weights, format/duration constraints, provider allowlists, and fail-closed budget checks; paid dispatch remains disabled.
- [ ] AI advertisement video creator for products and services: turn a product photo, uploaded clips, product URL/details, or a written brief into a complete ad concept, script, storyboard, shot list, and finished video.
- [ ] Product ad assets: generate or refine product scenes/backgrounds, create lifestyle/product demonstrations and motion graphics, add brand logo/colors, headlines, captions, voice-over, music, calls to action, and localized versions.
- [ ] Guided product intake: scan/import product photos, packaging, labels, and user-provided product pages; extract draft product facts and ask the owner to confirm uncertain details.
- [ ] Creative strategy tools: audience/persona selection, campaign objective, unique selling proposition, offer framing, competitor positioning from supplied/approved sources, hook generator, benefit-to-proof mapping, and call-to-action suggestions.
- [ ] Ad formats: UGC-style concept, studio product commercial, cinematic showcase, unboxing, tutorial/how-to, feature comparison, problem-solution, testimonial-style only with authentic authorized testimony, seasonal promotion, and simple catalog/product showcase.
- [ ] Global out-of-home (OOH) advertising styles: Japan-inspired urban digital billboards and 3D anamorphic-style illusions, Tokyo/Shibuya-style giant-screen campaigns, Dubai-inspired luxury megascreens and landmark-scale LED displays, premium mall/airport displays, roadside digital billboards, transit/station panels, building wraps, and spectacular city-center placements.
- [ ] Regional creative presets for Japan, Dubai/UAE, Philippines, and other markets: adapt visual language, typography, pacing, language, cultural context, currency, offer details, and calls to action without stereotyping or assuming one style fits an entire country.
- [ ] Billboard-first production: create wide-screen master artwork/video, safe-area and legibility checks at realistic viewing distance, high-contrast copy, short message hierarchy, QR/URL placement where appropriate, loopable motion, and static fallback artwork.
- [ ] Multi-placement campaign sets: generate coordinated billboard, mall/airport screen, storefront display, social cutdown, and mobile vertical versions from one approved campaign brief.
- [ ] 3D/anamorphic and spectacle effects as clearly identified visual simulations; support perspective previews on user-selected display dimensions and viewing angles, without claiming a flat screen will physically produce a true 3D effect.
- [ ] Outdoor display technical presets: configurable aspect ratio, pixel dimensions, frame rate, codec/container, duration, audio/no-audio, brightness/contrast guidance, and file-size limits based on the actual media owner's specification.
- [ ] Script controls: 6/15/30/60-second drafts where suitable, scene-by-scene narration, on-screen text, shot direction, pacing, emotional tone, and alternate hooks/endings.
- [ ] Production modes: use existing footage only; animate still product photos; generate fully synthetic scenes; or combine real footage with generated backgrounds and graphics. Clearly label synthetic or materially altered scenes.
- [ ] Product fidelity tools: product reference lock, logo/packaging preservation checks, text/label review, color/shape consistency checks, and frame-by-frame warnings when generated scenes visibly distort the product.
- [ ] Audio studio: selectable licensed/user-owned music, sound effects, voice styles and languages, pronunciation dictionary for brand/product names, voice timing, audio ducking, noise cleanup, and caption synchronization.
- [ ] Editing controls: scene reorder/replace/regenerate, trim, transitions, speed, overlays, motion graphics, keyframes, safe-area guides, subtitle styling, and manual timeline editing.
- [ ] Localization: translate and adapt scripts, voice-over, captions, currency/date/units, and calls to action for selected regions; require confirmation of local offers and legal wording.
- [ ] Campaign packs: produce a hero ad, short cutdowns, story/reel versions, product stills, thumbnail/cover, caption copy, headline options, and a posting brief from one approved campaign brief.
- [ ] Accessibility: readable captions, contrast checks, optional audio description, text-safe areas, and exports that remain understandable with sound off.
- [ ] Creative review: side-by-side variations, scene-level feedback, revision history, approvals, and final quality checklist before export.
- [ ] Ad campaign formats and exports: vertical short-form, square, and landscape variants; platform-specific duration/aspect-ratio presets; multiple creative variations for A/B testing; editable project timeline and reusable brand kits.
- [ ] Product truth and disclosure safeguards: preserve the real product's identity and key features, do not invent specifications, prices, endorsements, reviews, or performance claims; flag AI-generated scenes/voice and require user review before publishing.
- [ ] Image, audio, video, and document workflows through approved providers.
- [ ] Import/export for project data.
- [ ] Connected services with least-privilege permissions and just-in-time approval before private account access.\n- [ ] Email, messaging, and social inbox reading only after service/account-specific approval; sending and publishing require separate exact-action confirmation.
- [ ] Multi-device synchronization and conflict resolution.

### Free-only media implementation slice — 2026-12-27

- [x] Add an authenticated, server-side Cloudflare Workers AI FLUX.1 schnell image-generation endpoint. The model is fixed in code; prompts are bounded; provider credentials are never exposed to the browser.
- [x] Add a fail-closed free-plan gate: both `MEDIA_FREE_PLAN_CONFIRMED=true` and `MEDIA_GENERATION_ENABLED=true` are required. The daily D1 quota is capped at two images per owner and UTC day; missing quota storage fails closed.
- [x] Add migration `0025_media_usage_daily.sql` for the daily image quota. It is committed but has not been applied to any database.
- [x] Add Media Studio controls for image prompts and local image download; outputs remain in browser memory and are not uploaded automatically.
- [x] Add local photo brightness, contrast, and saturation correction with export; original files are not modified.
- [x] Add local slideshow-to-WebM video creation from user-selected still images, with portrait, square, and landscape formats.
- [x] Add basic local video brightness, contrast, saturation, and fixed center-crop correction with WebM export.
- [ ] Verify FLUX image inference on the owner's Cloudflare Workers Free account after the owner confirms the plan and explicitly enables the two environment flags; stay within the 10,000-neuron daily free allocation and do not upgrade or use paid fallback.
- [ ] Test the Media Studio workflows on the physical TECNO device and verify browser MediaRecorder/WebM compatibility, memory use, and thermal behavior.
- [ ] Implement advanced photo restoration (AI deblur, denoise, detail recovery, HDR, upscaling), frame-aware video enhancement, gyro/visual-motion stabilization, rolling-shutter correction, and audio-preserving transcode.
- [ ] Implement true AI text-to-video and image-to-video using a provider that is genuinely free, available without a card, and does not create usage charges. If no such provider is verified, keep this capability clearly unavailable rather than routing to paid fal.ai, Runway, or Replicate.
- [ ] Add secure private artifact persistence only after a no-card storage option is verified; current image/video outputs are downloaded locally and are not uploaded by these tools.

This is a code implementation milestone, not proof that the Worker is deployed, migration 0025 is applied, image inference has been run, or physical-device media exports have passed. The local slideshow is video creation from supplied images, not generative AI video. Basic color correction is not AI restoration or true stabilization.

## Phase 7 — Native camera intelligence and creative tools

- [ ] Native Android camera module using CameraX/Camera2 with a capability probe for each physical camera and stream combination.
- [ ] Real-time preview analysis for composition, focus, exposure, motion, and scene guidance without saving frames by default.
- [ ] High-quality photo pipeline with RAW/DNG capture only if supported by the selected camera and device firmware.
- [ ] Video capture profiles selected from actual supported output sizes, codecs, frame rates, stabilization modes, and dynamic-range profiles.
- [ ] Stabilization capability detection per camera/lens and capture profile; verify that stabilization is actually active in capture results instead of assuming a requested mode took effect.
- [ ] Still-image shake reduction using OIS where available, optional multi-frame alignment, gyro metadata where available, and AI deblur; preserve a no-generative option for faithful edits.
- [ ] Media enhancement pipeline with GPU/NNAPI acceleration where compatible, memory-aware tiling, thermal throttling, and cancellation.
- [ ] AI-assisted editing timeline with keyframes, subject tracking, masks, and reversible adjustments.
- [x] Initial campaign brief → storyboard draft → local downloadable JSON project and Markdown production brief.
- [ ] Full product-ad production pipeline: verified product/asset intake → concept/script → storyboard approval → image/video/audio generation → editing/mixing → format variants → quality review → downloadable rendered media.
- [ ] Brand workspace with reusable logos, colors, fonts, product facts, approved claims, disclaimers, and campaign templates; support batch creation and controlled creative variations.
- [ ] Campaign workspace with briefs, target audience, objective, budgets as user-entered planning data, deliverables, asset versions, review comments, and export history.
- [ ] Cost and render controls: estimate provider credits/storage/render time before jobs, allow resolution/quality tiers, show usage, and require approval before paid generation or cloud upload.
- [ ] Optional publishing integrations only after explicit account connection and a separate confirmation for each publish action; never auto-publish generated ads.
- [ ] Transparent quality labels: native capture, computational enhancement, generative reconstruction, and synthetic content must be distinguishable.
- [ ] Export presets for social platforms, messaging, archival quality, and storage-saving copies.

## Release gate

Before any production release: pass type checks, automated tests, security review, API smoke tests, mobile usability checks where applicable, and an explicit owner approval. No deployment is authorized by this roadmap.


## Durable campaign execution engine — implementation status

- [x] Typed job lifecycle for queued, leased, retry-wait, succeeded, failed, and cancelled work.
- [x] Bounded worker leases, stale-worker completion rejection, lease recovery, retry limits, and cancellation requests.
- [x] Stable idempotency-key builder separating generation and per-platform publishing jobs.
- [x] D1 migration for owner-scoped campaign jobs and redacted job-event metadata.
- [x] Provision D1 and apply the campaign job migration.
- [ ] Implement atomic conditional claims, queue/workflow consumers, dead-letter handling, and monitoring.
- [ ] Integrate generation, publishing, and temporary-asset cleanup workers only after approvals and official provider setup.

The code defines tested state transitions and a persistence schema; it does not activate a queue, render videos, publish posts, or delete files.

### Flexible-duration AI social video campaigns (planned)

- [ ] Accept any user-selected campaign duration: a number of days, weeks, calendar months, or years (for example, 3 days, 1 week, 6 months, or 1 year), with an optional explicit start/end date.
- [ ] Default to three distinct AI videos per calendar day for the entire requested duration. Calculate the exact total from the selected dates, including month lengths and leap years; e.g. 3 days = 9 videos, 7 days = 21 videos, and 30 days = 90 videos.
- [ ] If no niche is specified, propose a broad general niche, audience, and content pillars for owner review; if a niche is supplied (e.g. food), build the whole campaign around it.
- [ ] Generate a day-by-day content calendar with hooks, scripts, storyboards, captions, hashtags, CTAs, platform variants, and posting times in the owner's timezone.
- [ ] Batch-generate and quality-check videos with resumable, cancellable, idempotent jobs and transparent per-video status.
- [ ] Connect owner-authorized Facebook, TikTok, Threads, and Instagram accounts through official OAuth/API integrations; verify each platform's current publishing eligibility and format constraints.
- [ ] Require explicit approval of the exact date range, duration, calculated video total, niche, account destinations, 3-per-day schedule, total generation estimate/budget, and publishing plan before paid generation or bulk publishing.
- [ ] Schedule/publish only through authorized platform APIs; verify post IDs/permalinks and report unsupported or failed platform actions honestly.
- [ ] After each post is confirmed published, optionally delete only EPLER AI's temporary phone working copy; never delete original user footage/photos. Retain minimal campaign/post metadata and keep a recoverable copy for failed/unconfirmed posts.
- [ ] Provide pause, cancel, reschedule, retry, duplicate prevention, per-post review, audit history, and platform error handling.
- [ ] Respect platform policies, quotas, content rights, music/voice consent, ad disclosures, and generation-cost caps. Never guarantee views, virality, or sales.


## Social campaign automation — implementation status

- [x] Flexible campaign planning for days, weeks, calendar months, and calendar years, with three videos per day, optional niche auto-selection, platform selection, time-zone validation, and calendar-aware video totals.
- [x] Media Studio campaign planner interface connected to `POST /api/campaigns/plan`.
- [x] Social post lifecycle state machine requiring a verified platform post ID and HTTPS permalink before a post is marked published.
- [x] Cleanup eligibility gate: failed or ambiguous posts retain media; cleanup is eligible only after verified publication and remains a separate action.
- [x] D1 schema for owner-scoped social connections, campaign approvals, per-platform scheduled posts, idempotency, and audit events.
- [x] Provision D1 and apply migrations 0001–0012.
- [ ] Configure the EPLER owner bootstrap secret, encrypted token-vault key, and optional private object storage; test owner isolation.
- [ ] Implement official OAuth account connections and token refresh/revocation for each platform, subject to platform review and permissions.
- [ ] Implement queue/workflow scheduling, retry handling, duplicate prevention, and daily execution monitoring.
- [ ] Select and integrate a video generation provider after reviewing privacy, quality, region, and pricing; require budget approval before paid renders.
- [ ] Implement platform-specific publishing adapters, then verify post IDs/permalinks and test failure/timeout recovery.
- [ ] Implement cleanup of temporary generated working files only, after confirmed publication; never delete original phone media.

A checked item means code/schema is present in the development branch; it does not mean external accounts or Cloudflare resources have been configured or the feature is live.

- [x] Add a validated, revisioned media model catalog, authenticated read-only provider API health checks, a private routing endpoint, and a queued campaign video-job routing adapter. Paid dispatch remains disabled until the campaign approval and durable consumer gates are active.

- [x] Add pure exact-plan campaign approval validation, SHA-256 snapshot binding, owner/account/scope checks, budget ceilings, expiry/revocation handling, automated tests, and an unapplied D1 approval schema. Authenticated persistence and execution wiring remain pending.

- [x] Add owner-authenticated campaign approval/account/catalog/history/revocation APIs, mobile approval UI, catalog-bound model selection, persistent D1 approval writes, and a job authorization gate. Runtime activation still requires D1, Access, OAuth connections, and worker consumers.


## App permission implementation progress

The first permission-management foundation is present on the development branch:

- D1 schema for per-owner, per-provider, per-account, read-only permission requests, expiry, revocation, audit events, and registered task cancellation.
- Authenticated API routes to create requests, list permission history, approve pending requests, deny pending requests, and revoke active or pending grants.
- A permission-version guard that fails closed and rejects expired, revoked, mismatched-account, mismatched-provider, or out-of-scope data requests.
- A permission screen linked from the main workspace.

Still required before private account access can be enabled: deploy and integration-test EPLER owner authentication; implement official provider OAuth flows and encrypted server-side token storage; wire every provider read to a fresh permission/task-version check; add race-condition and provider-specific integration tests. D1 and migration 0007 are provisioned/applied. Revocation cancels registered tasks in the database, but cannot recall a request already accepted by an external provider. Sending and publishing remain separate capabilities and are not included in read grants. No account integration is active yet.


## In-app account connection hub

- [x] Add a searchable Connect Accounts screen for social networks, messaging, email, shopping/seller platforms, and other channels.
- [x] Add the hub to the main chat navigation.
- [x] Add a generic OAuth 2.0 authorization-code + PKCE foundation, one-time hashed state, owner-bound callback transactions, HTTPS endpoint validation, encrypted AES-256-GCM token/verifier storage, account listing, account-specific rename, and independent disconnect.
- [x] Enable Add account only for providers with a valid operator-supplied OAuth configuration; keep unconfigured providers disabled.
- [x] Enforce provider-configured account limits with a default target of three; never assume every provider permits three accounts.
- [x] Keep account linking separate from read, send, purchase, and publish permissions; disconnect revokes matching EPLER AI permission grants and cancels registered tasks.
- [x] Add an owner-scoped refresh endpoint with encrypted refresh-token rotation, bounded provider responses, and explicit reauthorization state on `invalid_grant`/`invalid_token`.
- [x] Enforce provider-specific connected-account capacity inside the same atomic D1 insert/upsert statement, preventing concurrent OAuth callbacks from exceeding the configured account limit.
- [x] Bound OAuth token and identity-profile JSON responses while streaming; reject oversized, malformed, or non-object provider payloads, with automated tests.
- [x] Add opt-in RFC 7009 provider token revocation on account disconnect when a provider's HTTPS revocation endpoint is explicitly configured; erase local credentials and revoke EPLER permissions first, then report remote revocation status. Test revocation endpoint validation.
- [ ] Implement provider-specific official OAuth adapters, provider-side revocation, and provider eligibility/review checks.
- [ ] Add account-specific permission scopes to every real provider read/action adapter and test the full lifecycle against official provider sandboxes.

The generic OAuth foundation is code only. D1 is provisioned and migrations 0001–0012 are applied, but EPLER owner authentication is not deployed, provider credentials are not configured, and no live provider accounts are connected. Provider-specific OAuth behavior and provider-side token revocation remain unfinished.


### Multi-account support per connected service

- [x] Show an independent account count and a default target capacity of up to three accounts for every listed service in the Connect Accounts catalog; keep Add account disabled until a real provider connector is configured.
- [ ] Implement provider-aware account limits from verified API capabilities and eligibility; three is the default target, not a promise that every provider permits three accounts.
- [ ] Store each authorized account as a separate connection with a stable provider account identity and a user-editable label; never fabricate connected accounts or infer account identity from a display name.
- [ ] Scope every permission grant, task, token, audit event, and action to the exact provider plus exact account; selecting one account must never silently authorize another account.
- [ ] Support adding, relabeling, refreshing, and disconnecting accounts independently; disconnecting one account must not revoke or alter sibling accounts.
- [ ] Enforce per-account OAuth state/PKCE, encrypted token storage, least-privilege scopes, token refresh/revocation, and reauthorization after revocation.

The current catalog displays a planned capacity of up to three accounts per service and zero connected accounts. Add-account controls remain disabled: no provider OAuth connection, account listing, or token vault is active yet.


- [x] Add one shared provider-identifier registry for all 20 services in the Connect Accounts catalog and use it to validate permission requests.
- [x] Expand the permission request screen to select any catalog service while keeping requests read-only and pending until explicit approval.
- [ ] Replace duplicated UI provider metadata with a generated/shared manifest and add contract tests that prevent the catalog, permission API, and provider adapters from drifting apart.


## Browser voice interaction — initial implementation

- [x] Add opt-in, tap-to-start browser speech recognition when the browser exposes the Web Speech API; place the transcript in the composer for review and manual sending.
- [x] Add tap-to-speak for the latest assistant response using the browser's local speech synthesis interface where available.
- [ ] Add a user-selectable voice inventory and preferred voice persistence; voice gender and language availability vary by device/browser and must not be assumed.
- [ ] Add native Android microphone permission handling and speech services with visible recording state, explicit stop, and on-device/cloud processing disclosure.
- [ ] Test microphone and speech behavior on the target TECNO device and supported browsers; provide typed-input fallback everywhere.

Voice input is not automatic: the user starts it, reviews the transcript, and presses Send. Browser speech recognition may use a browser/vendor speech service; users must review its privacy behavior. Spoken output is on-demand and uses the browser's available voice, not a guaranteed male voice.


### Saved account profile references
- [x] Add owner-scoped D1 storage for profile URLs and email identifiers, separate from OAuth-connected accounts.
- [x] Add a private API to list, save, and remove saved profile references.
- [x] Add Connect Accounts UI controls for Facebook, YouTube, Instagram, Threads, TikTok, Gmail, and Outlook profile references.
- [x] Validate HTTPS profile URLs against the provider's official domain and keep all records marked `saved_unverified` until OAuth succeeds.
- [x] Apply migration `0012_account_profile_references.sql` to D1; private profile writes require the EPLER owner session, which is not yet deployed.
- [ ] Add the user's initial profile references after private storage and authenticated access are active.

## EPLER-owned owner authentication — development implementation

- [x] Add a one-time first-owner enrollment API gated by a strong operator-configured Worker secret; registration is closed after the first owner is created.
- [x] Add PBKDF2-HMAC-SHA-256 password hashing with per-account random salts and 310,000 iterations; never store plaintext passwords.
- [x] Add opaque 256-bit random server-side sessions, SHA-256 token hashes in D1, seven-day expiry, and Secure/HttpOnly/SameSite=Strict host-only cookies.
- [x] Add same-origin enforcement for state-changing requests, logout/revocation, generic login errors, and IP-based failed-login throttling.
- [x] Route private missions, permissions, connections, account profiles, media routing, and media asset endpoints through the EPLER session owner check instead of Cloudflare Access identity.
- [x] Add a sign-in and one-time owner enrollment page; keep setup key out of source code and transmit it only in a request header.
- [x] Add an additive D1 migration for owner, session, login-limit, and one-time setup records.
- [x] Run TypeScript checks, unit tests, and Worker dry-run successfully in GitHub Actions; integration tests for browser cookies, login throttling, and session revocation remain pending.
- [x] Apply additive migration 0013 to D1 and verify all four authentication tables.
- [ ] Configure a strong one-time `BOOTSTRAP_SETUP_KEY` Worker secret; this requires an approved Worker configuration/deployment change.
- [ ] Perform first-owner enrollment over HTTPS, verify sign-in/logout/expiry and owner isolation, and then remove/rotate the bootstrap secret.
- [x] Add authenticated password change with current-password verification, distinct new-password validation, and revocation of all existing sessions.
- [x] Opportunistically purge expired sessions and stale login-throttle records; bound configured and supplied one-time bootstrap secret lengths.
- [ ] Add a safe account recovery procedure before treating authentication as production-ready.

This is a development-branch implementation, not a live authentication service. The deployed Worker has not been changed. Until migration 0013 and the code are deployed together and tested, private routes on the live service must not be considered authenticated by this new system. No email verification or self-service password recovery is implemented yet.


## Phase 8 — Financial intelligence, market research, and controlled trading

This phase covers research and analysis across global financial markets. It is a roadmap, not a claim that live market feeds, exchange connections, predictions, or trading are currently operational.

### Market coverage and learning

- [ ] Cover global stock markets, indices, ETFs, company fundamentals, earnings, valuation, dividends, sector rotation, and market cycles.
- [ ] Cover cryptocurrencies, Bitcoin, Ethereum, altcoins, tokenomics, on-chain activity, exchange flows, liquidity, and market structure.
- [ ] Cover memecoins and newly launched tokens, including holder concentration, deployer history where verifiable, liquidity locks, contract permissions, honeypot indicators, wash trading, coordinated promotion, and rug-pull risks.
- [ ] Cover forex, currency rates, interest rates, inflation, central-bank policy, macroeconomic releases, and cross-currency relationships.
- [ ] Cover commodities including precious and industrial metals, energy, and agricultural products; distinguish spot, futures, CFDs, and other instruments and their specific risks.
- [x] Add an authenticated Binance public spot-candle adapter (`GET /api/market/live-candles`) for crypto pairs, with bounded intervals/limits, response validation, timeout, provider provenance, and explicit unsupported-market errors; other asset classes still need licensed/provider-specific adapters.
- [x] Add an authenticated historical moving-average crossover backtest (`POST /api/trading/backtest`) with configurable capital, position fraction, fees, slippage, trade log, equity curve, drawdown, win rate, profit factor, and seeded Monte Carlo resampling; simulation assumptions and limitations are returned with results.
- [ ] Build a continuously updated financial knowledge base from licensed/authorized market feeds, exchange data, official filings, central-bank/statistical releases, reputable news, research, and public social-media signals.
- [ ] Track source provenance, timestamps, freshness, conflicts, reliability, and potential manipulation; never treat social-media claims as verified facts.
- [ ] Respect data-provider licenses, exchange terms, privacy, rate limits, and platform policies.

### Chart, price-action, and market-structure analysis

- [ ] Read OHLC candlesticks and bars, bodies, wicks, gaps, sessions, and volume across intraday through monthly timeframes.
- [x] Add an authenticated, analysis-only OHLCV endpoint (`POST /api/market/analyze`) with strict candle validation, EMA20/EMA50, RSI14, ATR14, 20-bar average volume/relative volume, recent range, and basic wick/body pattern descriptions; all responses are explicitly `no_trade` and execution-disabled. Unit tests added; CI verification pending.
- [ ] Recognize candle formations and multi-candle patterns, but validate them in market context rather than treating patterns as standalone signals.
- [ ] Analyze trend, swing structure, support/resistance, channels, breakouts, breakdowns, retests, volatility regimes, and false-breakout risk.
- [ ] Support indicators including moving averages/EMA/SMA, RSI, MACD, Bollinger Bands, VWAP, ATR, Fibonacci tools, and volume-based indicators with documented calculations.
- [ ] Analyze volume, order books, spread, depth, order flow, volume profile, liquidity zones, funding rates, open interest, basis, and liquidation data when available.
- [ ] Study SMC/ICT terminology (liquidity sweeps, fair-value gaps, order blocks, imbalances) as testable hypotheses, not guaranteed predictive methods.
- [ ] Perform multi-timeframe confluence analysis and flag repainting, look-ahead bias, survivorship bias, and delayed/incomplete feeds.
- [ ] Add chart-image understanding as a supplemental input; prefer structured exchange data for calculations and verify image-derived readings.

### Market and opportunity intelligence

- [x] Add an authenticated Binance crypto watchlist scanner (`GET /api/market/scan`) for up to 10 unique spot symbols, with heuristic indicator/volume alerts and research-only ranking; it always returns `no_trade` and explicitly does not present heuristic scores as calibrated probabilities.
- [ ] Expand the scanner to licensed stock, forex, commodity, memecoin-discovery feeds and include verified order-book depth, spread, funding, correlation, and event risk.
- [ ] Build an opportunity hunter that ranks research candidates with evidence, uncertainty, catalysts, downside scenarios, and reasons to reject.
- [ ] Monitor large on-chain transfers, exchange inflows/outflows, and institutional disclosures only where public, lawful, and attributable; do not infer intent from wallet size alone.
- [ ] Analyze news, earnings, economic calendars, central-bank decisions, geopolitical events, and social sentiment with event timestamps and source quality.
- [ ] Detect potential manipulation, pump-and-dump patterns, spoofing-like signals, wash trading indicators, scams, phishing, malicious token contracts, and suspicious liquidity changes; label detections as alerts, not proof.
- [ ] Build a financial knowledge graph connecting assets, issuers, sectors, currencies, commodities, macro events, supply chains, and verified relationships.

### Prediction, strategy research, and evaluation

- [ ] Use multiple independent analytical methods/models to generate and challenge forecasts; retain disagreement rather than forcing consensus.
- [ ] Report calibrated probability ranges, confidence, uncertainty, forecast horizon, evidence, assumptions, invalidation conditions, and adverse scenarios.
- [ ] Track prediction accuracy with out-of-sample evaluation, calibration, benchmark comparisons, and asset/timeframe segmentation.
- [ ] Build a strategy research laboratory for hypothesis creation, parameter testing, walk-forward validation, and reproducible experiment records.
- [ ] Backtest with realistic fees, spreads, slippage, latency, funding, borrow costs, liquidity limits, corporate actions, and execution assumptions.
- [ ] Add paper trading and shadow mode before any strategy can be considered for real-money eligibility.
- [ ] Use Monte Carlo and stress testing for drawdowns, gaps, volatility spikes, liquidity shocks, regime changes, and correlated losses.
- [ ] Detect overfitting, data leakage, look-ahead bias, regime drift, and strategy degradation; automatically suspend strategies that fail configured validation.
- [ ] Analyze both winning and losing decisions, including missed trades and no-trade decisions; never optimize solely for win rate while ignoring payoff and drawdown.
- [ ] Require versioned strategy approval and documented evidence before a strategy can be enabled for live trading.

### Capital protection and no-trade intelligence

- [ ] Default to research/monitoring only; no real-money trading unless the owner explicitly asks EPLER AI to trade.
- [x] Add an authenticated fail-closed pre-trade risk gate (`POST /api/trading/risk-check`) checking configured confidence, net reward after fees/slippage, minimum 2:1 net risk/reward, data age, independent sources, verified balance, validated strategy, liquidity, abnormal conditions, daily loss limits, and portfolio exposure; it only returns rejection or eligibility for separate owner confirmation and cannot execute orders.
- [ ] Extend the risk gate with venue-specific instrument rules, verified live account/portfolio data, correlated exposure aggregation, and independently validated probability calibration.
- [ ] Prefer no trade whenever data is stale, incomplete, conflicting, manipulated, illiquid, abnormal, or outside a validated strategy's operating conditions.
- [ ] Evaluate expected value, risk/reward, downside distribution, fees, spread, slippage, liquidity, volatility, correlation, and event exposure before proposing an order.
- [ ] Apply configurable per-trade, per-asset, portfolio, leverage, concentration, and daily/weekly loss limits; fail closed when limits cannot be verified.
- [ ] Calculate position size from available risk budget and stop/invalidation distance; never assume the entire available balance is spendable.
- [ ] Monitor liquidation distance and margin health for leveraged products; default to no leverage unless separately enabled and specifically confirmed by the owner.
- [ ] Support protective stop/exit planning where the venue and instrument support it, while explaining gaps, slippage, and stop execution limitations.
- [ ] Include portfolio diversification and correlation-aware allocation, cash/reserve guidance, and exposure aggregation across connected venues.
- [ ] Provide an emergency kill switch that blocks new orders and cancels eligible open orders; explain that it cannot guarantee cancellation of already-filled or venue-accepted orders.
- [ ] Never promise certainty, guaranteed wins, or zero losses. “Sure to win” is not a technically valid state; use evidence-based probabilities and uncertainty.

### Real-account connections and execution controls

- [ ] Connect supported exchanges/brokers only through official APIs/OAuth or documented API keys with least-privilege scopes; prefer read-only keys for initial balance/portfolio access.
- [ ] Separate account linking, balance/portfolio read access, trading permission, and each consequential order approval.
- [ ] Never request or expose passwords, seed phrases, private keys, or API secrets in chat; store supported credentials encrypted and allow independent revocation.
- [ ] Read balances, positions, open orders, fees, and account constraints only after account-specific permission is granted; show data freshness and source.
- [ ] Before every real order, present venue/account, instrument, side, order type, quantity, price/trigger, estimated notional, fees, slippage estimate, stop/invalidation, maximum planned loss, and key risks.
- [ ] Require explicit confirmation of that exact order immediately before submission; edits, retries, or replacement orders require renewed confirmation.
- [ ] Never withdraw, transfer, bridge, stake, lend, or move funds as a side effect of trading permission.
- [ ] Use idempotency/client order IDs where supported, reconcile order status with the venue, and handle timeouts without blindly duplicating orders.
- [ ] Verify fills, partial fills, cancellations, fees, and resulting balances from the venue; keep an immutable owner-visible audit trail.
- [ ] Provide per-venue and per-account permissions, independent disconnect/revocation, spending/exposure caps, and an emergency trading disable.
- [ ] Keep real trading disabled until official integrations, sandbox tests, security review, risk controls, and explicit owner enablement are complete.

### Financial dashboard and reporting

- [ ] Show actual available balance separately from total equity, reserved funds, margin, and unrealized P&L; label venue and last update time.
- [ ] Show positions, orders, realized/unrealized P&L, fees, asset allocation, concentration, correlations, drawdown, and risk exposure.
- [ ] Show market watchlists, screened opportunities, rejected opportunities, forecast ranges, confidence calibration, and forecast history.
- [ ] Show strategy/backtest/paper-trading results with sample size, timeframe, costs, drawdown, and out-of-sample status.
- [ ] Provide daily/weekly/monthly reports and alerts for risk limits, stale feeds, unusual activity, and strategy degradation.
- [ ] Allow export of reports and trade history; protect private account data and support retention/deletion controls.

### Delivery order and release gates

1. [ ] Reliable market-data adapters, source-quality/freshness checks, and historical data. (Initial Binance spot crypto candles are implemented; broader asset coverage and feed-quality aggregation remain.)
2. [ ] Chart/technical analysis and multi-market research dashboards.
3. [ ] Prediction evaluation, backtesting, paper trading, and strategy validation. (A first historical crossover backtest and Monte Carlo resampling endpoint are implemented; robust multi-strategy and persistent paper trading remain.)
4. [ ] Risk engine, no-trade gate, portfolio controls, audit trail, and kill switch.
5. [ ] Official read-only account connections and balance/position reconciliation.
6. [ ] Optional live order execution only after sandbox verification, security review, owner enablement, and exact per-order confirmation.

No trading provider is connected and no live trading is enabled by this roadmap entry. Exchange/broker availability, API permissions, instrument eligibility, data licensing, and local regulations must be verified individually. No development roadmap or model can eliminate financial loss.

## Advanced trading intelligence additions (2026-12-25)

The following modules make the owner's requested advanced trading capabilities explicit within Phase 8. The initial OHLCV analysis slice is now implemented in development code; remaining modules are planned work until implemented and tested.

- [ ] **Multi-market opportunity scanner:** continuously screen supported stock, crypto, memecoin, forex, and commodity markets; rank candidates using liquidity, volatility, relative strength, catalysts, fees, correlation, and event risk.
- [ ] **Independent AI research panel:** have separate analytical agents/models produce forecasts and challenge assumptions; preserve disagreement, cite evidence, expose uncertainty, and never treat model consensus as proof.
- [ ] **Whale and institutional activity monitor:** track verifiable public on-chain transfers, exchange flows, institutional filings/disclosures, and unusual volume; distinguish observed facts from inferred intent.
- [ ] **News and event intelligence:** connect timestamped market news, earnings, economic calendars, central-bank decisions, geopolitical events, and social sentiment with source reliability and manipulation checks.
- [ ] **Market manipulation and fraud defense:** screen for pump-and-dump patterns, wash-trading indicators, spoofing-like behavior, rug-pull risks, malicious token permissions, concentrated holders, and sudden liquidity removal; alert without presenting signals as conclusive proof.
- [ ] **Capital allocation optimizer:** evaluate cash reserves, diversification, asset correlations, concentration, risk budgets, and cross-account exposure; recommend allocations only within owner-configured limits.
- [ ] **Dynamic position sizing and execution-quality gate:** calculate size from verified balance and risk budget; reject orders with unacceptable spread, fees, slippage, depth, liquidity, latency, or market impact.
- [ ] **Strategy research and invention lab:** generate testable strategy hypotheses, compare alternatives, document assumptions, and require out-of-sample and walk-forward validation before promotion.
- [ ] **Simulation suite:** provide historical backtesting, paper/shadow trading, Monte Carlo simulations, and stress scenarios with realistic costs and execution constraints.
- [ ] **Forecast and strategy scorecards:** measure calibration, accuracy by asset and horizon, drawdown, expectancy, sample size, regime drift, and failure causes; suspend degraded strategies rather than silently adapting them for live use.
- [ ] **Financial knowledge graph:** connect verified assets, issuers, sectors, currencies, commodities, macroeconomic events, supply chains, and source-linked relationships.
- [ ] **Unified trading dashboard:** display venue-specific actual available balances, equity, reserved/margin funds, positions, orders, realized/unrealized P&L, fees, exposure, risk limits, forecasts and their historical accuracy, screened/rejected opportunities, and strategy/backtest/paper results.
- [ ] **No-trade and emergency controls:** make capital preservation the default; provide a prominent kill switch, configured loss/exposure limits, and fail-closed behavior whenever required data or controls cannot be verified.

These additions do not authorize automatic trading. The system remains analysis-only by default; every real order requires a user request and fresh confirmation of the exact order. It must never claim a trade is certain to win or that losses can be eliminated.

- [x] Add owner-scoped virtual paper portfolios with persistent virtual cash, long-only positions, weighted-average entry prices, order history, concurrency-guarded ledger updates, and public Binance spot reference prices. No exchange account or real order is used.
- [x] Add authenticated paper portfolio APIs: `GET/POST /api/paper-portfolios`, `GET /api/paper-portfolios/:id`, and `POST /api/paper-portfolios/:id/orders`; virtual-only balances are separate from real balances.
- [ ] Add licensed, production-approved stock, forex, and commodity data providers. Do not use unlicensed scraping or label indicative/reference rates as executable prices.
- [x] Add Twelve Data OHLCV adapter wiring for stocks, forex, and supported commodity symbols behind a server-side API-key secret; no credential is bundled, and no request is made until the owner configures the secret.

## Financial & trading app connection hub

- [x] Add Coins.ph, Maya, GCash, and additional exchange/broker entries to the in-app provider directory and shared provider allowlist.
- [x] Add a dedicated Financial & trading apps filter/category and fail-closed UI state: providers remain unavailable until their official integration is configured.
- [ ] Implement and security-review official provider-specific authorization for each eligible wallet, exchange, and broker; no scraping, password capture, or OTP collection.
- [ ] Add financial account read scopes and a clear account-specific permission summary; trading permission must be separate from read-only access.
- [ ] Keep withdrawal/transfer-out permissions disabled; separate approval is required for payments and all money movement.
- [ ] Add exact-order preview and confirmation, audit records, and exchange-specific risk checks before any real trade can be submitted.


## Financial permission ledger

- [x] Extend the permission API's read-only category allowlist for balances, transactions, positions/holdings, past order history, and market data.
- [x] Add financial providers to the permission request screen and expose the read-only financial scopes.
- [ ] Bind each requested permission to a provider-verified connected account ID rather than accepting a user-entered label as proof of account identity.
- [ ] Add provider integration enforcement that checks the active permission immediately before each account-data request.
- [ ] Implement separate exact-order confirmation and independent money-movement approval workflows; read grants never authorize trades or transfers.


- [x] Explicitly block financial provider IDs from the generic OAuth start, callback, and configured-provider listing paths; require dedicated reviewed provider adapters before enabling them.
- [ ] Implement separate provider-specific adapters, signature validation, account identity verification, least-privilege scopes, and credential revocation for each financial service.


## Read-only exchange connection implementation

- [x] Add server-side Binance HMAC-SHA256 signed API requests and verify account API restrictions before storing a key.
- [x] Add Bybit V5 HMAC-SHA256 signed requests and verify the API key reports read-only access before storing it.
- [x] Encrypt exchange API credentials with AES-256-GCM before storing ciphertext in D1.
- [x] Add in-app credential entry modal that submits directly to the same-origin HTTPS Worker and clears fields after submission.
- [x] Add explicit one-time balance read action with a five-minute exact-account permission and permission rechecks around the provider request.
- [ ] Add automated tests for signature vectors, provider permission rejection, credential encryption, and route ownership.
- [ ] Configure the Worker encryption secret and D1 binding in a future approved deployment; test with user-owned read-only API keys.
- [ ] Verify official Coins.ph partner/API account scope; implement only after confirming read-only wallet balance access.
- [ ] Evaluate Maya wallet-link eligibility separately from Maya merchant funding-account balance; do not conflate these products.
- [ ] Keep GCash unavailable until a supported official consumer account integration is documented and approved.


- [x] Add Coins.ph HMAC-SHA256 read-only key verification using the official API key information endpoint; require exactly the enabled `Read only` API type.
- [x] Add Coins.ph account identity verification and read-only crypto balance retrieval.

## Portfolio-aware crypto trading (development foundation)

- [x] Add owner-scoped schema for scheduled portfolio monitoring, exact-order proposals, and an audit trail (migration 0015).
- [x] Add strict schedule validation with bounded intervals (5 minutes to 24 hours), symbol allowlists, per-order value caps, daily loss caps, and maximum exposure.
- [x] Add fail-closed proposal construction that requires a verified connected account balance, fresh market data, and passing risk checks.
- [x] Proposals expire after five minutes and explicitly require confirmation of the exact order; the proposal engine cannot execute orders.
- [ ] Add scheduled Worker consumer and owner dashboard for portfolio snapshots, valuations, P/L, allocations, and alert history.
- [ ] Add provider-specific read-only portfolio normalization and pricing/valuation with freshness and unsupported-asset labels.
- [ ] Add separate trade-enabled provider adapters only after provider-specific permission review, granular account scopes, security tests, and explicit owner opt-in. Read-only API keys cannot place orders.
- [ ] Add exact-order confirmation endpoint, idempotency, exchange order-status reconciliation, cancellation, emergency pause/revoke, daily-loss lockout, and immutable audit records before any real execution.
- [ ] Add backtesting/walk-forward validation and calibrated forecast evaluation before a strategy can be considered eligible for real-money proposals.

**Safety boundary:** Scheduled jobs may monitor and prepare proposals only. No background job may submit a real buy or sell order. A proposal is not an order authorization; each real order requires a fresh explicit confirmation. Withdrawals, transfers, and payments remain disabled. Profit is not guaranteed.


## Repository, CI, and push-delivery audit (2026-12-25)

- [x] Keep all current work isolated on `epler-ai-foundation`; no merge to `main` or production deployment was performed.
- [x] Record the current GitHub comparison: The initial comparison was 622 commits ahead and 4 behind, with merge base `f1aa8b5b0c474d65cb58426420033fd39d6c8275`. Eight audit commits were then added to the development branch; the expected comparison after this documentation commit is 630 ahead and 4 behind. Re-check before any future synchronization. Do not perform a blind merge, rebase, or force-push; The four main-only commits were reviewed: their net file changes are limited to the CI workflow and roadmap; the development CI is stricter and includes retry handling, and the missing multi-account roadmap requirement is carried forward below. No blind merge, rebase, or force-push was performed.
- [x] Extend CI browser-JavaScript syntax checks to include `public/trading.js`.
- [x] Tighten FCM invalid-token handling: only delete a device registration when the Firebase response explicitly identifies the token as `UNREGISTERED`; generic HTTP 404 responses no longer cause token deletion.
- [x] Add tests for explicit `UNREGISTERED` responses and for generic `NOT_FOUND`, `INVALID_ARGUMENT`, and server-error responses.
- [x] Re-register an already opted-in native token when the market-alert page opens, so a token saved by Android after Firebase token rotation can be refreshed on the next visit. Sign-out continues to request owner-scoped server-side token removal and clears the local token only after successful removal.
- [x] GitHub Actions `verify` job completed successfully on audit commit `81254a61a127e743035826aa8434518ddabeaa0f`, including browser JavaScript syntax checks, `npm run check`, and `npm run test:run`.
- [x] Verify current development-branch CI run `51880273226` (head `ba8058e215c795ce8501a7809b799eef0352f751`): verification and Android debug APK jobs both completed successfully; the `epler-ai-android-debug` artifact was uploaded.
- [ ] Install and exercise the generated APK on the owner's TECNO device; CI compilation is not physical-device validation.
- [ ] Add an Android integration test for token refresh, opt-in, permission denial, sign-out removal, and notification tap behavior; current push unit coverage is limited to token validation and FCM error classification.
- [ ] Test the FCM flow on a physical Android device after Firebase app identifiers, server-side service-account credentials, D1 migration 0023, and the approved Worker deployment are available.
- [x] Resolve duplicate D1 migration prefixes by assigning unique ordered versions 0015–0024 and add a CI validator for uniqueness, continuity, and dependency order.
- [ ] Validate the complete sequence against a disposable development D1 database before applying it anywhere.
- [ ] Verify the deployed Worker has the `MEDIA_DB` binding; the repository Wrangler config declares it, but the live Worker configuration previously inspected did not expose it.
- [ ] Keep migrations 0015–0024 unapplied in production until the owner explicitly approves a release and the D1 binding/schema plan has been reviewed.

This audit is a development-branch record, not evidence of a passing CI run, live Firebase delivery, physical-device validation, or production activation.


## Multi-account connection hub — reconciled roadmap item

- [x] Carry forward the multi-account requirement documented in the main-branch-only roadmap update: the account hub should support multiple accounts per provider, targeting up to three by default where the provider permits it.
- [ ] Keep each account independently labeled and managed, with its own connection state, OAuth scopes, permission grants, expiry, and disconnect/revoke controls. Never inherit permissions from another account.
- [ ] Make account capacity provider-specific and configurable to respect official API/account limits rather than hard-coding three.
- [ ] Complete official OAuth/API setup, encrypted token storage, account persistence, account identity verification, and provider-specific authorization before enabling Add account.
- [ ] Test adding, switching, permission-isolating, and disconnecting multiple accounts for the same provider.

This requirement is a product/UI roadmap item, not evidence that any third-party account is connected. The current account hub remains a scaffold until official provider flows are configured and tested.


## Development branch audit — 2026-12-26

- The active development target is `epler-ai-foundation`; keep all non-production work on this branch.
- Branch comparison against `main` reports divergence: development is 630 commits ahead and 4 commits behind at the time of review. No merge, rebase, or force-update was performed because the divergent histories require a reviewed, conflict-aware reconciliation plan.
- Latest CI confirmation (2026-12-26, run `51880273226`, head `ba8058e215c795ce8501a7809b799eef0352f751`): verification and Android debug APK jobs both passed, and the debug APK artifact was uploaded. This confirms CI compilation only; physical TECNO installation and runtime checks remain open.
- Market-alert implementation and tests exist, including owner-scoped watchlists, closed-candle filtering, multi-timeframe scoring, stale-data rejection, and push-delivery queueing. FCM sender credentials and an end-to-end Firebase project/device test are still prerequisites; no live push delivery is claimed.
- D1 migration version collisions were resolved on the development branch with unique dependency-ordered filenames: 0015 portfolio trading, 0016 scheduled trading, 0017 Bybit testnet vault, 0018 trading authorizations, 0019 Bybit testnet order intents, 0020 trading authorization audit, 0021 Coins.ph order intents, 0022 market alerts, 0023 market-alert push, and 0024 Mission Commander progress. No production migrations were applied. Validate the ordered sequence against a disposable development D1 database before any deployment.
- Provider documentation is present for financial partner onboarding and connected services. Coins.ph, Maya, and GCash remain gated on official partner/API access and credentials; documentation and mock-only adapter tests do not establish live connectivity.
- Campaign planning, scheduling, approvals, execution, and cleanup have dedicated modules, migrations, and documentation. Treat actual social publishing and remote-account behavior as unverified until platform-approved credentials and integration tests are available.


## Mission Commander progress tracking

- [x] Add validated owner-scoped per-step progress states (pending, in progress, completed, skipped), with a single active step and ordered completion checks.
- [x] Persist manual progress in a separate `mission_progress` table and expose it through the authenticated mission API.
- [x] Derive queued/running/completed display status from saved progress; preserve cancellation and failure as terminal states.
- [x] Add UI controls to update and save each step's progress, gated until the owner explicitly approves the plan. Recording progress is manual bookkeeping only: it does not execute tasks, send messages, publish content, connect accounts, or perform external actions.
- [x] Require approved status at the API boundary as well as in the UI; enforce prerequisite ordering before a step can be active or completed.
- [ ] Apply migration `0024_mission_progress.sql` only after the full ordered migration plan has been tested against a disposable development D1 database. Do not apply to production without explicit approval.
- [ ] Verify progress API and UI against a migrated development D1 database; repository CI cannot establish live D1 migration state.


## Android companion interaction reliability

- [x] Return the companion to idle after Android speech recognition succeeds or is cancelled, avoiding a stuck listening state.
- [ ] Verify voice recognition, native TTS, 3D rendering, overlay permission flow, and background behavior on the owner's TECNO device. CI APK compilation is not a substitute for physical-device testing.


## Physical Android acceptance checklist

- [x] Add `docs/android-device-acceptance.md` covering installation provenance, sign-in/privacy, chat/offline recovery, voice, TTS, companion avatar states, floating overlay, Memory Vault, and Mission Commander approval/progress checks.
- [ ] Execute the checklist on the owner's TECNO Camon 50 Ultra and record actual results. A CI APK build is not a substitute for device testing.

## Android emulator CI repair and authentication route coverage — 2026-12-27

- [x] Diagnose emulator boot failure: the Ubuntu runner's `/dev/kvm` existed but the runner user lacked permission; software CPU emulation was not a reliable fallback.
- [x] Grant the ephemeral GitHub Actions runner access to `/dev/kvm` and explicitly enable hardware acceleration for the emulator job.
- [x] Make the emulator smoke script POSIX-shell compatible; the action executes its script with `/bin/sh`, so Bash-only `pipefail` and multi-line shell conditionals were removed.
- [x] Verify the APK installs, the Android process remains alive, `MainActivity` is resumed, and no fatal app crash is present; upload emulator logcat and screenshot evidence.
- [x] Add route-level authentication lifecycle tests for first-owner bootstrap, password hashing, secure cookies, login, session lookup, password change, and revocation of prior sessions.
- [x] Verify all four CI jobs (unit/type checks, Android APK build, Preview HTTP smoke, and Android emulator smoke) pass on commit `5d0e30b7261965943a631734ea60a7b7522c926e`, run `51993008784`.
- [ ] Install the generated APK on the owner's TECNO Camon 50 Ultra and execute the physical-device acceptance checklist; emulator success does not establish hardware-specific behavior.


## Media Studio enhancement stages — 2026-12-27

- [x] Add local photo sharpening with a bounded unsharp-mask pass, adjustable from zero to a conservative maximum.
- [x] Add local spatial noise smoothing with an adjustable blend against a lightly blurred copy.
- [x] Keep brightness, contrast, saturation, sharpening, and smoothing in the browser; selected photos are not uploaded.
- [x] Cap the processing canvas at 2048 pixels on the longest edge to bound phone memory use.
- [ ] Add automated image-processing quality tests and benchmark memory/time on the TECNO Camon 50 Ultra.
- [x] Add optional original-audio capture for local video export with explicit opt-in and browser capability detection; browsers without a capturable audio track fall back to silent output.
- [ ] Add real motion stabilization, frame-aware denoising, and audio-preserving transcode only after selecting a genuinely free implementation and testing performance on Android.
- [x] Add FLUX.2 Klein image editing behind the same explicit Workers Free plan gates and shared daily image quota; validate JPEG dimensions below 512 × 512 and label output as generative editing that may change image details, not faithful restoration.
- [ ] Verify true text-to-video or image-to-video on a genuinely free, no-card service; otherwise leave generative video unavailable and keep local slideshow creation clearly distinguished.
- [ ] Validate all media workflows on a physical TECNO device; emulator and browser syntax checks are not device acceptance.

- [ ] Run the complete CI pipeline against the final AI-edit commit after the stale Workers AI TypeScript model catalog mismatch is repaired; the earlier run failed at type-check before the cast fix and must not be counted as a pass.
- [ ] Verify actual FLUX.2 inference only after a confirmed Workers Free configuration, the D1 quota migration, and an approved non-production test deployment; no live inference or production activation has occurred.


### Additional local video processing stage

- [x] Add optional per-frame spatial noise smoothing and unsharp-mask sharpening to local video correction.
- [x] Bound video processing to a maximum 960px width and 24fps to reduce thermal and memory pressure on Android phones.
- [x] Keep these filters disabled by default; original video remains unchanged and no video is uploaded.
- [ ] Add browser-level media processing tests with synthetic frames and validate export/audio-track behavior across supported Android browsers.
- [ ] Test sustained 1–3 minute clips on the TECNO Camon 50 Ultra for memory, thermal throttling, audio sync, and output playback.
- [ ] Implement true motion stabilization and temporal denoising only if a free, local, Android-capable implementation meets performance and quality tests.


- [x] Add client-side input guards for phone memory safety: photo under 25 MB, slideshow photos under 20 MB each and 120 MB combined, video under 250 MB and no longer than 3 minutes.
- [ ] Verify the file-size and duration guards with browser tests and exercise realistic memory pressure on physical TECNO hardware.


## AI Audio & Subtitle Studio — staged free-only implementation

- [x] Add device/browser speech synthesis narration preview with selectable installed voices and speed control; availability depends on installed Android/browser voices.
- [x] Add script-to-subtitle cue generation with estimated timings and SRT/WebVTT export.
- [x] Add locally synthesized original instrumental background music and simple sound-effect WAV generation using Web Audio; no external provider, upload, or paid API.
- [x] Add local Web Audio mixing of a user-selected narration recording and generated background music into slideshow WebM exports, with separate voice/music gain controls.
- [ ] Add gain automation/fades and integrate the same audio mixer into corrected source-video exports while preserving original audio.
- [ ] Add genuine speech-to-text transcription for uploaded audio/video, with an offline-first model evaluation and explicit disclosure if a browser/cloud recognizer is used.
- [x] Add subtitle burn-in for the current cue timeline on locally rendered slideshow exports, with bounded two-line caption layout.
- [ ] Add editable per-cue timing controls and validate recognition timing accuracy and caption readability on Android.
- [ ] Add subtitle translation using a verified free local/offline model; do not enable metered or paid translation services.
- [ ] Add multilingual voice selection and verify speech playback on Android.
- [ ] Add automated audio/subtitle tests for WAV validity, long scripts, Unicode, SRT/WebVTT timing, and MediaRecorder audio-track behavior.
- [ ] Validate generated audio playback, memory use, export sync, and subtitle readability on the TECNO Camon 50 Ultra.
- [ ] Keep AI voice cloning, paid TTS, paid music generation, and paid transcription providers disabled under the owner's free-only policy.

This stage provides browser-device voice preview, optional browser speech recognition, estimated cue timing, local music/SFX synthesis, local narration-file mixing into slideshow WebM, and caption burn-in for current cues. It does not record browser speech synthesis into the video, guarantee offline recognition, translate captions, or guarantee recognition timing; review all captions before publishing.


### Live speech transcription increment — 2026-12-27

- [x] Add optional microphone-based speech transcription using the browser's native SpeechRecognition API when available.
- [x] Support English, Filipino, Japanese, Arabic, Korean, and Spanish recognition locale selection.
- [x] Append recognized final phrases to the narration script and generate downloadable SRT/WebVTT caption cues.
- [x] Make browser/provider limitations explicit: speech recognition may transmit microphone audio to the browser vendor's recognition service and is not guaranteed offline; no paid EPLER provider or paid fallback is configured.
- [ ] Add editable per-cue timing controls and validate transcription accuracy and locale support on Android browsers.
- [ ] Implement an offline speech-to-text model only after a free, redistributable, Android-compatible model and its device resource requirements are verified.

- [x] Add unit coverage for subtitle sentence splitting, monotonic cue timing, Unicode text, SRT/WebVTT formatting, and empty input.


### Media Studio continuation — 2026-12-27

- [x] Harden the local audio mixer: detect Web Audio support, avoid constructing an AudioContext when no mix sources are selected, bound gain values, and provide idempotent cleanup.
- [x] Add optional source-video audio capture to corrected WebM exports when the browser exposes a capturable media-element audio track.
- [x] Add optional separate narration/music mixing to corrected source-video exports; original audio remains a separate opt-in track.
- [x] Add optional current-cue subtitle burn-in to corrected source-video exports, in addition to slideshow caption burn-in.
- [x] Add editable subtitle cue start/end times and text, cue removal, and SRT/WebVTT file import.
- [x] Extract SRT/WebVTT parsing into a pure module and add tests for timestamp precision, cue identifiers, Unicode, malformed cues, and reversed intervals.
- [x] Add a local script-to-storyboard planner with editable scene narration, visual direction, shot type, duration, transition notes, reordering, removal, and JSON/CSV export.
- [x] Label the storyboard planner accurately as a deterministic rule-based draft, not generative AI; scripts remain in the browser.
- [x] Add unit tests for storyboard sentence splitting, shot suggestions, duration bounds, scene cap, and CSV escaping.
- [ ] Add browser-level tests with synthetic audio/video streams to verify actual MediaRecorder output tracks, source-audio preservation, audio mixing, and subtitle rendering.
- [ ] Verify WebM codec/Opus track behavior across supported Android browsers and test the audio mixer on the TECNO Camon 50 Ultra.
- [ ] Add gain automation/fades and investigate safe synchronization when narration is shorter or longer than the video.
- [ ] Evaluate a free, redistributable offline speech-to-text model for Android; do not claim offline recognition until model, licensing, size, and device performance are validated.
- [ ] Add subtitle translation only after a free, redistributable local/offline model is selected and tested.
- [ ] Verify all media editing workflows on a physical TECNO device. CI syntax/unit/emulator results are not hardware media acceptance.
- [ ] Keep genuine text-to-video/image-to-video generation unavailable unless a no-card, genuinely free provider or performant local model is verified; do not route to paid trials or metered fallbacks.

Implementation note: source-video audio capture and mixed-track export depend on browser captureStream, Web Audio, and MediaRecorder support. When unsupported, the UI reports that audio could not be captured; no upload or paid service is used. This code is not yet verified by browser integration tests or on the physical phone.


### Media transition and audio finishing — 2026-12-27

- [x] Add slideshow transition selection: cut, crossfade, fade through black, and wipe.
- [x] Add configurable transition duration with bounds relative to each slide's duration; the final slide does not transition into a nonexistent scene.
- [x] Render transition frames locally in the slideshow canvas while retaining title and subtitle overlays.
- [x] Add unit tests for transition start timing, progress clamping, supported modes, cut behavior, final-scene behavior, and duration bounds.
- [x] Add gentle audio mix fade-in and duration-aware fade-out for narration/music in slideshow and corrected-video exports, preserving separate source gains.
- [x] Load the media editor as an ES module and include the transition module in CI syntax checks.
- [ ] Add browser integration tests using synthetic video/audio streams to verify actual encoded transition frames, WebM audio tracks, audio fade behavior, and source-audio preservation.
- [ ] Verify transition rendering, audio fades, export playback, and memory/thermal behavior on the TECNO Camon 50 Ultra.
- [ ] Add editable slide ordering and per-slide duration controls after the transition renderer is validated on Android.


### Media export diagnostics and on-device validation — 2026-12-27

- [x] Add a browser-local Media Studio self-test that creates a synthetic canvas video and generated Web Audio tone, records a WebM with an audio-capable codec, and makes no network media requests.
- [x] Inspect the actual encoded WebM EBML Tracks metadata to confirm that both video (TrackType 1) and audio (TrackType 2) tracks exist; fail rather than silently accepting a video-only result.
- [x] Verify the recorded WebM decodes to playable video frames and report codec, output size, elapsed test time, and approximate JS heap when the browser exposes it.
- [x] Add unit tests for WebM track parsing, silent-video detection, malformed/truncated files, and unknown-length Segment headers used by streaming recorders.
- [x] Add CI syntax checks for the diagnostic and WebM parser modules.
- [ ] Run the Media Studio self-test on the TECNO Camon 50 Ultra and record WebView/Chrome version, codec support, audio/video track results, playback, memory, and elapsed time.
- [ ] Validate real user-selected video exports with original source audio plus optional narration/music, including WebM playback and subtitle overlays.
- [ ] Capture phone thermal and memory observations for representative 1–3 minute clips before raising export resolution or frame-rate limits.
