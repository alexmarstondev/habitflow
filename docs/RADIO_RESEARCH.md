# Radio & ambient audio — licensing and reachability research

**Date:** 2026-12-15 (the unified brief's radio/ambient item) · **Scope:** the brief's
"radio/ambient audio (incl. Lofi Girl licensing research + Iran network
reachability)" item. Primary sources only; every quote below was fetched and
read on the date above.

## What ships today

- **Music radio — bundled, no third-party streams** (rewritten 2026-12-15,
  HANDOFF step 24): four stations (`relaxed`/`bright`/`night`/`dream`) over
  13 CC BY 4.0 tracks by Kevin MacLeod, trimmed to ~110s excerpts and shipped
  inside the app (`frontend/public/audio/music/`, provenance in that folder's
  README + `docs/THIRD_PARTY_ASSETS.md`). The SomaFM backend proxy and
  `nowplaying` endpoint are **deleted** — Finding 2's violations are gone.
  Playback is a plain `<audio>` element cycling each station's playlist in
  `components/radio/RadioPlayer.tsx`; `lib/radio.ts` holds the registry and
  has no network code at all. Attribution (incompetech.com + CC BY 4.0) shows
  in the station panel, the Focus section and Settings → درباره.
- **Focus ambience (the "ambient audio" half)** — eight bundled MP3s in
  `frontend/public/audio/` plus browser-generated Web Audio layers.
  Provenance is recorded in `frontend/public/audio/README.txt`: bundled from
  Mixkit Free Sound Effects (downloaded 2026-09-15), "Mixkit's current license
  permits use in online projects; verify the license before redistributing the
  files outside this application." In-application use is covered; the license
  page itself could not be re-fetched today (Cloudflare 403 — see reachability).

## Finding 1 — Lofi Girl: not licensed for our app

Source: `https://lofigirl.com/terms` — "GENERAL TERMS & CONDITIONS OF USE …
DATED 26/11/2026", Article 8.2 (tracks):

- "The User is authorized to reproduce and distribute the track for any use
  other than commercial."
- **"The reproduction, broadcasting or sharing of these tracks is only allowed
  on a limited list of platforms, namely: Youtube, Tik Tok, Twitch and
  Instagram."**
- "A commercial use of the work … is forbidden and can only be done after
  prior agreement obtained from LOFI by filling in this form."
- Per-platform attribution rules apply (artist + title + "Provided by Lofi
  Girl"), no modifications/remixes.

**Verdict:** the platform list is closed and ZENTRA is not on it. A Lofi Girl
station (or any in-app use of their tracks) is not permitted, commercial or
not. Commercial licensing exists but is a form-based negotiation — out of
scope for a free app.

## Finding 2 — SomaFM: TOS now forbids exactly what we ship

Source: `https://somafm.com/contact/tos.html` — **"(Last Updated Sep 4, 2026,
clarifying third-party and app use)"**:

- "We can't grant permission for third-party SomaFM clients or applications,
  even noncommercial ones."
- "Our music licensing agreements don't permit us to authorize third-party uses
  of our streams, branding, artwork, or metadata in standalone applications.
  In addition, anyone operating such an application could potentially become
  subject to music licensing obligations (BMI, SESAC, SoundExchange, etc.),
  which carry annual minimum fees that can be several thousand dollars per
  organization."
- "**As a result, we're not approving new third-party clients.**"
- "Streaming Audio Content Usage" restrictions, each requiring "explicit prior
  written permission": *embedding the Content in any website, application, or
  platform*; *re-streaming, retransmitting, or broadcasting the Content
  through any medium or service*; downloading/ripping; derivative works.
- "Embedding of streams, Scrobbling and Automated Re-Posting of Playlists
  Forbidden … 'Scrobbling' and/or automated re-posting of playlists and now
  playing information is against our terms of use, and we may block access to
  users or services what are doing this."

Mapping to our implementation:

| What we do | Clause it hits |
| --- | --- |
| 16 stations played inside a standalone app | third-party client / embedding in an application |
| Backend re-streams `ice1.somafm.com` to users | re-streaming / retransmitting without permission |
| `/api/radio/nowplaying` re-posts their song JSON | automated re-posting of now-playing information |

