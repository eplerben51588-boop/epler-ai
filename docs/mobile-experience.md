# EPLER AI browser and mobile app strategy

## Shared product

EPLER AI uses one responsive web client and one Cloudflare Worker API. The browser experience is the primary cross-device surface. The Android app is a lightweight companion to the same service, not a second AI stack or a bundled local model.

## Installable browser app (PWA)

The current web client now includes:
- A web app manifest with standalone display mode and portrait orientation.
- A compact vector app icon.
- A service worker that caches only the static application shell.
- Network-first page navigation with a cached shell fallback.
- No caching of /api responses, authentication data, user conversations, private files, or generated assets.

On Android Chrome, once the browser version is deployed over HTTPS, use Chrome's menu and choose **Install app** or **Add to Home screen** (the wording varies by browser). The app opens in its own window. The installable shell can open offline, but AI responses still require a network connection because inference runs in the cloud.

## Native Android companion (next stage)

The native application should be a small Kotlin shell that shares the web app's authenticated HTTPS API. Add native capabilities only when they materially improve the experience:
- secure session handoff and Android Keystore-backed secrets;
- Android share sheet and document/photo picker;
- notifications with user-controlled settings;
- optional voice input/output;
- an explicitly user-enabled floating overlay, subject to Android permission and foreground-service rules.

Do not bundle a large language model, browser engine, duplicate web UI, or heavyweight media SDKs in the APK. Keep media processing and AI inference in the cloud by default, with optional local features only when the device supports them and the user chooses them.

## Security and release boundaries

- Require HTTPS for all sessions and API traffic.
- Never place provider API keys in the browser or APK.
- Do not cache private API responses in the service worker.
- Require explicit user approval for publishing, messaging, email, spending, or deleting files.
- Native overlay and accessibility features must be opt-in and visibly active.
- Build and test from the development branch. Production deployment, app signing, Play Store release, and live account connections require separate owner approval.

## Current status

The PWA files are committed to the development branch. They are not live until the Worker assets are deployed. A signed Android APK has not yet been built or distributed.
