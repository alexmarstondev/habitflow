# Zentra implementation plan

## Approved order

1. UI cleanup with the existing theme architecture untouched.
2. Verify UI cleanup.
3. Audit and redesign the theme system as a separate phase.

## Current problems

- Home contains a duplicated activity surface already available in Activity.
- Sidebar footer branding is missing.
- Shared number steppers reject Persian digits.
- Profile embeds Connections with a nested page header.
- Active primary/ghost button families are inconsistent.
- Home has competing spacing declarations and uneven section heading sizes.

## UI cleanup files

- `frontend/src/views/Dashboard.tsx`
- `frontend/src/views/Dashboard.css`
- `frontend/src/shell/Sidebar.tsx`
- `frontend/src/views/WelcomePage.tsx`
- `frontend/src/components/NumberStepper.tsx`
- `frontend/src/views/Profile.tsx`
- `frontend/src/views/ConnectionsPage.tsx`
- active shared button CSS only when required

## Constraints

- No new pages, menus, cards, systems, or data stores.
- No theme file or theme token changes during UI cleanup.
- No destructive backend or migration changes.
- Preserve all existing route and API behavior.

## Verification

- `npm run build`
- `npm run lint`
- frontend typecheck through the build
- `python -m pytest -q backend/tests`
- `git diff --check`
- manual responsive review is required when browser tooling is available

## Deferred theme phase

The theme token and identity rebuild starts only after this cleanup is reviewed and verified. It is a separate implementation phase, not mixed into the UI cleanup diff.
