# API requests from the mobile app

Append requests here (endpoint, why, request/response, priority). Nut forwards them to the console Claude Code session.

## 2026-12-05 — from the app inventory (`docs/mobile-inventory.md`)

### 1. QR proof typed by hand (manual code + photo) — priority: high
- **Endpoint:** `POST orders/{id}/proofs/qr[/{subjectId}]` (existing)
- **Why:** labels are often torn/wet. The app already lets the driver type the tracking number and then requires a photo of the label/goods. The contract only documents `{code}`.
- **Request:** `{ "code": "TRK123", "manual": true, "photo": "data:image/jpeg;base64,…" }`
- **Response:** 201 + proof (`id`) as today; 400 if the code doesn't match. Please store the photo with the proof and flag it as manual so the console shows "entered by hand".
- Also confirm: when the subject is the order itself, is `/proofs/qr/{orderId}` accepted, or must the app call `/proofs/qr` without a subject?

### 2. Socket token — DONE (checked 2026-12-11, fleetbase docs/socket-findings.md)
- **Endpoint:** `POST /driver/v1/socket/token` exists and socket auth is on (`enforce`); the app got 200 on every call from 5 Dec. The old "404 → anonymous" note was never seen on our server.
- **Phones:** the socket address comes from the build (`SOCKETCLUSTER_HOST` / `PORT` / `SECURE` repo variables, 12 Dec) or Server settings → Advanced.
- **Request:** none (bearer token). **Response:** `{ "token": "<signed socket JWT>", "expires_at": "…" }` scoped to the driver's own channels (`driver.{id}`, `order.{id}` of assigned orders, vehicle).

### 3. Background GPS payload — priority: medium
- **Endpoint:** `POST location` (existing)
- **Why:** the native background uploader posts `{latitude, longitude, heading, speed, altitude, timestamp, activity, is_moving, battery:{level,is_charging}}`. Please confirm extra fields are ignored (not 422), and accept `timestamp` as the fix time (or tell us to send `recorded_at`). Points buffered while offline are replayed through this same endpoint.
- **Alternative:** we switch the uploader to `POST locations` batch mode with `recorded_at` — please confirm the field names the batch accepts.

### 4. Proofs of an order — priority: low
- **Endpoint:** `GET orders/{id}/proofs[/{subjectId}]`
- **Why:** show already captured POD on the job detail (today the section is always empty).
- **Response:** `[{ id, type: "signature|photo|qr", url, remarks, created_at, subject_id }]`

### 5. Profile edit / change password — priority: low (only if wanted)
- **Endpoints:** `PATCH me {name?, email?, phone?, photo?}`, `POST me/password {current_password, password}`
- **Why:** the Account screen has these rows; they do nothing today.

## 2026-12-06 — from the redesign (mockups confirmed by Nut)

