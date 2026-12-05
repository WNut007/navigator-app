import { startOfWeek, addDays, format, orderLocalDay } from './dates';

/**
 * ShipCode home: the Monday–Sunday week around `anchor`, each day with its key ("yyyy-MM-dd"), short
 * weekday name, day number and how many active orders fall on it (phone's local date).
 */
export function buildWeek(anchor, orders = []) {
    const counts = {};
    for (const order of orders ?? []) {
        const day = orderLocalDay(order);
        if (day) counts[day] = (counts[day] ?? 0) + 1;
    }
    const monday = startOfWeek(anchor, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, index) => {
        const date = addDays(monday, index);
        const key = format(date, 'yyyy-MM-dd');
        return { key, date, weekday: format(date, 'EEEEEE'), day: format(date, 'd'), count: counts[key] ?? 0 };
    });
}

const place = (value) => {
    if (!value) return null;
    return value.name || value.street1 || value.address || null;
};

/**
 * What the driver needs on a home card: where to go next. Before pickup the pickup place, after it the drop-off.
 */
export function orderSummary(order) {
    const payload = order?.payload ?? {};
    const status = order?.status ?? '';
    const pickedUp = ['enroute', 'driver_enroute', 'arrived', 'picked_up', 'in_transit'].includes(status);
    const pickup = place(payload.pickup) ?? place(payload.waypoints?.[0]);
    const dropoff = place(payload.dropoff) ?? place(payload.waypoints?.[payload.waypoints.length - 1]);
    const goingTo = !pickedUp && pickup ? 'pickup' : 'dropoff';
    return {
        id: order?.id,
        trackingNumber: order?.tracking_number?.tracking_number ?? order?.tracking ?? order?.public_id ?? order?.id,
        status,
        goingTo,
        place: goingTo === 'pickup' ? pickup : dropoff ?? pickup,
        scheduledAt: order?.scheduled_at ? new Date(order.scheduled_at) : null,
    };
}
