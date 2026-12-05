import { plainOrder, orderDay } from './home-week';

const FINISHED = ['completed', 'canceled', 'cancelled'];

const norm = (value) =>
    String(value ?? '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

const placeText = (place) => (place ? [place.name, place.street1, place.street2, place.address, place.city, place.postal_code, place.phone].filter(Boolean).join(' ') : '');

/** Everything a driver might type to find a job: tracking no., names, house numbers, streets, phones. */
export function searchText(input) {
    const order = plainOrder(input) ?? {};
    const payload = order.payload ?? {};
    const parts = [
        order.id,
        order.public_id,
        order.tracking,
        order.tracking_number?.tracking_number,
        order.internal_id,
        order.customer?.name,
        order.customer?.phone,
        placeText(payload.pickup),
        placeText(payload.dropoff),
        ...(payload.waypoints ?? []).map(placeText),
    ];
    return norm(parts.filter(Boolean).join(' '));
}

/** True when every word of the query appears somewhere in the order (any order of words). */
export function matchesQuery(order, query) {
    const words = norm(query).split(' ').filter(Boolean);
    if (!words.length) return true;
    const text = searchText(order);
    const compact = text.replace(/\s/g, '');
    return words.every((word) => text.includes(word) || compact.includes(word));
}

/** Splits orders into the list's tabs: today, upcoming (later days) and history (done or earlier). */
export function groupJobs(activeOrders = [], recentOrders = [], todayKey) {
    const today = [];
    const upcoming = [];
    for (const order of activeOrders ?? []) {
        const status = plainOrder(order)?.status;
        if (FINISHED.includes(status)) continue;
        const day = orderDay(order);
        if (day && day > todayKey) upcoming.push(order);
        else today.push(order); // today, overdue or undated: the driver still has to do it
    }
    const activeIds = new Set([...today, ...upcoming].map((order) => order.id));
    const history = (recentOrders ?? []).filter((order) => !activeIds.has(order.id) && FINISHED.includes(plainOrder(order)?.status));
    const byDay = (a, b) => String(orderDay(a) ?? '').localeCompare(String(orderDay(b) ?? ''));
    upcoming.sort(byDay);
    history.sort((a, b) => -byDay(a, b));
    return { today, upcoming, history };
}
