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
- 2026-12-06: Redesign round 1 (mockup confirmed by Nut: https://claude.ai/artifact/YbBdZcZEC5ytazs31XpGAi) — login A (navy hero with the ShipCode mark, one screen for phone + password, Thai numbers typed as "080…" sent as +66…, errors shown under the form), home "glass" (greeting, orange driver card with photo and online switch, week strip with job dots, the selected day's jobs), bottom tabs Home / Jobs / Account with Phosphor icons (Reports and Chat hidden until their APIs exist). Font stays Anuphan (same as the console). Tests: `__tests__/HomeAndLogin-test.js`.
- 2026-12-06 device test (Nut): login, job list, Start (took ~1 min: server slow), status steps, signature screen and QR POD on order c (scanner opens, order completes) all work.
- 2026-12-06: Redesign round 2 (1f12dd8) — Jobs tab: own header, search by tracking no. / house no. / place / customer / phone (all tabs while searching), scan a parcel QR to find its job, tabs Today (incl. overdue) / Upcoming / History. Fix: home showed no jobs on the phone (SDK order models were read as plain objects). Test: `__tests__/JobSearch-test.js`.
- 2026-12-06: Redesign round 3 (53f0e1d) — job screen: map on top with floating back button, tracking no. + status tag + schedule, 4-part progress bar, "going to" card with Call and Navigate with Google Maps (opens the Google Maps app turn-by-turn, web link if missing), stops timeline, customer with call, proof/items chips, notes, "more details". Bottom bar: slide to start / slide to take the next step, named in Thai; the step list opens only when the order offers several. Fix: a failed Start crashed in its error handler. Tests: `__tests__/OrderSteps-test.js`, `__tests__/OrderScreen-test.js`.
- 2026-12-06: Redesign round 4 — signature screen (Thai, recipient name sent as the proof remark, Clear / Confirm delivery in brand colours, empty pad warns), QR scan screen (dark header, orange frame, flashlight, type the code), delivered screen after the last step (summary, Next job (n), Back to jobs), Account tab (profile card, Job history → Jobs/History, Report an issue + Fuel log marked "coming soon", language, server settings, sign out with confirm). Every `tr()` text has Thai. Test: `__tests__/AccountAndDone-test.js`.

- 2026-12-06: Signature follows the phone: sideways → wide pad with the job info and buttons on the left (mockup 6b, confirmed by Nut); needs Android auto-rotate on. Turning the phone mid-signature clears the pad. Test: `__tests__/SignatureLayout-test.js`.

- 2026-12-06: Jobs list shows district, province and postcode after each place (mockup 3B, 168eb81).
- 2026-12-06: Multi-drop jobs (mockups 3M/4M confirmed). List card: "{n} drops" tag, pickup struck through once picked up, the next drop with its number, numbered dots (done / now / later) and "delivered x of n". Job screen: numbered pins on the map (green done, orange now, white later), a progress bar per stop, stop list with recipient and status, full address for the current stop, "Call {name}" + "Navigate to stop n" above the slider, slider named for the stop ("Arrived at stop 2"). "Change next stop" picks another drop in the app and sends it as `waypoint` with the next/step calls (no server change; see request 11). Not tested on a real multi-drop order yet. Tests: `__tests__/OrderSteps-test.js`, `__tests__/OrderScreen-test.js`.
- 2026-12-06: Report an issue (mockup 12 confirmed): from Account and from the job screen; type grid, related job (defaults to the job in progress), details, up to 3 photos, inline error + Try again. Sends `POST /driver/v1/issues` (request 6, not on the server yet → says "call the office"). Test: `__tests__/ReportIssue-test.js`.
- 2026-12-06 device feedback: slide bar sat a nav-bar height above the tab bar (footers inside the tabs no longer add the phone's bottom inset; `src/hooks/use-bottom-gap.js`); home card grows with a 2-line name instead of the week strip covering the vehicle line. Mockups 1K (login with keyboard) and 2A/2B (home header) waiting for Nut.
- 2026-12-06: Home 2R + header 2A + login 1K (mockups confirmed by Nut). Header: orange ShipCode mark, greeting with today's date, round initials/photo. "Next job" card when a job is started (status, stop x of n, per-stop bar, next stop with time, "Go on" opens the job). "Today" card: jobs / stops / deliveries done of total (completed jobs from the recent list). Login: while the keyboard is up the navy hero shrinks to one bar. Fix: a completed job's first stop was not counted as done. Tests: `__tests__/HomeToday-test.js`, `__tests__/HomeAndLogin-test.js`. Mockups 2S/2T kept for later.
- 2026-12-06: Map pins 4P (confirmed): drop-shaped pins on every job's map — green ✓ done, orange (bigger) heading there, white numbered later, navy box for a pickup not yet collected. Road route from `GET /driver/v1/orders/{id}/route` (request 12; built on the console side, not deployed yet): solid orange line along the roads; without it a thin dashed straight line. Route parser reads an encoded polyline, `[lng,lat]` coordinates or GeoJSON until the response shape is confirmed. Tests: `__tests__/RouteLine-test.js`, `__tests__/SessionExpiry-test.js`.
- 2026-12-06 device fix: sliding at CENTRALWORLD on the multi-drop order said "no next step" while it worked after choosing a drop. The app sent the stop it guessed (first unfinished, as the server did not return `current_waypoint`) with every next/step call. Now a `waypoint` goes only when the driver chose a stop (next steps and the step itself); otherwise the server uses its own current stop.
- 2026-12-06: Stop finished (mockup 5D, confirmed): the old "destination changed" dialog is gone; a green banner under the back button says "ส่งจุดที่ n แล้ว · place / ต่อไป จุดที่ m · place" for 3 s (tap to close). Test: `__tests__/OrderScreen-test.js`.
- 2026-12-06 (closed): the live API refused steps at stops it did not consider current. Multi-drop fix + route + proofs list deployed by the console (fleetops 5f89bd11, image d222425); order_6htw8lqe3f reset for a device retest.
- 2026-12-06: App follow-up to the deploy: the adapter now loads `GET orders/{id}/proofs[/{stop}]` (it used to answer an empty list), proofs matched to stops by `stop`, the road route skips `road: false` estimates (dashed line instead). Item stops: request 13 live (image 2747c23), no app change needed.
- 2026-12-06 device fix: after a step that kept the order status and the current stop (e.g. enroute → arrived at the pickup) the slider kept the old step, so the next slide was refused ("ขั้นตอนนี้ยังทำไม่ได้…") until the driver left the screen. Now the next step is asked again after every step, after a refused step (the job is reloaded too) and on pull-to-refresh. Test: `__tests__/OrderScreen-test.js`.
- 2026-12-06: More details 4E (confirmed): multi-drop jobs open on the stop being worked on ("Stop 2 (this stop)" / "All (n stops)" tabs; follows "Change next stop"); items and proofs of that stop only, files always (they belong to the whole job). At the pickup no tabs, everything shown. Test: `__tests__/OrderMoreDetails-test.js`.
- 2026-12-06: Empty boxes 4F (confirmed): grey Phosphor icon (signature / package / file), bold title and one short line saying why it is empty.
- 2026-12-06 device fixes: "Report an issue" opened from Account showed the tab header above its own header (big gap); the tab header now hides there. Jobs → scan a parcel: the camera filled only the frame's height so the frame sat at the top under the header; it now fills the screen and the frame is centred.
- 2026-12-06: Report an issue works end to end (request 6 live, image 0f84c6b); no app change needed. File/photo URLs: /driver/v1 rewrites localhost:8000 to the address the phone called (live in image 17d2d28, fleetops a0303db3 + 029c5384).
- 2026-12-07 device fixes: Report an issue → take a photo did nothing the first time (the camera permission was never asked; it only worked after the QR scanner had asked) — now asks first and offers Settings when blocked (`src/utils/camera-permission.js`). Scan a parcel: the frame still sat at the top; it is now placed from the screen size. Tests: `__tests__/CameraPermission-test.js`. Tests: `__tests__/SessionExpiry-test.js`, `__tests__/RouteLine-test.js`, `__tests__/OrderDetails-test.js`.
- 2026-12-06: More details 4D + recipient card (confirmed). Contact card: multi-drop jobs name the recipient of the stop being worked on ("Recipient · Stop 2 · EMQUARTIER", phone, Call), plain jobs the customer (else the drop-off recipient); hidden when nobody is known instead of "No customer name". More details: proof of delivery list (signature / photos grouped per stop / QR code, stop, time, tap to view full screen; loading spinner, inline retry), items grouped by stop (photo, name, tracking no. · weight · size · description, quantity from `meta.quantity`, value), documents and files (PDF / picture / file, size, date, Open with spinner and inline error). Proofs are matched to stops by `subject_uuid`. Tests: `__tests__/OrderDetails-test.js`, `__tests__/OrderMoreDetails-test.js`, `__tests__/OrderScreen-test.js`.

## Device test data (console side, 2026-12-06)
- Driver `driver_brh2f8rlf5` (user `user_auyccm45ww`, phone +66809619658), vehicle `vehicle_syjzhwwlcv` (QA-APP-001). Password: Nut only.
- Active orders: a `order_kwxtzup7up` (signature POD), b `order_s8ao9bx8yo` (photo POD), c `order_apbgilfl2l` (QR POD, code `DSV8669558519TH`), d `order_gywyr1znw3` (06:00 on 2026-12-07, calendar-day check). History: `order_vgdcu0j1zz`.
- Orders a–c can be completed once; ask the console session for a fresh set to re-test.

## Next (redesign)
- Device test of rounds 2–4 on the CI APK.
- Multi-drop test order from the console (pickup + 4 drops, signature POD per drop) to try 3M/4M on the phone.
- Report an issue: app ready, waiting for request 6 on the server.
- Fuel log / Chat / customer tracking page: need server APIs (see `docs/mobile-api-requests.md`).

## Next (earlier list)
1. Unregister SMS/create-account screens.
2. Order history screen (mockup first).
3. Inline retry on the job detail instead of toast only (mockup first).
4. POD polish: EXIF rotation, signature trim, scanner header (mockup first).
5. Offline: GPS batch (`POST locations`), queue for status/POD.

## Seen on the device, to fix (mockup first)
- Start took ~1 min: server side (console session; suspected synchronous notifications on the `started` step).
- ~~Activity names English~~ (round 3: common step codes shown in Thai; unknown custom steps still show the server's name).
- ~~Signature screen English/blue~~ (round 4).
- ~~Order card "Customer: N/A" / endless ETA loader~~ (round 3: old card replaced; ETA not shown since `/driver/v1` has no distance/time endpoint).

## Open questions
- Keep the Instance Link (server address) screen for testing, or hide it? Its API-key field does nothing now: remove it?
- Delete the unused `FLEETBASE_KEY` GitHub Secret (Nut, in repo settings).

## Dev notes
- `yarn lint` is broken (missing `@react-native-community` ESLint config) — pre-existing.
- Installing deps in the cloud: `NODE_USE_ENV_PROXY=1 COREPACK_NPM_REGISTRY=https://registry.npmjs.org corepack prepare yarn@3.6.4 --activate && yarn install --immutable`.
