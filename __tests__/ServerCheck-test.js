import { normalizeHost, isValidHost, checkServer } from '../src/utils/server-check';

describe('server address', () => {
    it('normalizes and validates', () => {
        expect(normalizeHost('  http://192.168.1.163:8000/ ')).toBe('http://192.168.1.163:8000');
        expect(normalizeHost('   ')).toBeNull();
        expect(isValidHost('http://192.168.1.163:8000')).toBe(true);
        expect(isValidHost('https://api.shipcode.example/')).toBe(true);
        expect(isValidHost('192.168.1.163:8000')).toBe(false);
        expect(isValidHost('http://192.168.1.163:8000/driver/v1')).toBe(false);
        expect(isValidHost('http://a b')).toBe(false);
        expect(isValidHost('')).toBe(false);
    });
});

describe('checkServer', () => {
    const answer = (status) => jest.fn().mockResolvedValue({ status, ok: status >= 200 && status < 300 });

    it('401 from /driver/v1/me means the driver API is there', async () => {
        const fetchImpl = answer(401);
        await expect(checkServer('http://192.168.1.163:8000/', { fetchImpl })).resolves.toMatchObject({ ok: true });
        expect(fetchImpl.mock.calls[0][0]).toBe('http://192.168.1.163:8000/driver/v1/me');
    });

    it('404 means a server without the driver API', async () => {
        await expect(checkServer('http://x:1', { fetchImpl: answer(404) })).resolves.toMatchObject({ ok: false, reason: 'not_driver_api' });
    });

    it('500 is an HTTP error', async () => {
        await expect(checkServer('http://x:1', { fetchImpl: answer(500) })).resolves.toMatchObject({ ok: false, reason: 'http', status: 500 });
    });

    it('no answer is a network error', async () => {
        const fetchImpl = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
        await expect(checkServer('http://x:1', { fetchImpl })).resolves.toEqual({ ok: false, reason: 'network' });
    });

    it('gives up after the timeout', async () => {
        const fetchImpl = jest.fn((url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))));
        await expect(checkServer('http://x:1', { fetchImpl, timeoutMs: 20 })).resolves.toEqual({ ok: false, reason: 'timeout' });
    });
});
