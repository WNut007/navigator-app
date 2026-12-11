# ShipCode Driver app — inventory

Snapshot of branch `feat/shipcode` at `b482e0f` (2026-12-05). Read-only audit: no code was changed.
Status legend: **OK** = wired to `/driver/v1` and expected to work · **Partial** = works with gaps · **Stub** = UI exists but the API behind it is not offered (adapter returns `[]` / error) · **Broken** = known bug or missing piece.

"Works" here means *wired correctly per the contract and code reading*; nothing was run on a device in this audit.

## 1. Screens and flows

| Area | Files | Status | Notes |
|---|---|---|---|
| Boot / setup | `screens/BootScreen.tsx`, `SetupWarningScreen.tsx` | OK | Needs only `FLEETBASE_HOST`. |
| Location permission | `screens/LocationPermissionScreen.tsx` | OK | Has unit tests. |
| Instance link (plug icon on login) | `screens/InstanceLinkScreen.tsx`, `components/InstanceLinkHandler.tsx`, `contexts/ConfigContext.tsx` | Partial / leftover | Still asks for and stores `FLEETBASE_KEY` (old flow). Host override is useful; the key field is not used by the driver API. |
| Login | `screens/LoginScreen.tsx` → `PhoneLoginScreen.tsx`, `contexts/AuthContext.tsx` `loginWithPassword` | OK (phone only) | `POST auth/login {identity, password}`. Only a phone field — contract also accepts email. Logo is still `navigator-icon-transparent.png`. Error toasts show server message. |
| SMS login / verify / create account | `PhoneLoginVerifyScreen.tsx`, `CreateAccountScreen.tsx`, `CreateAccountVerifyScreen.tsx` | Stub | Adapter throws `FeatureNotAvailableError`. Still registered in `AuthStack`; `PhoneLoginScreen` still links to `CreateAccount`. |
| Apple / Google sign-in | `hooks/use-oauth.ts`, `components/Buttons.tsx` | Unused | Buttons not rendered; `use-oauth` posts `customers/login-with-google` (storefront, irrelevant). |
| Logout | `AuthContext.logout` | OK | Goes offline, `POST auth/logout`, clears token. |
| Session expiry | `utils/session-events.js`, adapter, `LocationContext` (`onHttp`), socket sign-in, `AuthContext` | OK (fixed 2026-12-05) | Any 401 from `/driver/v1` (API, background GPS uploader, socket token) signs the driver out on this phone with a Thai message. Login/logout 401s are ignored. |
| Job list (Orders tab) | `screens/DriverOrderManagementScreen.tsx`, `contexts/OrderManagerContext.tsx`, `components/OrderCard.tsx`, `PastOrderCard.tsx` | Partial | Calendar strip + "orders of the day" (adapter fetches `scope=active` and filters by `scheduled_at` date) + "Active orders" list. Refreshes every 15 min. Nearby/ad-hoc orders disabled. See leftover "orders fetched 4×". Dates use `MMM dd` English format, not Thai. |
| Order history | — | **Missing** | `navigation/stacks/OrderStack.tsx` imports `screens/OrderHistoryScreen` which **does not exist** (file is dead code, not imported, but breaks type-check). `fetchRecentOrders` (→ `scope=history`) exists but no screen shows it. |
| Job detail | `screens/OrderScreen.tsx` (708 lines) | Partial | `GET orders/{id}` via SDK `Order`. Map, waypoints, customer, payload entities, documents, comments. Sub-sections calling `orders/{id}/tracker`, `/eta`, `/comments`, `/proofs` get `[]` from the adapter (not in contract). Many hard-coded English strings (`Updating Activity: …`, `Order status updated to: …`). |
| Start job | `OrderScreen.startOrder` → adapter `start` → `next` + `activity {code: started}` | OK | |
| Next step | `OrderScreen.updateOrderActivity`, `components/OrderActivitySelect.tsx` → `GET orders/{id}/next`, `POST orders/{id}/activity {code, proof_id?, waypoint?}` | OK / Partial | Renders steps from `next` (good: config-driven). Errors now shown as a toast (server message in the driver's language) — fixed 2026-12-05; inline retry still needs a mockup. `dispatched` warning dialog still from upstream. |
| POD — signature | `screens/ProofOfDeliveryScreen.tsx` (`react-native-signature-canvas`) → `proofs/signature[/{subject}]` | OK / Partial | Uploads full-screen PNG, no crop/trim (leftover). |
| POD — photo | same screen + `components/CameraCapture.tsx` → `proofs/photo[/{subject}]` (JPEG data URLs) | Partial | Resize to ≤1024 px via `resizePhoto`; falls back to the original photo when the resizer native module is missing (RN 0.86). EXIF orientation not handled (rotation `0`, `keepMeta false`). See leftovers. |
| POD — QR scan | `components/QrCodeScanner.tsx` (vision-camera) → `proofs/qr[/{subject}]` | Partial | Permission gate fixed. Camera `isActive` is always `true` (not tied to focus/loading). Overlay box is red dashed, upstream style. |
| POD — QR typed by hand + photo | `ProofOfDeliveryScreen` manual step → `capture-qr/{subject.id}` `{code, manual: true, photo}` | **Needs API confirm** | `manual` + `photo` fields are **not in the contract**. Also always appends `/{subject.id}` even when the subject is the order itself. |
| Proof → status update hand-off | `TempStoreContext` `proof` → `OrderScreen` effect → `sendOrderActivityUpdate` | Partial | See leftover "spinner stuck". |
| Entity (multi-drop item) | `screens/EntityScreen.tsx` | Untested | Multi-stop `subjectId` proofs not yet tested per contract. |
| Navigate to destination | `OrderScreen` → `react-native-launch-navigator` | OK | |
| Online / offline toggle | `components/DriverOnlineToggle.tsx` → `AuthContext.toggleOnline` → `me/online` | OK | Label "Online"/"Offline" hard-coded English. |
| GPS live tracking | `contexts/LocationContext.tsx` (Transistorsoft background-geolocation) | OK | Native uploader posts straight to `/driver/v1/location` with the bearer token. Runs only when driver online + permission granted. Thai notification text. Has lifecycle tests. |
| Offline GPS | same | Partial | Relies on the plugin's own SQLite buffer + retry to `POST location` one point at a time. `POST locations` (batch with `recorded_at`) is **not used**: replayed old points would land as "live" position. Template sends `timestamp`, not `recorded_at`. |
| Offline queue for actions (status / POD) | — | **Missing** | No NetInfo, no queue. Status updates and proofs need network; failure = toast (POD) or silent (status). |
| Dashboard tab | `screens/DriverDashboardScreen.tsx` | Partial | Debug-style widgets (Tracking yes/no, raw location keys, active order count). |
| Reports tab (issues, fuel) | `DriverReportScreen`, `Create/Edit/IssueScreen`, `Create/Edit/FuelReportScreen` | Stub | `issues`, `fuel-reports` not in `/driver/v1`: lists empty, saves fail with "not available". Tab still visible. |
| Chat tab | `ChatHomeScreen`, `ChatChannelScreen`, `ChatParticipantsScreen`, `CreateChatChannelScreen`, `contexts/ChatContext.tsx` | Stub | `chat-channels` not offered. Tab still visible. |
| Profile | `screens/DriverProfileScreen.tsx` | Partial | Name/photo from `me`. "Organization" row → `loadOrganizations` → adapter returns `[]` (stub). |
| Account / settings | `screens/DriverAccountScreen.tsx` | Partial / Broken | Language + theme + clear cache work locally. Email / phone / name rows navigate to `EditAccountProperty`, **which is not registered** in any navigator (tap does nothing / dev warning). Profile photo change → `PUT drivers/{id}` → adapter maps to `GET me` (no-op). Terms / privacy open **fleetbase.io** URLs. |
| Fleet / vehicle / location edit | `DriverFleetScreen`, `FleetScreen`, `VehicleScreen`, `EditLocationScreen`, `EditLocationCoordScreen`, `TestScreen` | Unused | Not registered in the driver navigator (only `TestScreen` in CoreStack). |
| Push notifications | `contexts/NotificationContext.tsx`, `me/device` | Stub | Firebase not configured (contract). |
| Live socket updates | `contexts/SocketClusterContext.native.tsx` | Partial | Calls `POST /driver/v1/socket/token`: route exists, socket auth is on (`enforce`), 200 since 5 Dec. Phones need the socket address (CI variables from 12 Dec) and LAN access to port 38000. |

## 2. Known leftovers

| Leftover | Where | Finding |
|---|---|---|
| Order history screen | `navigation/stacks/OrderStack.tsx` | Route defined, screen file missing; no UI for `scope=history`. Needs a new screen (mockup first). |
| Image resizer + EXIF + signature crop | `utils/index.js` `resizePhoto`, `scripts/patch-react-native-packages.js`, `ProofOfDeliveryScreen` | Resizer native module can be null on RN 0.86 → original photo uploaded (can be several MB; API limit 10 MB). Rotation fixed at 0 and metadata dropped → photos can arrive sideways on some phones. Signature uploaded as full-screen canvas, no trim. |
| Orders fetched 4× on load | `OrderManagerContext` + `DriverOrderManagementScreen` | **Fixed 2026-12-05.** Was: provider `fetchActiveOrders` + `fetchCurrentOrders` (both `GET orders?scope=active`), then the screen's focus effect reset the refs and fetched both again. Now one shared request; the day's list is derived from the active orders; refresh every 15 min (silent). |
| Spinner stuck after returning from scanner | `OrderScreen.sendOrderActivityUpdate` — **fixed 2026-12-05 (to confirm on device)** | `setActivityLoading(activity.code)` is set **before** the early `return navigation.navigate('ProofOfDelivery')` and only cleared in the `finally` of the non-POD path. If the driver backs out of the scanner (or the proof fails), `activityLoading` stays set → the step in `OrderActivitySelect` keeps spinning. Also `useCallback(..., [order])` has stale deps. (Likely cause; to confirm on device.) |
| Scanner header | `ProofOfDeliveryScreen` scan mode | `CustomHeader` sits in normal flow above the camera (not absolute like photo mode), transparent with white default bg, no title → blank strip on top, back button only. Needs design per rules (navy/orange, Phosphor icons, Thai title). |

## 3. Tech stack

| Layer | What is used |
|---|---|
| Runtime | React Native 0.86, React 19.2, TypeScript/JS mix; Tamagui UI (font Anuphan); FontAwesome icons (rules say Phosphor — not migrated yet). |
| Navigation | React Navigation 7 static API. `AppNavigator` root stack (Boot, LocationPermission, InstanceLink, Auth screens, `DriverNavigator` when signed in). `DriverNavigator` bottom tabs: Dash, Orders, Reports, Chat, Account (configurable via `navigator.config` / env). |
| Networking | `@fleetbase/sdk` models (`Order`, `Driver`, `Place`) on top of a custom **`utils/driver-app-adapter.js`** (`BrowserAdapter`, namespace `driver/v1`). It translates the SDK's old `/v1` paths (`drivers/{id}/track`, `orders/{id}/update-activity`, `capture-*` …) to `/driver/v1`; unsupported resources return `[]` (GET) or `FeatureNotAvailableError`. Token read from storage per request. `axios` only for Google Maps geocode/places. Socket: SocketCluster client. |
| Auth storage | Token in **MMKV** (`_driver_token`, plain, not Keychain — `react-native-keychain` is installed but unused for it). Driver JSON also in MMKV. |
| GPS | `react-native-background-geolocation` (native HTTP uploader to `/driver/v1/location`, `distanceFilter 10`, `stopOnTerminate false`, `startOnBoot true`) + `react-native-background-fetch` (5 min). Permissions via `react-native-permissions`. |
| Offline storage | MMKV via `hooks/use-storage.ts` (order lists cached per driver/day, location, settings). No action queue; GPS buffer is the plugin's internal SQLite. |
| Camera / POD | `react-native-vision-camera` (QR + photo), `react-native-signature-canvas`, `@bam.tech/react-native-image-resizer`, `react-native-fs`. |
| i18n | `react-native-i18n` + `utils/tr.ts`; `translations/en.json`, `th.json`, `th-strings.json`. Many strings still hard-coded English. |
| Tests / CI | Jest, 5 test files (`App`, location permission, tracking lifecycle, media permissions, SafeSpinner). `.github/workflows/react-native-ci.yml` runs tests + builds debug APK. |

## 4. Old `/v1` + company API key flow — what is left

The live request path is clean: every app call goes through `DriverAppAdapter` → `/driver/v1` with the driver token (no API key header). Leftovers:

| File | What |
|---|---|
| `src/contexts/ConfigContext.tsx` | **Fixed 2026-12-05:** no longer stores or resolves `FLEETBASE_KEY`; a key saved by an older build is deleted on start. |
| `src/hooks/use-fleetbase.ts` | **Fixed 2026-12-05.** |
| `src/screens/InstanceLinkScreen.tsx`, `src/components/InstanceLinkHandler.tsx` | The key is now ignored (never stored), but the screen still shows a key field — removing it is a UI change, waiting for Nut. |
| `.env.example`, `.github/workflows/react-native-ci.yml` | **Fixed 2026-12-05:** no longer written into `.env`, so it is no longer baked into the APK. The `FLEETBASE_KEY` GitHub Secret can be deleted (it is unused now). |
| `src/contexts/AuthContext.tsx` | Old SDK paths still present: `fleetbase.drivers.login` (SMS), `verifyCode`, `requestCreationCode`, `drivers.create`, `switch-organization`. Adapter blocks them, but they are dead code. Token `console.log` removed 2026-12-05 (also the GPS "is ready" log that printed the upload headers with the token, and the push device token log). |
| `src/hooks/use-oauth.ts` | `customers/login-with-google` (storefront). |
| `src/hooks/use-fleetbase-data.ts`, `src/utils/location.js`, `src/utils/index.js` | Import `@fleetbase/storefront`; `use-fleetbase-data` depends on an undefined `storefront` variable. |
| `src/legacy/**` (≈70 files) and top-level `legacy/` | Old upstream app (`/v1`, `FLEETBASE_KEY`, `drivers/login`). Not imported anywhere — dead code, safe to delete. |
| Screens still calling non-contract resources | `Comment.tsx`, `OrderCommentThread.tsx` (`comments`), `OrderProofOfDelivery.tsx` (`orders/{id}/proofs` GET), `use-order-resource.tsx` (`tracker`, `eta`), `ChatContext.tsx`, issue/fuel screens. Not `/v1` anymore, but answered by the adapter stub. |

## 5. API items (filed in `docs/mobile-api-requests.md` on 2026-12-05)

1. QR POD typed by hand: confirm/add `manual: true` + `photo` on `POST orders/{id}/proofs/qr[/{subjectId}]`.
2. ~~`POST /driver/v1/socket/token`~~ — exists and works (socket auth on; checked 11 Dec).
3. `GET orders/{id}/proofs` — show existing proofs on the job detail (optional).
4. Profile edit (`PATCH me` name/photo) and change password — if wanted.
5. Background GPS: confirm `POST location` accepts the extra fields (`timestamp`, `activity`, `is_moving`, `battery`) or switch the uploader to `POST locations` batch with `recorded_at`.

## 6. Suggested next tasks (for discussion)

1. Fix spinner-stuck + silent errors on status update (small, no UI change).
2. Dedupe order fetching (one `scope=active` call on load).
3. Remove `FLEETBASE_KEY` from CI/env/config + token `console.log`; add 401 → sign-out.
4. Hide Reports and Chat tabs, unregister SMS/create-account screens.
5. Order history screen (mockup first).
6. POD polish: EXIF rotation, signature trim, scanner header (mockup first).
7. Offline: GPS batch via `locations`; queue for status/POD.
