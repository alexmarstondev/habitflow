# Clerk — login UX pass (patterns only, no SDK)

The brief asked for a **Clerk-inspired pass on the existing login**, not for
installing Clerk. The app keeps its own backend session flow
(email/password, Telegram link-code, optional Google, guest); only presentation
patterns were borrowed.

## What the current `LoginView` does (kept)

- Split layout: brand panel with a **real product preview** (static markup of
  today's ring + habit rows) next to the form — no gradient hero, no stock art.
- Method order by intent: Telegram → Google (if enabled by backend) → divider → email.
- Sign-in ⇄ sign-up switch without leaving the page; inline Persian errors with
  `role="alert"`; guest path always visible.
- Theme toggle on the auth screen itself.

## What this pass added

- **Reassurance footer** (`.auth-footnote` — style already existed, was unused):
  one honest line about the secure session, easy logout, and supported methods.
  Plain text only — no fabricated legal/support links.
- **First-field focus**: register focuses the name field; sign-in focuses email
  (Clerk-style "you can type immediately").

## Deliberately not done

- No Clerk SDK/dependency (the backend owns auth; a second identity provider
  would split sessions).
- No social-proof/testimonial blocks or invented security badges on auth.
- `#welcome` back-link and `#login` deep link behaviour unchanged, so the new
  `/landing` → login → back flow keeps working.
