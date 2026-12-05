# ShipCode TMS — Driver app API contract (`/driver/v1`)

The API the ShipCode Driver app (this repo, React Native + Tamagui) uses. Built 2026-11-26 in the fleetops fork (2f5bedb, JSON fix f5b2e0b, Thai refusals fa9fcc4) and tested end to end with JSON bodies (two test drivers, Import Customs orders; all checks passed).

Base URL: `{API host}/driver/v1/` — JSON in and out. Errors: `{"errors": ["<message>"], "code": "<key>"}`; messages in the driver's language (th/en; before login: `Accept-Language`).

## Security model

- The driver signs in with **their own** email or phone + password. **No company API key in the app.**
- The token is a Sanctum token with the single ability `driver-app`, named after the driver profile, valid **30 days**.
- The token only works on `/driver/v1`. `/v1` (public API) and `/int/v1` (console API) answer **401** "This token can only be used with the driver app API." (verified).
- Every order route only sees orders **assigned to the signed-in driver**; anything else is **404** "ไม่พบออเดอร์" (verified).
- 401 when: no/other token, expired, user deactivated in the console, driver profile deleted, after logout.
- Rate limits: login 5/min per client; signed-in routes 240/min.

## Endpoints

| Purpose | Request | Response / notes |
|---|---|---|
| Login | `POST auth/login` `{identity, password}` | `{token, expires_at, driver}`. identity: email, `+66…`, or Thai local `08x-xxx-xxxx` (converted to +66). Wrong → 401, deactivated → 403 |
| Logout | `POST auth/logout` | revokes this device's token |
| Profile | `GET me` | driver (with vehicle) |
| Online | `POST me/online` `{online?: bool}` | sets (or toggles) driver + vehicle online |
| Push device | `POST me/device` `{token, platform}` | for FCM later (Firebase not configured yet) |
| Jobs | `GET orders?scope=active\|history&page=&limit=` (limit ≤ 50) | active: unfinished, soonest scheduled first; history: completed/canceled, newest first |
| Job detail | `GET orders/{id}` | order (public format); id = public id or uuid |
| Next steps | `GET orders/{id}/next` | array of steps: `code`, `status`, `details`, `require_pod`, `pod_method`, `complete`, `_resolved_status` |
| Status update | `POST orders/{id}/activity` `{code, proof_id?, waypoint?}` | **send only the code** (from `next`); the server takes the step from the order config, so the app cannot invent steps or skip POD. Step not available → 422; POD missing → 422 "ขั้นตอนนี้ต้องมีหลักฐานการส่งมอบ (POD)" |
| Signature POD | `POST orders/{id}/proofs/signature[/{subjectId}]` `{signature: "data:image/png;base64,…", remarks?}` | 201 + proof (`id`) → pass as `proof_id` |
| Photo POD | `POST orders/{id}/proofs/photo[/{subjectId}]` `{photos: [data URL or base64, …], remarks?}` | 201; JPEG stored as .jpg, ≤ 10 MB each |
| QR POD | `POST orders/{id}/proofs/qr[/{subjectId}]` `{code}` | code must match the order/stop tracking number, else 400 |
| Live GPS | `POST location` `{latitude, longitude, heading?, speed?, altitude?}` | updates driver + vehicle, live map, geofences, order triggers. (0,0) or out of range → 422 |
| Offline GPS | `POST locations` `{locations: [{latitude, longitude, heading?, speed?, altitude?, recorded_at}]}` (≤ 500) | older points stored as history at `recorded_at`, newest becomes the live position; returns `{accepted, skipped}` (bad/future points skipped) |

## Verified flow (JSON)

login → orders (own only) → next → `started` → `arrived_port` (customer email "รถถึงท่าเรือแล้ว") → `customs_cleared` → `delivered` without proof 422 → signature → `delivered` + proof_id → **completed** (tracking statuses CREATED…DELIVERED, COMPLETED). Offline batch: 2 past points stored at their times, newest set as the driver's live location.

## Notes for the app

- Positions are stored with x = longitude, y = latitude (spatial point); the API takes `latitude`/`longitude` fields.
- Order statuses/steps come from the order config, so new flows (customs, multi-stop) need no app change: always render `next`.
- Not covered yet: SMS login (needs an SMS provider), push notifications (Firebase), live socket updates (socket auth to be enabled), multi-stop subject ids for proofs (`/{subjectId}`) — to test with a multi-drop order.

## Old way (do not use in our app)

The upstream Navigator app calls `/v1` with the company API key embedded in the app and `POST v1/drivers/login`; a driver token from there can read all company orders, drivers and customers. Kept for compatibility only.
