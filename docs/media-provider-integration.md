# EPLER AI Media Provider Integration

## Current implementation

The API exposes `GET /api/media/capabilities`. It reports the current media studio mode and explicitly marks image, video, and audio generation as unavailable until a provider is configured.

The browser media studio can:
- Build a campaign brief and editable storyboard.
- Preview selected image and video files locally in the current browser session.
- Include selected file names, MIME types, and sizes in the exported project manifest.
- Export a JSON project and Markdown production brief.

Selected media files are not uploaded, embedded in the JSON manifest, or sent to a third party. The current browser preview is temporary and is cleared when the page is reset or closed.

## Provider adapter contract

Implement each provider behind a server-side adapter that declares:
- Supported media kinds and operations.
- Accepted input MIME types, maximum input sizes, and output formats.
- Supported aspect ratios, duration limits, resolutions, languages, and reference-image controls.
- Regional availability, pricing model, estimated cost, and retention policy.
- Asynchronous job creation, status polling/webhooks, cancellation, and result retrieval.

Provider credentials must be stored as Cloudflare Worker secrets. Never place API keys in HTML, JavaScript bundles, project exports, or client-visible responses.

## Render job lifecycle

1. Authenticate the owner and authorize access to the campaign.
2. Validate file types, byte sizes, dimensions, duration, and user-supplied project data.
3. Show provider, data handling, estimated cost, and expected output before asking for approval.
4. Obtain explicit approval for paid generation and explicit consent before private assets are uploaded.
5. Create an idempotent durable job record and enqueue work.
6. Upload source assets to private object storage using scoped, short-lived upload/download URLs.
7. Call the selected provider from the server-side adapter; store provider job IDs and provenance.
8. Poll or receive verified callbacks; validate result files before making them available.
9. Save generated assets to the user's private artifact area and expose a download action.
10. Support cancellation, bounded retries, timeout handling, deletion, and export of source/project assets.

## Required infrastructure before production rendering

- Authentication and per-user authorization.
- Durable job storage (for example, D1 plus Queues/Workflows or Durable Objects where justified).
- Private object storage (for example, R2) with lifecycle and deletion controls.
- Provider credentials and a server-side adapter.
- Quotas, rate limits, abuse controls, and cost ceilings.
- Webhook signature verification and idempotency protection.
- Progress/status API and secure artifact downloads.

Do not accept long-running render requests as successful until durable job creation and provider acceptance are confirmed. Do not report a render as complete until the output object has been verified.

## Security and quality requirements

- Allowlist MIME types and inspect actual file signatures; never trust filename extensions alone.
- Enforce upload limits, timeouts, decompression limits, and safe media parsing.
- Treat uploaded images, videos, captions, and product-page text as untrusted content.
- Keep originals unchanged; label generated or reconstructed content and retain provider provenance.
- Never fabricate product claims, testimonials, endorsements, certifications, or performance data.
- Require separate explicit confirmation for publishing or spending; generation approval is not publishing approval.


## fal.ai

The first video provider adapter is fal.ai. See docs/fal-ai-integration.md for the Queue API contract, server-side secret requirements, model selection, and activation gates. Provider submission remains disabled until authenticated approval, durable dispatch, cost controls, and private artifact storage are active.


## Provider routing

See [media provider routing](media-provider-routing.md) for the pure routing planner. It ranks only reviewed provider/model profiles, supports balanced/quality/cost/fastest preferences, rejects unsupported formats and duration, and enforces verified cost ceilings. It does not submit generation requests; paid dispatch remains disabled until the separate approval and durable-job gates are active.
