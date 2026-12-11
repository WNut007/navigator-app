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
- Not covered yet: SMS login (needs an SMS provider), push notifications (Firebase), live socket updates (socket auth is on since late Nov; `POST /driver/v1/socket/token` returns the token — phones need the socket address and LAN access), multi-stop subject ids for proofs (`/{subjectId}`) — to test with a multi-drop order.

## Multi-drop (live since 2026-12-06, API image fleetbase/fleetbase-api:d222425, fleetops 5f89bd11)

The console session keeps its copy of this contract at `fleetbase/docs/driver-api-contract.md`; this file mirrors what the app relies on.

- Every stop (pickup, waypoints, dropoff) has `complete`, `tracking`, `status`, `status_code`, `completed_at`, `location`, address parts (`street1`, `district`, `city`, `province`, `postal_code`) and the recipient as `customer {name, phone}`. Order has `payload.current_waypoint` on `/driver/v1`.
- `POST orders/{id}/activity {code, waypoint, proof_id?}` applies the step to that stop and makes it `current_waypoint`. Errors: `stop_unknown` (not on the order), `stop_done` (already finished), `proof_required`, `proof_mismatch` (proof from another order/stop or made up).
- Proofs per drop: `POST orders/{id}/proofs/signature/{waypointId}`; the pickup never needs a per-stop proof.
- The order becomes `completed` only after every drop is done (any order of drops).
- Flow `qa-multidrop`: created → dispatched → started → enroute → delivered; `delivered` finishes the current stop, the pickup included (the app shows it as "Picked up").
- Live (checked by the console 2026-12-06 on order_6htw8lqe3f): `payload.current_waypoint` returned; the pickup goes first, then drops in any order, `current_waypoint` follows; signature proofs per drop; the order completes after its last stop. Two steps at one stop within the same second no longer confuse the current step (5f89bd11).
- `GET orders/{id}/proofs[/{stop place id}]` → list of proofs; `stop` = the stop's place id (`payload.waypoints[].id`), `subject_uuid` is an internal record id the app does not use.
- `GET orders/{id}/route` → `{provider, road, distance_m, duration_s, polyline (precision 5, null for a straight-line estimate), coordinates [[lng,lat]…], from, stops[{id, sequence, type, name, complete, coordinates}], legs[{index, from, to, distance_m, duration_s}], warnings, computed_at}`. The app draws the road line only when `road` is true.
- `payload.entities[].destination` = the stop's place id (`payload.waypoints[].id`), null for the whole order (live 2026-12-06, image 2747c23; rollback :d222425). Money fields (`declared_value`, `price`) are in the smallest unit (satang): 150000 THB = ฿1,500.
- Test orders: `order_6htw8lqe3f` (DSV4662029274TH, console shape: 5 waypoints, stop 1 CENTRALWORLD is the pickup with no proof, then SIAM PARAGON, EMQUARTIER, ICONSIAM, THE MALL BANGKAPI with signature) — use this one. Older `order_7ivislpijb` (DSV2901900948TH, payload.pickup + 4 waypoints) is kept; the console shows it as a plain A → B order.
- Server status 2026-12-06: deployed (see header). Rollback images :6926f96, then :85b450c. Test order reset to dispatched with every stop not done, 3 items (drops 2–4) and 2 files (PDF + JPEG).

## Old way (do not use in our app)

The upstream Navigator app calls `/v1` with the company API key embedded in the app and `POST v1/drivers/login`; a driver token from there can read all company orders, drivers and customers. Kept for compatibility only.

## Issues (live 2026-12-06, image 0f84c6b; rollback :2747c23)
- `POST issues {category?: "driver", type, priority?, report, order_id?, photos?: [JPEG data URL or base64, ≤3, ≤10 MB]}` → 201 `{id, category, type, priority, status: "pending", title, report, order_id, photos: [{id, url}], created_at}`. 422 Thai message (missing report, unknown type/priority, photos), 403 for an order that is not the driver's (also for an unknown order id). 20 posts a minute per driver.
- `GET issues?page=` → the driver's own issues, newest first, `{data, links, meta}`. Issues the office creates show the console's own category/type values.
- Photo/file URLs use the address the app called (localhost:8000 is rewritten on /driver/v1; image 17d2d28).

