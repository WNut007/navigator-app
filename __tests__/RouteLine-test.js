import { decodePolyline, routeLine } from '../src/utils/route-line';

describe('road route for the job map', () => {
    it('decodes an encoded polyline (Google example)', () => {
        const points = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
        expect(points).toHaveLength(3);
        expect(points[0].latitude).toBeCloseTo(38.5);
        expect(points[0].longitude).toBeCloseTo(-120.2);
        expect(points[2].latitude).toBeCloseTo(43.252);
        expect(points[2].longitude).toBeCloseTo(-126.453);
    });

    it('reads the shapes the server may send', () => {
        const pairs = [
            [100.539, 13.747],
            [100.535, 13.746],
        ];
        expect(routeLine({ coordinates: pairs })).toEqual([
            { latitude: 13.747, longitude: 100.539 },
            { latitude: 13.746, longitude: 100.535 },
        ]);
        expect(routeLine({ data: { geometry: { type: 'LineString', coordinates: pairs } } })).toHaveLength(2);
        expect(routeLine({ polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' })).toHaveLength(3);
    });

    it('gives no line when there is nothing usable', () => {
        expect(routeLine(null)).toBeNull();
        expect(routeLine([])).toBeNull();
        expect(routeLine({ coordinates: [[0, 0], [100.5, 13.7]] })).toBeNull();
        expect(routeLine({ polyline: '' })).toBeNull();
    });

    it('reads the live server shape and skips a straight-line estimate', () => {
        const live = { order: 'order_1', provider: 'valhalla', road: true, polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', coordinates: [[100.537, 13.745], [100.539, 13.746]], distance_m: 42547 };
        expect(routeLine(live)).toHaveLength(3);
        expect(routeLine({ ...live, road: false, polyline: null })).toBeNull();
    });
});
