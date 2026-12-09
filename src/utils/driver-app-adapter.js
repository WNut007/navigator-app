import { BrowserAdapter } from '@fleetbase/sdk';
import { storage } from '../hooks/use-storage';
import { orderLocalDay } from './dates';
import { notifySessionExpired, isSessionPath } from './session-events';
import { tr } from './tr';

/**
 * ShipCode: talks to the driver-scoped API (`/driver/v1`) instead of the public `/v1` API.
 *
 * The driver signs in with their own phone/email + password and gets a token that only works on
 * `/driver/v1` and only sees orders assigned to them. No company API key is needed in the app.
 *
 * The rest of the app (and the Fleetbase SDK models: Driver, Order, ...) still call the `/v1`
 * paths, e.g. `drivers/{id}/track` or `orders/{id}/update-activity`. This adapter translates those
 * calls to the matching `/driver/v1` endpoint, so the screens did not need to change.
 *
 * Endpoints `/driver/v1` doesn't offer (chat, issues, fuel reports, comments, organizations...)
 * answer an empty list for reads and a clear error for writes, instead of a 401/404 from `/v1`.
 */

const MAX_PAGE_SIZE = 50;

// ShipCode: fetch has no timeout of its own, so a server that never answers left the spinner turning
// forever. Uploads (proof photos as data URLs, up to 10 MB each) get more time.
export const REQUEST_TIMEOUT_MS = 30000;
export const UPLOAD_TIMEOUT_MS = 120000;

export class RequestTimeoutError extends Error {
    constructor() {
        super(tr('The server is taking too long to answer. Please try again.'));
        this.name = 'RequestTimeoutError';
        this.code = 'timeout';
    }
}

// ShipCode: a 429 (rate limit) means the server did not handle the call, so it is safe to send again. Wait what
// Retry-After says (seconds or an HTTP date), capped, else back off 2 s, 4 s, 8 s. A call that still gets 429 fails
// with the server's message (chat bubbles then show "not sent · tap to send again").
export const RATE_LIMIT_RETRIES = 3;
export const RATE_LIMIT_MAX_WAIT_MS = 60000;

