# Nutrition-database research — USDA / Edamam / "OFD" / Open Food Facts / Iranian foods

**Date:** 2026-12-17 (the brief's "nutrition-database research (USDA/OFD/Edamam,
Iranian foods)" item) · **Scope:** evaluate external food-data sources for the
Calories feature against primary sources only (official API docs, official
license/pricing pages). Every URL below was fetched and read on the date above;
"measured" = a live query we ran ourselves. Search engines were unusable from
this network (see reachability), so "OFD" was probed directly and is reported
honestly as ambiguous.

## Reachability & sourcing constraints (observed from the dev network, 2026-12-17)

| Host | Result | How |
| --- | --- | --- |
| `fdc.nal.usda.gov`, `api.nal.usda.gov` | reachable | webfetch 200; live POST search (DEMO_KEY) 200 |
| `api.data.gov` (key signup) | reachable | webfetch 200 (form is JS-rendered) |
| `developer.edamam.com`, `www.edamam.com` | reachable | webfetch 200 |
| `world.openfoodfacts.org`, `openfoodfacts.github.io` | reachable | webfetch 200 |
| `nnftri.ac.ir` (English + Persian) | reachable | webfetch 200 |
| `openfooddata.org` | transport error | webfetch — could not verify |
| websearch tool | HTTP 402 (quota) | — |
| DuckDuckGo HTML / Google / Brave / Ecosia / Mojeek | captcha / blocked / 403 | Bing returned a fake "no results" |
| `docs.google.com` (OFF's requested usage form) | not tested | Google reachability from Iranian users is a residual risk (unverified) |

Same implications as `docs/RADIO_RESEARCH.md` Finding 3: sourcing work is
constrained from this network, and **end-user reachability inside Iran is not
verifiable from here** — so the architecture rule stands: any external API is a
backend-side enrichment, never a hard dependency; the local catalog must keep
working when the network does not.

## Finding 1 — USDA FoodData Central: best license, weak Iranian coverage

Sources: `https://fdc.nal.usda.gov/api-guide`, `https://fdc.nal.usda.gov/`,
`https://fdc.nal.usda.gov/download-datasets`, `https://api.data.gov/signup/`.

- **License — the strongest of all candidates:** "USDA FoodData Central data are
  in the public domain and they are not copyrighted. They are published under
  CC0 1.0 Universal (CC0 1.0). No permission is needed for their use" (api-guide
  §Licensing). Attribution is requested, not required. We may snapshot data into
  our own seed file legally — no share-alike, no caching ban.
- **API:** REST, two endpoint families (`/foods/search`, `/food/{fdcId}` etc.).
  "Anyone may access and use the API. However, a data.gov API key must be
  incorporated into each API request." Key signup is a form at
  `https://api.data.gov/signup/` (page reachable; form fields JS-rendered —
  exact signup friction **unverified**). Keys are free of any payment step as
  far as the pages show; "Any API keys discovered online, such as those in a
  code repository, will be deactivated" → env-gate, never commit (matches repo
  rule).
- **Rate limits:** "a default rate of 1,000 requests per hour per IP address …
  Exceeding this limit will cause the API key to be temporarily blocked for 1
  hour" (429 on exceed; `X-RateLimit-Limit`/`X-RateLimit-Remaining` headers).
  `DEMO_KEY` (no signup): 30/hour and 50/day per IP — enough for evaluation,
  not for shipping.
- **Dataset types** (homepage): Foundation Foods (analytical, updated twice
  yearly — Oct 2026 release current), SR Legacy (final 2018 release, no longer
  updated), Survey/FNDDS (US dietary survey, every 2 years), Experimental,
  Branded (label data, monthly). Full offline downloads exist: SR Legacy JSON
  12.3 MB zipped / 205 MB unzipped; Foundation JSON 681 KB / 9 MB; full CSV
  463 MB / 3.1 GB (`/download-datasets`) — i.e. an offline seeding pipeline is
  feasible without any API key.
- **Iranian/Persian coverage — measured 2026-12-17 via live API queries:**
  - `query=fesenjan` → **0 hits**; `query=koobideh` → **0 hits**.
  - `query=ghormeh sabzi` → **2 hits, both Branded US-market items**
    (SADAF "SABZI POLO" spice mix; an Indian pav bhaji spice) — not the stew.
  - `query=قورمه سبزی` (Persian script) → **0 hits**; `query=Persian stew` →
    1,673 hits, all generic US "Stew, beef/chicken/…" FNDDS rows.
  - Conclusion: FDC has essentially **no Iranian mixed dishes**, and search is
    English/transliteration-only — a poor match for a Persian-first search box
    (`CaloriesPage.tsx`: placeholder «جستجوی فارسی؛ مثلاً قورمه، کباب یا ماست»;
    `nutrition.py normalize_query` normalizes ی/ک but has nothing English to
    match). FDC is useful for **base ingredients** (rice, lentils, oil, yogurt…)
    and for CC0 offline enrichment — not for dish-level search.

