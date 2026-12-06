import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));
jest.mock('../src/utils/format', () => ({ formatCurrency: (amount, currency) => `${currency} ${amount}` }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-file-viewer', () => ({ open: jest.fn() }));
jest.mock('react-native-fs', () => ({ DocumentDirectoryPath: '/docs', downloadFile: jest.fn() }));
jest.mock('tamagui', () => {
    const { Text } = require('react-native');
    return { Text: ({ children }) => <Text>{children}</Text>, Spinner: () => <Text>spinner</Text> };
});
const mockGet = jest.fn();
jest.mock('../src/hooks/use-fleetbase', () => () => ({ adapter: { get: (...a) => mockGet(...a) } }));

const OrderMoreDetails = require('../src/components/OrderMoreDetails').default;

const stops = [
    { role: 'pickup', place: { id: 'p1', name: 'CENTRALWORLD' }, number: null },
    { role: 'stop', place: { id: 'w1', name: 'SIAM PARAGON', customer: { name: 'คุณสมชาย' } }, number: 1 },
    { role: 'dropoff', place: { id: 'w2', name: 'EMQUARTIER' }, number: 2 },
];
const attrs = {
    'payload.entities': [{ id: 'e1', name: 'Air purifier', destination: 'w1', declared_value: 4990, currency: 'THB', tracking_number: { tracking_number: 'PKG-1' } }],
    files: [{ id: 'f1', original_filename: 'invoice.pdf', content_type: 'application/pdf', file_size: 250880, url: 'https://x/invoice.pdf' }],
};
const order = { id: 'order_1', getAttribute: (key, fallback) => attrs[key] ?? fallback };
const texts = (renderer) => renderer.root.findAllByType(require('react-native').Text).map((node) => [].concat(node.props.children).join(''));

const flush = () => Promise.resolve();
jest.setTimeout(20000);

describe('OrderMoreDetails', () => {
    it('shows proofs, items by stop and files', async () => {
        mockGet.mockResolvedValue([{ id: 'pr1', remarks: 'Verified by Signature', raw: 'data:image/png;base64,AA', stop: 'w1', subject_uuid: 'wp-internal-1', created_at: '2026-12-06T03:05:00Z' }]);
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<OrderMoreDetails order={order} stops={stops} />);
            await flush();
        });
        const all = texts(renderer);
        expect(mockGet).toHaveBeenCalledWith('orders/order_1/proofs');
        expect(all).toContain('Signature');
        expect(all).toContain('Stop 1 · SIAM PARAGON');
        expect(all).toContain('Stop 1 · SIAM PARAGON · คุณสมชาย');
        expect(all).toContain('Air purifier');
        expect(all).toContain('Value THB 4990');
        expect(all).toContain('invoice.pdf');
        expect(all).toContain('245 KB');
        ReactTestRenderer.act(() => renderer.unmount());
    });

    it('shows an inline retry when proofs fail to load', async () => {
        mockGet.mockReset();
        mockGet.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<OrderMoreDetails order={order} stops={stops} />);
            await flush();
        });
        expect(texts(renderer)).toContain('Could not load proof of delivery');
        await ReactTestRenderer.act(async () => {
            renderer.root.findByProps({ testID: 'proofs-retry' }).props.onPress();
            await flush();
        });
        expect(texts(renderer)).toContain('No proof of delivery yet');
        ReactTestRenderer.act(() => renderer.unmount());
    });

    it('opens on the stop being worked on, with a tab for every stop (4E)', async () => {
        mockGet.mockReset();
        mockGet.mockResolvedValue([
            { id: 'pr1', remarks: 'Verified by Signature', raw: 'data:image/png;base64,AA', stop: 'w1' },
            { id: 'pr2', remarks: 'Verified by Signature', raw: 'data:image/png;base64,BB', stop: 'w2' },
        ]);
        const multi = [
            { role: 'pickup', place: { id: 'p1', name: 'CENTRALWORLD' }, number: null, done: true },
            { role: 'stop', place: { id: 'w1', name: 'SIAM PARAGON' }, number: 1, done: true },
            { role: 'stop', place: { id: 'w2', name: 'EMQUARTIER' }, number: 2, current: true },
            { role: 'dropoff', place: { id: 'w3', name: 'ICONSIAM' }, number: 3 },
        ];
        const items = {
            'payload.entities': [
                { id: 'e1', name: 'Box A4', destination: 'w1', meta: { quantity: 2 } },
                { id: 'e2', name: 'Gift set', destination: 'w2' },
                { id: 'e3', name: 'Drinks', destination: 'w3', meta: { quantity: 3 } },
            ],
            files: attrs.files,
        };
        const multiOrder = { id: 'order_2', getAttribute: (key, fallback) => items[key] ?? fallback };
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<OrderMoreDetails order={multiOrder} stops={multi} />);
            await flush();
        });
        let all = texts(renderer);
        expect(all).toContain('Stop 2 (this stop)');
        expect(all).toContain('All (3 stops)');
        expect(all).toContain('Gift set');
        expect(all).not.toContain('Box A4');
        expect(all).toContain('of 6');
        expect(all.filter((line) => line === 'Signature')).toHaveLength(1);
        expect(all).toContain('invoice.pdf');

        await ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: 'details-all' }).props.onPress());
        all = texts(renderer);
        expect(all).toContain('Box A4');
        expect(all).toContain('Drinks');
        expect(all.filter((line) => line === 'Signature')).toHaveLength(2);

        // at the pickup every item is collected: no tabs, everything shown
        await ReactTestRenderer.act(async () => {
            renderer.update(<OrderMoreDetails order={multiOrder} stops={[{ ...multi[0], current: true, done: false }, ...multi.slice(1).map((stop) => ({ ...stop, current: false }))]} />);
            await flush();
        });
        expect(renderer.root.findAllByProps({ testID: 'details-stop' })).toHaveLength(0);
        expect(texts(renderer)).toContain('Box A4');
        ReactTestRenderer.act(() => renderer.unmount());
    });
});
