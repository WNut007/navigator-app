import { dropSummary, shortArea, stepLabel, jobStops, jobStage, googleMapsLinks, phoneLink, placeAddress } from '../src/utils/order-steps';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'th' } }));

const pickup = { id: 'p1', name: 'CHATUCHAK WEEKEND MARKET', street1: '587/10 ถ.กำแพงเพชร 2', city: 'จตุจักร' };
const dropoff = { id: 'd1', name: 'CENTRAL LADPRAO', street1: '1693 ถ.พหลโยธิน' };
const order = (extra = {}) => ({ id: 'o1', status: 'dispatched', payload: { pickup, dropoff, current_waypoint: null }, ...extra });

describe('step names', () => {
    it('shows common steps in Thai and falls back to the server name', () => {
        expect(stepLabel({ code: 'started', status: 'Started' })).toBe('เริ่มงาน');
        expect(stepLabel({ code: 'driver_enroute', status: 'Driver Enroute' })).toBe('กำลังไปรับของ');
        expect(stepLabel({ code: 'arrived_port', status: 'Arrived at port' })).toBe('รถถึงท่าเรือแล้ว');
        expect(stepLabel({ code: 'weird_step', status: 'Weird Step' })).toBe('Weird Step');
        expect(stepLabel(null)).toBe('');
    });
});

describe('job stops and stage', () => {
    it('lists pickup then drop-off and marks the current stop', () => {
        const stops = jobStops(order({ status: 'started', payload: { pickup, dropoff, current_waypoint: 'd1' } }));
        expect(stops.map((s) => s.role)).toEqual(['pickup', 'dropoff']);
        expect(stops.map((s) => s.current)).toEqual([false, true]);
        expect(stops[0].done).toBe(true);
    });

    it('works on SDK models', () => {
        const json = order();
        expect(jobStops({ serialize: () => json }).length).toBe(2);
    });

    it('maps status to the 4-part progress bar', () => {
        expect(jobStage(order())).toMatchObject({ done: 0, active: 0 });
        expect(jobStage(order({ status: 'started' }))).toMatchObject({ done: 1, active: 1, goingTo: 'pickup' });
        expect(jobStage(order({ status: 'started', payload: { pickup, dropoff, current_waypoint: 'd1' } }))).toMatchObject({ active: 2, goingTo: 'dropoff' });
        expect(jobStage(order({ status: 'in_transit' }))).toMatchObject({ goingTo: 'dropoff' });
        expect(jobStage(order({ status: 'completed' }))).toMatchObject({ done: 4, active: -1 });
    });

    it('joins the address parts', () => {
        expect(placeAddress(pickup)).toBe('587/10 ถ.กำแพงเพชร 2 จตุจักร');
        expect(placeAddress(null)).toBe('');
    });
});

describe('links', () => {
    it('builds Google Maps links only for real coordinates', () => {
        expect(googleMapsLinks(13.8, 100.55).app).toBe('google.navigation:q=13.8,100.55&mode=d');
        expect(googleMapsLinks(13.8, 100.55).web).toContain('destination=13.8,100.55');
        expect(googleMapsLinks(0, 0)).toBeNull();
        expect(googleMapsLinks(undefined, 1)).toBeNull();
    });

    it('builds a tel: link from a formatted number', () => {
        expect(phoneLink('+66 81-234-5678')).toBe('tel:+66812345678');
        expect(phoneLink('')).toBeNull();
    });
});

describe('short area for list cards', () => {
    it('shows district, province and postcode on one line', () => {
        expect(shortArea({ name: 'SAMYAN MITRTOWN', street1: '944 ถ.พระราม 4', district: 'เขตปทุมวัน', city: 'ปทุมวัน', province: 'กรุงเทพฯ', postal_code: '10330' })).toBe('ปทุมวัน กรุงเทพฯ 10330');
        expect(shortArea({ city: 'อำเภอเมืองเชียงใหม่', province: 'จังหวัดเชียงใหม่', postal_code: 50000 })).toBe('เมืองเชียงใหม่ เชียงใหม่ 50000');
    });

    it('falls back to the street when there is no area', () => {
        expect(shortArea({ street1: '587/10 ถ.กำแพงเพชร 2' })).toBe('587/10 ถ.กำแพงเพชร 2');
        expect(shortArea(null)).toBe('');
    });
});

describe('multi-drop jobs', () => {
    const drop = (id, name, extra = {}) => ({ id, name, ...extra });
    const multiOrder = (waypoints, extra = {}) => ({ id: 'm1', status: 'started', payload: { pickup: { id: 'p', name: 'CENTRAL WORLD', complete: true }, dropoff: null, waypoints, current_waypoint: null }, ...extra });

    it('numbers the drops and finds the next one from the stop status', () => {
        const order = multiOrder([drop('w1', 'SIAM PARAGON', { complete: true }), drop('w2', 'EMQUARTIER', { complete: false }), drop('w3', 'ICONSIAM'), drop('w4', 'THE MALL')]);
        const summary = dropSummary(order);
        expect(summary.total).toBe(4);
        expect(summary.doneCount).toBe(1);
        expect(summary.pickup.done).toBe(true);
        expect(summary.nextDrop.place.name).toBe('EMQUARTIER');
        expect(summary.nextDrop.number).toBe(2);
        expect(summary.drops.map((d) => d.number)).toEqual([1, 2, 3, 4]);
    });

    it('follows the stop the driver chose', () => {
        const order = multiOrder([drop('w1', 'A', { complete: true }), drop('w2', 'B'), drop('w3', 'C')]);
        expect(dropSummary(order, 'w3').nextDrop.place.name).toBe('C');
    });

    it('uses the tracking status of a stop', () => {
        const order = multiOrder([drop('w1', 'A', { tracking: 'COMPLETED' }), drop('w2', 'B', { tracking: 'DISPATCHED' })]);
        expect(dropSummary(order).doneCount).toBe(1);
    });

    it('is null for a plain A to B job', () => {
        expect(dropSummary(order())).toBeNull();
    });
});

describe('console multi-drop shape (waypoints only, first one is the pickup)', () => {
    const wp = (id, extra = {}) => ({ id, name: id, ...extra });
    it('reads stop 1 as the pickup and numbers the drops 1–4', () => {
        const job = { id: 'o2', status: 'started', payload: { pickup: null, dropoff: null, waypoints: [wp('CW'), wp('SP'), wp('EM'), wp('IC'), wp('MB')] } };
        const summary = dropSummary(job);
        expect(summary.pickup.place.id).toBe('CW');
        expect(summary.total).toBe(4);
        expect(summary.drops.map((stop) => `${stop.number}${stop.place.id}`)).toEqual(['1SP', '2EM', '3IC', '4MB']);
        expect(jobStage(job).goingTo).toBe('pickup');
    });
    it('counts finished drops and moves on to the next one', () => {
        const job = { id: 'o2', status: 'started', payload: { waypoints: [wp('CW', { tracking: 'completed' }), wp('SP', { tracking: 'completed' }), wp('EM'), wp('IC'), wp('MB')] } };
        const summary = dropSummary(job);
        expect(summary.doneCount).toBe(1);
        expect(summary.nextDrop.number).toBe(2);
        expect(summary.pickup.done).toBe(true);
    });
});
