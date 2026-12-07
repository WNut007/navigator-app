jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));

const chat = require('../src/utils/driver-chat');
const speech = require('../src/native/speech');

const at = (minutes) => new Date(Date.UTC(2026, 11, 7, 3, minutes)).toISOString();

describe('driver chat helpers', () => {
    const rooms = chat.normalizeRooms({
        data: [
            {
                id: 'r1',
                kind: 'recipient',
                title: 'คุณสมชาย ใจดี',
                order_id: 'o1',
                tracking: 'SC-1',
                stop_number: 2,
                place_name: 'EMQUARTIER',
                unread: 2,
                last_message: { created_at: at(5) },
            },
            { id: 'r2', kind: 'recipient', title: 'Malee', order_id: 'o1', tracking: 'SC-1', stop_number: 1, last_message: { created_at: at(1) } },
            { id: 'o', kind: 'office', title: '', unread: 1 },
            { id: 'r3', kind: 'recipient', title: 'Old', closed: true, order_id: 'o0', last_message: { created_at: at(0) } },
            { id: 'r4', kind: 'recipient', title: 'Other job', order_id: 'o2', tracking: 'SC-2', last_message: { created_at: at(9) } },
            { kind: 'recipient' },
        ],
    });

    it('normalizes rooms and counts unread', () => {
        expect(rooms).toHaveLength(5);
        expect(rooms.find((room) => room.id === 'o').title).toBe('Office');
        expect(chat.unreadTotal(rooms)).toBe(3);
    });

    it('groups the office, jobs by latest activity, then closed rooms', () => {
        const sections = chat.roomSections(rooms);
        expect(sections.map((section) => section.key)).toEqual(['office', 'job-o2', 'job-o1', 'closed']);
        expect(sections[2].rooms.map((room) => room.id)).toEqual(['r2', 'r1']);
        expect(sections[2].tag).toBe('SC-1');
        expect(sections[3].closed).toBe(true);
    });

    it('filters by kind and search', () => {
        expect(chat.roomSections(rooms, { filter: 'office' }).map((section) => section.key)).toEqual(['office']);
        expect(chat.roomSections(rooms, { query: 'emq' }).flatMap((section) => section.rooms.map((room) => room.id))).toEqual(['r1']);
        expect(chat.roomSections(rooms, { query: 'sc-2' }).flatMap((section) => section.rooms.map((room) => room.id))).toEqual(['r4']);
    });

    it('builds subtitles and previews', () => {
        expect(chat.roomSubtitle(rooms[0])).toBe('Recipient · Stop 2 · EMQUARTIER');
        expect(chat.roomSubtitle(rooms[2])).toBe('Dispatch');
        expect(chat.messagePreview({ type: 'text', text: 'hi', from_me: true })).toBe('You: hi');
        expect(chat.messagePreview({ type: 'photo' })).toBe('Photo');
        expect(chat.messagePreview({ type: 'live_location' })).toBe('Live location');
    });

    it('merges messages: a sent copy replaces its placeholder, oldest first', () => {
        const local = { local_id: 'l1', text: 'a', created_at: at(3) };
        const merged = chat.mergeMessages(
            [{ id: 'm1', created_at: at(1) }, local],
            [
                { id: 'm2', local_id: 'l1', created_at: at(3) },
                { id: 'm1', created_at: at(1), text: 'x' },
            ]
        );
        expect(merged.map((message) => message.id ?? message.local_id)).toEqual(['m1', 'm2']);
        expect(merged[0].text).toBe('x');
        expect(chat.lastServerId([{ id: 'm1' }, { local_id: 'l2' }])).toBe('m1');
        expect(chat.lastIncomingId([{ id: 'm1' }, { id: 'm2', from_me: true }])).toBe('m1');
    });

    it('measures distance and labels it', () => {
        const meters = chat.distanceMeters({ latitude: 13.7466, longitude: 100.5393 }, { latitude: 13.731, longitude: 100.5697 });
        expect(meters).toBeGreaterThan(3500);
        expect(meters).toBeLessThan(3800);
        expect(chat.distanceLabel(meters)).toBe('3.7 km · about 9 min');
        expect(chat.distanceLabel(240)).toBe('240 m · about 1 min');
        expect(chat.distanceMeters(null, { latitude: 1, longitude: 1 })).toBeNull();
    });

    it('makes initials and map links', () => {
        expect(chat.initials('คุณสมชาย ใจดี')).toBe('สจ');
        expect(chat.initials('นางสาวเมษา แก้ว')).toBe('มก');
        expect(chat.initials('john smith')).toBe('JS');
        expect(chat.mapsLink({ lat: 13.7, lng: 100.5 })).toBe('https://www.google.com/maps/search/?api=1&query=13.7,100.5');
        expect(chat.mapsLink({})).toBeNull();
    });

    it('speech helpers join text and explain errors', () => {
        expect(speech.joinSpeech(' ถึงแล้ว ', 'ครับ')).toBe('ถึงแล้ว ครับ');
        expect(speech.joinSpeech('', '')).toBe('');
        expect(speech.speechErrorKey(7)).toMatch(/Didn't catch/);
        expect(speech.speechErrorKey(2)).toMatch(/internet/);
        expect(speech.speechErrorKey(42)).toMatch(/Tap the mic/);
    });
});

describe('new message helpers (10N / 9N)', () => {
    const msgs = [
        { id: 'a', from_me: false },
        { id: 'b', from_me: true },
        { id: 'c', from_me: false },
        { id: 'd', from_me: false },
        { local_id: 'l1', from_me: true },
    ];

    it('puts the line before the first unread message', () => {
        expect(chat.unreadDividerId(msgs, 2)).toBe('c');
        expect(chat.unreadDividerId(msgs, 3)).toBe('a');
        expect(chat.unreadDividerId(msgs, 9)).toBe('a');
        expect(chat.unreadDividerId(msgs, 0)).toBeNull();
    });

    it('finds incoming messages not seen yet', () => {
        expect(chat.unseenIncoming(msgs, new Set(['a']))).toEqual(['c', 'd']);
    });

    it('raises a notice only for new messages from the other side', () => {
        const before = [
            { id: 'o', unread: 0, last_message: { id: 'm1', from_me: true } },
            { id: 'r', unread: 1, last_message: { id: 'm2', from_me: false, created_at: at(1) } },
        ];
        const after = [
            { id: 'o', unread: 2, last_message: { id: 'm5', from_me: false, sender_name: 'นุช', text: 'รับทราบ', type: 'text', created_at: at(5) } },
            { id: 'r', unread: 1, last_message: { id: 'm2', from_me: false, created_at: at(1) } },
        ];
        expect(chat.roomNotices([], after)).toEqual([]);
        const notices = chat.roomNotices(before, after);
        expect(notices.map((item) => [item.room.id, item.added])).toEqual([['o', 2]]);
        expect(chat.noticeLine(notices[0].room.last_message)).toBe('นุช: รับทราบ');
        expect(chat.roomNotices(after, after)).toEqual([]);
    });
});
