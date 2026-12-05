/**
 * ShipCode: helpers for the server settings screen (where the driver app finds the API).
 */

// "http(s)://host[:port]" with an optional trailing slash, nothing else (no path, no spaces)
const HOST_PATTERN = /^https?:\/\/[^\s/?#]+(:\d{1,5})?\/?$/i;

/** Trims spaces and a trailing slash; null when empty. */
export function normalizeHost(value) {
    const text = String(value ?? '').trim();
    if (!text.length) return null;
    return text.replace(/\/+$/, '');
}

export function isValidHost(value) {
    const host = normalizeHost(value);
    return Boolean(host) && HOST_PATTERN.test(host);
}

/**
 * Asks the driver API whether it is there: GET {host}/driver/v1/me without a token.
 * The driver API answers 401 (or 200 with a token): reachable. Resolves to
 *   { ok: true, ms }                         reachable driver API
 *   { ok: false, reason: 'not_driver_api', status, ms }   server answers but has no /driver/v1
 *   { ok: false, reason: 'http', status, ms }             other HTTP error (e.g. 500)
 *   { ok: false, reason: 'timeout' | 'network' }          no answer
 */
export async function checkServer(host, { timeoutMs = 10000, fetchImpl = fetch } = {}) {
    const base = normalizeHost(host);
    const started = Date.now();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        controller?.abort();
    }, timeoutMs);

    try {
        const response = await fetchImpl(`${base}/driver/v1/me`, {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'shipcode-driver-app' },
            signal: controller?.signal,
        });
        const ms = Date.now() - started;
        if (response.status === 401 || response.ok) {
            return { ok: true, ms };
        }
        if (response.status === 404) {
            return { ok: false, reason: 'not_driver_api', status: 404, ms };
        }
        return { ok: false, reason: 'http', status: response.status, ms };
    } catch (error) {
        return { ok: false, reason: timedOut ? 'timeout' : 'network' };
    } finally {
        clearTimeout(timer);
    }
}
