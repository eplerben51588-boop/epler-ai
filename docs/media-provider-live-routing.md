# Live provider checks and campaign job routing

## Reviewed catalog
Set the non-secret Worker variable `MEDIA_MODEL_CATALOG_JSON` to a reviewed JSON catalog. Example:

```json
{
  "revision": "2026-12-25-v1",
  "models": [{
    "provider": "fal.ai",
    "modelId": "fal-ai/your-reviewed-video-model",
    "enabled": true,
    "operations": ["text-to-video", "image-to-video"],
    "aspectRatios": ["9:16", "16:9"],
    "resolutions": ["720p"],
    "maxDurationSeconds": 10,
    "estimateCostUsd": 0.5,
    "qualityScore": 80,
    "speedScore": 70
  }]
}
```

Do not copy the illustrative cost or scores into production without checking current model pricing and benchmark evidence. Use exact model IDs and only advertise supported input shapes.

## Health checks
The private routing endpoint performs authenticated, read-only checks:
- fal.ai: authenticated model-catalog API request.
- Runway: authenticated model-catalog request, including access to catalog metadata.
- Replicate: authenticated GET of the configured model metadata.

These checks do not submit a prediction or generate media. They verify provider API reachability/authentication; they do not guarantee future capacity, credits, region eligibility, or successful generation. Results are live at request time and should not be treated as a reservation.

## Campaign job routing
`routeQueuedCampaignVideoJob` accepts only a queued `generate_video` job and creates a provider recommendation from its payload. It does not claim or mutate a durable job, submit a paid request, or mark it successful. The future consumer must atomically claim the job, verify owner and current campaign approval, persist the chosen provider/model and catalog revision, and reconcile ambiguous submissions before retrying.

## Endpoint
`POST /api/media/routing` is protected by Cloudflare Access JWT and same-origin checks. It returns health state, catalog revision, ranked candidates, and rejection reasons. It never enables dispatch.

## Remaining activation gates
D1 provisioning and migration, Queue/Workflow consumer, campaign approval records, per-owner account permissions, private artifact storage, verified pricing, quota/spend caps, and explicit approval are still required before paid generation.
