import DriverAppAdapter from '../src/utils/driver-app-adapter';
import { onSessionExpired, resetSessionEvents } from '../src/utils/session-events';

let mockStoredToken = 'driver-token';
jest.mock('../src/hooks/use-storage', () => ({
    storage: { getString: () => mockStoredToken },
}));
jest.mock('../src/utils/tr', () => ({ tr: (s) => s }));
jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));

const jsonResponse = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: `HTTP ${status}`,
    json: () => Promise.resolve(body),
});

const htmlResponse = (status) => ({
    ok: false,
    status,
    statusText: 'Bad Gateway',
    json: () => Promise.reject(new SyntaxError('Unexpected token <')),
});

describe('session expiry (401) on /driver/v1', () => {
    let adapter;
    let expired;

    beforeEach(() => {
        resetSessionEvents();
        mockStoredToken = 'driver-token';
        expired = jest.fn();
        onSessionExpired(expired);
        global.Headers = class Headers {
            constructor(init) {
                Object.assign(this, init);
            }
        };
        global.fetch = jest.fn();
        adapter = new DriverAppAdapter({ host: 'https://tms.example', token: 'driver-token' });
    });

    it('reports an expired session once and keeps the server message and status', async () => {
        global.fetch.mockResolvedValue(jsonResponse(401, { errors: ['Unauthenticated.'], code: 'unauthenticated' }));

        const results = await Promise.allSettled([adapter.get('orders'), adapter.get('me')]);

        expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
        expect(results[0].reason.message).toBe('Unauthenticated.');
        expect(results[0].reason.status).toBe(401);
        expect(results[0].reason.code).toBe('unauthenticated');
        expect(expired).toHaveBeenCalledTimes(1);
    });

    it('a wrong password at login is not an expired session', async () => {
        global.fetch.mockResolvedValue(jsonResponse(401, { errors: ['รหัสผ่านไม่ถูกต้อง'] }));

        await expect(adapter.post('auth/login', { identity: '0812345678', password: 'x' })).rejects.toThrow('รหัสผ่านไม่ถูกต้อง');
        expect(expired).not.toHaveBeenCalled();
    });

    it('loads the proofs of a job (all, or one stop)', async () => {
        const proof = { id: 'proof_1', stop: 'place_w2', subject_uuid: 'x' };
        global.fetch.mockResolvedValueOnce(jsonResponse(200, [proof]));
        await expect(adapter.get('orders/order_1/proofs')).resolves.toEqual([proof]);
        expect(String(global.fetch.mock.calls[0][0])).toContain('/driver/v1/orders/order_1/proofs');
        global.fetch.mockResolvedValueOnce(jsonResponse(200, []));
        await adapter.get('orders/order_1/proofs/place_w2');
        expect(String(global.fetch.mock.calls[1][0])).toContain('/driver/v1/orders/order_1/proofs/place_w2');
        global.fetch.mockResolvedValueOnce(jsonResponse(404, { message: 'Not found' }));
        await expect(adapter.get('orders/order_1/proofs')).resolves.toEqual([]);
    });

    it('asks for the road route and treats a missing endpoint as no route', async () => {
        global.fetch.mockResolvedValueOnce(jsonResponse(200, { coordinates: [[100.5, 13.7], [100.6, 13.8]] }));
        await expect(adapter.get('orders/order_1/route')).resolves.toEqual({ coordinates: [[100.5, 13.7], [100.6, 13.8]] });
        expect(String(global.fetch.mock.calls[0][0])).toContain('/driver/v1/orders/order_1/route');
        global.fetch.mockResolvedValueOnce(jsonResponse(404, { message: 'Not found' }));
        await expect(adapter.get('orders/order_1/route')).resolves.toBeNull();
        expect(expired).not.toHaveBeenCalled();
    });

    it('does nothing when no driver is signed in', async () => {
        mockStoredToken = undefined;
        adapter = new DriverAppAdapter({ host: 'https://tms.example' });
        global.fetch.mockResolvedValue(jsonResponse(401, { errors: ['Unauthenticated.'] }));

        await expect(adapter.get('me')).rejects.toMatchObject({ status: 401 });
        expect(expired).not.toHaveBeenCalled();
    });

    it('other errors keep their message and do not sign out', async () => {
        global.fetch.mockResolvedValue(jsonResponse(422, { errors: ['ขั้นตอนนี้ต้องมีหลักฐานการส่งมอบ (POD)'], code: 'pod_required' }));
        await expect(adapter.post('orders/order_1/update-activity', { activity: { code: 'delivered' } })).rejects.toMatchObject({
            message: 'ขั้นตอนนี้ต้องมีหลักฐานการส่งมอบ (POD)',
            status: 422,
        });

        global.fetch.mockResolvedValue(htmlResponse(502));
        await expect(adapter.get('me')).rejects.toMatchObject({ message: 'Server error (502). Please try again.', status: 502 });

        expect(expired).not.toHaveBeenCalled();
    });

    it('sends the stored token, not a company API key', async () => {
        global.fetch.mockResolvedValue(jsonResponse(200, { id: 'driver_1' }));

        await adapter.get('me');

        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toBe('https://tms.example/driver/v1/me');
        expect(init.headers.Authorization).toBe('Bearer driver-token');
    });
});

describe('requests never hang and start is idempotent', () => {
    let adapter;

    beforeEach(() => {
        resetSessionEvents();
        mockStoredToken = 'driver-token';
        global.Headers = class Headers {
            constructor(init) {
                Object.assign(this, init);
            }
        };
        global.fetch = jest.fn();
        adapter = new DriverAppAdapter({ host: 'https://tms.example', token: 'driver-token' });
    });

    it('gives up after the timeout with a clear error', async () => {
        global.fetch.mockImplementation(() => new Promise(() => {}));
        await expect(adapter.get('me', {}, { timeoutMs: 20 })).rejects.toMatchObject({ name: 'RequestTimeoutError', code: 'timeout' });
    });

    it('starts with the "started" step only', async () => {
        global.fetch
            .mockResolvedValueOnce(jsonResponse(200, [{ code: 'started' }, { code: 'enroute' }]))
            .mockResolvedValueOnce(jsonResponse(200, { id: 'order_1', status: 'started' }));

        await adapter.post('orders/order_1/start', {});

        const [url, init] = global.fetch.mock.calls[1];
        expect(url).toBe('https://tms.example/driver/v1/orders/order_1/activity');
        expect(JSON.parse(init.body)).toEqual({ code: 'started' });
    });

    it('a retry on an order that is already started returns it without taking the next step', async () => {
        global.fetch
            .mockResolvedValueOnce(jsonResponse(200, [{ code: 'enroute' }]))
            .mockResolvedValueOnce(jsonResponse(200, { id: 'order_1', status: 'started' }));

        await expect(adapter.post('orders/order_1/start', {})).resolves.toMatchObject({ status: 'started' });

        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(global.fetch.mock.calls[1][0]).toBe('https://tms.example/driver/v1/orders/order_1');
        expect(global.fetch.mock.calls[1][1].method).toBe('GET');
    });

    it('a not yet dispatched order says so', async () => {
        global.fetch.mockResolvedValueOnce(jsonResponse(200, [{ code: 'dispatched' }]));
        await expect(adapter.post('orders/order_1/start', {})).rejects.toThrow('This order has not been dispatched yet.');
    });
});
