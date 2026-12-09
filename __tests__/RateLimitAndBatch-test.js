import DriverAppAdapter, { retryAfterMs, RATE_LIMIT_MAX_WAIT_MS } from '../src/utils/driver-app-adapter';
import { backgroundHttpConfig, locationBatches, LOCATION_TEMPLATE, LOCATION_BATCH_SIZE } from '../src/utils/location-upload';

jest.mock('../src/hooks/use-storage', () => ({ storage: { getString: () => 'driver-token' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s) => s }));
jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));

const response = (status, body, headers = {}) => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: `HTTP ${status}`,
    headers: { get: (name) => headers[name] ?? null },
    json: () => Promise.resolve(body),
});

describe('429: honour Retry-After and send again', () => {
    let adapter;
    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        global.Headers = class Headers {
            constructor(init) {
                Object.assign(this, init);
            }
        };
        global.fetch = jest.fn();
        adapter = new DriverAppAdapter({ host: 'https://tms.example', token: 'driver-token' });
    });
    afterEach(() => jest.useRealTimers());

    it('reads Retry-After as seconds or a date, capped, with a back-off when missing', () => {
        expect(retryAfterMs('3')).toBe(3000);
        expect(retryAfterMs('0')).toBe(0);
        expect(retryAfterMs('9999')).toBe(RATE_LIMIT_MAX_WAIT_MS);
        const now = Date.parse('2026-12-09T05:00:00Z');
        expect(retryAfterMs('Wed, 09 Dec 2026 05:00:05 GMT', 0, now)).toBe(5000);
        expect(retryAfterMs(null, 0)).toBe(2000);
        expect(retryAfterMs(undefined, 2)).toBe(8000);
    });

    it('a chat send that gets 429 waits Retry-After and succeeds on the next try', async () => {
        global.fetch
            .mockResolvedValueOnce(response(429, { message: 'Too Many Attempts.' }, { 'Retry-After': '5' }))
            .mockResolvedValueOnce(response(201, { id: 'chat_message_1', type: 'location' }));
        const sent = adapter.post('chats/chat_1/messages', { type: 'location', lat: 13.7, lng: 100.5 });
        await jest.advanceTimersByTimeAsync(4900);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(200);
        await expect(sent).resolves.toEqual(expect.objectContaining({ id: 'chat_message_1' }));
        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(global.fetch.mock.calls[1][0]).toContain('/driver/v1/chats/chat_1/messages');
    });

    it('status updates and live GPS retry too, and give up with the server message after 3 retries', async () => {
        global.fetch.mockResolvedValue(response(429, { message: 'Too Many Attempts.' }, { 'Retry-After': '1' }));
        const status = adapter.post('drivers/driver_1/track', { latitude: 13.7, longitude: 100.5 }).catch((error) => error);
        await jest.advanceTimersByTimeAsync(10000);
        const error = await status;
        expect(error.status).toBe(429);
        expect(error.message).toBe('Too Many Attempts.');
        expect(global.fetch).toHaveBeenCalledTimes(4);
        expect(global.fetch.mock.calls[0][0]).toContain('/driver/v1/location');
    });

    it('other errors are not retried', async () => {
        global.fetch.mockResolvedValue(response(422, { errors: ['กรุณาพิมพ์ข้อความ'] }));
        await expect(adapter.post('chats/chat_1/messages', { type: 'text', text: '' })).rejects.toThrow('กรุณาพิมพ์ข้อความ');
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});

describe('offline GPS backlog goes up in batches', () => {
    it('the background uploader posts batches of ≤ 500 to /driver/v1/locations', () => {
        const config = backgroundHttpConfig({ host: 'http://192.168.1.163:8000/', token: 't' });
        expect(config).toEqual(
            expect.objectContaining({
                url: 'http://192.168.1.163:8000/driver/v1/locations',
                batchSync: true,
                autoSync: true,
                maxBatchSize: LOCATION_BATCH_SIZE,
                httpRootProperty: 'locations',
            })
        );
        expect(LOCATION_BATCH_SIZE).toBe(500);
        expect(config.headers.Authorization).toBe('Bearer t');
        expect(backgroundHttpConfig({ host: 'x' })).toEqual({});
    });

    it('each point carries recorded_at', () => {
        const filled = LOCATION_TEMPLATE.replace(
            /<%= ([\w.]+) %>/g,
            (_, key) => ({ timestamp: '2026-12-09T04:33:00.000Z', 'activity.type': 'in_vehicle', is_moving: 'true', 'battery.is_charging': 'false' })[key] ?? '1'
        );
        const point = JSON.parse(filled);
        expect(point.recorded_at).toBe('2026-12-09T04:33:00.000Z');
        expect(point).toEqual(expect.objectContaining({ latitude: 1, longitude: 1 }));
    });

    it('357 stored points are one call, not 357', () => {
        const points = Array.from({ length: 357 }, (_, i) => ({ i }));
        expect(locationBatches(points)).toHaveLength(1);
        expect(locationBatches(Array.from({ length: 1200 }, (_, i) => i)).map((batch) => batch.length)).toEqual([500, 500, 200]);
    });
});
