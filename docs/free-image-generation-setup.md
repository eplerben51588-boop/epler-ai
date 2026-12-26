# Image generation setup and activation

Image generation has no artificial per-user daily quota in EPLER AI. The provider still enforces its own account-wide free allowance, rate limits, model availability, and request constraints. EPLER AI must never bypass those limits or switch to a paid provider automatically.

## Model and request behavior

- Model: Cloudflare-hosted `@cf/black-forest-labs/flux-1-schnell`.
- Input: one text prompt, maximum 2,048 characters.
- Inference: four steps, fixed by the server.
- Output: one-time JPEG data URI; no private asset persistence or social publishing.
- No EPLER AI per-user daily image quota or usage counter.

## Mandatory no-charge gates

The endpoint refuses generation unless both are true:

1. Worker variable `MEDIA_FREE_PLAN_CONFIRMED` is exactly `true`, after the owner verifies the Cloudflare account's billing configuration.
2. Worker variable `MEDIA_IMAGE_GENERATION_ENABLED` is exactly `true`, after the owner explicitly enables image generation.

Cloudflare Workers AI's free allocation is account-wide and shared with other AI usage; it is not unlimited. On a free account, requests may fail after the free allocation is exhausted. A paid account or paid fallback can incur charges. This application does not independently verify account billing mode. Never enable the feature without checking the account plan and billing behavior in Cloudflare Dashboard.

## Safety and rollout

1. Review the Cloudflare account plan, Workers AI allowance, and billing settings.
2. Keep both feature flags off until the no-charge configuration is verified.
3. Test authentication, prompt validation, provider failure handling, and the no-paid-fallback behavior in a preview environment.
4. Do not deploy to production or change production configuration without explicit owner approval.

## Video status

The browser workflow can generate a still image for each storyboard scene through the gated FLUX route, then compose the ordered images into a local WebM with camera movement and scene copy. This is AI-image-assisted storyboard video, not model-generated moving footage or true text-to-video. No dependable hosted text-to-video provider with guaranteed no-charge inference has been verified. Do not bypass provider limits or use paid fallbacks.
