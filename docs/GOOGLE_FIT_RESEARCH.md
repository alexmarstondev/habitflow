# Google Fit research — sunset, successors, and the Google Health API we built instead

**Date:** 2026-12-20 (the brief's "Google Fit research/integration" queue item) ·
**Scope:** decide whether Zentra can integrate Google Fit, and if not, what the
supported successor is — against primary sources only (Google's own pages and
discovery documents, fetched and probed from this network on the date above;
"measured" = a live query we ran ourselves). Google's doc sites were partly
blocked from this network (see reachability), so every claim below is labelled
with how it was verified.

## Reachability & sourcing constraints (observed from the dev network, 2026-12-20)

| Host | Result | How |
| --- | --- | --- |
| `health.googleapis.com` (`$discovery/rest?version=v4beta`) | reachable | live fetch **200** — full discovery document saved |
| `health.googleapis.com/v4beta/users/me/dataTypes/steps/dataPoints` | reachable | live GET → **401 UNAUTHENTICATED** (route exists; OAuth required) |
| `oauth2.googleapis.com` (token endpoint) | reachable | host resolves/serves; never called with real credentials |
| `accounts.google.com` (consent) | reachable | host serves; never navigated during QA |
| `developers.google.com`, `cloud.google.com` | **403** | blocked even from a real Chromium on this network |
| websearch tool | HTTP 402 (quota) | — |
| DuckDuckGo lite | reachable, rate-limited (HTTP 202 after a few queries) | curl with delays; used for timeline corroboration |
| secondary sources (`sahha.ai`, `trendsfaq.com`) | reachable | webfetch 200 — Fit sunset corroboration |

Same implication as `docs/NUTRITION_RESEARCH.md` Finding 3: Google's own prose
pages could not be read directly from here, so timeline claims below are
corroborated by Google's migration-guide text as surfaced in search snippets
plus independent secondary sources — while the API contract itself is **primary**
(the live discovery document, which needs no prose page).

## Finding 1 — Google Fit is being turned off; building on it = dead code

- **Fit APIs (including the REST API Zentra would have used) are supported only
  until the end of 2026** — Google's Fit migration guide carries a caution box
  to that effect with no finer-grained date. Today is 2026-12-20: days away.
- **New Fit signups closed on 1 May 2024** (Google announcement, corroborated
  by the secondary sources above): a new Google Cloud project cannot even get
  Fit credentials anymore.
- The Goals API, Sensor API and BLE API have **no** cloud successor at all.
- **Fitbit Web API was switched off on 2026-11-02** — the other candidate
  integration path died seven weeks before this research ran.

**Conclusion:** integrating Google Fit REST would ship code that is dead on
arrival. **Rejected.**

## Finding 2 — the successor map (what Google actually points people at)

| Fit surface | Successor | Fit for Zentra? |
| --- | --- | --- |
| Fit REST / cloud | **Google Health API** (v4beta) | ✅ server-side OAuth, read-only scopes — this is what we built |
| Android step reads | Health Connect | ❌ on-device, Android-only, no OAuth/web path |
| Wear OS sensors | Health Services | ❌ wearable-side SDK, no cloud account flow |
| Goals / Sensor / BLE | none | ❌ nothing to migrate to |
| Fitbit Web API | shut down 2026-11-02 | ❌ no longer exists |

Health Connect is the right answer for an Android app reading its own device
sensors; Zentra's sync must work from the web/desktop account, so the cloud
successor is the only one that fits the architecture rule from
`docs/RADIO_RESEARCH.md`: external APIs are backend-side enrichments behind our
own API, never a hard dependency.

## Finding 3 — Google Health API v4beta: the verified contract

Primary source: `https://health.googleapis.com/$discovery/rest?version=v4beta`
(fetched 200 on 2026-12-20; method/schema extracts preserved with this research).
Endpoint liveness: `GET /v4beta/users/me/dataTypes/steps/dataPoints` →
**401 UNAUTHENTICATED** — the route is real and simply wants a bearer token.

What we pinned from the discovery document:

- **Daily step rollups** — `POST /v4beta/users/me/dataTypes/steps/dataPoints:dailyRollUp`
  with `{range: {start, end}: CivilTimeInterval, pageSize, windowSizeDays}` →
  `rollupDataPoints[].steps.countSum` (arrives as a string).
- **Weight samples** — `GET /v4beta/users/me/dataTypes/weight/dataPoints` with a
  documented time filter (`weight.sample_time.civil_time >= "YYYY-MM-DD" AND … < …`)
  → `dataPoints[].weight.weightGrams` (grams; we convert to kg).
- **Scopes (read-only, what we request):**
  `googlehealth.activity_and_fitness.readonly` +
  `googlehealth.health_metrics_and_measurements.readonly`, plus `openid`/`email`
  for identity. No write scope exists in our client — Zentra never writes health
  data back.
- **Token exchange:** `https://oauth2.googleapis.com/token`
  (`grant_type=authorization_code` / `refresh_token`), offline access so the
  refresh token survives; `access_type=offline&prompt=consent` on the consent URL.
- **Production gate:** the health scopes are **Restricted** — Google requires a
  scope review before production use. Documented data sources at v4beta are
  Fitbit and Pixel hardware; the API is labelled beta and changes monthly.

## Decision

1. **Google Fit REST: rejected** (Finding 1) — no code was written for it.
2. **Google Health API: built**, env-gated on `GOOGLE_HEALTH_CLIENT_ID` /
   `GOOGLE_HEALTH_CLIENT_SECRET` (separate from the login OAuth client):
   `backend/services/google_health.py` (consent URL, token refresh, daily step
   rollups + weight samples over a trailing 14-day civil window),
   `GET/POST /api/google-health/{status,connect,callback,sync,disconnect}` in
   `backend/api.py` (state cookie one-shot, audit log, Persian error messages),
   a Settings row that **renders only when the deployment reports
   `configured: true`** — an unconfigured install shows nothing, so no dead
   button can ever promise a provider the backend cannot complete. Tests:
   `backend/tests/test_google_health.py`, `frontend/src/test/googleHealth.test.tsx`.
3. **Honesty rules shipped with it:** a failed sync keeps the previous window
   instead of writing zeros; denied consent is reported as a choice; disconnect
   forgets tokens *and* data; nothing is ever invented when Google returns an
   empty window.

## Blocked on the user (before this can go to production)

1. A **Google Cloud project** with the Google Health API enabled and OAuth
   client ID/secret issued for the deployment origin (web + callback URL
   `…/api/google-health/callback`).
2. Google's **Restricted-scope review** for
   `googlehealth.*.readonly` — required before real user data flows in
   production; until then the feature stays invisible (env-gated off).
3. Same residual risk as every Google surface here: **end-user reachability
   inside Iran is not verifiable from this network** — the integration is
   backend-side and non-blocking, so the app works fully without it.
