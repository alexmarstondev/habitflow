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

Debug builds use the committed `app/debug.keystore`, whose SHA-1 is stable but
is **not** tied to a real OAuth client. The release (**upload**) key lives in
`android/keystore/zentra-upload.keystore` — gitignored, with the password and
fingerprint in `android/keystore/CREDENTIALS.txt` (back it up off this
machine):

```
SHA-1: 8B:FF:83:36:18:76:4A:C6:21:63:1B:2D:82:84:7C:70:9D:37:CF:90
alias: zentra   valid: 2026-12-14 .. 2054-05-01
```

Register **that** SHA-1 for the Google Cloud Android OAuth client (package
`app.zentra`), then set the repo variable `GOOGLE_CLIENT_ID`. See
`docs/PLAY_CONSOLE.md` §2.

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

CI: run the `apk` workflow (`.github/workflows/apk.yml`, manual dispatch). It
produces `app-debug.apk` (`zentra-apk`) and an AAB (`zentra-aab`) as artifacts.
The release bundle is **signed with the upload key** when these repository
secrets are set — they are (since 2026-12-14), and the job log ends with
`AAB is SIGNED` plus the cert SHA-1 so every run is self-verifying:

- `ZENTRA_KEYSTORE_B64` — base64 of `android/keystore/zentra-upload.keystore`
  (the workflow decodes it into the runner's temp dir; no keystore file is ever
  committed or passed around as a path)
- `ZENTRA_KEYSTORE_PASSWORD`, `ZENTRA_KEY_ALIAS` (`zentra`),
  `ZENTRA_KEY_PASSWORD`

Without those secrets Gradle still emits an honest **unsigned** AAB, which
cannot be uploaded to Play. `docs/PLAY_CONSOLE.md` owns the Play-side steps.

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

Local compilation is done by **CI** (the `apk` workflow): the Android SDK/JDK
are unavailable in this environment, so every build runs there — verified green
on 2026-12-14 (run `49313744577`: debug APK + **signed** AAB). What is still
missing is a **device**: no Android hardware has run this build, so the first
install on a real phone is the device-verification step.

Local builds need a JDK 17 and Android SDK 34; the project intentionally has no
committed SDK path.

## Files

- `app/src/main/java/app/zentra/MainActivity.java` — WebView, lifecycle,
  Credential Manager sign-in, cookie hand-off.
- `app/src/main/AndroidManifest.xml` — single launcher activity.
- `app/build.gradle.kts` — SDK levels and the `GOOGLE_SERVER_CLIENT_ID`
  `BuildConfig` field.
