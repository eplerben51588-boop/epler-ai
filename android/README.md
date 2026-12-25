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
- No bundled model or paid provider SDK.

This is a source project. GitHub Actions now builds an unsigned debug APK and stores it as a workflow artifact when the Android build job passes. It is not a signed release APK and has not yet been installed or tested on a physical phone. File picker/share-sheet integration, secure account sign-in, notifications, voice, and the opt-in floating overlay are later native milestones. The current Worker URL must serve the updated web app before the new PWA behavior appears in the Android shell.
