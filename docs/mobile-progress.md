# ShipCode Driver app — progress

## Done
- 2026-12-05: Inventory of the current app → `docs/mobile-inventory.md` (read-only audit).
- 2026-12-05: API requests from the inventory filed in `docs/mobile-api-requests.md` (QR manual + photo, socket token, GPS payload, proofs list, profile edit).
- 2026-12-05: Job detail — spinner no longer stuck after backing out of the POD/scanner screen; every failed action (load order, next steps, start, status update, complete, change destination) shows a toast with the server's message; a proof whose status update failed is reused on retry (no second signature/scan).
- 2026-12-05: Orders — one request on open instead of 4; the day's list is derived from the active orders (local date, fixes jobs before 07:00 landing on the previous day); a failed load keeps the cached list and shows an error; switching driver reloads. Test: `__tests__/OrderManagerFetch-test.js`.
- 2026-12-05: Security — `FLEETBASE_KEY` removed from CI `.env`, `.env.example` and the app config (old stored key deleted on start); logs no longer print the token (switch organization, GPS ready state) or the push device token. Any 401 from `/driver/v1` (API, background GPS, socket) signs the driver out with a Thai message; API errors now keep the HTTP status and a clear message for non-JSON 5xx. Test: `__tests__/SessionExpiry-test.js`.

## Next (proposed)
1. Hide Reports/Chat tabs and SMS/create-account screens (mockup: tab bar).
2. Order history screen (mockup first).
3. Inline retry on the job detail instead of toast only (mockup first).
4. POD polish: EXIF rotation, signature trim, scanner header (mockup first).
5. Offline: GPS batch (`POST locations`), queue for status/POD.

## Open questions
- Keep the Instance Link (server address) screen for testing, or hide it? Its API-key field does nothing now: remove it?
- Delete the unused `FLEETBASE_KEY` GitHub Secret (Nut, in repo settings).

## Dev notes
- `yarn lint` is broken (missing `@react-native-community` ESLint config) — pre-existing.
- Installing deps in the cloud: `NODE_USE_ENV_PROXY=1 COREPACK_NPM_REGISTRY=https://registry.npmjs.org corepack prepare yarn@3.6.4 --activate && yarn install --immutable`.
