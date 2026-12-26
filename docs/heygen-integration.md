# HeyGen integration for EPLER AI

## Current status

This change documents and stages the HeyGen integration boundary. The HeyGen Computer connection in ChatGPT is separate from EPLER AI's Cloudflare Worker: it does not give the Worker an OAuth token or an API key.

The connected HeyGen workspace was verified as Free on 2026-12-27. Its connected account reported one remaining video allowance and one remaining digital-twin allowance, resetting 2026-12-31. These are account-specific allowances and can be shared with HeyGen's web app and other connected assistants.

## Two distinct connection paths

### 1. HeyGen Computer (ChatGPT connection)
- Uses the user's HeyGen sign-in and HeyGen plan allowance.
- No API key is required.
- This connection is usable from ChatGPT, not directly from EPLER AI's Worker or Android app.
- Do not copy, extract, or proxy ChatGPT connector credentials into EPLER AI.

### 2. Direct HeyGen API (EPLER AI backend)
- Requires a separate HeyGen API key, held only as a Cloudflare Worker secret.
- Current API base is the v3 API; v1 and v2 support ended on 2026-10-31.
- Direct API billing is separate from the web/HeyGen Computer Free allowance.
- HeyGen's current API model is pay-as-you-go. Minimum top-up is USD $5; there are no free recurring API credits for video generation.
- Under EPLER AI's strict free-only rule, this path must remain disabled until the owner explicitly changes the no-paid-services policy and separately approves the spend.

## Intended provider design

Implement a `HeyGenVideoProvider` server-side adapter behind the existing MediaProvider contract. Expected capabilities:
- Avatar presenter / talking-head videos.
- Text-to-video and image-to-video clips when available under the selected account plan.
- Voice and lip-sync workflows only after consent for any real person's face or voice.
- Asynchronous job status and result URL handling.
- Plan/credit preflight and a hard zero-spend guard.
- Owner-scoped job records and private downloadable artifacts when storage is approved.

Never expose an API key to browser code, Android assets, project exports, logs, or user-facing status payloads. Do not accept credentials in chat. Configure keys only via a secure secret-management flow.

## Free-only activation rule

- Do not add a real `HEYGEN_API_KEY` secret or make direct HeyGen API calls under current policy.
- Do not purchase API credits, upgrade the plan, or enable auto-reload.
- A user-created video through HeyGen Computer in ChatGPT is a separate, explicitly initiated operation and consumes the user's current HeyGen plan allowance. Confirm before generating because completed generation consumes allowance.
- The single remaining Free video allowance must not be consumed as an integration test.
- Do not claim that EPLER AI itself has a live HeyGen connection until a separately authorized, supported account integration is implemented and verified.

## Current implementation blockers

1. No official HeyGen OAuth handoff/token flow for an external third-party app is configured in this repository.
2. The ChatGPT HeyGen Computer OAuth session is not available to EPLER AI's Worker.
3. The direct API requires separately billed API credits; it is not compatible with the current free-only rule.
4. Existing media jobs, provider health, private artifact storage, and app-level permission checks must be extended before rendering is safely enabled.

## No external actions

This document does not call HeyGen generation endpoints, create avatars, upload files, connect accounts inside EPLER AI, deploy Workers, apply migrations, or incur charges.
