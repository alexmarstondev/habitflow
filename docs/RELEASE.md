# Release runbook (Windows Alpha)

How a Zentra Windows release is produced and published. Nothing here is
automatic: publishing is always an explicit step.

## Version

- Single source of truth: `desktop/package.json` → `version`
  (currently `0.1.0-alpha.N`).
- The website's Download page shows the same string; a test
  (`frontend/src/test/sitePages.test.tsx`) fails the build if the two drift.
- Tag format: `v0.1.0-alpha.N` (the workflow rejects a tag that does not
  match `desktop/package.json`).

## Local build (what CI runs too)

```powershell
# from the repo root
$root = $PWD.Path

# 1. Frontend gates
cd frontend
npm ci
npm run lint
npm run build
npx vitest run --testTimeout=30000 --maxWorkers=2
cd ..

# 2. Backend gates
python -m pip install -r requirements.txt
python -m pytest backend/tests -q --basetemp="$env:TEMP\pytest-basetemp"

# 3. Bundle the backend (absolute paths required; PyInstaller may exit 1
#    even after a successful build — check the artifact, not the code)
python -m PyInstaller --onefile --noconfirm --clean --name zentra-backend `
  --paths $root `
  --add-data "$root\desktop\seed;backend/seed" `
  --add-data "$root\backend\data;backend/data" `
  --distpath "$root\desktop\backend-dist" `
  --workpath "$env:TEMP\zentra-pyi" `
  --specpath "$env:TEMP\zentra-pyi" `
  "$root\desktop\backend_entry.py"

# 4. Pack the NSIS installer (also copies frontend/dist via copy-dist.js)
cd desktop
npm ci
npm run pack
cd ..

# 5. Checksum
Get-FileHash "desktop\release\Zentra-Setup-$((Get-Content desktop\package.json | ConvertFrom-Json).version).exe" -Algorithm SHA256
```

Known local quirk: backend tests must pass an explicit `--basetemp`;
the default `pytest-of-<user>` temp folder can be locked by a previous run
(`PermissionError: Access denied ... Temp\pytest-of-...`), which shows up as
test *errors* that are environmental, not code failures.

Known test flake: `focusRedesign.test.tsx` intermittently fails in a full
`vitest run` under worker load (stale relations text) and passes in
isolation or on re-run. Re-run before treating it as a regression; it has
never reproduced in isolation with current code.

## Publish path A — GitHub Actions (preferred)

Workflow: `.github/workflows/release.yml`

1. **Dry run:** `gh workflow run release.yml -f publish=false`
   - runs frontend lint/build/vitest + backend pytest
   - bundles the backend, packs the installer
   - uploads the installer + `SHA256SUMS.txt` as a workflow artifact
   - creates **no** release
2. **Publish:** `gh workflow run release.yml -f publish=true`
   - same as above, then `gh release create v<version>` with the installer,
     `SHA256SUMS.txt`, and release notes (including the SmartScreen
     disclosure).
   - Or push the tag yourself: pushing `v<version>` publishes directly.

If the tag exists but a release does not, `gh release create` fails on the
existing tag — delete the tag first or create the release manually below.

## Publish path B — manual

```powershell
$version = (Get-Content desktop\package.json | ConvertFrom-Json).version
gh release create "v$version" `
  "desktop\release\Zentra-Setup-$version.exe" `
  --title "Zentra $version" `
  --notes "…include SHA-256 and the SmartScreen disclosure…"
```

## After publishing

1. Open the release page in a private window (anonymous) and download the
   installer through the website's Download button end-to-end.
2. Verify the published SHA-256 against the file you downloaded.
3. Fresh-install run: install, launch, guest entry, quit — no leftover
   `zentra-backend.exe` processes.
4. Update `docs/KNOWN_ISSUES.md` if anything surfaced.

## Hard rules

- Never publish without explicit approval.
- Never claim a build is code-signed; it is not.
- Do not hand-edit a published release's checksum — rebuild instead.
