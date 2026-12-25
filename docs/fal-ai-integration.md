# fal.ai video provider integration

## Implemented adapter

The server-side adapter in src/providers/fal.ts uses fal.ai's asynchronous Queue API:
- Submit model-specific JSON input to https://queue.fal.run/{model-id}.
- Persist the returned request ID and provider-issued status/result/cancel URLs with the durable job.
- Poll status, retrieve completed results, and request cancellation.
- Require HTTPS URLs on the exact queue.fal.run host before follow-up requests.
- Keep the API key in server-side authorization headers; never return it to clients or log it.

fal recommends its Queue API for production and long-running video generation. Model IDs and input schemas vary, so EPLER AI does not assume one universal video model or invent a model-specific request body. Review the selected model's current API schema and pricing before configuring it.

## Configuration

Configure these in the Cloudflare Worker environment:
- FAL_API_KEY: Worker secret created with Wrangler secret management or the Cloudflare dashboard. Do not commit it.
- FAL_VIDEO_MODEL: non-secret Worker variable containing the exact reviewed fal model ID, including its endpoint path where required.

No real key or model selection is committed. CI and the capabilities endpoint do not send provider requests.

## Activation gates still required

1. Provision D1 and apply the campaign/job migrations.
2. Configure a Cloudflare Queue or Workflow consumer that atomically claims jobs and persists fal request IDs/URLs.
3. Implement authenticated, owner-scoped campaign and approval endpoints.
4. Add exact-plan approval, model/input review, cost estimation, per-user quotas, and maximum-spend enforcement.
5. Add private R2 output storage, output validation, download access, callback/poll reconciliation, and safe cancellation/retry behavior.
6. Test with a non-production fal key, then obtain explicit approval before deployment or paid generation.

Generation stays disabled until those controls are implemented. A successful provider submission is not proof that a video finished rendering; the consumer must retrieve and validate the completed result before marking a job successful.
