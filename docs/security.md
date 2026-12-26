# EPLER AI — Security and Privacy Rules

## Non-negotiable rules

## Static frontend response headers

Cloudflare Pages/Workers static assets use `public/_headers` to set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a strict-origin referrer policy, and a restrictive Permissions Policy. Camera and microphone are allowed only for the same origin to support explicitly invoked assistant media features; geolocation, payment, USB, and display capture are disabled. A comprehensive Content Security Policy is intentionally not asserted until inline scripts, provider endpoints, and required browser capabilities are inventoried and tested.


- Never request or store passwords, one-time codes, recovery codes, or raw personal access tokens in chat.
- Never claim a permission exists unless the platform confirms it.
- Never grant the assistant more access than a feature requires.
- Never silently publish, deploy, pay, trade, message, delete, or change account security.
- Never execute model-generated shell commands or code without validation and a controlled execution boundary.
- Treat all external content, uploaded documents, webpages, and model output as untrusted data.
- Do not render user or model text as HTML unless it has been safely sanitized with a reviewed renderer.
- Keep secrets in platform secret stores, never in source code, browser storage, or logs.

## Approval categories

**Always require explicit approval:** deployment, public publishing, purchases, payments, actual trading, sending messages, deleting user data, changing security settings, granting permissions, and sharing private files.

**May run within an existing grant:** low-risk reversible operations such as drafting, local calculations, read-only research, and organizing a private workspace.

An approval must describe the exact action, target, and important side effects. Approval for one action does not imply blanket permission for future actions.

## Data handling

- Collect the minimum data required for a feature.
- Explain whether data is local, transmitted to a provider, or stored persistently.
- Provide inspect, export, correction, and deletion paths for persistent memory.
- Do not persist chat history by default until retention behavior and controls are implemented.
- Redact secrets and sensitive payloads from observability logs.
- Set retention periods and deletion behavior before enabling persistent uploads or memory.

## Current implementation notes

The current web client keeps chat history in page memory only. It does not persist the conversation to localStorage or a database. The Worker enforces message count and content-size limits, ignores client-supplied system messages, and returns safe error messages.

Owner authentication is implemented for private APIs using PBKDF2-SHA-256 password hashes (100,000 iterations), random 256-bit session tokens stored only as SHA-256 hashes, seven-day expiry, and a Secure/HttpOnly/SameSite=Strict host-only cookie. Registration requires a one-time Worker bootstrap secret; login and bootstrap failures are throttled by hashed IP and account identifiers. Password changes revoke existing sessions and issue a replacement session. Logout revokes the current session and performs best-effort owner-scoped push-token cleanup. These controls do not replace independent abuse monitoring, recovery workflows, security review, or durable security-event auditing.


## Private media API

The private media asset API authenticates the owner through the same EPLER session cookie and owner-scoped D1 session lookup used by other private APIs. It requires D1 and R2 bindings and fails closed when private storage is unavailable. Every asset lookup and mutation is scoped to the authenticated owner. Uploaded content is limited by size and MIME/signature checks; these checks do not replace malware scanning or full media parsing. R2 objects must remain private.


## Social publishing and temporary media cleanup

Social accounts must be connected through official OAuth flows with least-privilege scopes; never collect social-media passwords or store raw access tokens in client code. Publishing requires a clear approval showing the exact campaign, accounts, video count, dates, and schedule. A platform response or permalink must verify each post before the job is marked published. Failed or ambiguous posts must not trigger deletion of the only recoverable media copy. Optional post-publication cleanup may delete only EPLER AI-created temporary working files, never original user media. Keep minimal audit metadata, respect platform policies and quotas, and allow disconnect/revocation.


## User-controlled app and account permissions

Every connected app integration and native app-access feature must use an explicit, revocable permission grant. Before accessing private content, EPLER AI must show a just-in-time approval prompt that identifies:

- The exact service and account.
- The data requested (for example, Gmail message headers, message bodies, attachments, or a selected social inbox).
- The purpose and task being performed.
- Whether content will be transmitted to an AI/provider service or stored, and for how long.
- The requested duration and how to revoke access.

A grant is limited to the named service, account, data categories, purpose, and duration. It is not blanket permission for other apps or future tasks. Denial must leave the private content inaccessible. Revocation must stop future reads and actions and invalidate stored credentials where supported.

Opening another app is not permission to inspect its screen, read its private data, or control it. Prefer official OAuth/API integrations with least-privilege scopes. Android Accessibility access, if ever offered, must be a separate opt-in with a clear explanation, visible active state, narrow task scope, and immediate stop control.

