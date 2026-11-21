# Zentra Android shell

A thin WebView around the deployed web app (`https://zentraa.up.railway.app/`).
It exists so Zentra has a real launcher presence and native Google Sign-In —
there is no second UI to keep in sync.

## Google Sign-In setup (required once)

Google blocks its OAuth page inside embedded WebViews, so the app signs in
natively with Credential Manager and trades the ID token for a session cookie.

1. In the same Google Cloud project as the web OAuth client, create an
   **Android** OAuth client:
   - Package name: `app.zentra`
   - SHA-1: the signing key's fingerprint (see below).
2. Set the repository variable `GOOGLE_CLIENT_ID` to the **Web application**
   client ID. The build passes it to Credential Manager as the server client ID.
3. Optionally list the Android client ID in the backend's
   `GOOGLE_ANDROID_CLIENT_ID`. The token endpoint already accepts
   `GOOGLE_CLIENT_ID`; adding the Android ID covers tokens minted against it.

If `GOOGLE_CLIENT_ID` is unset the APK still builds; the Google button simply
keeps using the normal browser flow.

### Signing fingerprint

Debug builds use the CI machine's debug keystore, whose SHA-1 changes between
runners, so a debug APK cannot be tied to a stable Android OAuth client. Use a
fixed release keystore for anything that should sign in with Google:

```bash
keytool -list -v -keystore release.keystore -alias zentra
```

Register that SHA-1, then build a release bundle (see the main docs for the
signing environment variables).

## Stability notes

- **Stable debug signature:** `app/debug.keystore` is committed so every CI run
  produces an identically signed debug APK. Previously each GitHub runner used a
  different generated "Android Debug" key, so Android refused to install a new
  build over the old one (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). This key is for
  **debug builds only** — release signing still uses the secrets described below.
- **Visible failures:** startup, network loss, first-load errors, HTTP 5xx and a
  25-second load timeout all show a Persian recovery screen with a retry button.
  Lifecycle and errors are logged as `Zentra` in logcat.
- **Legacy icon fallback:** `ic_launcher_round.png` exists for pre-API-26 devices;
  previously the adaptive vector only existed under `mipmap-anydpi-v26`.
- **Network security:** cleartext traffic and user CAs are disabled.
- Version is `1.1` (code 2) so an upgrade over the previous build is accepted.

## Build

CI: run the `apk` workflow (`.github/workflows/apk.yml`). It produces
`app-debug.apk` and an AAB as artifacts. The AAB is **unsigned** unless a release
keystore is provisioned in the runner and these repository secrets are set:
`ZENTRA_KEYSTORE_FILE` (path to the keystore), `ZENTRA_KEYSTORE_PASSWORD`,
`ZENTRA_KEY_ALIAS`, `ZENTRA_KEY_PASSWORD`. An unsigned AAB cannot be uploaded to
Play.

## Native features

- **Splash & icons:** Android 12+ system splash plus a legacy branded splash,
  adaptive launcher icons, and red/black brand colours from `res/values`.
- **Notifications:** three channels (habits, focus, achievements). The web app
  can raise a local notification through
  `ZentraAndroid.notify('habits' | 'focus' | 'achievements', title, body)`;
  `POST_NOTIFICATIONS` is requested at first use on Android 13+.
- **Deep links:** `https://zentraa.up.railway.app/…` and `zentra://app/…` open the
  app. Non-Zentra URLs are handed to the external browser.
- **Network & files:** a retry page on load failure, file-picker support for
  uploads and `DownloadManager` for downloads.
- **Lifecycle:** cookies are flushed on pause, the WebView is destroyed on
  teardown, and background IO is shut down.

These have **not been compiled or device-tested**: Android SDK/JDK are
unavailable locally and Google Maven cannot be reached from this environment.
Treat the first CI build as the verification step.

Local builds need a JDK 17 and Android SDK 34; the project intentionally has no
committed SDK path.

## Files

- `app/src/main/java/app/zentra/MainActivity.java` — WebView, lifecycle,
  Credential Manager sign-in, cookie hand-off.
- `app/src/main/AndroidManifest.xml` — single launcher activity.
- `app/build.gradle.kts` — SDK levels and the `GOOGLE_SERVER_CLIENT_ID`
  `BuildConfig` field.
