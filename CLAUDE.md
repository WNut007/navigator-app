# ShipCode Driver app — rules for Claude Code

This repo is the ShipCode Driver app (fork of Fleetbase Navigator; React Native + Tamagui). Work on branch `feat/shipcode`. The owner (Nut) talks in Thai; reports to him are short and in Thai unless he writes English.

## Scope
- Touch only this repo. The console/API repos (fleetbase, fleetops, ember-ui, ledger) are handled by another Claude Code session. Never edit them.
- If the app needs an API change, append it to `docs/mobile-api-requests.md` (endpoint, why, request/response, priority) and continue with a typed stub. Nut forwards it to the console session.
- API contract: `docs/driver-api-contract.md` (`/driver/v1`). Never use the old `/v1` + company API key flow.

## Builds and testing
- Usually running in the cloud: the API on Nut's PC is not reachable. Develop against the contract (mock responses in tests), then Nut tests the CI debug APK on a real phone over home Wi-Fi.
- Builds: push to `feat/shipcode`; the GitHub Actions workflow builds the debug APK. Don't try to run Gradle/emulators locally if the environment can't; lint, type-check and unit tests are fine.

## Security
- No secrets, tokens, API keys or passwords in code, commits, logs or chat. Keys live only in GitHub Secrets.
- Test driver credentials are kept by Nut outside the repo; never ask him to paste them.
- Never copy font files from other sites (Sukhumvit Tadmai needs a licence; current font is Anuphan, OFL).

## Design rules (same system as the console)
- Font Anuphan (Thai + English). Icons: Phosphor. Corners 4px; status tags 2px square, equal width, not pills.
- Brand: product colour DRIVER orange #F26B1D (orange text on white #B4470A), navy #0B1F3A.
- Thai first via i18n (`translations/`), Buddhist-era-free dates like "24 พ.ย. 2026 06:46", 24h time.
- Every UI change is shown to Nut as a mockup first; build only after he confirms.
- Long actions show loading feedback (>300 ms), errors show an inline retry, nothing fails silently.

## Workflow
- Give an estimate before starting a task; report what changed, the commit hash, and the CI APK run link.
- Keep `docs/mobile-progress.md` updated (done / next / open questions).
