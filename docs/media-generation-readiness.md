# Media generation readiness and free-only implementation

## Verified project state

- The deployed `epler-ai` Worker currently exposes the Workers AI (`AI`) and static assets bindings. The deployed architecture inspection did not show a deployed D1 or R2 binding.
- The repository Wrangler configuration declares `MEDIA_DB`, but a declaration in source configuration is not proof that the currently deployed Worker has that binding.
- The Cloudflare account has D1 databases named `epler-ai-db` and `epler-ai-preview`. They are not shown as bindings on the currently inspected deployed Worker.
- R2 is not enabled for the account. Cloudflare returned an instruction to enable R2 in the dashboard. This project must not enable it automatically because storage setup can require account-level billing configuration.
- The Worker already has a Workers AI binding. Cloudflare documents FLUX.1 schnell (`@cf/black-forest-labs/flux-1-schnell`) as a text-to-image model.
- Cloudflare currently documents a 10,000-neuron daily free allocation for Workers AI. On a Workers Paid account, usage above that allocation is billable. Therefore this allowance alone does not prove that this user's account can never incur charges.

## Free-only gates

1. Do not activate remote image inference until the account's Workers plan and billing behavior have been confirmed as compatible with the owner's strict no-charge requirement.
2. Do not impose an artificial per-owner daily image quota. Respect the model provider's own account-level allowance, rate limits, and failure responses; never bypass them or fall back to a paid provider.
3. Keep fal.ai, Runway, and Replicate adapters disabled. Their existence is not evidence of free access or free credits.
4. Do not enable R2, create a paid subscription, configure a billing method, or deploy account changes without separate explicit owner approval.
5. A generated image may be returned as a one-time response only after the free-only gate is established; durable private asset storage remains blocked until an approved storage design is provisioned.

## Implemented free local video composition

`public/media-renderer.js` creates a WebM video in the user's browser from the editable storyboard and optional locally selected reference images. It uses Canvas capture and MediaRecorder; source files stay in the browser and are not uploaded. It does not call an AI video model and must be described as a local video composer, not text-to-video generation.

## Remaining genuine AI-generation blockers

- Image: confirm the account's no-charge billing configuration before enabling FLUX inference. EPLER AI adds no artificial per-user daily cap; Cloudflare's shared free allocation remains a hard provider limit.
- AI video: no verified, no-charge hosted text-to-video API is currently approved for this project. Keep paid adapters disabled; revisit only when a genuinely free model/runtime is verified for the target Android device or a free hosted tier with hard no-charge limits is confirmed.
- Persistent media: deployed D1 binding and private object storage are not yet active. R2 enablement requires an owner decision and may involve billing configuration.
- Production: no Worker deployment, production D1 migration, R2 activation, or provider request is performed by this change.


## Bounded Cloudflare FLUX image path (development branch)

A development-only implementation now exists on `epler-ai-free-image-generation`:

- Uses Cloudflare-hosted `@cf/black-forest-labs/flux-1-schnell` through the existing Workers AI binding.
- Authenticated endpoint: `POST /api/media/generate-image`.
- Requires both `MEDIA_FREE_PLAN_CONFIRMED=true` and `MEDIA_IMAGE_GENERATION_ENABLED=true`; both default to off.
- No EPLER AI per-owner daily quota is enforced. Cloudflare's account-level free allocation and provider rate limits still apply; these are not unlimited.
- Uses four inference steps, validates prompt length, returns a one-time JPEG data URI, and does not persist images or invoke any paid-provider fallback.
- No image-usage migration or quota table is required.- The Media Studio UI remains disabled until the readiness endpoint confirms all gates.

The Cloudflare Workers AI free allocation is shared at account level (10,000 Neurons per day as documented on 2026-12-23). On Workers Free, usage beyond that allocation fails; on Workers Paid, overage is billable. Therefore the app feature flag must only be enabled after the owner independently confirms the account is on Workers Free and understands that the free account-wide allocation is shared with other Workers AI features. This code does not inspect or change the account billing plan.

## AI video status

No video model is enabled by this branch. Current Cloudflare AI catalog entries for text-to-video are third-party provider models, not the Cloudflare-hosted FLUX image path. Their pricing/free eligibility must be verified individually; no provider is activated here. Local WebM composition remains available and is not described as AI video generation.


## Video-generation provider review (27 December 2026)

The strict free-only policy was checked against current official provider documentation:

- **Hugging Face Inference Providers:** its official text-to-video guide requires inference-provider credits. The guide says credits are included with PRO, Team, and Enterprise plans or can be purchased. This is not a verified no-cost production route, so EPLER AI must not integrate it as a free provider.
- **Hugging Face ZeroGPU Spaces:** existing public ZeroGPU Spaces can be tried free by users, but usage is quota/queue controlled. Hosting a ZeroGPU Space on a free personal account has eligibility conditions (verified email and account older than 30 days) and is not a guaranteed API or production SLA. This may be used for manual experiments only; do not build a critical campaign pipeline around a public demo.
- **Open-weight video models:** model weights may be available without a license fee, but inference still requires GPU hardware, electricity, storage, and compatible software. The target TECNO Android phone is not assumed to have sufficient GPU/thermal capacity for full text-to-video inference.
- **Cloudflare Workers AI:** the documented daily 10,000-Neuron allowance is shared at account level. Requests above it fail on Workers Free, but Workers Paid usage above the allowance is billable. The current video catalog includes third-party providers with per-second prices; these are excluded from this project's strict no-charge route.

### Current supported video path

The Media Studio local composer now supports:
- vertical 9:16, landscape 16:9, and square 1:1 output;
- 2–8 seconds per storyboard scene;
- subtle pan/zoom movement across supplied reference images;
- local browser rendering to WebM and download, without uploading source assets.

This is still **storyboard animation/composition**, not AI text-to-video or generative image-to-video. The browser renderer does not synthesize new moving scenes, speech, or music. Hosted AI video remains disabled until an official provider can guarantee a usable free tier with enforceable no-charge limits, acceptable queue reliability, and an integration path compatible with owner-scoped security.

References:
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Hugging Face text-to-video inference prerequisites: https://huggingface.co/docs/inference-providers/guides/text-to-video
- Hugging Face ZeroGPU quota and hosting eligibility: https://huggingface.co/docs/hub/spaces-zerogpu


## AI-image-assisted storyboard video workflow (Dec 27, 2026)

The Media Studio now supports a practical AI-assisted video path without a paid video API:
1. Build the editable campaign storyboard.
2. When the owner has enabled the gated Cloudflare FLUX image route, select **Generate AI images for every scene**. The browser sends one authenticated image request per storyboard scene and shows each returned frame.
3. Render the storyboard locally to WebM. The renderer prioritizes generated frames in storyboard order, then uses any local reference images as additional material.
4. Download the resulting WebM from the browser.

This produces a video assembled from AI-generated still frames with local pan/zoom and text overlays. It is **not** model-generated motion footage, AI lip-sync, or true text-to-video. The project applies no daily generation quota or per-user attempt counter. Cloudflare account-level free allocations, model availability, and request limits still apply; no attempt is made to bypass provider limits or invoke paid fallback. If the provider allowance is exhausted, the request fails transparently and no paid service is called.
