import { recipientFor, proofRows, itemGroups, itemCount, itemFacts, fileKind, fileName, fileSize } from '../src/utils/order-details';

const pickup = { role: 'pickup', place: { id: 'p1', uuid: 'u-p1', name: 'CENTRALWORLD' }, number: null, done: true, current: false };
const s1 = { role: 'stop', place: { id: 'w1', uuid: 'u-w1', name: 'SIAM PARAGON', customer: { name: 'คุณสมชาย', phone: '0811111111' } }, number: 1, done: true, current: false };
const s2 = { role: 'stop', place: { id: 'w2', uuid: 'u-w2', name: 'EMQUARTIER', customer: { name: 'คุณสมหญิง', phone: '0812345678' } }, number: 2, done: false, current: true };
const s3 = { role: 'dropoff', place: { id: 'w3', uuid: 'u-w3', name: 'ICONSIAM' }, number: 3, done: false, current: false };
const multi = [pickup, s1, s2, s3];

describe('recipientFor', () => {
    it('names the recipient of the current stop on a multi-drop job', () => {
        expect(recipientFor(null, multi)).toEqual({ name: 'คุณสมหญิง', phone: '0812345678', stop: s2 });
    });
    it('falls back to the job customer, then hides the card when nobody is known', () => {
        const stops = [pickup, s1, { ...s2, current: false, done: true }, { ...s3, current: true }];
        expect(recipientFor({ name: 'ACME' }, stops)).toEqual({ name: 'ACME', phone: '', stop: null });
        expect(recipientFor(null, stops)).toBeNull();
        expect(recipientFor({ name: '  ' }, stops)).toBeNull();
    });
    it('uses the customer, else the drop-off recipient, on a plain job', () => {
        const plain = [{ role: 'pickup', place: { id: 'a' } }, { role: 'dropoff', place: { id: 'b', customer: { name: 'B', phone: '1' } } }];
        expect(recipientFor({ name: 'C', phone: '2' }, plain)).toMatchObject({ name: 'C', phone: '2', stop: null });
        expect(recipientFor(null, plain)).toMatchObject({ name: 'B', phone: '1' });
    });
});

describe('proofRows', () => {
    it('reads the kind, matches the stop and groups photos taken at one stop', () => {
        const rows = proofRows(
            [
                { id: 'pr1', remarks: 'Verified by Signature', raw: 'data:image/png;base64,AA', subject_uuid: 'u-w1', created_at: '2026-12-06T03:05:00Z' },
                { id: 'pr2', remarks: 'Verified by Photo', url: 'https://x/1.jpg', stop: 'w2', subject_uuid: 'wp-internal-2' },
                { id: 'pr3', remarks: 'Left at room 1205', url: 'https://x/2.jpg', type: 'photo', stop: 'w2', subject_uuid: 'wp-internal-2' },
                { id: 'pr4', remarks: 'Verified by Scan', raw: 'DSV4662029274TH-3', subject_uuid: 'u-w3' },
            ],
            multi
        );
        expect(rows.map((row) => [row.kind, row.stop?.place.id, row.count])).toEqual([
            ['signature', 'w1', 1],
            ['photo', 'w2', 2],
            ['scan', 'w3', 1],
        ]);
        expect(rows[0].images).toEqual(['data:image/png;base64,AA']);
        expect(rows[0].note).toBe('');
        expect(rows[2].code).toBe('DSV4662029274TH-3');
    });
    it('copes with nothing', () => {
        expect(proofRows(null, multi)).toEqual([]);
    });
});

describe('items', () => {
    const entities = [
        { id: 'e1', name: 'Air purifier', destination: 'w1', weight: '6.5', weight_unit: 'kg', length: 30, width: 30, height: 60, dimensions_unit: 'cm', tracking_number: { tracking_number: 'PKG-1' } },
        { id: 'e2', name: 'Filter', destination: 'u-w1', meta: { quantity: 2 } },
        { id: 'e3', name: 'Gift', destination: 'w3', description: 'Fragile' },
        { id: 'e4', name: 'Loose' },
    ];
    it('groups by stop in stop order, unknown stops last', () => {
        const groups = itemGroups([entities[2], ...entities.slice(0, 2), entities[3]], multi);
        expect(groups.map((group) => [group.stop?.place.id ?? null, group.items.map((item) => item.id)])).toEqual([
            ['w1', ['e1', 'e2']],
            ['w3', ['e3']],
            [null, ['e4']],
        ]);
        expect(itemGroups(entities, [pickup, s3])).toHaveLength(1);
    });
    it('counts pieces and lists the facts', () => {
        expect(itemCount(entities)).toBe(5);
        expect(itemFacts(entities[0])).toBe('PKG-1 · 6.5 kg · 30×30×60 cm');
        expect(itemFacts(entities[2])).toBe('Fragile');
    });
});

describe('files', () => {
    it('reads kind, name and size', () => {
        expect(fileKind({ content_type: 'application/pdf' })).toBe('pdf');
        expect(fileKind({ original_filename: 'photo.JPG' })).toBe('image');
        expect(fileKind({ original_filename: 'a.xlsx' })).toBe('file');
        expect(fileName({ url: 'https://x/files/inv.pdf?sig=1' })).toBe('inv.pdf');
        expect(fileSize(250880)).toBe('245 KB');
        expect(fileSize(1468006)).toBe('1.4 MB');
        expect(fileSize(null)).toBe('');
    });
});
