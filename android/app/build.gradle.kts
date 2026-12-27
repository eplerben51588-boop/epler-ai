plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val eplerAiUrl = providers.gradleProperty("EPLER_AI_URL").orElse(providers.environmentVariable("EPLER_AI_URL")).getOrElse("https://epler-ai.eplerben51588.workers.dev/")
val fcmProjectId = providers.gradleProperty("FCM_PROJECT_ID").orElse(providers.environmentVariable("FCM_PROJECT_ID")).getOrElse("")
val fcmAppId = providers.gradleProperty("FCM_APP_ID").orElse(providers.environmentVariable("FCM_APP_ID")).getOrElse("")
val fcmApiKey = providers.gradleProperty("FCM_API_KEY").orElse(providers.environmentVariable("FCM_API_KEY")).getOrElse("")
val fcmSenderId = providers.gradleProperty("FCM_SENDER_ID").orElse(providers.environmentVariable("FCM_SENDER_ID")).getOrElse("")
val configuredFcmValues = listOf(fcmProjectId, fcmAppId, fcmApiKey, fcmSenderId).count { it.isNotBlank() }
if (configuredFcmValues != 0 && configuredFcmValues != 4) {
    throw GradleException("Firebase Android configuration is incomplete. Set FCM_PROJECT_ID, FCM_APP_ID, FCM_API_KEY, and FCM_SENDER_ID together, or leave all four blank.")
}
fun buildConfigString(value: String) = "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""


android {
    namespace = "ai.epler.mobile"
    compileSdk = 36

    defaultConfig {
        applicationId = "ai.epler.mobile"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("String", "EPLER_AI_URL", buildConfigString(eplerAiUrl))
        buildConfigField("String", "FCM_PROJECT_ID", buildConfigString(fcmProjectId))
        buildConfigField("String", "FCM_APP_ID", buildConfigString(fcmAppId))
        buildConfigField("String", "FCM_API_KEY", buildConfigString(fcmApiKey))
        buildConfigField("String", "FCM_SENDER_ID", buildConfigString(fcmSenderId))
    }

    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
    implementation("com.google.firebase:firebase-messaging")
    implementation("androidx.camera:camera-camera2:1.4.2")
    implementation("androidx.camera:camera-lifecycle:1.4.2")
    implementation("androidx.camera:camera-video:1.4.2")
    implementation("androidx.camera:camera-view:1.4.2")
    implementation("androidx.activity:activity-ktx:1.10.1")
}
