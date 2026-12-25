# Campaign approval and spending control

## Exact-plan approval
The approval engine canonicalizes and SHA-256 hashes the campaign snapshot. The snapshot includes campaign ID/revision, dates, timezone, niche, video volume, posting times, platforms, exact social account IDs, provider, model, model-catalog revision, estimated cost, and maximum spend. A change to any bound field invalidates approval.

## Account authorization
Before an approval can be used, each selected platform must have an explicit target account owned by the authenticated user, active, and granted the required publish scope. The current minimum scope map is intentionally conservative and must be checked against each platform's current API and app-review requirements before enabling publishing.

## Spending limits
The verified estimate must be finite, non-negative, and no greater than the campaign's explicit maximum. Unknown estimates cannot satisfy an approved budget. Provider/model/catalog changes require a new approval.

## Status and expiry
Approvals are owner-scoped and may be pending, approved, revoked, or expired. Only approved, unexpired approvals matching the exact snapshot are valid. Approval records should be immutable except for status/expiry audit transitions.

## Activation requirements
This change adds a pure approval gate and an unapplied D1 schema. It does not create an approval UI or persist approvals yet. Before generation/publishing can dispatch, implement authenticated owner-scoped D1 CRUD with compare-and-swap, explicit confirmation UI showing the complete plan and cost, account connection verification, and re-check approval immediately before each irreversible action. No job consumer may rely on a client-supplied approval flag.
