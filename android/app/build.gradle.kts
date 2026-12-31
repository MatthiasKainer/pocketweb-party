import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
// Knocks need a Firebase project. A build without the file works and gets no knocks.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")
// The Play upload key: a properties file outside the repository (storeFile, storePassword, keyAlias, keyPassword),
// named by POCKETWEB_UPLOAD_KEY. Without it a release build is unsigned.
val uploadKey = System.getenv("POCKETWEB_UPLOAD_KEY")?.let { path ->
    Properties().apply { file(path).inputStream().use { load(it) } }
}
android {
    namespace = "dev.pocketweb.app"
    compileSdk = 36
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    defaultConfig {
        applicationId = "dev.pocketweb.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 14
        versionName = "0.10.1"
        // The app's own native code is built for arm64 only; keep other ABIs of dependencies out.
        ndk { abiFilters += "arm64-v8a" }
    }
    if (uploadKey != null) signingConfigs.create("upload") {
        storeFile = file(uploadKey.getProperty("storeFile"))
        storePassword = uploadKey.getProperty("storePassword")
        keyAlias = uploadKey.getProperty("keyAlias")
        keyPassword = uploadKey.getProperty("keyPassword")
    }
    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("upload")
        }
    }
    sourceSets.getByName("main").jniLibs.srcDirs("src/main/jniLibs")
}
dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    implementation("com.google.mlkit:genai-prompt:1.0.0-beta4")
    // 0.17 and later need a Kotlin 2.3 compiler; this project builds with 2.2.
    implementation("com.google.ai.edge.litertlm:litertlm-android:0.16.1")
    implementation("com.google.firebase:firebase-messaging:24.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
}
