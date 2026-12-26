# EPLER AI for Android

This is a deliberately small native Android shell around the shared EPLER AI browser app. It uses the system WebView and does not bundle an AI model, browser engine, media SDK, or duplicate application frontend.

## Build

Open the `android/` folder in Android Studio (current stable version with Android SDK 36 support), allow Gradle sync, then select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

The default URL is the existing EPLER AI Cloudflare Worker. Change `EPLER_AI_URL` in `app/build.gradle.kts` when the final HTTPS browser domain is selected. Keep it on a trusted HTTPS host.

## Current scope

- Minimal Kotlin Activity and system WebView.
- JavaScript and DOM storage for the existing web client.
- File/content URL access disabled and cleartext HTTP blocked.
- Navigation restricted to the configured EPLER AI host; external HTTPS, mail, and telephone links open outside the app.
- Explicit `open <app>` commands and launcher shortcuts can open installed Gmail, Facebook, Instagram, Threads, TikTok, WhatsApp, and Telegram apps. The native bridge only launches a fixed package allowlist.
- Web file inputs use Android's system document picker; text can be handed to other apps through the Android share sheet.
- No bundled model or paid provider SDK.

This is a source project. GitHub Actions now builds an unsigned debug APK and stores it as a workflow artifact when the Android build job passes. It is not a signed release APK and has not yet been installed or tested on a physical phone. Secure account sign-in, provider OAuth, reading private inbox/social content, sending emails/messages, direct social publishing, notifications and native voice remain future milestones. The opt-in floating overlay now has a native foreground service. It requests Android's special overlay permission, displays a movable bubble with an explicit close control, shows an ongoing system notification while active, and opens EPLER AI when tapped. It still requires a physical-device test. Opening an app does not grant EPLER AI access to its private data or permission to post. The current Worker URL must serve the updated web app before the new PWA behavior appears in the Android shell.


## Physical-device smoke test checklist

Run these checks on the target Android phone after installing a build and signing in to a configured test environment:

1. Launch the app and verify the trusted EPLER AI page loads over HTTPS.
2. Use Android Back to navigate within the app, then confirm it does not unexpectedly exit while web history exists.
3. Open an external HTTPS link and verify it launches a browser; if no handler exists, the app remains open without crashing.
4. Test mail and telephone links with and without a default handler.
5. Open a file picker, select a file, cancel a picker, and repeat; confirm no stale picker callback remains.
6. Test speech input permission/availability and text-to-speech output.
7. Enable the floating overlay, move it, open the app from the bubble, close it, and verify the foreground notification/service stops.
8. Rotate the device or recreate the Activity and verify WebView state restoration.
9. Sign out, reopen the app, and confirm private pages require sign-in and the current device push token is unregistered.
10. Configure Firebase for the build, sign in, open Trading > Market opportunity alerts, enable Android notifications, grant permission, and confirm a test FCM message appears while the app is backgrounded and fully closed.

Automated CI builds the Android debug APK and runs a hosted Android emulator launch smoke test (install, launch, process check, resumed-activity check, crash scan). The emulator job has a bounded runtime and uploads logcat/screenshot evidence even when the launch script fails. This hosted emulator is not the target TECNO device: it does not grant overlay permissions, validate OEM battery policies, or prove that voice/file handlers are available. Record those physical-device results separately from CI.


## Android market-alert push notifications (Firebase Cloud Messaging)

The Android shell now includes an opt-in Firebase Cloud Messaging client, a native notification service, and a WebView bridge that registers the device token against the signed-in EPLER owner. The Worker stores the token per owner and queues market-alert deliveries in D1; a one-minute Cloudflare cron sends pending messages through FCM HTTP v1 and retries transient failures. The notification contains only the alert direction, symbol, score, and a reminder to review risk; it never places an order.

### Firebase setup required before push works

1. Create or select a Firebase project in the Firebase Console.
2. Register an Android app with package name `ai.epler.mobile`.
3. Enable Firebase Cloud Messaging for the project.
4. Add these non-secret Firebase app identifiers to the Android Gradle build environment (or `android/gradle.properties` kept out of Git): `FCM_PROJECT_ID`, `FCM_APP_ID`, `FCM_API_KEY`, and `FCM_SENDER_ID`. The Gradle build reads either Gradle properties or environment variables and defaults to blank so CI can still compile before configuration.
5. Create a Google service account authorized to send Firebase Cloud Messaging messages for this Firebase project. Configure `FCM_PROJECT_ID` and `FCM_CLIENT_EMAIL` as Worker variables, and configure the service-account PKCS#8 private key as the Worker secret `FCM_PRIVATE_KEY`. Never put the service-account private key in the Android app, Git, or chat.
6. Apply migration `0020_market_alert_push.sql` to the intended D1 environment and deploy the matching Worker version before registering devices.
7. Sign in to EPLER on Android, open Trading > Market opportunity alerts, tap **Enable Android push notifications**, and grant Android's notification permission.

The Firebase Android SDK requires Google Play services on the device. If the TECNO device does not have compatible Google Play services, FCM delivery will not work on that device and an alternative push provider or OEM-supported push channel will be needed. Android 13+ also requires runtime notification permission. The current app build is not configured with Firebase project identifiers or Worker sender credentials, so push delivery is scaffolded but not yet active. Do not claim a device is push-enabled until a real notification has been received on the target phone.