### 6. Report an issue — priority: medium — LIVE 2026-12-06 (fleetops f837be1c, image 0f84c6b)
- **Endpoints:** `POST issues {order_id?, category, type, priority, report, photos?: [data URL]}`, `GET issues?page=` (the driver's own)
- **App sends (built 2026-12-06):** `category: "driver"`; `type` one of `vehicle_breakdown` (priority high), `accident` (critical), `damaged_goods` (high), `failed_delivery` (medium), `traffic` (low), `other` (medium); `report` = the driver's text; `order_id` when tied to a job; up to 3 camera photos as JPEG data URLs (≤1280 px). Upload timeout 2 min. A 404/405 shows "not available on the server yet, call the office".
- **Why:** Account → "Report an issue" and the job screen link open the report form (flat tyre, customer not home, damaged goods…).
- **Response:** issue `{ id, category, type, priority, status, report, created_at }`.

### 7. Fuel log — priority: low
- **Endpoints:** `POST fuel-reports {odometer, volume, metric_unit: "L", amount, currency: "THB", photo?: data URL, latitude?, longitude?}`, `GET fuel-reports?page=`
- **Why:** Account → "Fuel log" ("coming soon" for now).

### 8. Chat with the office and recipients — priority: high — LIVE 2026-12-07 (image e7d2aa4; Fleetbase chat channels, office answers from the console chat tray)
Driver chats with the office (one room, always open) and with each recipient of the jobs assigned to them (one room per stop that has a recipient; text, photo, location, live location). The recipient side is the public tracking page of request 9 (chat box + live map); the office side is the console.

- **`GET chats`** → the driver's rooms, office first, then open jobs, then closed ones:
  `[{ id, kind: "office"|"recipient", title, subtitle?, order_id?, tracking?, stop_id? (= payload.waypoints[].id / place id), stop_number?, place_name?, phone?, closed: bool, closes_at?, unread: int, last_message?: Message }]`.
  Recipient rooms exist from dispatch for every stop with a recipient; they close 24 h after that stop is done (read-only after, hidden after 7 days).
- **`GET chats/{id}/messages?after={message id}&before={message id}&limit=50`** → `Message[]`, oldest first.
  `Message = { id, type: "text"|"photo"|"location"|"live_location"|"system", text?, photo_url?, location?: {lat, lng}, live?: {active, expires_at?, until_stop?: stop id, viewers: int}, from_me: bool, sender_name, created_at, read_at? }`.
  `system` messages come from job events (started, arrived, delivered stop n) in Thai.
- **`POST chats/{id}/messages`** `{type: "text", text}` | `{type: "photo", photo: JPEG data URL ≤ 10 MB, text?}` | `{type: "location", lat, lng}` → 201 Message. 422 Thai message; 409 when the room is closed.
- **`POST chats/{id}/live-location`** `{until: "arrival"|15|30|60}` (minutes) → 201 Message (`live_location`, active). Position comes from the driver's GPS already sent to the server; it stops at `expires_at` or when `until_stop` is completed. **`DELETE chats/{id}/live-location`** → the message with `active: false`.
- **`POST chats/{id}/read`** `{last_id}` → 204 (marks the office/recipient messages up to it as read; `read_at` for the other side).
- **Live:** later over the socket (request 2) on `driver.{id}.chats`; until then the app polls (list every 20 s, open room every 5 s).
- **App:** built against this contract (`src/utils/driver-chat.js`); a 404/405 shows "Chat is not available on the server yet".

### 9. Customer tracking page + SMS link — priority: medium — LIVE 2026-12-07 (API 9c6d18b, console b249585; SMS waits for a provider, link LAN-only until a public host)
- **Why:** like Lalamove: the recipient opens a web link and sees where the driver is. The app already sends live GPS; the console side needs a public page `track/{tracking_no}` (driver position, ETA, status, no personal data beyond the first name) and to send its link by SMS when the job starts.
- **App change:** none needed; the job screen could later show "tracking link sent".
- **With chat (request 8):** the page also shows the recipient's chat room with the driver and, while the driver shares live location, the moving map with ETA.

### 10. Distance / time to the current stop — priority: low
- **Endpoint:** `GET orders/{id}/eta` → `{ distance_m, duration_s, current_waypoint }`
- **Why:** the job screen can show "12 min · 4.1 km" like the mockup; today it shows no ETA (the old endpoint is not in `/driver/v1`).

### 11. Multi-drop: stop status, recipient and chosen stop — priority: high — LIVE 2026-12-06 (fleetops 5f89bd11)
- **Why:** the multi-drop screens (mockups 3M/4M) read each waypoint's `complete` (or `tracking` status) to tick finished drops, and the recipient from `waypoint.customer` / `contact` (name, phone). Please confirm `GET orders/{id}` returns these per waypoint, plus `completed_at` if available (to show "delivered 10:05").
- **Chosen stop:** the driver can pick another drop as next. The app sends `waypoint: <id>` with `GET orders/{id}/next` and `POST orders/{id}/activity`; please confirm the server applies the step to that waypoint and moves `payload.current_waypoint`. Optional: `POST orders/{id}/destination {waypoint}` so the office sees the choice before the first step.
- **Proofs per drop:** `POST orders/{id}/proofs/signature/{waypointId}` — still to be tested (see the contract notes).
- **Test data:** one order with a pickup and 4 drops, signature POD on each drop.

### 12. Road route for the job map — priority: medium — LIVE 2026-12-06 (Valhalla; shape in the contract), app reads `polyline`/`coordinates`, skips `road: false`
- **Endpoint:** `GET orders/{id}/route` → `{ distance_m, duration_s, polyline: "<encoded polyline>" | coordinates: [[lng,lat],…], legs: [{ from_waypoint, to_waypoint, distance_m, duration_s }] }` for the stops in order (driver's position optional as the start: `?from=lat,lng`).
- **Why:** the job map draws straight lines between stops (Nut, 2026-12-06: "why displacement, not routing?"). Calling Google Directions from the app would need a key without Android-app restriction inside the APK and costs per call; the server already has routing (OSRM / Fleetbase route service) and can cache it per order. The same answer also feeds request 10 (time/distance to the current stop).
- **App until then:** thin dashed straight line between pins, labelled as approximate.

### 13. Item destination in the order — priority: medium — LIVE 2026-12-06 (fleetops b3d57628, image 2747c23)
- Endpoint: `GET /driver/v1/orders/{id}` (and the order list): each `payload.entities[]` item carries `destination` = the stop's place id (`payload.waypoints[].id`), or null for the whole order.
- Why: "More details" groups items by drop ("Stop 2 · EMQUARTIER · recipient"); the stop is saved on the server but not sent, so every item lands under "Other items".
- Also helpful on each entity: `meta.quantity` (number of pieces), `declared_value` + `currency`, `photo_url`, `weight`/`weight_unit`, `length`/`width`/`height`/`dimensions_unit`, `description`.
- App side: ready (`src/utils/order-details.js` `itemGroups`).
