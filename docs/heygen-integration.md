# HeyGen integration for EPLER AI

## Confirmed account state (2026-12-27)
- Connected HeyGen Computer workspace: Free.
- Account reported 1 remaining video allowance and 1 digital-twin allowance, reset 2026-12-31.
- Do not consume the remaining video allowance as an integration test.

## Two distinct connection paths
1. HeyGen Computer in ChatGPT uses connected-account authorization and the HeyGen web-plan allowance. It is usable by the ChatGPT-connected tool, but does not supply an OAuth token or API key to EPLER AI's Cloudflare Worker. Never extract or proxy ChatGPT connector credentials.
2. A direct external application such as EPLER AI requires its own HeyGen API integration using an API key in the X-Api-Key header. Its pay-as-you-go credits are separate from the web/HeyGen Computer allowance, and the minimum top-up is USD $5.

## Free-only product boundary
The user's standing EPLER AI rule is free-only: no paid services, metered APIs, subscriptions, or charges. Therefore:
- Direct HeyGen API must remain disabled until the user explicitly changes the no-paid-services policy and approves API spending.
- Do not request, store, or configure an API key under the current policy.
- Do not purchase API credits, upgrade the plan, or enable auto-reload.
- A future video created through HeyGen Computer in ChatGPT is a separate user-initiated operation that consumes the user's remaining HeyGen plan allowance. The remaining free video must not be consumed as an integration test.
- No generation, digital-twin creation, voice cloning, upload, API key creation, deployment, migration, or production change is performed by this branch.

## Intended provider design
Implement a server-side HeyGen provider behind the existing MediaProvider contract. Capabilities planned:
- Avatar presenter / talking-head videos.
- Text-to-video, image-to-video and reference-to-video when available on an authorized plan.
- Voice and lip-sync only after consent for any real person's face or voice.
- Async job status, completed result retrieval and secure downloads.
- Plan/credit preflight, hard zero-spend guard, owner-scoped jobs, explicit per-job approval, rate limits and private artifact storage.
- Idempotency-Key for create requests; never resubmit a create request to check status.
- Optional webhooks with signature verification and idempotent event handling.

## API lifecycle
- Use v3 only; HeyGen says v1 and v2 support ended 2026-10-31.
- Text/image/reference video generation: POST /v3/models/videos; status GET /v3/models/videos/{video_id}.
- Avatar video: POST /v3/videos; status GET /v3/videos/{video_id}.
- Keep any HEYGEN_API_KEY in Worker secrets only after separate authorization. Never expose it in browser code, Android assets, project exports, logs, or user-facing status.

## Current implementation blockers
1. ChatGPT HeyGen Computer authorization cannot be reused by EPLER AI's Worker.
2. No external HeyGen OAuth handoff/token flow is configured in this repository.
3. Direct API use requires separately billed API credits and is incompatible with the current free-only rule.
4. Media job durability, provider health, private artifact storage and app permission checks must be integrated before safe rendering.

## Official references
- API pricing and credits: https://help.heygen.com/en/articles/10060327-heygen-api-pricing-credits-explained
- API video generation v3: https://developers.heygen.com/docs/reference/create-heygen-video
- Video generation status v3: https://www.heygen.com/docs/reference/get-heygen-video
- API webhooks: https://developers.heygen.com/docs/webhooks
- API key management: https://platform.heygen.com/api-keys
