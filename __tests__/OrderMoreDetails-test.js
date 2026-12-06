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
});
