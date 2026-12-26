# Free image generation setup and activation checklist

This feature is intentionally disabled by default.

## Model and request behavior

- Model: Cloudflare-hosted `@cf/black-forest-labs/flux-1-schnell`.
- Input: one text prompt, maximum 2,048 characters.
- Inference: four steps, fixed by the server.
- Daily cap: five attempts per authenticated owner, reset at 00:00 UTC.
- Failed model attempts count toward the cap.
- Output: one-time JPEG data URI; no private asset persistence or social publishing.

## Mandatory gates

The endpoint refuses generation unless all of these are true:

1. The owner has independently confirmed that the Cloudflare account is on the Workers Free plan, not Workers Paid.
2. Worker variable `MEDIA_FREE_PLAN_CONFIRMED` is exactly `true`.
3. Worker variable `MEDIA_IMAGE_GENERATION_ENABLED` is exactly `true`.
4. The existing D1 `MEDIA_DB` binding is active and the image quota migration has been applied to the intended non-production environment.
5. The authenticated owner has not exceeded the daily quota.

Do not set either variable until the account plan and billing mode have been checked directly in Cloudflare Dashboard. Workers AI's free allocation is account-wide, shared with other AI usage, and is not unlimited. Cloudflare documents that Workers Free requests fail after the daily free allocation; Workers Paid accounts can incur overage charges. This application does not have an API that independently verifies the account plan.

## Safe rollout order

1. Review the account's plan and billing behavior in Cloudflare Dashboard.
2. Apply migration `0025_media_image_generation_usage.sql` to an isolated preview database only.
3. Verify the preview Worker has the D1 binding and both feature flags remain off.
4. Run authentication, quota, prompt-validation, and provider failure tests.
5. Only after the owner explicitly approves activation, enable the two variables in the preview environment first.
6. Do not deploy to production or apply production migrations as part of this checklist.

## Not included

This does not provide AI video generation. The browser WebM composer remains a local storyboard editor. No third-party text-to-video provider may be activated until its exact model price, free-tier limits, and no-charge failure behavior are verified.
