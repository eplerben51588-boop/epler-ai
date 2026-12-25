# Durable campaign job engine

## Purpose

The campaign planner can calculate a schedule, but long campaigns need durable execution records before generation or publishing can be trusted. The job state machine in `src/campaign-jobs.ts` defines the safe lifecycle for future Queue/Workflow consumers.

## Lifecycle and safeguards

- Jobs move through queued, leased, retry_wait, succeeded, failed, and cancelled.
- A worker claims due work with a bounded lease. Persistence must use an atomic conditional update/CAS so concurrent consumers cannot claim the same job.
- Expired leases can be reclaimed. A stale worker cannot complete after its lease expires.
- Transient failures receive a bounded retry delay and stop at the configured attempt limit; permanent failures stop immediately.
- Queued jobs can be cancelled. In-flight work receives a cancellation request and must not be retried. Cancellation cannot undo an external action already accepted by a provider; publishing adapters must reconcile ambiguous outcomes before retrying.
- Stable idempotency keys distinguish video generation from each platform's publish task.
- All database reads and writes must be scoped to the authenticated owner. Event metadata must be redacted and must never contain credentials or raw tokens.

## Required before activation

Provision D1 and apply migrations in order, configure an actual Cloudflare Queue or Workflow, implement atomic claim/lease updates, dead-letter and monitoring behavior, and connect reviewed generation/publishing adapters. Every paid generation or publishing batch still requires approval of the exact plan, accounts, schedule, and budget. The state machine is not a running queue and does not publish or generate media.

## Cleanup safety

Temporary asset cleanup is a separate job type. It may be enqueued only after a verified platform post ID and HTTPS permalink are persisted. The cleanup worker must re-check owner, asset provenance, successful post status, and temporary-file classification immediately before deletion. Original phone media and failed or ambiguous outputs are never cleanup targets.
