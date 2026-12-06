import { tr } from './tr';
import { plainOrder } from './home-week';

// Thai names for the common step codes; any other step (custom flows from the order config) falls back to
// the server's name through the translation table, then to the name as it came.
const STEP_LABELS = {
    dispatched: 'Dispatched',
    started: 'Start job',
    driver_enroute: 'Heading to pickup',
    enroute: 'Heading to drop-off',
    arrived: 'Arrived at pickup',
    picked_up: 'Picked up',
    in_transit: 'Heading to drop-off',
    arrived_dropoff: 'Arrived at drop-off',
    arrived_port: 'Arrived at port',
    customs_cleared: 'Customs cleared',
    delivered: 'Delivered',
    completed: 'Delivered',
    failed: 'Delivery failed',
    canceled: 'Canceled',
};

export function stepLabel(activity) {
    if (!activity) return '';
    const known = STEP_LABELS[activity.code];
    if (known) return tr(known);
    const name = activity._resolved_status ?? activity.status ?? activity.code ?? '';
    return tr(name);
}

const placeOf = (value) => (value && typeof value === 'object' ? value : null);

const FINISHED_STOP = ['completed', 'complete', 'delivered', 'canceled', 'cancelled', 'failed'];
const stopFinished = (place) => place?.complete === true || FINISHED_STOP.includes(String(place?.tracking ?? place?.status ?? '').toLowerCase());

/**
 * The stops of a job in order (pickup, waypoints, drop-off), each with its role, whether it is finished and
 * whether it is the stop the driver is heading to now. Drop-offs carry their number (1, 2, …) for multi-drop
 * jobs. `currentId` overrides the order's current waypoint (the driver chose another stop in the app).
 */
export function jobStops(input, currentId = null) {
    const order = plainOrder(input) ?? {};
    const payload = order.payload ?? {};
    const pickup = placeOf(payload.pickup);
    const dropoff = placeOf(payload.dropoff);
    const waypoints = (payload.waypoints ?? []).filter(Boolean);
    const stops = [];
    if (pickup) stops.push({ role: 'pickup', place: pickup });
    waypoints.forEach((place, index) => {
        const role = !pickup && index === 0 && waypoints.length > 1 ? 'pickup' : !dropoff && index === waypoints.length - 1 ? 'dropoff' : 'stop';
        stops.push({ role, place });
    });
    if (dropoff) stops.push({ role: 'dropoff', place: dropoff });

    const finished = ['completed', 'canceled'].includes(order.status);
    const notStarted = NOT_STARTED.includes(order.status ?? '');
    const wanted = currentId ?? payload.current_waypoint;
    let currentIndex = wanted ? stops.findIndex((stop) => stop.place?.id === wanted) : -1;
    const anyTracked = stops.some((stop) => stop.place?.complete !== undefined || stop.place?.tracking);
    if (currentIndex < 0) {
        // no current stop given: the first one not finished yet
        currentIndex = anyTracked ? stops.findIndex((stop) => !stopFinished(stop.place)) : 0;
        if (currentIndex < 0) currentIndex = stops.length - 1;
    }
    let dropNumber = 0;
    return stops.map((stop, index) => {
        const isDrop = stop.role !== 'pickup';
        if (isDrop) dropNumber += 1;
        const current = !finished && index === currentIndex;
        const done = finished || (!notStarted && !current && (anyTracked ? stopFinished(stop.place) : index < currentIndex));
        return { ...stop, number: isDrop ? dropNumber : null, current, done };
    });
}

/**
 * Multi-drop summary for cards and the job screen; null for a plain A → B job.
 */
export function dropSummary(input, currentId = null) {
    const stops = jobStops(input, currentId);
    const drops = stops.filter((stop) => stop.role !== 'pickup');
    if (drops.length < 2) return null;
    const pickup = stops.find((stop) => stop.role === 'pickup') ?? null;
    const nextDrop = drops.find((stop) => stop.current) ?? drops.find((stop) => !stop.done) ?? drops[drops.length - 1];
    return { stops, pickup, drops, total: drops.length, doneCount: drops.filter((stop) => stop.done).length, nextDrop };
}

const PICKED_UP = ['enroute', 'picked_up', 'in_transit', 'arrived_dropoff', 'delivered'];
const NOT_STARTED = ['created', 'dispatched', 'pending', ''];

/**
 * Where the job is, as the 4 parts of the progress bar: start, to pickup, to drop-off, delivered.
 * `done` = parts finished, `active` = the part in progress (-1 when none).
 */
export function jobStage(input) {
    const order = plainOrder(input) ?? {};
    const status = order.status ?? '';
    if (status === 'completed') return { done: 4, active: -1, goingTo: null };
    if (status === 'canceled') return { done: 0, active: -1, goingTo: null };
    if (NOT_STARTED.includes(status)) return { done: 0, active: 0, goingTo: 'pickup' };

    const stops = jobStops(order);
    const current = stops.find((stop) => stop.current);
    const goingTo = current?.role === 'dropoff' || PICKED_UP.includes(status) ? 'dropoff' : 'pickup';
    return goingTo === 'dropoff' ? { done: 2, active: 2, goingTo } : { done: 1, active: 1, goingTo };
}

export function placeAddress(place) {
    if (!place) return '';
    const parts = [place.street1, place.street2, place.city, place.province, place.postal_code].filter((part) => part && String(part).trim());
    return parts.length ? parts.join(' ') : place.address ?? '';
}

/**
 * Turn-by-turn in the Google Maps app; the web link is the fallback when the app is missing.
 */
export function googleMapsLinks(latitude, longitude) {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
    return {
        app: `google.navigation:q=${lat},${lng}&mode=d`,
        web: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`,
    };
}

export function phoneLink(phone) {
    const digits = String(phone ?? '').replace(/[^\d+]/g, '');
    return digits.length >= 6 ? `tel:${digits}` : null;
}

/**
 * Short area for list cards: district, province, postcode ("ปทุมวัน กรุงเทพฯ 10330"). Bangkok's "แขวง/เขต"
 * prefixes are dropped to keep it to one line. Falls back to the street when the place has no area fields.
 */
export function shortArea(place) {
    if (!place) return '';
    const clean = (value) =>
        String(value ?? '')
            .replace(/^(เขต|อำเภอ|อ\.|จังหวัด|จ\.)\s*/, '')
            .trim();
    const parts = [];
    for (const value of [place.district, place.city, place.province]) {
        const part = clean(value);
        if (part && !parts.includes(part)) parts.push(part);
    }
    if (place.postal_code) parts.push(String(place.postal_code).trim());
    return parts.length ? parts.join(' ') : (place.street1 ?? '');
}
