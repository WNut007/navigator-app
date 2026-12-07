// ShipCode chat (mobile request 8, mockups 9C/10C/10L/10S/10V): plain data helpers for the chat list and room.
// The server contract is in docs/mobile-api-requests.md section 8.
import { tr } from './tr';

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const time = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
};

export const QUICK_REPLIES = ['Arrived', 'About 10 minutes away', "Can't reach you. Where should I leave it?"];

export function normalizeRoom(room) {
    if (!room || !room.id) return null;
    return {
        ...room,
        kind: room.kind === 'office' ? 'office' : 'recipient',
        title: text(room.title) || (room.kind === 'office' ? tr('Office') : tr('Recipient')),
        unread: Number(room.unread) > 0 ? Math.round(Number(room.unread)) : 0,
        closed: room.closed === true,
    };
}

export function normalizeRooms(response) {
    const list = Array.isArray(response) ? response : Array.isArray(response?.data) ? response.data : [];
    return list.map(normalizeRoom).filter(Boolean);
}

export const unreadTotal = (rooms = []) => rooms.reduce((sum, room) => sum + (room?.unread ?? 0), 0);

const lastAt = (room) => time(room.last_message?.created_at);

/**
 * Sections for the list (9C): the office first, open recipient rooms grouped by job (newest activity first),
 * then closed rooms. `filter` is all / office / recipient; `query` matches the name, tracking no., place or phone.
 */
export function roomSections(rooms = [], { filter = 'all', query = '' } = {}) {
    const q = text(query).toLowerCase();
    const matches = (room) => !q || [room.title, room.subtitle, room.tracking, room.place_name, room.phone].filter(Boolean).some((value) => String(value).toLowerCase().includes(q));
    const shown = rooms.filter((room) => (filter === 'all' || room.kind === filter) && matches(room));
    const sections = [];
    const office = shown.filter((room) => room.kind === 'office');
    if (office.length) sections.push({ key: 'office', title: tr('Office'), rooms: office });

    const open = shown.filter((room) => room.kind === 'recipient' && !room.closed);
    const jobs = [];
    open.forEach((room) => {
        const key = room.order_id ?? room.tracking ?? 'other';
        let job = jobs.find((item) => item.key === key);
        if (!job) {
            job = { key, tracking: room.tracking ?? null, rooms: [] };
            jobs.push(job);
        }
        job.rooms.push(room);
    });
    jobs.forEach((job) => job.rooms.sort((a, b) => (a.stop_number ?? 99) - (b.stop_number ?? 99)));
    jobs.sort((a, b) => Math.max(...b.rooms.map(lastAt)) - Math.max(...a.rooms.map(lastAt)));
    jobs.forEach((job) => sections.push({ key: `job-${job.key}`, title: tr('Jobs in progress'), tag: job.tracking, rooms: job.rooms }));

    const closed = shown.filter((room) => room.kind === 'recipient' && room.closed).sort((a, b) => lastAt(b) - lastAt(a));
    if (closed.length) sections.push({ key: 'closed', title: tr('Delivered jobs'), rooms: closed, closed: true });
    return sections;
}

/** "Recipient · Stop 2 · EMQUARTIER" / "Dispatch" line under the room name. */
export function roomSubtitle(room) {
    if (!room) return '';
    if (room.kind === 'office') return text(room.subtitle) || tr('Dispatch');
    return [tr('Recipient'), room.stop_number ? tr('Stop {n}', { n: room.stop_number }) : null, room.place_name].filter(Boolean).join(' · ');
}

/** One-line preview of a message for the list. */
export function messagePreview(message) {
    if (!message) return '';
    const body =
        message.type === 'photo'
            ? text(message.text) || tr('Photo')
            : message.type === 'location'
              ? tr('Location')
              : message.type === 'live_location'
                ? tr('Live location')
                : text(message.text);
    return message.from_me && message.type !== 'system' ? tr('You: {text}', { text: body }) : body;
}

/** Adds new messages to a list: one copy per id (a server copy replaces a local one), oldest first. */
export function mergeMessages(current = [], incoming = []) {
    const byId = new Map();
    [...current, ...(Array.isArray(incoming) ? incoming : [])].forEach((message) => {
        if (!message) return;
        const key = message.id ?? message.local_id;
        if (!key) return;
        // a sent message replaces its local placeholder
        if (message.local_id && message.id && byId.has(message.local_id)) byId.delete(message.local_id);
        byId.set(key, message);
    });
    return [...byId.values()].sort((a, b) => time(a.created_at) - time(b.created_at));
}

