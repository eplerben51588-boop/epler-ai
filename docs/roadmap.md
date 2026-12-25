# EPLER AI — Development Roadmap

This roadmap is intentionally staged. A phase is not complete until its code is implemented, tested, and documented. Production deployment is a separate owner-approved release decision.

## Phase 0 — Stabilize the web foundation

- [x] Replace the retired Workers AI model identifier with a currently documented model.
- [x] Validate chat payload shape, message roles, body size, and message count.
- [x] Keep system instructions server-owned.
- [x] Add a basic API health route.
- [x] Remove unsafe HTML insertion from chat rendering.
- [x] Rebrand the browser UI and improve small-screen layout.
- [ ] Run TypeScript checks and Worker dry-run.
- [ ] Add automated tests for validation and streaming behavior.
- [ ] Verify model inference against the configured Cloudflare account.

## Phase 1 — Secure application foundation

- [ ] Authentication and session management.
- [ ] Per-user and per-IP rate limiting with privacy-conscious controls.
- [ ] Structured request/response schemas and versioned API.
- [ ] Redacted audit events and operational health metrics.
- [ ] Error classification, retries, timeouts, and cancellation.
- [ ] Secrets and environment configuration review.

## Phase 2 — Mission Commander

- [ ] Goal decomposition and task plans.
- [ ] Durable task state, progress, retries, and cancellation.
- [ ] Approval checkpoints for consequential actions.
- [ ] Result verification and clear failure reporting.
- [ ] User-visible task history and downloadable reports.

## Phase 3 — Memory and knowledge

- [ ] Opt-in profile and project memory.
- [ ] Memory inspection, correction, export, and deletion.
- [ ] Source-linked knowledge retrieval.
- [ ] Context compression and conflict handling.
- [ ] Retention and provider data-flow controls.

## Phase 4 — Specialist capabilities

- [ ] Research and fact-check specialist.
- [ ] Software engineering and QA specialist.
- [ ] Business and operations specialist.
- [ ] Finance and market-analysis specialist with evidence and risk labels.
- [ ] Creative and document-production specialist.
- [ ] Education and science/research specialist.
- [ ] Specialist evaluation, cost controls, and quality monitoring.

## Phase 5 — Native Android companion

- [ ] Kotlin Android app and secure device pairing.
- [ ] Voice input and spoken responses.
- [ ] User-controlled floating overlay.
- [ ] Explicitly permissioned accessibility workflows.
- [ ] Local settings, notifications, and file sharing.
- [ ] Offline capability discovery and model/resource limits.

## Phase 6 — Media and integrations

- [ ] User-owned file and artifact library.
- [ ] Image, audio, video, and document workflows through approved providers.
- [ ] Import/export for project data.
- [ ] Connected services with least-privilege permissions.
- [ ] Multi-device synchronization and conflict resolution.

## Release gate

Before any production release: pass type checks, automated tests, security review, API smoke tests, mobile usability checks where applicable, and an explicit owner approval. No deployment is authorized by this roadmap.
