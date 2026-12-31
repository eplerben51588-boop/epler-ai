# Android Firebase Cloud Messaging setup

This setup enables owner-opted-in market opportunity notifications on Android. Notifications are informational only: they never place trades or authorize account actions.

## 1. Register the Android app in Firebase

1. Open the Firebase project used for EPLER AI and add an Android app with package name `ai.epler.mobile`.
2. From Firebase project settings, record the **Project ID**, **App ID**, **API key**, and **Sender ID**.
3. Enable Firebase Cloud Messaging for the project.
4. The app uses Firebase's programmatic initialization; a `google-services.json` file is not required.

## 2. Configure Android build values

Add these four values as GitHub Actions repository secrets (Settings → Secrets and variables → Actions → New repository secret):

- `FCM_PROJECT_ID`
- `FCM_APP_ID`
- `FCM_API_KEY`
- `FCM_SENDER_ID`

The CI workflow passes these values to Gradle when it builds the APK. Local debug builds may also receive them as Gradle properties or environment variables with the same names. Set all four together; Gradle rejects partial configuration. If all four are absent, the APK still builds, but Android push registration reports that Firebase is not configured.

The Firebase client API key is an app identifier/credential, not the service-account private key. Restrict its API usage in Google Cloud Console as appropriate. Never put a service-account JSON file or private key in the Android app, repository, APK, or chat.

## 3. Configure the Worker sender credentials

The Cloudflare Worker sends notifications through the FCM HTTP v1 API. Configure these as **Worker secrets**, not plain-text variables:

- `FCM_PROJECT_ID` — same Firebase project ID.
- `FCM_CLIENT_EMAIL` — service-account client email.
- `FCM_PRIVATE_KEY` — service-account private key PEM.

The service account needs the Firebase Cloud Messaging API send permission for this project. Keep the private key only in Cloudflare's secret store. Do not commit it, put it in GitHub source, or paste it into chat.

For a future approved deployment, secrets can be added through Cloudflare's dashboard or Wrangler secret commands. Do not run production secret changes or deploy as part of this checklist without the owner's explicit approval.

## 4. Verify opt-in and delivery

1. Install an APK built with all four Android values configured.
2. Sign in to EPLER AI and open Market Alerts.
3. Tap **Enable notifications** and grant Android's notification permission.
4. Confirm the page reports that the device is registered. Registration is owner-scoped and requires an authenticated session.
5. After the Worker sender secrets and the D1 push migration are configured in the target environment, create a harmless test alert and verify a notification arrives while the app is backgrounded.
6. Sign out and verify the device token is removed from that owner's server registration. Revoke notification permission in Android settings and confirm the OS suppresses notifications.

## Permission revocation behavior

If the user revokes Android notification permission in system Settings, the next app resume disables the local opt-in, removes the locally stored FCM token, cancels active notifications in the market-alert channel, and queues an owner-scoped server token deletion. The deletion is attempted only while a trusted EPLER WebView page is available; a failed or unauthenticated request remains pending for a later retry. A queued FCM message is independently suppressed unless both the local opt-in and Android 13+ notification permission are currently active.

## Device ownership changes

A Firebase registration token is unique to a device installation and may be refreshed or re-registered after a sign-in change. Registration therefore performs an atomic D1 batch: it first removes queued deliveries whose alert belongs to a different owner, then upserts the token under the currently authenticated owner. This prevents a pending notification created for a previous account from being delivered after the same installation signs into another account. The browser never supplies an owner ID; the Worker derives it from the authenticated session.

## 5. Operational safeguards

- Push is opt-in; the app must request Android notification permission on Android 13+.
- Device tokens are associated with the authenticated owner and are removed on sign-out.
- The delivery worker rechecks the current device-owner relationship in its outbox query and prunes stale cross-owner pending rows before sending; invalid-token cleanup is scoped to the alert owner.
- Invalid/unregistered tokens are removed only when FCM explicitly reports `UNREGISTERED`.
- Delivery is retried with bounded backoff and alerts expire after 24 hours.
- Push content is a watch alert and explicitly states that no trade was placed.
- No real trading, transfers, withdrawals, or other account actions are performed by push delivery.

## Release prerequisites still requiring owner-controlled access

- Firebase project and Android app registration.
- GitHub Actions secrets for the four Android build values.
- Cloudflare Worker secrets for the server sender.
- The approved D1 migration sequence applied to a disposable development database, then reviewed for the target environment.
- A real-device/background notification acceptance test.

A green APK build alone does not prove Firebase is configured or that live push delivery works.
