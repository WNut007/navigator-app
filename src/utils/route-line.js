/**
 * ShipCode: road route for the job map (mobile request 12, `GET /driver/v1/orders/{id}/route`).
 * The server's exact shape is not final, so read the common ones: an encoded polyline (precision 5, OSRM /
 * Google default; `polyline6` or `precision: 6` for 6), `coordinates: [[lng, lat], …]`, or a GeoJSON
 * `geometry` (LineString). Returns [{ latitude, longitude }, …] or null.
 */
export function decodePolyline(encoded, precision = 5) {
    if (typeof encoded !== 'string' || !encoded.length) return [];
    const factor = 10 ** precision;
    const points = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    while (index < encoded.length) {
        for (const axis of [0, 1]) {
            let shift = 0;
            let result = 0;
            let byte;
            do {
                if (index >= encoded.length) return points;
                byte = encoded.charCodeAt(index++) - 63;
                result |= (byte & 0x1f) << shift;
                shift += 5;
            } while (byte >= 0x20);
            const delta = result & 1 ? ~(result >> 1) : result >> 1;
            if (axis === 0) lat += delta;
            else lng += delta;
        }
        points.push({ latitude: lat / factor, longitude: lng / factor });
    }
    return points;
}

const valid = (point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180 && !(point.latitude === 0 && point.longitude === 0);

const fromPairs = (pairs) => (Array.isArray(pairs) ? pairs.filter((pair) => Array.isArray(pair) && pair.length >= 2).map(([lng, lat]) => ({ latitude: Number(lat), longitude: Number(lng) })) : []);

export function routeLine(response) {
    const body = response?.data && !Array.isArray(response.data) ? response.data : response;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    // `road: false` is a straight-line estimate: the map draws its own dashed line instead
    if (body.road === false) return null;
    const geometry = body.geometry ?? body.route?.geometry;
    let points = [];
    if (typeof body.polyline6 === 'string') points = decodePolyline(body.polyline6, 6);
    else if (typeof body.polyline === 'string') points = decodePolyline(body.polyline, Number(body.precision) === 6 ? 6 : 5);
    else if (Array.isArray(body.coordinates)) points = fromPairs(body.coordinates);
    else if (typeof geometry === 'string') points = decodePolyline(geometry, Number(body.precision) === 6 ? 6 : 5);
    else if (Array.isArray(geometry?.coordinates)) points = fromPairs(geometry.coordinates);
    points = points.filter(valid);
    return points.length >= 2 ? points : null;
}
