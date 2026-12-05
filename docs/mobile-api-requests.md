# API requests from the mobile app

Append requests here (endpoint, why, request/response, priority). Nut forwards them to the console Claude Code session.

## 2026-12-05 — from the app inventory (`docs/mobile-inventory.md`)

### 1. QR proof typed by hand (manual code + photo) — priority: high
- **Endpoint:** `POST orders/{id}/proofs/qr[/{subjectId}]` (existing)
- **Why:** labels are often torn/wet. The app already lets the driver type the tracking number and then requires a photo of the label/goods. The contract only documents `{code}`.
- **Request:** `{ "code": "TRK123", "manual": true, "photo": "data:image/jpeg;base64,…" }`
- **Response:** 201 + proof (`id`) as today; 400 if the code doesn't match. Please store the photo with the proof and flag it as manual so the console shows "entered by hand".
- Also confirm: when the subject is the order itself, is `/proofs/qr/{orderId}` accepted, or must the app call `/proofs/qr` without a subject?

### 2. Socket token — priority: medium
- **Endpoint:** `POST socket/token` (app already calls it; 404 → stays anonymous)
- **Why:** live order updates without polling. Contract says socket auth is not enabled yet.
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