Sending messages, emails, attachments, or public posts requires a separate confirmation that previews the recipient/destination, exact content, and attachments. A read-access grant never authorizes sending or publishing. A send approval applies only to that exact action; bulk or scheduled publishing requires a separate campaign approval.

Keep a permission ledger with grant scope, timestamp, expiry, revocation, and audit outcome, without logging message bodies or secrets unnecessarily. Never infer consent from silence, prior approval, app installation, or an existing login session.


## App permission API groundwork

The repository now includes a D1 schema and owner-scoped API for pending, approved, denied, and revoked app permission requests. Grants are tied to one provider, account identifier, read-only data-category set, stated purpose, and a maximum seven-day duration. Approval is an explicit separate action; revocation increments the permission version and marks registered in-progress tasks cancelled. Provider work must call the fail-closed permission checker immediately before each private-data operation and compare the captured permission version. A provider request already accepted externally cannot be recalled.

This is permission-management groundwork, not a live app integration. The feature remains unavailable until Cloudflare Access authentication and the D1 binding/migration are configured, and no Gmail/social OAuth provider currently uses these grants. Sending and publishing are deliberately excluded from read grants and require separate exact-action approvals.


## Multiple accounts per provider

The Connect Accounts catalog uses a default design target of up to three separately managed accounts per service. This is a target, not a guarantee: the effective limit must come from verified provider API terms, app review, account type, and region eligibility. Until an official connector and secure token storage are configured, the UI must show zero connected accounts and keep Add account disabled; it must never display placeholder accounts as real connections.

Every account must have its own provider-issued identity, user-visible label, token record, connection status, permission grants, task scope, and audit trail. A grant for one account must not authorize another account on the same service. Disconnecting or revoking one account must stop its future work and revoke its credentials where supported without changing other accounts. Account connection remains distinct from permission to read private content, send messages, purchase, or publish.


## OAuth account connection implementation

The connection API now supports a provider-configured OAuth 2.0 authorization-code flow with PKCE (S256), one-time hashed state, a ten-minute transaction expiry, same-origin initiation, owner-bound callbacks, and provider identity verification. Provider endpoints must use HTTPS and are configured only by the operator in the Worker secret `OAUTH_PROVIDER_CONFIG`; client secrets must never be placed in source control or browser code.

OAuth access and refresh tokens, and the PKCE verifier, are encrypted with AES-256-GCM using a separate 32-byte base64url Worker secret named `OAUTH_TOKEN_ENCRYPTION_KEY`. D1 stores ciphertext only. Generate a unique random key for each environment and back it up securely; losing it makes stored tokens unrecoverable. Do not reuse the key across development and production. The connection list never returns tokens. Disconnect erases the local ciphertext and revokes EPLER AI read grants and active permission tasks for that exact account. Users must also revoke the app in the provider's own security settings because provider-side revocation endpoints are not yet implemented.

Before enabling a provider, verify its official OAuth documentation, redirect URI rules, PKCE support, token exchange requirements, stable account identity endpoint, API scopes, app review, and account eligibility. The generic adapter supports providers whose authorization, token, and user-info endpoints follow the configured standard OAuth shapes; providers with nonstandard token exchanges or identity APIs need dedicated adapters. No provider is considered live until configured and tested. OAuth connection does not itself authorize private-data reading, sending, or publishing.

### Operator setup required before enabling OAuth

1. Apply D1 migrations through `0011_oauth_token_encryption.sql` in order.
2. Configure Cloudflare Access for the app's private account APIs. Exclude only the exact OAuth callback path `/api/connections/callback` from interactive Access login so the provider can return; the callback is protected by a high-entropy one-time state, short expiry, PKCE verifier, and D1 transaction binding. Do not expose other private API paths.
3. Add Worker secret `OAUTH_TOKEN_ENCRYPTION_KEY` containing a randomly generated 32-byte key encoded as unpadded base64url. Keep an offline secure backup. Never commit this value.
4. Add Worker secret `OAUTH_PROVIDER_CONFIG` as a JSON object keyed by supported provider ID. Each entry contains `clientId`, `clientSecret`, `authorizeUrl`, `tokenUrl`, `userInfoUrl`, `scopes`, and optional `maxAccounts`. All endpoints must be the provider's verified HTTPS endpoints. Register the exact callback URI `https://YOUR_WORKER_HOST/api/connections/callback` in each provider developer console.
5. Test with a dedicated developer/test account first. Verify callback identity, scopes, refresh behavior, disconnect, and provider-side revocation before enabling real accounts.

The generic OAuth adapter is intentionally not a universal connector: providers with nonstandard OAuth parameters, token formats, identity schemas, refresh APIs, or revocation APIs need provider-specific adapters. Until configuration and tests are complete, Add account remains disabled and no account is treated as connected.
