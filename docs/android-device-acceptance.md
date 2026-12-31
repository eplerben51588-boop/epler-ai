# Android device acceptance checklist

This checklist is for the owner-operated TECNO Camon 50 Ultra acceptance pass. A successful CI APK build proves compilation only; mark each item pass/fail/not tested on the physical phone and record the Android version, app version/commit, and any reproducible error.

## Before installation

- [ ] Download the `epler-ai-android-debug` artifact from the successful GitHub Actions run.
- [ ] Extract the APK and install it using Android's normal package installer. Grant "install unknown apps" only to the trusted file manager/browser used for this one installation, then revoke that permission if no longer needed.
- [ ] Record the APK commit SHA and Android version. Do not install a build from an unverified link.
- [ ] Confirm the app launches and can be closed and reopened without crashing.

## Core chat and account privacy

- [ ] Signed-out launch routes to authentication; private chat is not accessible anonymously.
- [ ] Sign in and send a short chat message while online; confirm a reply arrives.
- [ ] Send a longer message, then verify timeout/error handling restores an unsent message for retry without duplicating it in history.
- [ ] Turn on Airplane mode, attempt to send; confirm the app clearly reports offline and does not pretend the message was sent.
- [ ] Turn connectivity back on; confirm the online status recovers and a new message can be sent.
- [ ] Reload or reopen the chat in the same tab/session; confirm the bounded recent conversation is restored.
- [ ] Use Clear conversation; confirm the visible history and tab-session copy are cleared.
- [ ] Sign out; confirm the app returns to authentication and does not expose the previous owner's chat.

## Voice and companion

- [ ] Grant microphone permission only when prompted for voice input.
- [ ] Start voice input, speak a short phrase, and confirm the recognized text appears in the composer.
- [ ] Cancel voice input; confirm the companion exits its listening state.
- [ ] Start text-to-speech; confirm speech starts and stops cleanly, with the companion returning to idle at the end.
- [ ] Confirm speech remains understandable at normal phone volume and no audio continues after leaving the chat.
- [ ] Confirm the companion avatar loads; inspect face, body framing, clothing, eyes, mouth, and lighting.
- [ ] Observe idle, listening, thinking, and speaking states; record any missing or stuck expression.
- [ ] Confirm reduced-motion settings do not cause excessive animation.

## Market alert push and permission revocation

- [ ] Build from a commit with all four Android FCM values configured; confirm a build with all values absent still launches but reports that Firebase is not configured.
- [ ] Before opt-in, confirm no device token is stored or registered with the Worker.
- [ ] On Android 13+, deny notification permission; confirm the app reports that alerts remain disabled and no token is registered.
- [ ] Grant notification permission and explicitly enable Market Alerts; confirm the device is registered to the currently signed-in owner.
- [ ] Send a harmless test alert and confirm it appears only while opt-in and Android notification permission are both active.
- [ ] Revoke notification permission in Android Settings, return to EPLER AI, and confirm local opt-in is disabled and existing market-alert notifications are cleared.
- [ ] With connectivity available, confirm the app sends a token-scoped DELETE using the authenticated session. If offline or signed out, confirm the pending unregister is retained and retried only from the trusted EPLER page.
- [ ] Sign out and sign in as a different owner; confirm the previous owner's pending deliveries are not shown to the new owner and a new registration is owner-scoped.
- [ ] Confirm push content is informational only and cannot trigger trades, transfers, withdrawals, or other account actions.

A CI APK build and emulator launch do not prove live Firebase delivery. Record live push delivery as **not tested** until the Firebase Android values, Worker sender secrets, target D1 migration, and physical-device/background acceptance pass are all complete.

## Floating overlay

- [ ] Open the floating assistant and grant Android's display-over-other-apps permission only after the OS explains the permission.
- [ ] Confirm the floating capsule appears above another app, can be dragged, and its close control dismisses it.
- [ ] Confirm the foreground notification is visible while the overlay service is active.
- [ ] Close the overlay and verify the notification/service stops as expected.
- [ ] Test screen rotation, app backgrounding, and returning to EPLER AI; record any overlay crash or stuck state.

## Memory Vault and Mission Commander

- [ ] Save a harmless test note in Memory Vault and confirm it appears only in the signed-in owner's list.
- [ ] Ask a question that uses the saved note; confirm only explicitly saved memory is recalled.
- [ ] Delete the test note and confirm it is no longer shown or recalled.
- [ ] Create a mission plan and confirm progress controls are unavailable until the plan is explicitly approved.
- [ ] Approve a test plan, update one step at a time, and confirm prerequisite ordering is enforced.
- [ ] Confirm progress updates are manual bookkeeping only and do not trigger external actions.

## Results to report

For every failed item, record: checklist section/item, exact steps, expected result, actual result, screenshot or log if safe, and whether the issue survives an app restart. Never include passwords, OTPs, session cookies, API keys, or private account data in a bug report.
