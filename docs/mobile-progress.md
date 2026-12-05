# ShipCode Driver app — progress

## Done
- 2026-12-05: Inventory of the current app → `docs/mobile-inventory.md` (read-only audit).
- 2026-12-05: API requests from the inventory filed in `docs/mobile-api-requests.md` (QR manual + photo, socket token, GPS payload, proofs list, profile edit).
- 2026-12-05: Job detail — spinner no longer stuck after backing out of the POD/scanner screen; every failed action (load order, next steps, start, status update, complete, change destination) shows a toast with the server's message; a proof whose status update failed is reused on retry (no second signature/scan).
- 2026-12-05: Orders — one request on open instead of 4; the day's list is derived from the active orders (local date, fixes jobs before 07:00 landing on the previous day); a failed load keeps the cached list and shows an error; switching driver reloads. Test: `__tests__/OrderManagerFetch-test.js`.

## Next (proposed)
1. Remove `FLEETBASE_KEY` from CI/env/config, remove token `console.log`, sign out on 401.
2. Hide Reports/Chat tabs and SMS/create-account screens.
3. Order history screen (mockup first).
4. Inline retry on the job detail instead of toast only (mockup first).
5. POD polish: EXIF rotation, signature trim, scanner header (mockup first).
6. Offline: GPS batch (`POST locations`), queue for status/POD.

## Open questions
- Keep the Instance Link (server address) screen for testing, or hide it?

## Dev notes
- `yarn lint` is broken (missing `@react-native-community` ESLint config) — pre-existing.
- Installing deps in the cloud: `NODE_USE_ENV_PROXY=1 COREPACK_NPM_REGISTRY=https://registry.npmjs.org corepack prepare yarn@3.6.4 --activate && yarn install --immutable`.