export function retryAfterMs(value, attempt = 0, now = Date.now()) {
    const fallback = Math.min(RATE_LIMIT_MAX_WAIT_MS, 2000 * 2 ** attempt);
    if (value === null || value === undefined || value === '') return fallback;
    const seconds = Number(value);
    if (Number.isFinite(seconds)) return Math.min(RATE_LIMIT_MAX_WAIT_MS, Math.max(0, seconds * 1000));
    const at = Date.parse(String(value));
    return Number.isFinite(at) ? Math.min(RATE_LIMIT_MAX_WAIT_MS, Math.max(0, at - now)) : fallback;
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const timeoutFor = (path, options) => options?.timeoutMs ?? (/\/proofs\//.test(String(path)) ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
const MAX_PAGES = 10;

export class FeatureNotAvailableError extends Error {
    constructor(feature) {
        super(`${feature} is not available in this app yet.`);
        this.name = 'FeatureNotAvailableError';
        this.feature = feature;
    }
}

const trimSlashes = (path) => String(path ?? '').replace(/^\/+|\/+$/g, '');

export default class DriverAppAdapter extends BrowserAdapter {
    constructor({ host, token = null, locale = 'th' } = {}) {
        // BrowserAdapter requires a key: the real token, or a placeholder before login
        super({ publicKey: token || 'driver-app', host, namespace: 'driver/v1' });
        this.token = token;
        this.setHeaders({ Accept: 'application/json', 'Accept-Language': locale, 'User-Agent': 'shipcode-driver-app' });
        if (!token) {
            delete this.headers.Authorization;
        }
    }

    setLocale(locale) {
        this.setHeaders({ 'Accept-Language': locale });
        return this;
    }

    // --- Public adapter API used by the SDK and the app --------------------------------------

    get(path, query = {}, options = {}) {
        return this.route('GET', path, query ?? {}, options);
    }

    post(path, data = {}, options = {}) {
        return this.route('POST', path, data ?? {}, options);
    }

    put(path, data = {}, options = {}) {
        return this.route('PUT', path, data ?? {}, options);
    }

    patch(path, data = {}, options = {}) {
        return this.route('PATCH', path, data ?? {}, options);
    }

    delete(path, options = {}) {
        return this.route('DELETE', path, {}, options);
    }

    // --- Raw calls to /driver/v1 ----------------------------------------------------------------

    /**
     * Reads the session token at request time, not when the client was built: right after login
     * the screens start loading before React has rebuilt the client with the new token.
     */
    async request(path, method = 'GET', data = {}, options = {}) {
        const retries = options?.rateLimitRetries ?? RATE_LIMIT_RETRIES;
        for (let attempt = 0; ; attempt += 1) {
            try {
                return await this.requestOnce(path, method, data, options);
            } catch (error) {
                if (error?.status !== 429 || attempt >= retries) throw error;
                const delay = retryAfterMs(error.retryAfter, attempt);
                console.warn(`[driver-api] 429 on ${method} ${path}, retry ${attempt + 1}/${retries} in ${Math.round(delay / 1000)} s`);
                await wait(delay);
            }
        }
    }

    requestOnce(path, method = 'GET', data = {}, options = {}) {
        let token = null;
        try {
            token = storage.getString('_driver_token') || this.token;
        } catch (error) {
            token = this.token;
        }

        if (token) {
            this.headers = { ...this.headers, Authorization: `Bearer ${token}` };
        } else if (this.headers?.Authorization) {
            const { Authorization, ...rest } = this.headers;
            this.headers = rest;
        }

        let timer = null;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new RequestTimeoutError()), timeoutFor(path, options));
        });

        return Promise.race([super.request(path, method, data, options), timeout])
            .catch((error) => {
                // The server no longer accepts this token (expired, revoked, driver deactivated)
                if (error?.status === 401 && token && !isSessionPath(path)) {
                    notifySessionExpired('api');
                }
                throw error;
            })
            .finally(() => clearTimeout(timer));
    }

    /**
     * The SDK drops the HTTP status and fails on a non-JSON body (e.g. a 502 page from the proxy).
     * Keep the server's message (already in the driver's language), and add `status` and `code`.
     * Called unbound by the SDK (`.then(this.parseJSON)`), so it must not use `this`.
     */
    parseJSON(response) {
        return response
            .json()
            .catch(() => null)
            .then((json) => {
                if (!response.ok) {
                    const message =
                        json?.errors?.[0] ??
                        json?.message ??
                        (response.status >= 500 ? `Server error (${response.status}). Please try again.` : response.statusText || `Request failed (${response.status}).`);
                    const error = new Error(message);
                    error.status = response.status;
                    error.code = json?.code ?? null;
                    if (response.status === 429) error.retryAfter = response.headers?.get?.('Retry-After') ?? null;
                    throw error;
                }
                if (json === null) {
                    throw new Error('Oops! Something went wrong when handling your request.');
                }
                return { statusText: response.statusText, status: response.status, ok: response.ok, json };
            });
    }

    send(method, path, data = {}, options = {}) {
        switch (method) {
            case 'GET':
                return super.get(path, data, options);
            case 'POST':
                return super.post(path, data, options);
            case 'PUT':
                return super.put(path, data, options);
            case 'PATCH':
                return super.patch(path, data, options);
            default:
                return super.delete(path, options);
        }
    }

    // --- Translation of /v1 calls ---------------------------------------------------------------

    async route(method, rawPath, data, options) {
        const path = trimSlashes(rawPath);
        const segments = path.split('/');
        const [resource, id, action, subjectId] = segments;

        // Native /driver/v1 paths pass straight through
        if (['auth', 'me', 'socket', 'location', 'locations'].includes(resource)) {
            return this.send(method, path, data, options);
        }

        if (resource === 'drivers') {
            return this.routeDriver(method, id, action, data, options);
        }

        if (resource === 'orders') {
            return this.routeOrder(method, id, action, subjectId, data, options);
        }

        // ShipCode: chat (mobile request 8). Until the server has it, a 404/405 reads as "not available yet"
        // (the chat tab shows that instead of an error).
        if (resource === 'chats') {
            try {
                return await this.send(method, path, data, options);
            } catch (error) {
                // the list missing means no chat on the server; a missing room is a normal 404
                if (error?.status === 405 || (error?.status === 404 && path === 'chats')) throw new FeatureNotAvailableError('Chat');
                throw error;
            }
        }

        // ShipCode: issues (mobile request 6). Until the server has the endpoint, a 404/405 reads as "not available yet".
        if (resource === 'issues' && !action) {
            try {
                return await this.send(method, path, data, options);
            } catch (error) {
                if (error?.status === 404 || error?.status === 405) {
                    if (method === 'GET') return [];
                    throw new FeatureNotAvailableError('Reporting an issue');
                }
                throw error;
            }
        }

        return this.notAvailable(method, resource);
    }

    async routeDriver(method, id, action, data, options) {
        // POST drivers/login {identity, password}
        if (id === 'login' && method === 'POST') {
            if (!data?.password) {
                throw new Error('Please enter your password.');
            }
            const { token, expires_at, driver } = await this.send('POST', 'auth/login', { identity: data.identity, password: data.password }, options);
            // The app keeps the token on the driver record (driver.token), like the /v1 login did
            return { ...driver, token, token_expires_at: expires_at };
        }

        if (['login-with-sms', 'verify-code', 'request-creation-code'].includes(id) || (method === 'POST' && !id)) {
            throw new FeatureNotAvailableError(id === 'request-creation-code' || !id ? 'Creating an account' : 'SMS login');
        }

        if (!action) {
            // GET drivers/{id} (reload) and PUT drivers/{id} (profile/meta edits, not supported yet: no-op)
            return this.send('GET', 'me', {}, options);
        }

        switch (action) {
            case 'track':
                return this.send('POST', 'location', data, options);
            case 'toggle-online':
                return this.send('POST', 'me/online', data, options);
            case 'register-device':
                return this.send('POST', 'me/device', data, options);
            case 'organizations':
                return [];
            case 'current-organization':
                return {};
            default:
                return this.notAvailable(method, `drivers/${action}`);
        }
    }

    async routeOrder(method, id, action, subjectId, data, options) {
        // GET orders?... (the order lists)
        if (!id) {
            if (method !== 'GET') {
                return this.notAvailable(method, 'orders');
            }
            return this.queryOrders(data, options);
        }

        if (!action) {
            if (method !== 'GET') {
                return this.notAvailable(method, 'orders');
            }
            return this.send('GET', `orders/${id}`, {}, options);
        }

        const subject = subjectId ? `/${subjectId}` : '';

        switch (action) {
            case 'next-activity':
                return this.send('GET', `orders/${id}/next`, data?.waypoint ? { waypoint: data.waypoint } : {}, options);

            case 'update-activity': {
                const code = data?.activity?.code ?? (await this.firstNextCode(id, data?.waypoint, options));
                return this.updateActivity(id, code, data, options);
            }

            case 'start': {
                // There is no separate start endpoint: starting is the "started" step of the order flow.
                // Only that step: if the order is already started (e.g. a retry after a slow answer), return
                // it as it is instead of taking the next step for the driver.
                const steps = await this.send('GET', `orders/${id}/next`, data?.waypoint ? { waypoint: data.waypoint } : {}, options);
                const list = Array.isArray(steps) ? steps : [];
                const started = list.find((step) => step?.code === 'started');
                if (!started) {
                    if (list.length && list.every((step) => step?.code === 'dispatched')) {
                        throw new Error(tr('This order has not been dispatched yet. Ask the office to dispatch it.'));
                    }
                    return this.send('GET', `orders/${id}`, {}, options);
                }
                return this.updateActivity(id, started.code, data, options);
            }

            case 'route':
                // mobile request 12: road route through the stops. Until the server has it, no line (the map
                // falls back to straight lines) instead of an error.
                try {
                    return await this.send('GET', `orders/${id}/route`, data?.from ? { from: data.from } : {}, options);
                } catch (error) {
                    if (error?.status === 404 || error?.status === 405 || error?.status === 501) return null;
                    throw error;
                }

            case 'proofs':
                // GET orders/{id}/proofs[/{stop place id}]: proofs captured on the job, each with `stop`
                if (method !== 'GET') return this.notAvailable(method, 'orders/proofs');
                try {
                    return await this.send('GET', `orders/${id}/proofs${subject}`, {}, options);
                } catch (error) {
                    if (error?.status === 404 || error?.status === 405) return [];
                    throw error;
                }

            case 'capture-signature':
                return this.send('POST', `orders/${id}/proofs/signature${subject}`, { signature: data?.signature, remarks: data?.remarks }, options);

            case 'capture-qr': {
                const body = { code: data?.code };
                if (data?.manual) {
                    // typed by hand: the server requires a photo of the label/goods and marks the proof
                    body.manual = true;
                    body.photo = data.photo;
                }
                return this.send('POST', `orders/${id}/proofs/qr${subject}`, body, options);
            }

            case 'capture-photo':
                // /driver/v1 takes photos as data URLs (JSON); the upstream screen sends multipart
                if (typeof FormData !== 'undefined' && data instanceof FormData) {
                    throw new FeatureNotAvailableError('Photo proof of delivery');
                }
                return this.send('POST', `orders/${id}/proofs/photo${subject}`, { photos: data?.photos, remarks: data?.remarks }, options);

            default:
                return this.notAvailable(method, `orders/${action}`);
        }
    }

    async firstNextCode(orderId, waypoint, options, preferredCode = null) {
        const steps = await this.send('GET', `orders/${orderId}/next`, waypoint ? { waypoint } : {}, options);
        const list = Array.isArray(steps) ? steps : [];
        const preferred = preferredCode ? list.find((step) => step?.code === preferredCode) : null;
        const step = preferred ?? list.find((step) => step?.code && step.code !== 'dispatched') ?? list[0];
        if (!step?.code) {
            throw new Error('There is no next step for this order.');
        }
        return step.code;
    }

    updateActivity(orderId, code, data, options) {
        const body = { code };
        if (data?.proof) body.proof_id = typeof data.proof === 'object' ? data.proof.id : data.proof;
        if (data?.waypoint) body.waypoint = data.waypoint;
        return this.send('POST', `orders/${orderId}/activity`, body, options);
    }

    /**
     * The app asks for: active orders (`active`), orders of a calendar day (`on`), recent orders
     * (everything else), and nearby ad-hoc orders (`nearby`/`adhoc`, not offered to drivers here).
     * /driver/v1 has two scopes: active (unfinished) and history (completed/canceled).
     */
    async queryOrders(query = {}, options = {}) {
        if (query.nearby || query.adhoc) {
            return [];
        }

        const scope = query.active || query.on ? 'active' : 'history';
        const wantsAll = !query.limit || Number(query.limit) < 0;
        const limit = wantsAll ? MAX_PAGE_SIZE : Math.min(MAX_PAGE_SIZE, Number(query.limit));

        const orders = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
            const response = await this.send('GET', 'orders', { scope, limit, page }, options);
            const rows = Array.isArray(response) ? response : (response?.data ?? []);
            orders.push(...rows);

            const lastPage = response?.meta?.last_page ?? 1;
            if (!wantsAll || page >= lastPage || rows.length === 0) {
                break;
            }
        }

        if (query.on) {
            // Orders scheduled (or created) on that day, compared on the local calendar date
            const day = String(query.on).slice(0, 10);
            return orders.filter((order) => orderLocalDay(order) === day);
        }

        return orders;
    }

    notAvailable(method, what) {
        // Lists the app loads in the background (chat channels, issues, fuel reports, comments...)
        // come back empty so screens render; actions fail with a clear message.
        if (method === 'GET') {
            return Promise.resolve([]);
        }
        return Promise.reject(new FeatureNotAvailableError(what));
    }
}
