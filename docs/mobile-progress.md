# ShipCode Driver app — progress

## Done
- 2026-12-05: Inventory of the current app → `docs/mobile-inventory.md` (read-only audit).

## Next (proposed, waiting for Nut)
1. Status update: fix stuck spinner after POD/scanner + show errors (no silent failures).
2. Load active orders once on open (currently 4 identical requests).
3. Remove `FLEETBASE_KEY` from CI/env/config, remove token `console.log`, sign out on 401.
4. Hide Reports/Chat tabs and SMS/create-account screens.
5. Order history screen (mockup first).
6. POD polish: EXIF rotation, signature trim, scanner header (mockup first).
7. Offline: GPS batch (`POST locations`), queue for status/POD.

## Open questions
- File the API items listed in `docs/mobile-inventory.md` §5 into `docs/mobile-api-requests.md`?
- Keep the Instance Link (server address) screen for testing, or hide it?
