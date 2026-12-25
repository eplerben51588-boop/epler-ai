# EPLER AI video provider routing

## Purpose
The routing planner compares reviewed model profiles from fal.ai, Runway, and Replicate. It ranks eligible models for an operation, duration, aspect ratio, resolution, and preference, and returns alternatives plus rejection reasons.

## Selection inputs
Each model profile must be reviewed and supplied by trusted server configuration or a controlled catalog: exact provider/model ID; configured and enabled state; supported operations, aspect ratios, resolutions, maximum duration; current estimate for the exact request; and optional relative quality/speed scores from internal evaluation or a clearly identified benchmark.

The planner does not scrape or guess model capabilities, prices, or performance. Review each model against current provider documentation before enabling it. Cost estimates must use the applicable provider pricing unit and a documented currency conversion policy.

## Preferences
- balanced: quality, cost, and speed together.
- quality: prioritize the reviewed quality score.
- cost: prioritize the lowest verified estimate.
- fastest: prioritize the reviewed speed score.

Unknown quality or speed receives a neutral ranking value and is disclosed. When a maximum cost is supplied, models without verified estimates are rejected and models above the ceiling are rejected.

## Safety
- Pure code; no network calls and no paid generation.
- Only enabled and configured profiles can be ranked.
- Optional provider allowlist further restricts candidates.
- Every result has dispatchEnabled=false.
- A recommendation is not campaign approval or publishing authorization.
- Before activation, a separate authenticated gate must verify owner identity, immutable approved campaign revision, exact provider/model, target accounts, schedule, current price estimate, quota, and maximum spend.
- Persist selected provider/model and pricing catalog revision with the durable job. If price or model settings change, require a new estimate and approval.
- Reconcile ambiguous provider submissions before retrying to avoid duplicate charges.

## Current status
The planner and tests are implemented. No generation endpoint or paid dispatch is wired to it. No credentials, pricing catalog, durable consumer, or deployment are activated by this feature.
