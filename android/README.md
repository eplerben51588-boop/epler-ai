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
