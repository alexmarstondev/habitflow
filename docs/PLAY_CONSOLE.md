# Google Play Console — account + listing checklist

> Prepared 2026-12-14 as part of the Android APK step. **No developer account
> exists yet** — creating it costs **$25 (one-time)** and can only be done by the
> user. This file splits the work into *you* (Google accounts, payment, console
> clicks) and *repo* (builds, signing, copy, assets), so nothing is lost between
> steps. Policies change: anything marked *confirm at signup* is stated as of
> 2026-12 and should be re-read in the console itself.

## Where things stand

| Item | State |
| --- | --- |
| Play developer account ($25) | **not created — you** |
| Package name | `app.zentra` (versionCode **2**, versionName **1.1**) |
| Signed AAB | ✅ CI builds it — `zentra-aab` artifact, run [`49313744577`](https://github.com/alexmarstondev/habitflow/actions/runs/49313744577) (signed, verified in-log) |
| Debug APK for your phone | ✅ `zentra-apk` artifact, same run |
| Upload keystore | ✅ generated 2026-12-14, `android/keystore/` (**gitignored**), mirrored into 4 GitHub secrets |
| Upload key SHA-1 | `8B:FF:83:36:18:76:4A:C6:21:63:1B:2D:82:84:7C:70:9D:37:CF:90` |
| Google Cloud **Android** OAuth client (native Google sign-in) | not created — you (needs the SHA-1 above) |
| Privacy policy URL | **missing** — Play requires one; a public `/privacy` page is queued |
| Store listing assets (512 icon, 1024×500 feature graphic, 2–8 screenshots) | missing — queued |
| Data safety form answers + content-rating questionnaire | not drafted — queued (source of truth: `DATA_INVENTORY.md`) |

## 1. You: create the developer account

1. Sign in to a Google account (ideally the same one used for the web app's
   OAuth project, so the two live together).
2. Go to `play.google.com/console` → **Create developer account**.
3. Accept the developer agreement.
4. Pay the **$25 one-time** registration fee (card).
5. Choose account type:
   - **Individual** — fastest; Google will ask for identity verification
     (legal name, address, phone, and usually a government ID + address
     verification before you can publish). Have the documents ready.
   - **Organization** — needs business registration documents (and, in some
     regions, a D-U-N-S number); slower, only worth it if you have a registered
     company.
6. Verify the phone number and email; turn on 2-step verification on the Google
   account.
7. Wait for the verification result (hours to a few days).

**Confirm at signup:** whether a *closed test with ≥12 testers for 14
consecutive days* is required before production for your account type — Google
applies this rule to **new personal accounts** created after 2023-11-13. If it
applies, budget ~2 weeks of calendar time: we upload to the closed track, you
invite 12 testers (any Google accounts), they stay opted in for 14 days. It does
not block internal testing (up to ~100 testers) in the meantime.

## 2. You (can do today, no Play account needed): Android OAuth client

Native Google sign-in inside the app needs a Google Cloud **Android** OAuth
client bound to our signing key:

1. Google Cloud Console → same project as the web OAuth client →
   **Credentials → Create credentials → OAuth client ID → Android**.
2. Package name: `app.zentra`
3. SHA-1: `8B:FF:83:36:18:76:4A:C6:21:63:1B:2D:82:84:7C:70:9D:37:CF:90`
4. Copy the resulting **Web application** client ID (or reuse the existing web
   one) and tell us — we set the repo variable `GOOGLE_CLIENT_ID`, and CI starts
   building with Credential Manager enabled.

Skipping this is safe: the APK builds without it and Google login falls back to
the in-app browser flow that works today.

## 3. You: create the app and upload (once the account exists)

1. **Create app** → name `Zentra` (or `زنترا`) → language **Persian** →
   **Free** → **App** (not a game).
2. **Package name `app.zentra` is permanent after creation.** If Play says the
   namespace is taken (it is a generic name — we cannot check from outside the
   console), tell us **immediately**: we change `applicationId` before anything
   is uploaded, and re-run CI. Never accept a different package silently.
3. **Setup → App signing**: choose **Google-managed (Play App Signing)** —
   Google holds the real app-signing key; our keystore is only the *upload*
   key, which is why losing it is recoverable but annoying.
4. **Testing → Internal testing** → upload the `zentra-aab` artifact →
   release name `1.1 (2)`.
5. **Store listing**: app name, short/full description, icon 512×512, feature
   graphic 1024×500, 2–8 phone screenshots, category **Productivity**, contact
   email. Copy + assets are our queue item.
6. **Policy → Data safety**: filled from `DATA_INVENTORY.md` — collected:
   account identifiers (email/phone), user-generated content (habit/note/meal
   text), health & fitness activity (habit completion, nutrition logs), device
   identifiers for crash/login security; **not sold, not shared with third
   parties, no ads**. Declare only what is true.
7. **Policy → Content rating**: IARC questionnaire; the app has no violence,
   social features with unrestricted contact, or monetised gambling — expect
   "Everyone"/"Teen", answer from the app itself.
8. **Policy → Privacy policy**: URL of our public privacy page (queued) —
   required because the app collects personal data.
9. **Target audience**: 13+ (the app is not directed at children).
10. **App access**: reviewers do not need an account — **guest mode** (the
    login card's «ورود مهمان») reaches every feature; write that in the
    instructions instead of a test password.
11. **Ads**: none. **Monetisation**: free, no in-app purchases.
12. Release: internal → closed (see §1) → production.

## 4. Repo: still to do before submission (queued, not blocking §1)

- **Public privacy policy page** (`/privacy`, outside the app shell like
  `features`/`download`) — real content only, no placeholders.
- **Store listing copy** (Persian primary) + **assets**: 512 icon and feature
  graphic from the existing brand files, screenshots captured with Playwright at
  1080×1920 from the live app.
- **Data safety + content rating** draft answers derived from
  `DATA_INVENTORY.md`, ready to paste into the console.
- Set repo variable `GOOGLE_CLIENT_ID` once §2 is done.

## Reference: what CI gives you

`.github/workflows/apk.yml` (manual dispatch, default branch):

- `zentra-apk` — debug-signed APK (stable debug keystore, installs over
  previous builds), for your phone.
- `zentra-aab` — release bundle signed with the upload key when
  `ZENTRA_KEYSTORE_B64` + `ZENTRA_KEYSTORE_PASSWORD` + `ZENTRA_KEY_ALIAS` +
  `ZENTRA_KEY_PASSWORD` secrets exist (they do — set 2026-12-14), otherwise an
  honestly unsigned bundle. The job log prints `AAB is SIGNED` + the cert SHA-1
  so a run is self-verifying.
- Keystore custody: `android/keystore/CREDENTIALS.txt` in the repo checkout —
  **back it up off this machine** (password manager + a copy of the file). It is
  gitignored; CI only ever sees the base64 secret.
