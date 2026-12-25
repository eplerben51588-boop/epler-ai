# Video provider adapters

EPLER AI currently has server-side adapters for fal.ai, Runway, and Replicate. They are independent provider integrations; they do not imply that any provider account, key, model, or billing method is configured.

## Runway

Uses the Runway API task endpoints for text-to-video, image-to-video, and video-to-video. Requests use Bearer authentication and the required X-Runway-Version header. The current documented version is 2024-11-06. Task status is retrieved from the task endpoint; cancellation uses DELETE. Model names and request fields must be checked against the selected model's current schema.

Worker settings:
- RUNWAY_API_KEY: secret.

## Replicate

Uses the Replicate predictions API. It supports official model owner/name endpoints or an immutable version hash, asynchronous status polling, and cancellation.

Worker settings:
- REPLICATE_API_TOKEN: secret.
- REPLICATE_VIDEO_MODEL: non-secret owner/name model identifier; or
- REPLICATE_VIDEO_VERSION: immutable version hash.

Choose either a reviewed model identifier or version hash, not both unless an explicit precedence policy is added.

## fal.ai

See docs/fal-ai-integration.md. Uses fal.ai's Queue API with a configured model ID.

Worker settings:
- FAL_API_KEY: secret.
- FAL_VIDEO_MODEL: reviewed model endpoint ID.

## Safety and activation

All adapters are server-side and accept model-specific input objects. No API keys belong in browser code, Git, logs, or chat. The adapters are not called by the readiness endpoint and no real provider request is made by CI.

Paid generation remains disabled. Before activation, EPLER AI still needs durable D1/Queue/Workflow dispatch, idempotent submission reconciliation, authenticated owner-scoped approvals, selected provider/model/input review, current price estimation, spend caps and quotas, private R2 output storage, output validation, and account-specific publishing approvals. Do not blindly retry an ambiguous submission: reconcile its provider task/prediction first to avoid duplicate charges.

## Official API references

- Runway API reference: https://docs.dev.runwayml.com/api/
- Runway getting started: https://docs.dev.runwayml.com/guides/using-the-api/
- Replicate prediction creation: https://replicate.com/docs/topics/predictions/create-a-prediction
- Replicate HTTP API: https://replicate.com/docs/reference/http/
- fal.ai Queue API: https://docs.fal.ai/model-apis/model-endpoints/queue
