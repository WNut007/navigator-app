# ShipCode Driver app — progress

## Done
- 2026-12-05: Inventory of the current app → `docs/mobile-inventory.md` (read-only audit).
- 2026-12-05: API requests from the inventory filed in `docs/mobile-api-requests.md` (QR manual + photo, socket token, GPS payload, proofs list, profile edit).
- 2026-12-05: Job detail — spinner no longer stuck after backing out of the POD/scanner screen; every failed action (load order, next steps, start, status update, complete, change destination) shows a toast with the server's message; a proof whose status update failed is reused on retry (no second signature/scan).
- 2026-12-05: Orders — one request on open instead of 4; the day's list is derived from the active orders (local date, fixes jobs before 07:00 landing on the previous day); a failed load keeps the cached list and shows an error; switching driver reloads. Test: `__tests__/OrderManagerFetch-test.js`.
- 2026-12-05: Security — `FLEETBASE_KEY` removed from CI `.env`, `.env.example` and the app config (old stored key deleted on start); logs no longer print the token (switch organization, GPS ready state) or the push device token. Any 401 from `/driver/v1` (API, background GPS, socket) signs the driver out with a Thai message; API errors now keep the HTTP status and a clear message for non-JSON 5xx. Test: `__tests__/SessionExpiry-test.js`.
- 2026-12-05: CI bakes the API address from the `FLEETBASE_HOST` repo variable (not a secret). Setup warning gets a "Server settings" button; the settings screen asks only for the server address, tests `GET /driver/v1/me` inline and returns to login on save (API key field removed). Tests: `__tests__/InstanceLinkScreen-test.js`, `__tests__/ServerCheck-test.js`.
- 2026-12-05: First CI APK running on Nut's phone against the home API (http://192.168.1.163:8000).
- 2026-12-05: Every API call gives up after 30 s (proof uploads 2 min) with a Thai "try again" message instead of spinning forever; "Start" only posts the `started` step, returns the order if it is already started, and says so if the order is not dispatched yet. Test: `__tests__/SessionExpiry-test.js`.
- 2026-12-06 device test (Nut): login, job list, Start (took ~1 min: server slow), status steps, signature screen and QR POD on order c (scanner opens, order completes) all work.

## Device test data (console side, 2026-12-06)
- Driver `driver_brh2f8rlf5` (user `user_auyccm45ww`, phone +66809619658), vehicle `vehicle_syjzhwwlcv` (QA-APP-001). Password: Nut only.
- Active orders: a `order_kwxtzup7up` (signature POD), b `order_s8ao9bx8yo` (photo POD), c `order_apbgilfl2l` (QR POD, code `DSV8669558519TH`), d `order_gywyr1znw3` (06:00 on 2026-12-07, calendar-day check). History: `order_vgdcu0j1zz`.
- Orders a–c can be completed once; ask the console session for a fresh set to re-test.

## Next (proposed)
1. Hide Reports/Chat tabs and SMS/create-account screens (mockup: tab bar).
2. Order history screen (mockup first).
3. Inline retry on the job detail instead of toast only (mockup first).
4. POD polish: EXIF rotation, signature trim, scanner header (mockup first).
5. Offline: GPS batch (`POST locations`), queue for status/POD.

## Seen on the device, to fix (mockup first)
- Start took ~1 min: server side (console session; suspected synchronous notifications on the `started` step).
- Activity names from the server are English ("Driver Enroute / Driver is en-route.").
- Signature screen: "Clear", "Sign above", "Confirm" untranslated; blue buttons, not brand orange.
- Order card: "Customer:" / "N/A" untranslated; "estimated completion" shows a loader that never ends.

## Open questions
- Keep the Instance Link (server address) screen for testing, or hide it? Its API-key field does nothing now: remove it?
- Delete the unused `FLEETBASE_KEY` GitHub Secret (Nut, in repo settings).

## Dev notes
- `yarn lint` is broken (missing `@react-native-community` ESLint config) — pre-existing.
- Installing deps in the cloud: `NODE_USE_ENV_PROXY=1 COREPACK_NPM_REGISTRY=https://registry.npmjs.org corepack prepare yarn@3.6.4 --activate && yarn install --immutable`.
