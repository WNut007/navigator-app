/**
 * ShipCode: "the server no longer accepts this driver's token" (HTTP 401 on /driver/v1).
 *
 * Happens when the 30-day token expires, the driver is deactivated in the console, the driver
 * profile is deleted, or the token was revoked. The API client, the background GPS uploader and the
 * socket sign-in report it here; AuthContext listens and signs the driver out on this phone.
 */

const listeners = new Set();
const REPEAT_WINDOW_MS = 5000;
let lastNotifiedAt = 0;

export function onSessionExpired(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// Several requests usually fail at once (orders, location, socket): report it once
export function notifySessionExpired(source = 'api') {
    const now = Date.now();
    if (now - lastNotifiedAt < REPEAT_WINDOW_MS) {
        return;
    }
    lastNotifiedAt = now;
    listeners.forEach((listener) => {
        try {
            listener({ source });
        } catch (error) {
            console.warn('[session] listener failed:', error?.message ?? error);
        }
    });
}

// Tests only
export function resetSessionEvents() {
    listeners.clear();
    lastNotifiedAt = 0;
}

// Login and logout answer 401 for a wrong password / an already revoked token: not an expired session
export function isSessionPath(path) {
    return /^\/?auth\//.test(String(path ?? ''));
}