/** The newest message id the server knows (for `?after=`). */
export function lastServerId(messages = []) {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index]?.id && !messages[index].local_id) return messages[index].id;
    }
    return null;
}

/** The newest message from the other side, to mark read. */
export function lastIncomingId(messages = []) {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message?.id && !message.from_me && !message.local_id) return message.id;
    }
    return null;
}

const toRad = (value) => (value * Math.PI) / 180;

/** Straight-line distance in metres between {latitude, longitude} points. */
export function distanceMeters(a, b) {
    if (!a || !b) return null;
    const lat1 = Number(a.latitude);
    const lat2 = Number(b.latitude);
    const lng1 = Number(a.longitude);
    const lng2 = Number(b.longitude);
    if (![lat1, lat2, lng1, lng2].every(Number.isFinite)) return null;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** "1.2 km · about 6 min" for the location sheet; city driving at ~25 km/h, rounded up. */
export function distanceLabel(meters) {
    if (!Number.isFinite(meters)) return '';
    const distance = meters < 1000 ? tr('{n} m', { n: Math.round(meters / 10) * 10 }) : tr('{n} km', { n: Math.round(meters / 100) / 10 });
    const minutes = Math.max(1, Math.ceil((meters / 1000 / 25) * 60));
    return `${distance} · ${tr('about {n} min', { n: minutes })}`;
}

export const LIVE_DURATIONS = [
    { key: 15, label: '15 min' },
    { key: 30, label: '30 min' },
    { key: 60, label: '1 hour' },
    { key: 'arrival', label: 'Until the stop' },
];

export function mapsLink(location) {
    const lat = Number(location?.lat ?? location?.latitude);
    const lng = Number(location?.lng ?? location?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** Two letters for a round avatar, skipping Thai titles and leading vowels. */
export function initials(name) {
    const words = String(name ?? '')
        .replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    return words
        .slice(0, 2)
        .map((word) => Array.from(word).find((char) => !'เแโใไ'.includes(char)) ?? '')
        .join('')
        .toUpperCase();
}

/** The first of the last `unread` messages from the other side: where the "new messages" line goes (10N-B). */
export function unreadDividerId(messages = [], unread = 0) {
    if (!(unread > 0)) return null;
    let left = unread;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (!message?.id || message.from_me || message.local_id) continue;
        left -= 1;
        if (left === 0) return message.id;
    }
    // fewer loaded than unread: the line goes before the oldest loaded one from them
    return messages.find((message) => message?.id && !message.from_me && !message.local_id)?.id ?? null;
}

/** Ids of server messages from the other side that `seen` does not hold yet (for the "↓ new messages" pill, 10N-A). */
export function unseenIncoming(messages = [], seen = new Set()) {
    return messages.filter((message) => message?.id && !message.from_me && !message.local_id && !seen.has(message.id)).map((message) => message.id);
}

/**
 * Rooms that got new messages from the other side between two polls of the list (9N banner): unread went up and the
 * last message is not the driver's. `{ room, added }`, newest first. Nothing on the first load.
 */
export function roomNotices(previous = [], next = []) {
    if (!previous.length) return [];
    const before = new Map(previous.map((room) => [room.id, room]));
    return next
        .filter((room) => {
            const old = before.get(room.id);
            const last = room.last_message;
            if (!last || last.from_me || !(room.unread > 0)) return false;
            if (!old) return true;
            return room.unread > (old.unread ?? 0) && last.id !== old.last_message?.id;
        })
        .map((room) => ({ room, added: room.unread - (before.get(room.id)?.unread ?? 0) }))
        .sort((a, b) => time(b.room.last_message?.created_at) - time(a.room.last_message?.created_at));
}

/** "คุณนุช: text" for the banner. */
export function noticeLine(message) {
    if (!message) return '';
    const body = messagePreview({ ...message, from_me: false });
    const name = text(message.sender_name);
    return name && message.type !== 'system' ? `${name}: ${body}` : body;
}
