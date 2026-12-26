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
2. If image inference is later enabled, enforce an application quota, fail closed when usage state is unavailable, and never fall back to a paid provider.
3. Keep fal.ai, Runway, and Replicate adapters disabled. Their existence is not evidence of free access or free credits.
4. Do not enable R2, create a paid subscription, configure a billing method, or deploy account changes without separate explicit owner approval.
5. A generated image may be returned as a one-time response only after the free-only gate is established; durable private asset storage remains blocked until an approved storage design is provisioned.

## Implemented free local video composition

`public/media-renderer.js` creates a WebM video in the user's browser from the editable storyboard and optional locally selected reference images. It uses Canvas capture and MediaRecorder; source files stay in the browser and are not uploaded. It does not call an AI video model and must be described as a local video composer, not text-to-video generation.

## Remaining genuine AI-generation blockers

- Image: confirm the account's free-only billing mode and implement a durable per-owner quota before enabling FLUX inference.
- AI video: no verified, no-charge hosted text-to-video API is currently approved for this project. Keep paid adapters disabled; revisit only when a genuinely free model/runtime is verified for the target Android device or a free hosted tier with hard no-charge limits is confirmed.
- Persistent media: deployed D1 binding and private object storage are not yet active. R2 enablement requires an owner decision and may involve billing configuration.
- Production: no Worker deployment, production D1 migration, R2 activation, or provider request is performed by this change.


## Bounded Cloudflare FLUX image path (development branch)

A development-only implementation now exists on `epler-ai-free-image-generation`:

- Uses Cloudflare-hosted `@cf/black-forest-labs/flux-1-schnell` through the existing Workers AI binding.
- Authenticated endpoint: `POST /api/media/generate-image`.
- Requires both `MEDIA_FREE_PLAN_CONFIRMED=true` and `MEDIA_IMAGE_GENERATION_ENABLED=true`; both default to off. It also requires the existing D1 binding for owner-scoped quota accounting.
- Limits each owner to five generation attempts per UTC day. Failed attempts count toward the cap so retries cannot bypass it.
- Uses four inference steps, validates prompt length, returns a one-time JPEG data URI, and does not persist images or invoke any paid-provider fallback.
- Adds migration `0025_media_image_generation_usage.sql`; it has not been applied to any database.
- The Media Studio UI remains disabled until the readiness endpoint confirms all gates.

The Cloudflare Workers AI free allocation is shared at account level (10,000 Neurons per day as documented on 2026-12-23). On Workers Free, usage beyond that allocation fails; on Workers Paid, overage is billable. Therefore the app feature flag must only be enabled after the owner independently confirms the account is on Workers Free and understands that the free account-wide allocation is shared with other Workers AI features. This code does not inspect or change the account billing plan.

## AI video status

No video model is enabled by this branch. Current Cloudflare AI catalog entries for text-to-video are third-party provider models, not the Cloudflare-hosted FLUX image path. Their pricing/free eligibility must be verified individually; no provider is activated here. Local WebM composition remains available and is not described as AI video generation.