## Finding 2 — Edamam: paid only, no caching, payment friction in Iran

Sources: `https://developer.edamam.com/food-database-api`,
`https://developer.edamam.com/edamam-nutrition-api`,
`https://developer.edamam.com/attribution`, `https://www.edamam.com/`.

- **Pricing (Food Database API page):** EnterpriseBasic **$14/month prepaid**
  (100,000 calls/month, 50 food/UPC requests per minute, **30-day trial**),
  EnterpriseCore **$69/month**, EnterprisePlus **$299/month**,
  EnterpriseUnlimited custom, "Requires Credit Card". No free production tier
  is listed — while `www.edamam.com`'s own page metadata still markets "Get
  free access to a database with close to 900,000 foods" (schema.org offer
  text). **The pricing tables contradict the "free access" marketing; treat
  paid-only as the truth and the free-access claim as stale.**
- **Pricing (Nutrition Analysis API page):** EnterpriseBasic Multilingual
  **$29/month** (10-day trial, 2,500 recipes/month, 10,000 text-analysis hits),
  Core **$299/month**, Unlimited custom. Its comparison table lists
  **"Commercial use: no"** on the Basic plan.
- **License restrictions that break our local-first model:**
  - "The terms of use of the Edamam Data … do not permit data caching unless
    explicitly permitted by Edamam … API customers can cache only the four
    basic macro nutrient datapoints — protein, total fat, net carbs and
    calories — as well as the foodId, food label and food image … The data
    returned in the response can be only used for presentation to the human end
    user who initiated the request and can not be stored unless explicitly
    permitted" (both doc pages, footnotes + Data Caching sections).
  - "All plans allow only human, end user driven requests. The terms of the API
    prohibit any automated programmatic requests with the goal to collect,
    scrape or save data."
  - Attribution is mandatory on every plan: the official badge is loaded via
    `<script src="https://developer.edamam.com/attribution/badge.js">` — a
    third-party script in our UI ("Not providing attribution is considered
    breach of contract and is followed by immediate service suspension").
  - Our app snapshots macros at log time and keeps a local catalog
    (`nutrition.py` §9.7.1 data-integrity rule) — i.e. we *store* nutrient data
    per user. Edamam permits at most four cached nutrients, only while a paid
    subscription is active, only behind a password. **Everyday operation of our
    current data model would violate the default terms.**
- **Payment/reachability for Iranian users:** all plans are prepaid/credit-card
  (pricing pages above). Iranian users cannot obtain international cards under
  US sanctions — an **analysis**, not a quoted fact; the pricing pages are the
  primary evidence that payment is mandatory and card-based. Signup friction
  beyond that is unverified (no trial taken).
- **Iranian food coverage: unverified.** The pages advertise "close to 900,000
  basic foods, restaurant items and consumer packaged foods" with no country
  breakdown; the food-search demo requires an account. We could not verify
  Persian-dish coverage without a paid key.

## Finding 3 — "OFD": ambiguous; most plausibly a typo for OFF

- The brief wrote "OFD". **No established nutrition database under that exact
  name could be confirmed from this network.** Search engines were unusable
  (captcha/403/quota — reachability table); Wikipedia full-text search for
  "OFD food composition database" returns *"There were no results matching the
  query"* (`https://en.wikipedia.org/w/index.php?search=OFD+food+composition+database&fulltext=1`).
  `openfooddata.org` (the only plausible "Open Food Data" domain) returned a
  transport error — could not verify it exists.
- Most plausible reading: **a keyboard typo for "OFF" = Open Food Facts**
  (D adjacent to F), which is the only major open food database that would
  appear in a list alongside USDA and Edamam — and which the brief also asks us
  to evaluate separately (barcode feature), so it is covered in Finding 4.
- Second plausible reading: the brief meant **Iranian food-composition data**
  (the brief's trailing "Iranian foods"), which in Iran means NNFTRI's table —
  see Finding 5.
- **Honest status: ambiguous.** If the user meant something else, we need the
  full name; nothing actionable hangs on it today either way.

## Finding 4 — Open Food Facts: right license and price, thin Iran coverage

Sources: `https://world.openfoodfacts.org/data`,
`https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/`,
measured query `https://world.openfoodfacts.org/api/v2/search?countries_tags_en=iran&fields=code,product_name,countries`.

- **License:** database under **ODbL 1.0**, contents under DbCL, images under
  CC-BY-SA 3.0 (`/data`). Share-alike + attribution apply to adapted databases
  — our merged local catalog would have to be offered back under ODbL if we
  redistribute it; in-app attribution is explicitly requested: "Clearly
  attribute Open Food Facts in your app … with clickable links". API is "100%
  free of charge and open to all" (`/data`).
- **API:** reads need **no key** — only a custom User-Agent
  (`AppName/Version (ContactEmail)`); writes need an account. They ask you to
  also fill an API usage form (`docs.google.com/forms/…` — a Google Forms URL,
  i.e. potentially unreachable for users in Iran; reachability unverified).
- **Rate limits:** "15 req/min/IP address for all read product queries
  (`GET /api/v*/product` …). 10 req/min/IP address for all search queries …;
  don't use it for a search-as-you-type feature, you would be blocked very
  quickly" (`/documentation/…/api/` §Rate limits). Bulk needs go to nightly
  exports (MongoDB dump, JSONL, CSV ~0.9 GB gz, Parquet on Hugging Face —
  `/data`).
- **Data quality:** "Data in the Open Food Facts database is provided
  voluntarily by users … there are no assurances that the data is accurate,
  complete, or reliable. The user assumes the entire risk" (API intro). Policy:
  "1 API call = 1 real scan by a user. Any attempt to scrape the database using
  the API will very likely be blocked" (`/data`).
- **Iran coverage — measured 2026-12-17:** `countries_tags_en=iran` →
  **642 products** total (sample: "Cheetoz", Iranian GS1 `626…` barcodes). That
  is a rounding error next to Iran's packaged-goods market: for the pending
  **food barcode** feature (HANDOFF queue step 8), expect a **miss for most
  Iranian products**, with a graceful "not found → quick-add/custom food" path.
  Community quality for the products that do exist is unaudited (see
  disclaimer above).

## Finding 5 — Iranian foods: what exists, what's usable

- **NNFTRI "Iranian Food Composition Table" exists but is not programmatically
  available.** NNFTRI's own English news page (2023 regional FCD webinar,
  `https://nnftri.ac.ir/en/?s=food+composition`): Dr. Neyestani "summarized the
  issues presented during these two days, **highlighted the existing Iranian
  food composition table and mixed dishes recipe and announced the readiness of
  the NNFTRI to share these data with the FCD network in the region**" — i.e.
  data exists, sharing is by bilateral arrangement with the WHO-EMRO Food
  Composition Data network, not a download or API. The Persian site confirms
  "تدوین جدول ترکیبات مواد غذایی" (compiling the food composition table) as a
  standing national program (`https://nnftri.ac.ir/?s=…` search, site reachable).
  **No API, no open license, no self-serve download was found.**
- **USDA has essentially no Iranian dishes** (Finding 1's measured queries) —
  only US-market Iranian-branded packaged goods in the Branded dataset.
- **Open Food Facts has 642 Iran-tagged products** (Finding 4) — packaged goods
  only, never home-cooked Persian dishes.
- **Practical consequence:** for Persian dishes (قورمه سبزی، قیمه، فسنجان…)
  there is no external source we can fetch — the curated local seed *is* the
  state of the art for us. The only realistic external wins are (a) CC0
  base-ingredient values from USDA, (b) barcode hits for the small slice of
  Iranian packaged goods OFF already has, (c) values the user enters themselves
  (custom foods — already shipped).

## Options considered

1. **Edamam as the main database** — rejected: paid-only from $14/mo,
   commercial-use "no" on the entry Nutrition plan, storage/caching of data
   largely forbidden (breaks log-time snapshots), mandatory third-party badge
   script, card payment unreachable under sanctions (Finding 2).
2. **Live USDA API as a runtime dependency** — rejected as a dependency:
   English-only search can't serve the Persian search box (measured 0 hits for
   Persian queries), and an external call must never be required for logging a
   meal (local-first rule). Keep as *optional enrichment*.
3. **Open Food Facts as barcode backend** — viable for the barcode feature:
   free, no key, ODbL-compatible with attribution; but expect frequent misses
   in Iran (642 products) and rate limits that forbid search-as-you-type
   (Finding 4). Enrichment-only, degrade to quick-add on miss.
4. **Offline curation from CC0/ODbL dumps** — best of both: download USDA
   SR Legacy/Foundation JSON (12.3 MB / 681 KB zipped) once, curate values into
   `backend/data/foods_seed.json` with provenance, no runtime network at all.
5. **Chase NNFTRI's Iranian table** — long-shot: exists but only via
   institutional contact (Finding 5); not a basis for a shipping feature.

## What ships today

Nothing external ships. The Calories feature runs entirely on:

- **A local seeded catalog** — `backend/data/foods_seed.json`: **124 foods**,
  Iranian-first (قورمه‌سبزی-style dishes, polo variants, kababs, breads,
  dairy, produce, some western/fast-food items), **15 Persian categories**, each
  row with `per_100g` macros `(calories, protein, carbs, fat)` and explicit
  portion rows (`g`/`plate`/`bowl`/`piece`/`hand`/`cup`… with gram weights). Its
  own header note says: *"Approximate per-100g values … Verify against a
  nutrition reference before relying on them clinically. Additive seed data …
  never overwrite user edits."* Loaded once (`lru_cache`) by
  `backend/services/nutrition.py`; malformed rows are skipped, not fatal.
- **Persian search over that table** — `search_foods()` with `normalize_query`
  (ی/ک + ZWNJ normalization), favorites → recent → alphabetical ordering,
  limit ≤ 50; UI is the search box in `CaloriesPage.tsx` («جستجوی فارسی؛
  مثلاً قورمه، کباب یا ماست»).
- **Custom foods** — `create_custom_food()` stores user-entered per-100g macros
  in the user's own data (`custom_foods`), bounded (calories ≤ 900/100g), from
  the «غذای سفارشی» modal. This is the escape hatch for anything the seed
  lacks — no external API involved.
- **Log-time snapshotting** — each entry copies computed macros at log time, so
  later catalog edits never rewrite history (Section 9.7.1).
- **No network calls anywhere in the nutrition path**, no API keys, no
  barcode scanning yet (queue item: "food barcode scan", HANDOFF step 8).

## Decision

**Adopt: USDA FoodData Central as the offline enrichment source; Open Food
Facts as the future barcode lookup (both optional, both degrading to the local
seed); reject Edamam; treat "OFD" as ambiguous (probably OFF, covered above).**

1. **Now — offline curation from USDA (no key needed):** pull the CC0 SR
   Legacy/Foundation JSON dumps (`fdc.nal.usda.gov/download-datasets`) once and
   use them to *verify/extend base-ingredient rows* in `foods_seed.json`
   (rice, lentils, oils, dairy…), recording provenance like
   `docs/THIRD_PARTY_ASSETS.md` does. Public domain → no license risk, no
   share-alike, no runtime dependency. Dish rows stay curated as they are —
   FDC has no Persian dishes (measured).
2. **Env-gated, if we later want live search/enrichment:** `USDA_API_KEY` read
   via `os.getenv` like `SMS_API_KEY`/`BOT_TOKEN` today; feature enabled only
   when the var is set; 1,000 req/h/IP is ample; never commit the key (FDC
   deactivates leaked keys); failures fall back silently to the local catalog.
3. **Barcode feature (queue step 8):** backend-proxied **Open Food Facts**
   lookup (`GET /api/v3/product/{barcode}`, custom User-Agent, no key), with
   ODbL attribution in Settings → درباره and a "miss → quick-add" path —
   because Iran coverage is ~642 products (measured). If OFF data ever gets
   merged into the shipped catalog, ODbL share-alike + attribution must be
   honored. Do not build search-as-you-type against OFF (10 req/min/IP, will
   block).
4. **Reject Edamam** for this product: paid-only ($14+/mo), non-commercial on
   the entry Nutrition plan, storage of returned data largely prohibited
   (incompatible with our snapshot-at-log-time model), mandatory remote badge
   script, and card payment that Iranian users cannot make. Revisit only if the
   app becomes a paid commercial product with an international payment rail —
   and even then the caching ban stays a poor fit.
5. **"OFD":** no action; if the user meant something specific, they must
   clarify (see Blocked on user). If they meant Open Food Facts, it's covered
   by #3.
6. **NNFTRI / Iranian composition table:** no action now; note as a future
   manual-curation source if the user can obtain the table through NNFTRI
   contact (`info@nnftri.ac.ir`, per site footer). No API exists.

## Blocked on user

- **USDA API key** (only if we implement #2): free signup at
  `https://api.data.gov/signup/` needs the user's own email/confirmation —
  cannot be obtained for them. The offline path (#1) is *not* blocked.
- **"OFD" clarification:** full name of whatever database the brief meant, if
  it isn't Open Food Facts.
- **NNFTRI Iranian Food Composition Table:** obtaining the actual table/CD is
  an institutional request only the user can make.
- **Edamam:** effectively blocked permanently by payment (sanctions) unless the
  user has an international card and wants to fund it — not recommended per
  Decision #4.
