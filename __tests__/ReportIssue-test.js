import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));
jest.mock('react-native-mmkv', () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [], addOnValueChangedListener: () => ({ remove: () => {} }) }) }));
jest.mock('react-native-config', () => ({ __esModule: true, default: {} }));
const mockNav = { goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn() }));
jest.mock('tamagui', () => {
    const React = require('react');
    const { Text } = require('react-native');
    return { Text: ({ children }) => React.createElement(Text, null, children), Spinner: () => null };
});
jest.mock('../src/utils/toast', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('../src/contexts/OrderManagerContext', () => ({
    useOrderManager: () => ({ allActiveOrders: [{ id: 'o1', status: 'started', tracking_number: { tracking_number: 'DSV8344865231TH' } }] }),
}));
const mockPost = jest.fn();
jest.mock('../src/hooks/use-fleetbase', () => () => ({ adapter: { post: (...a) => mockPost(...a) } }));

const { buildIssue } = require('../src/screens/ReportIssueScreen');

const texts = (renderer) =>
    renderer.root
        .findAll((node) => typeof node.props.children === 'string' || Array.isArray(node.props.children))
        .map((node) => [].concat(node.props.children).filter((c) => typeof c === 'string').join(''))
        .join('|');

const render = async () => {
    const Screen = require('../src/screens/ReportIssueScreen').default;
    let renderer;
    await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<Screen route={{ params: {} }} />);
    });
    return renderer;
};
const press = (renderer, id) => ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: id }).props.onPress());
const type = (renderer, id, text) => ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: id }).props.onChangeText(text));

describe('report an issue', () => {
    beforeEach(() => {
        mockPost.mockReset();
        mockNav.goBack.mockReset();
    });

    it('builds the request body', () => {
        expect(buildIssue({ type: 'accident', orderId: 'o1', report: '  ชนท้าย  ', photos: ['data:image/jpeg;base64,AA'] })).toEqual({
            category: 'driver',
            type: 'accident',
            priority: 'critical',
            report: 'ชนท้าย',
            order_id: 'o1',
            photos: ['data:image/jpeg;base64,AA'],
        });
        expect(buildIssue({ type: 'traffic', report: 'รถติด' })).toEqual({ category: 'driver', type: 'traffic', priority: 'low', report: 'รถติด' });
    });

    it('asks for the type and details inline, then sends with the job in progress', async () => {
        mockPost.mockResolvedValue({ id: 'issue_1' });
        const renderer = await render();
        expect(texts(renderer)).toContain('DSV8344865231TH');
        await press(renderer, 'issue-send');
        expect(texts(renderer)).toContain('Choose what happened.');
        await press(renderer, 'issue-type-vehicle_breakdown');
        await press(renderer, 'issue-send');
        expect(texts(renderer)).toContain('Tell the office what happened.');
        await type(renderer, 'issue-report', 'ยางรั่ว');
        await press(renderer, 'issue-send');
        expect(mockPost).toHaveBeenCalledWith('issues', { category: 'driver', type: 'vehicle_breakdown', priority: 'high', report: 'ยางรั่ว', order_id: 'o1' }, { timeoutMs: 120000 });
        expect(mockNav.goBack).toHaveBeenCalled();
    });

    it('says so when the server cannot take reports yet', async () => {
        const err = new Error('Reporting an issue is not available in this app yet.');
        err.name = 'FeatureNotAvailableError';
        mockPost.mockRejectedValue(err);
        const renderer = await render();
        await press(renderer, 'issue-type-other');
        await type(renderer, 'issue-report', 'ทดสอบ');
        await press(renderer, 'issue-send');
        expect(texts(renderer)).toContain('Reporting is not available on the server yet. Please call the office.');
        expect(texts(renderer)).toContain('Try again');
        expect(mockNav.goBack).not.toHaveBeenCalled();
    });
});
