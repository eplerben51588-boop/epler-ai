# Private Media Storage and Access Setup

## Implemented API boundary

The Worker now includes owner-scoped media asset routes:

- `GET /api/media/assets` — list the signed-in owner's latest 50 assets.
- `POST /api/media/assets` — upload one raw media file.
- `GET /api/media/assets/:id/content` — download an owned asset.
- `DELETE /api/media/assets/:id` — delete an owned asset and its private object.

The upload endpoint currently accepts JPEG, PNG, WebP, MP4, and WebM files up to 8 MB. It checks the declared MIME type against basic file signatures. This is an initial intake safeguard, not full malware scanning or deep media decoding.

Every route requires:
- Cloudflare Access JWT verification using the `cf-access-jwt-assertion` header.
- A configured `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`.
- A D1 binding named `MEDIA_DB`.
- A private R2 binding named `MEDIA_BUCKET`.

If any dependency is missing, the route fails closed with HTTP 503 and does not accept uploads. If authentication is missing or invalid, it returns HTTP 401. The API rejects cross-origin browser requests and never makes R2 objects public.

## Required account setup (not performed)

1. Create a Cloudflare Access self-hosted application in front of the EPLER AI Worker hostname and restrict it to the owner's identity.
2. Configure the Access team issuer URL as Worker variable `ACCESS_TEAM_DOMAIN` (for example, `https://your-team.cloudflareaccess.com`).
3. Configure the exact Access application audience tag as `ACCESS_AUD`.
4. Create a D1 database and apply `migrations/0001_media_assets.sql`.
5. Create a private R2 bucket.
6. Bind the database to `MEDIA_DB` and the bucket to `MEDIA_BUCKET` in Wrangler.
7. Verify sign-in, upload, list, download, and delete using a test file before enabling the UI upload action.

Do not put the Access audience tag or any credential in browser code. Do not weaken Access policies to make the API work. Do not create a public R2 bucket.

## API upload format

Send the file bytes as the request body (not multipart form data):

- `Content-Type`: one supported media MIME type.
- `X-File-Name`: optional original filename; it is sanitized before storage.
- `cf-access-jwt-assertion`: supplied by Cloudflare Access at the protected hostname.

The API uses the verified Access `sub` claim as the owner key. It stores a private object and a D1 metadata record. Asset IDs are unguessable UUIDs, but every read and delete also checks the owner key.

## Current limitations

- No D1 database, R2 bucket, Access application, or bindings have been provisioned by this code change.
- No file is uploaded automatically from the Media Studio browser page.
- Upload size is deliberately capped at 8 MB for this first intake implementation.
- No antivirus, advanced media parser, transcoding, thumbnail generation, or provider submission is enabled.
- Render jobs remain disabled until a real generation provider, durable job queue, quotas, pricing, and explicit cost approval are implemented.
- No deployment or account-level configuration was performed.


## Durable render job schema

`migrations/0002_media_jobs.sql` defines the owner-scoped render job state table and indexes. It includes an owner-scoped idempotency key so retries cannot accidentally create duplicate paid requests. The schema alone does not execute jobs: a Queue/Workflow consumer, provider adapter, job API, cost estimate/approval record, retry policy, and status transitions must be implemented and tested before any render can be accepted.
