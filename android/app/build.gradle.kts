plugins {
    id("com.android.application")
}

android {
    namespace = "app.zentra"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.zentra"
        minSdk = 24
        targetSdk = 34
        versionCode = 2
        versionName = "1.1"

        // Public OAuth "Web application" client ID, used as the server client ID
        // for Credential Manager. Override with -PzentraGoogleClientId=... or the
        // GOOGLE_CLIENT_ID environment variable. Empty disables native sign-in
        // gracefully, leaving the in-app browser login intact.
        val googleClientId = (project.findProperty("zentraGoogleClientId") as String?)
            ?: System.getenv("GOOGLE_CLIENT_ID")
            ?: ""
        buildConfigField("String", "GOOGLE_SERVER_CLIENT_ID", "\"$googleClientId\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        // A fixed DEBUG keystore makes every CI build identically signed. Without
        // this, each GitHub runner generates a new "Android Debug" key and Android
        // refuses to install the new APK over the previous one. This key is for
        // debug builds only and is NOT a release credential.
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        create("release") {
            // Release signing is supplied at build time; no keystore or password
            // is ever committed. When absent, release artifacts are unsigned.
            val store = System.getenv("ZENTRA_KEYSTORE_FILE")
            val password = System.getenv("ZENTRA_KEYSTORE_PASSWORD")
            val alias = System.getenv("ZENTRA_KEY_ALIAS")
            if (!store.isNullOrEmpty() && !password.isNullOrEmpty() && !alias.isNullOrEmpty()) {
                storeFile = file(store)
                storePassword = password
                keyAlias = alias
                keyPassword = System.getenv("ZENTRA_KEY_PASSWORD") ?: password
            }
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
        }
        release {
            isMinifyEnabled = false
            if (!System.getenv("ZENTRA_KEYSTORE_FILE").isNullOrEmpty()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Native Google Sign-In: Credential Manager returns a Google ID token that
    // the backend verifies at /api/auth/google/token.
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
}
