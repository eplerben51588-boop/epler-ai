# EPLER AI — Target Architecture

## Design goals

- Android-first experience, with a responsive web companion.
- One coordinator that plans work and delegates to narrowly scoped specialist services.
- Explicit permission boundaries between reasoning, reading, and taking actions.
- Durable memory that is inspectable, exportable, and user-controlled.
- Online and offline modes with honest capability indicators.
- Every consequential workflow is auditable and recoverable where possible.

## Current implementation

The current repository implements only the first web chat foundation:

- Browser UI in `public/`.
- Cloudflare Worker routes in `src/index.ts`.
- Workers AI binding configured in `wrangler.jsonc`.
- Streaming chat responses over Server-Sent Events.

No persistent database, authentication, external tools, Android app, or background job system is wired up yet.

## Target service boundaries

1. **Experience layer** — web companion and native Android app, accessible UI, voice, floating assistant.
2. **Identity and permission layer** — authenticated sessions, device registration, scoped grants, approval receipts.
3. **Coordinator** — interprets goals, creates plans, tracks steps, routes to specialists, verifies results.
4. **Model gateway** — model selection, provider fallbacks, budget controls, structured output validation.
5. **Specialists** — research and fact-checking, software, business, finance, creative production, education, security, QA.
6. **Memory and knowledge** — user-approved profile, project context, searchable knowledge, retention controls, export/import.
7. **Workflow engine** — durable tasks, retries, idempotency, cancellation, progress, audit trail.
8. **Artifact service** — generated files and media with ownership, expiry, download, and deletion controls.
9. **Observability** — redacted logs, error rates, model usage, task traces, quality feedback.

## Cloudflare mapping (proposed, not provisioned)

- Workers: API gateway and service endpoints.
- Workers AI: inference and selected media models.
- D1: structured user settings, tasks, approvals, and memory metadata.
- R2: user-owned generated artifacts and uploaded project files.
- Queues / Workflows: durable asynchronous jobs and retries.
- Durable Objects: per-session coordination or live collaboration where needed.

Provisioning any paid resource requires a separate cost review and explicit approval.

## Core request lifecycle

1. Authenticate the user and resolve the active device/session.
2. Validate request size, shape, permissions, and rate limits.
3. Build a minimal context package from approved memory and project data.
4. Create a plan and label uncertainty or missing evidence.
5. Request approval before any consequential action.
6. Execute through a scoped tool adapter with idempotency protection.
7. Verify the result using the destination system, not model self-report.
8. Store only the approved record and return the artifact or result.

## Android-specific boundary

A true system-wide floating assistant requires a native Android application. A website or PWA cannot silently control other apps. Overlay, microphone, notification, and Accessibility permissions must be requested through Android's normal permission flows and remain revocable by the user.