**Verdict:** the current radio violates the TOS as written, and permission is
pre-refused in the TOS itself. Continuing on SomaFM is not an option we can
ship; the realistic exposure is IP-blocking of our proxy (their stated
enforcement) plus the licensing-fee exposure they call out.

## Finding 3 — reachability (observed from the dev network, 2026-12-15)

| Host | Result | How |
| --- | --- | --- |
| `somafm.com` | reachable | webfetch 200 |
| `lofigirl.com` | reachable | webfetch 200 |
| `archive.org`, `web.archive.org` | **refused / transport error** | webfetch, browser (`ERR_CONNECTION_REFUSED`) |
| `developer.jamendo.com` | transport error | webfetch |
| `mixkit.co` | Cloudflare 403 for agent IPs | webfetch + in-app browser |
| search engines (websearch tool, DuckDuckGo HTML) | quota 402 / captcha | — |

Implications:

1. **The proxy architecture is still right.** The browser only ever talks to
   our origin; whatever upstream we use is fetched by the backend (Railway,
   outside Iran). Upstream reachability from Iranian networks does not matter
   for playback — only **our own domain's reachability from Iran** does
   (residual open risk; not yet verifiable from here).
2. **SomaFM is not observably blocked in Iran right now** (its website loads
   from this network) — the proxy today mainly buys speed/consistency, not
   censorship circumvention. Any replacement keeps the proxy anyway.
3. **Sourcing work is constrained from this network:** archive.org is
   unreachable (curation + terms), Mixkit blocks agent IPs (license text),
   web search is quota-blocked. License verification for a replacement source
   may need the user's own browser or a later retry.

## Options considered

1. **Ask SomaFM for permission** — pre-refused by the TOS ("not approving new
   third-party clients"). Dead end.
2. **Lofi Girl / YouTube / Twitch embeds** — closed platform list (Finding 1)
   and YouTube/Twitch are blocked in Iran anyway: unusable for our audience.
3. **Keep SomaFM and ship anyway** — knowingly shipping against an explicit
   Sep-2026 refusal with named fee exposure. Not acceptable.
4. **Replace the source with explicitly licensed music** — keeps the feature.
   Two shapes: (a) *bundle* free-licensed tracks the way Focus already bundles
   Mixkit SFX (zero new infrastructure, offline + Iran-proof, costs repo/bundle
   size; **blocked today on reading Mixkit's music license**), or (b) *stream*
   a license-permissive library such as Internet Archive CC/netlabel material
   (no bundle cost; **blocked today on archive.org reachability**).
5. **Take the music radio down** — removes the violation immediately; Focus
   ambience (licensed, bundled) stays, so "ambient audio" survives. Loses the
   bar, stations, Home card and music media-key path; the brief's radio item
   would end as "researched, removed pending a licensed source".

## Decision

**Option 4a — bundle explicitly licensed tracks** (chosen and shipped
2026-12-15, HANDOFF step 24):

- **Source:** Incompetech (Kevin MacLeod, CC BY 4.0) — attribution required,
  commercial use permitted; no platform restrictions. The SomaFM proxy and
  `nowplaying` endpoint get deleted, so Finding 2's violations all go away.
- **Pipeline:** download tracks → trim/transcode with `ffmpeg` via the
  `imageio-ffmpeg` wheel (bundled binary — no system ffmpeg install) →
  `frontend/public/audio/music/` + provenance in the README + the site's
  attribution/third-party pages.
- **Why not 4b:** archive.org is unreachable from this network (Finding 3),
  so a streaming source cannot even be evaluated today. Bundled files are
  offline- and Iran-proof and match how Focus ambience already ships.

Shipped: `lib/radio.ts` (stations/playlists, no network), `RadioPlayer`
(playlist cycling, `onEnded` advance, credits), `RadioSection`/`RadioOverlay`
(live-stream fallback removed), `radio.test.ts` (local-path registry contract),
backend proxy + `test_radio_proxy.py` deleted.
