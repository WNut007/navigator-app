import { plainOrder, orderDay } from './home-week';
import { jobStops } from './order-steps';

const NOT_STARTED = ['created', 'dispatched', 'pending', ''];
const FINISHED = ['completed', 'canceled', 'cancelled'];

const scheduledTime = (order) => {
    const time = order?.scheduled_at ? new Date(order.scheduled_at).getTime() : NaN;
    return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
};

/**
 * ShipCode home (mockup 2R): the job the driver is working on — the earliest started, unfinished job — with
 * its stops, the stop it is heading to and that stop's position ("stop 2 of 2"). Null when no job is started.
 */
export function nextJob(orders = []) {
    const started = (orders ?? [])
        .map(plainOrder)
        .filter((order) => order?.id && !NOT_STARTED.includes(order.status ?? '') && !FINISHED.includes(order.status))
        .sort((a, b) => scheduledTime(a) - scheduledTime(b));
    const order = started[0];
    if (!order) return null;
    const stops = jobStops(order);
    if (!stops.length) return { order, stops, stop: null, position: 0, dropCount: 0 };
    let index = stops.findIndex((stop) => stop.current);
    if (index < 0) index = stops.findIndex((stop) => !stop.done);
    if (index < 0) index = stops.length - 1;
    return { order, stops, stop: stops[index], position: index + 1, dropCount: stops.filter((stop) => stop.role !== 'pickup').length };
}

/**
 * ShipCode home: today's counts — jobs (done / in progress / total), stops (all stops, pickups included) and
 * deliveries (drop-off stops). `orders` may hold the same job twice (active list + recent list): counted once.
 */
export function todayStats(orders = [], dayKey) {
    const seen = new Map();
    for (const input of orders ?? []) {
        const order = plainOrder(input);
        if (!order?.id || orderDay(order) !== dayKey || ['canceled', 'cancelled'].includes(order.status)) continue;
        // keep the most finished copy (the recent list can be newer than the cached active list)
        const known = seen.get(order.id);
        if (!known || (order.status === 'completed' && known.status !== 'completed')) seen.set(order.id, order);
    }
    const jobs = { total: 0, done: 0, active: 0 };
    const stops = { total: 0, done: 0, active: 0 };
    const drops = { total: 0, done: 0, active: 0 };
    for (const order of seen.values()) {
        jobs.total += 1;
        if (order.status === 'completed') jobs.done += 1;
        else if (!NOT_STARTED.includes(order.status ?? '')) jobs.active += 1;
        for (const stop of jobStops(order)) {
            for (const bucket of stop.role === 'pickup' ? [stops] : [stops, drops]) {
                bucket.total += 1;
                if (stop.done) bucket.done += 1;
                else if (stop.current && !NOT_STARTED.includes(order.status ?? '')) bucket.active += 1;
            }
        }
    }
    return { jobs, stops, drops };
}
