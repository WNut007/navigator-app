// ShipCode: how the native background-geolocation uploader sends GPS to the driver API.
//
// The plugin keeps every fix in its own SQLite queue and uploads it when it can. With one request per fix, a phone
// that was offline (or signed out) for a while flushed hundreds of points one by one on the next login, hit the
// driver API rate limit (240/min) and made the chat sends right after it fail with 429. In batch mode the plugin
// sends what is queued in one call to `POST /driver/v1/locations` (≤ 500 points, `recorded_at` on each; the server
// keeps older points as history and makes the newest the live position). Online, that is a batch of one per fix.
// A failed upload (429 included) keeps the points queued for the next sync.
export const LOCATION_BATCH_SIZE = 500;

export const LOCATION_TEMPLATE =
    '{"latitude":<%= latitude %>,"longitude":<%= longitude %>,"heading":<%= heading %>,"speed":<%= speed %>,"altitude":<%= altitude %>,"recorded_at":"<%= timestamp %>","timestamp":"<%= timestamp %>","activity":"<%= activity.type %>","is_moving":<%= is_moving %>,"battery":{"level":<%= battery.level %>,"is_charging":<%= battery.is_charging %>}}';

export function backgroundHttpConfig({ host, token } = {}) {
    if (!host || !token) return {};
    return {
        url: `${String(host).replace(/\/+$/, '')}/driver/v1/locations`,
        method: 'POST',
        autoSync: true,
        batchSync: true,
        maxBatchSize: LOCATION_BATCH_SIZE,
        httpRootProperty: 'locations',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'shipcode-driver-app (background)',
        },
        locationTemplate: LOCATION_TEMPLATE,
    };
}

/** Splits stored points into upload batches (same limit as the server). */
export function locationBatches(points = [], size = LOCATION_BATCH_SIZE) {
    const batches = [];
    for (let index = 0; index < points.length; index += size) batches.push(points.slice(index, index + size));
    return batches;
}
