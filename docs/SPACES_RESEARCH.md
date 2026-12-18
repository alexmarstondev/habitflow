# Zentra Spaces — social focus rooms: landscape, feasibility, proposal

**Date:** 2026-12-17 (the unified brief's "Spaces / social focus rooms" item) · **Scope:** the
brief's research-first pass on social focus products, Discord-style anti-goals, FastAPI/Railway
feasibility, and Iran constraints. Primary sources only; every quote below was fetched and read
on the date above. Sites unreachable from this network are named as such instead of guessed at
(same convention as `docs/RADIO_RESEARCH.md` Finding 3).

## Finding 1 — the landscape: three viable shapes, one dead-end shape

| Product | Shape | Price | Source (fetched 2026-12-17) |
| --- | --- | --- | --- |
| **Focusmate** | scheduled 1:1 video co-working ("virtual body doubling") | "Join for free"; paid tiers **unverified** (site throttles this network, see Finding 5) | `https://www.focusmate.com/` — title: "Focusmate — Virtual body doubling for getting anything done"; meta: "Stop procrastination forever with virtual body doubling. Join for free and tackle any task, from studying and coding to meal prep and everything in between. Featured in BBC, NPR, New York Times, and Harvard Business Review." |
| **StudyStream** | always-open 24/7 video focus rooms — you just join, no matching queue | free account | `https://www.studystream.live/`, `/how-it-works`, `/focus-room` — open rooms, tasks + achievements + lofi + social chat. **No published retention/DAU stats** — site shows testimonials only; treat any number as unverified. |
| **Flow Club** | scheduled group co-working sessions | **unverified** — `flowclub.io` returns HTTP 503 to this network on every path | — |
| **Sukha (formerly Centered)** | paid coworking rooms | **$20/mo or $400 lifetime, 3-day trial** | `centered.app` redirects to `https://thesukha.co/` — which itself markets against the category: *"$40/month for 5 coworking apps that were just group Zooms."* Coworking rooms read as churny and expensive even to the vendor selling them. |
| **Forest** | **shared focus timer with friends** ("Plant Together (Focus Room)") | **ships FREE** | `https://forestapp.cc/` — "Sync focus sessions with friends — everyone plants the same tree. If anyone gives up, the whole forest falls"; Friends & Leaderboard free, Plus = analytics/sounds. FAQ anchor confirmed: "How do I use Plant Together (Focus Room)?" |

2025–2026 equivalents sampled via the Apple App Store API (`itunes.apple.com/search`, primary
listings): **Focus Friend by Hank Green** (free Pomodoro + virtual pet, ~11k ratings — no social
rooms), **FocusMomo** (single-user ADHD coach; *body doubling sits behind Premium*, $0.99/mo /
$9.99/yr / $29.99 lifetime), **FlowMate** (gentle solo timer, explicitly "no streaks, performance
scores, or guilt"), **Focus Keeper** (solo Pomodoro). Notably, **none of the habit/focus apps in
this sample ships open live rooms** — live co-presence remains the specialty of the
Focusmate/StudyStream class.

## Finding 2 — what actually makes co-presence work (and what it does not)

Two peer-reviewed primary studies, both fetched via PubMed E-utilities today:

1. **Peer support in "Study With Me" is real and measurable** — Hou, Jin, He & Wang (2025),
   *Frontiers in Psychology* 16:1582857, DOI
   [`10.3389/fpsyg.2025.1582857`](https://doi.org/10.3389/fpsyg.2025.1582857), PMID 40662179.
   n = **509** Chinese college students who had used SWM (Bilibili livestreams/prerecorded) for
   ≥3 consecutive months. Results: peer support positively predicted intrinsic motivation,
   extrinsic motivation, self-efficacy, learning satisfaction and engagement, and **negatively
   predicted test anxiety**; livestream learners showed *stronger* peer-support paths than
   prerecorded learners.
2. **The honest counterweight** — Sarasso et al. (2022), *Scientific Reports* 12:21205, DOI
   [`10.1038/s41598-022-25273-4`](https://doi.org/10.1038/s41598-022-25273-4), PMID 36481679.
   Physical co-presence improved memorization and implicit-learning EEG markers; the same
   benefits were **absent in the virtual (video-call) condition** — "only physical, but not
   virtual co-presence is effective in potentiating learning dynamics."

**Synthesis:** virtual rooms plausibly deliver *motivation, accountability and anxiety reduction*
(self-reported, well-evidenced) — not proven cognitive gains. A Spaces feature should therefore be
sold (internally and in copy) as **"showing up is easier when someone is there"**, never as "you
will learn more." The two working product patterns in Finding 1 are both **commitment devices**,
not chat platforms: Focusmate's scheduled session (cancel = guilt) and Forest's shared tree (quit
= everyone loses). Chat is the ambient layer, not the mechanism.

## Finding 3 — Discord: the shape we deliberately do not copy

Source: `https://en.wikipedia.org/wiki/Discord` (fetched 2026-12-17; discord.com itself is
unreachable from this network — see Finding 5):

- Structure: "A server is a collection of persistent chat rooms (called 'channels') and voice
  channels accessed by invitation links." Channel *types* multiply over time: text, voice, stage,
  threads, forums, media.
- Roles: "Users can also create roles and assign them to server members. Roles can, among other
  things, **determine which channels users have access to**, change users' colors, and designate a
  server's moderation team."
- Scale & ecosystem: servers up to 25,000,000 members; ~430,000 bots active in ~30% of servers
  (2021); since Oct 2026 discoverable public servers are indexed by Google (admins can opt out).

**Anti-goals for Spaces (explicit):** no channel hierarchies/categories, no role-permission
ladder (we keep the existing 3-role owner/admin/member model, which exists for accountability —
not community governance), no bots, no server directory/discovery, no server-level moderation
console, no DM layer. Every one of those is admin burden and empty-room risk for a habit app; the
brief's "no Discord clone" is well-founded: Discord's value is *governance at scale*, and a focus
room needs the opposite — zero configuration, one tap to sit down.

## Finding 4 — feasibility on the existing FastAPI + Railway stack

**Realtime status in this repo today (factual, from the code):** zero WebSockets, zero SSE, zero
streaming anywhere (`backend/*.py`, `frontend/src`); the only live-feel code is the 60-second
`useReminders` poll and LoginView OTP polling. Presence exists only as Telegram-side
`touch_presence` (`backend/services/groups.py`). Storage is JSON files in `/data`, single FastAPI
service on Railway. **A Spaces v1 must add presence heartbeat, room state, and a transport from
scratch.**

Both remaining primitives are officially supported by the stack, no new vendor required:

- **FastAPI has first-class WebSockets** — `https://fastapi.tiangolo.com/advanced/websockets/`:
  `@app.websocket` routes, `Depends`/`Security`/`Cookie`/`Header`/`Query` all work inside WS
  endpoints (so today's auth dependencies carry over), `WebSocketDisconnect` handling, and a
  documented `ConnectionManager` broadcast pattern. The docs are explicit about the constraint
  that matches our architecture: an in-memory connection list "will only work while the process
  is running, and **will only work with a single process**" (they point to `encode/broadcaster`
  + Redis for multi-process — that is a later problem, not a v1 problem while we run one service).
- **Railway supports both transports with no config** — `https://railway.com/guides/sse-vs-websockets`
  (updated 2026-11-24): "WebSocket connections work via HTTP/1.1 upgrade. They are **exempt from
  request timeouts and can stay open indefinitely, even while idle**." SSE, by contrast, is
  capped at 15 minutes and closed after 5 minutes idle (heartbeat every ≥5 min required).
  "Both SSE and WebSocket services deploy the same way as any other Railway service. No special
  configuration is needed."

**Transport decision input:** a focus room is bidirectional (join/leave/timer actions client →
server, presence/timer state server → client), which is exactly the guide's WebSocket use case
("chat, gaming, collaborative editing"); SSE would need a second write path anyway. **WebSocket
itself is also not guaranteed to reach Iranian clients** — so v1 keeps the existing poll loop as a
degraded fallback (presence/timer still converge within ~60s if the upgrade fails).

**Missing backend primitives to build (honest list):** (1) presence heartbeat with TTL (server
evicting dead sockets, ~45–60s), (2) room state registry (members, timer start/end, server
authoritative clock), (3) a persistence decision — v1 can snapshot room *definitions* to `/data`
and treat live state as ephemeral (restart ⇒ room reopens empty; acceptable for ephemeral
co-presence, must be a conscious call), (4) rate limits on join/leave/send (reuse the flood-guard
ideas already in `backend/services/group_extras.py`), (5) single-instance constraint documented
until/unless broadcaster+Redis lands.

## Finding 5 — Iran constraints (observed + primary)

**Reachability, observed from the dev network 2026-12-17** (curl, 30s timeout):

| Host | Result |
| --- | --- |
| `google.com` | 200 in 1.4s (control — network is fine) |
| `youtube.com`, `instagram.com`, `discord.com`, `telegram.org`, `t.me` | **timeout (000)** |
| `studystream.live` | 200 (slow, ~12s) |
| `focusmate.com` | reachable but throttled to ~10 B/s after retries; `/how-it-works` never completed (15 KB in minutes), `/pricing` never loaded → pricing/matching/session-length **unverified** |
| `flowclub.io` | HTTP 503 on every path → **unverified** |
| `habitica.com` | HTTP 403 (App Store listing used instead) |
| `archive.org` | unreachable (matches RADIO_RESEARCH Finding 3, 2026-12-15) — no Wayback fallback for any of the above |

Implications:

1. **The audience's co-presence habitat is blocked.** Study-with-me culture lives on YouTube
   live and Discord — both unreachable here (observed above). An in-app room fills a genuine gap
   rather than competing with reachable incumbents; StudyStream/Focusmate *are* reachable but slow,
   English-only, and payment-gated for anything premium.
2. **Self-hosted realtime, not a realtime SaaS.** The browser should only ever talk to our origin
   (same reasoning as RADIO_RESEARCH Finding 3): our FastAPI WS endpoint on our Railway domain
   adds no new third-party dependency to be blocked, throttled, or sanctioned. Candidates like
   Pusher/Ably/Twilio are US services with card-based billing — see next point.
3. **Payment/sanctions friction makes paid third-party infra a poor fit.** Primary source:
   `https://ofac.treasury.gov/sanctions-programs-and-country-information/iran-sanctions` (US
   Treasury OFAC — Iran sanctions program page, including 2026 alert notices). Any realtime
   vendor that bills cards hits the same wall our users hit for *any* USD payment; a free,
   self-hosted, text-only feature sidesteps it entirely.
4. **Text-only is also the privacy-reachable choice.** No video ⇒ no webcam PII, no moderation
   of moving images, tiny bandwidth on Iranian mobile networks, and the whole feature stays
   RTL-Persian-first.

## Finding 6 — do habit trackers ship focus rooms today?

No — and the near-misses are all async or friends-only (App Store listings, fetched 2026-12-17):

- **Habitica** (`itunes.apple.com/search?term=habitica`): Parties ("team up with friends for
  extra accountability and battle fierce foes by completing tasks"), Challenges (shared task
  lists), Guilds ("connect with others that share your interests and goals") — all **async**;
  free + subscriptions $4.99/mo … $47.99/yr.
- **Forest**: Plant Together is a *synchronized timer with people you already know* — no open
  rooms, no strangers (Finding 1).
- **Habit Tracker (InnerGrow)**: "Group Habits … with friends or loved ones", "Focus Timer",
  "Compete with friends" — async + a local solo timer.

**Open live rooms are unoccupied space in the habit-tracker category** — which cuts both ways:
differentiation, but no category precedent proving retention.

## Options considered

1. **StudyStream clone (always-on open video rooms)** — needs WebRTC SFU, video moderation, big
   bandwidth; contradicts Finding 5.4 (text-only, RTL, mobile-cheap) and Finding 2 (virtual video
   didn't even beat no one in the lab). Rejected.
2. **Focusmate clone (scheduled 1:1 matching)** — needs a matching queue, scheduling, no-show
   logic, video; worst cold start of all shapes (an empty queue is a *broken* product, an empty
   open room is just a quiet one). Unverified pricing model also means no benchmark. Rejected for
   v1.
3. **Discord-style servers/channels** — Finding 3 anti-goals. Rejected outright.
4. **Async-only (parties/challenges like Habitica)** — already possible with what ships today
   (below); adds no new capability, dodges every hard problem but also the entire point of
   "co-presence" (Finding 2). Rejected as *the* answer — though v1's rooms must plug into this
   existing social graph rather than replace it.
5. **v1: open, text-only, per-group focus rooms with live presence + shared timer** — smallest
   honest step that produces real co-presence. Chosen (see Decision).

## What ships today

Factual inventory (backend `api.py`, `services/groups.py`, `services/group_extras.py`,
`main.py`; frontend `views/Groups.tsx`, `views/FriendsPage.tsx`):

- **Groups** — Telegram-created accountability groups (`ensure_group` is called only from the
  Telegram bot handlers in `backend/main.py`; **there is no web group-creation flow**). Endpoints:
  `GET /api/groups`, `GET /api/groups/{chat_id}`, `.../leaderboard`, `PATCH`, member role/remove
  (`api.py` ~1293–1500). `Groups.tsx` ships 6 tabs (overview/members/activity/leaderboard/
  challenges/settings), `ROLE_LABELS` = owner/admin/member, period filters today/week/month/all.
- **Friends** — `GET /api/friends`, `/friends/search`, `POST /friends/request|respond`,
  `DELETE /friends/{uid}`, invite links `POST /friends/invite` + `GET/POST /friends/invite/{code}`
  (`api.py` 1820–2006); `FriendsPage.tsx` with Persian `STATUS_TEXT` codes.
- **Leaderboard** — `GET /api/leaderboard`, scope ∈ {global, friends, group} (`api.py` 1663–1701).
- **Challenges** — `GET /api/challenges`, unified official weekly + season + extras + group
  (`api.py` 1040–1197).
- **Group services** — `services/groups.py`: check-ins (`submit_checkin`), `touch_presence`
  (**Telegram-only** presence), deadlines/timezone, leaderboard, miss consequences;
  `services/group_extras.py`: welcome/rules/flood guard/tag-everyone (all Telegram-bot-side).
- **Realtime capability status** — **none**: no WebSocket, no SSE, no streaming endpoints in the
  backend; frontend polls only (60s `useReminders`, LoginView OTP). FastAPI + JSON-file store in
  `/data`, single service on Railway. Everything in Finding 4's "primitives to build" is missing
  today.

## Decision

**Ship v1 "Spaces" as open, text-only, per-group focus rooms with live presence and a shared
server-authoritative timer** — built on the existing group graph, on our own origin:

- **Scope (build):**
  1. A room per existing group (reuse `chat_id`/group membership — no new identity or discovery
     surface; a member of a group can enter its room in one tap from `Groups.tsx`).
  2. Live presence: join/leave + heartbeat with ~45–60s TTL eviction; roster shown as avatars
     with a focusing/idle state.
  3. Shared focus timer: one server-authoritative start/end per room (server clock wins; clients
     render from server state so reconnects rejoin cleanly), session lengths fixed at v1
     (25/50 min), Persian RTL throughout, English numerals per repo rules.
  4. Room-scoped ephemeral text chat for coordination ("امروز کد می‌زنم"), flood-guard reuse from
     `group_extras.py`, no history beyond the live session.
  5. Transport: FastAPI WebSocket (Finding 4) with the existing 60s poll as degraded fallback;
     single-instance in-memory room registry + periodic snapshot of room *definitions* to `/data`.
- **Defer (explicitly not v1):** video/WebRTC of any shape; Focusmate-style matching or
  scheduling; open/global rooms and any room directory (cold start + moderation); persisted chat
  history; new roles/permissions beyond owner/admin/member; cross-group discovery; push
  notifications for room events; multi-process scaling (broadcaster/Redis) — revisit only if the
  single instance becomes a real constraint.
- **Anti-goals vs Discord (binding):** no channel hierarchies or categories, no role-permission
  ladder, no bots, no server directory/discovery, no moderation console, no DMs. Rooms are a
  *timer with company*, not a community platform.
- **Why this beats the alternatives:** it is the only option that adds the evidence-backed
  ingredient (co-presence/accountability, Finding 2) without adding the three things this stack
  cannot honestly carry yet (video, matching cold-start, governance), it needs zero third-party
  services (Finding 5.2/5.3), and it reuses the group graph that already exists (What ships
  today) instead of inventing a parallel social layer.

## Open questions for the user

1. **Room granularity:** per-group rooms only (proposed), or also a few always-open
   "public" rooms for users with no group — given group creation today is Telegram-only and the
   web has no group-create flow?
2. **Stakes:** should a shared session ending in early quits cost anything (Forest's "whole
   forest falls" — e.g. XP/check-in consequences), or stay purely social with zero punishment?
3. **Chat persistence:** ephemeral-only (proposed) vs persisted history — persistence raises
   moderation/privacy burden and contradicts the text-only minimalism; is any retention ever
   wanted (e.g. group admins only)?
4. **Video:** permanently out of scope, or a later opt-in behind its own privacy review? (This
   decides whether WebRTC work is ever on the roadmap at all.)
5. **Presence detail:** show *what* each person is focusing on (task title visible to room) or
   only anonymous presence? Task titles are better accountability, worse privacy.
