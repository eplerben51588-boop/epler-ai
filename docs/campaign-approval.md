# Campaign approval and spending control

## Exact-plan approval
The approval engine canonicalizes and SHA-256 hashes the campaign snapshot. The snapshot includes campaign ID/revision, dates, timezone, niche, video volume, posting times, platforms, exact social account IDs, provider, model, model-catalog revision, estimated cost, and maximum spend. A change to any bound field invalidates approval.

## Account authorization
Before an approval can be used, each selected platform must have an explicit target account owned by the authenticated user, active, and granted the required publish scope. The current minimum scope map is intentionally conservative and must be checked against each platform's current API and app-review requirements before enabling publishing.

## Spending limits
The owner-supplied estimate must be finite, non-negative, and no greater than the campaign's explicit maximum. The server does not independently verify provider pricing; owners must check current provider pricing before approval. Unknown or omitted estimates are rejected. Provider/model/catalog changes require a new approval.

## Status and expiry
Approvals are owner-scoped and may be pending, approved, revoked, or expired. Only approved, unexpired approvals matching the exact snapshot are valid. Approval records should be immutable except for status/expiry audit transitions.

## Activation requirements
This change adds a pure approval gate and an unapplied D1 schema. It does not create an approval UI or persist approvals yet. Before generation/publishing can dispatch, implement authenticated owner-scoped D1 CRUD with compare-and-swap, explicit confirmation UI showing the complete plan and cost, account connection verification, and re-check approval immediately before each irreversible action. No job consumer may rely on a client-supplied approval flag.

## API and mobile approval screen
- `GET /api/campaigns/approvals/accounts` returns only the authenticated owner's saved social connections.
- `GET /api/campaigns/approvals/catalog` returns enabled model profiles and the current catalog revision, never provider credentials.
- `POST /api/campaigns/approvals` re-reads selected connections from D1, verifies owner, active status and required scopes, verifies the exact provider/model against the current reviewed catalog, validates the spending ceiling, and atomically saves the campaign plus approval.
- `GET /api/campaigns/approvals` returns the authenticated owner's recent approval history.
- `POST /api/campaigns/approvals/{id}/revoke` revokes only an active approval belonging to the authenticated owner.
- The Media Studio includes a mobile-friendly approval panel with explicit confirmation, account selection, catalog-backed model selection, cost ceiling, approval history, and revocation.

## Job authorization boundary
`authorizeQueuedCampaignVideoJob` is the required approval gate for future generation consumers. It rejects missing, expired, revoked, owner-mismatched, account-mismatched, or snapshot-changed approvals before a queued job can be considered eligible. It still returns `dispatchEnabled: false`; no queue consumer or paid generation is activated by this change.

## Remaining activation work
D1 is not yet provisioned/bound in the Worker environment, so these endpoints will return a configuration error until the user provisions D1, applies migrations 0001–0005 in order, and configures Cloudflare Access. Social OAuth connection flows and the actual generation/publishing adapters are also not active. Do not interpret a saved approval as a running campaign.
