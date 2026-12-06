import { shortArea, stepLabel, jobStops, jobStage, googleMapsLinks, phoneLink, placeAddress } from '../src/utils/order-steps';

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
