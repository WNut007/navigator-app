import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));
jest.mock('react-native-mmkv', () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [], addOnValueChangedListener: () => ({ remove: () => {} }) }) }));
jest.mock('react-native-config', () => ({ __esModule: true, default: {} }));

const mockNav = { navigate: jest.fn(), replace: jest.fn(), popToTop: jest.fn(), canGoBack: () => true };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-device-info', () => ({ getVersion: () => '1.0', getBuildNumber: () => '7' }));
jest.mock('tamagui', () => {
    const React = require('react');
    const { Text } = require('react-native');
    return { Text: ({ children }) => React.createElement(Text, null, children), Spinner: () => null };
});
jest.mock('../src/utils', () => ({ showActionSheet: jest.fn() }));
jest.mock('../src/utils/toast', () => ({ toast: Object.assign(jest.fn(), { error: jest.fn() }) }));
jest.mock('../src/contexts/LanguageContext', () => ({ useLanguage: () => ({ language: { native: 'ไทย' }, languages: [], setLocale: jest.fn() }) }));
const mockLogout = jest.fn();
jest.mock('../src/contexts/AuthContext', () => ({
    useAuth: () => ({
        driver: { getAttribute: (key) => ({ name: 'Somchai Driver', phone: '+66809619658', vehicle: { plate_number: 'QA-APP-001' } })[key] },
        logout: mockLogout,
        isSigningOut: false,
    }),
}));
const mockActive = [];
jest.mock('../src/contexts/OrderManagerContext', () => ({ useOrderManager: () => ({ allActiveOrders: mockActive }) }));

const texts = (renderer) =>
    renderer.root
        .findAll((node) => typeof node.props.children === 'string' || Array.isArray(node.props.children))
        .map((node) => [].concat(node.props.children).filter((c) => typeof c === 'string' || typeof c === 'number').join(''))
        .join('|');

describe('Account', () => {
    it('shows the driver and opens job history', async () => {
        const Screen = require('../src/screens/DriverProfileScreen').default;
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<Screen />);
        });
        const all = texts(renderer);
        expect(all).toContain('Somchai Driver');
        expect(all).toContain('080 961 9658 · Vehicle QA-APP-001');
        await ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: 'account-history' }).props.onPress());
        expect(mockNav.navigate).toHaveBeenCalledWith('DriverTaskTab', { screen: 'DriverOrderManagement', params: { segment: 'history' } });
    });
});

describe('JobDone', () => {
    const done = { id: 'o1', status: 'completed', tracking_number: { tracking_number: 'DSV1TH' }, customer: { name: 'คุณสมหญิง' }, payload: { dropoff: { name: 'SAMYAN MITRTOWN' } } };
    const render = async () => {
        const Screen = require('../src/screens/JobDoneScreen').default;
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<Screen route={{ params: { order: done, proofMethod: 'signature' } }} />);
        });
        return renderer;
    };

    it('summarises the delivery and offers the next job', async () => {
        mockActive.splice(0, mockActive.length, { id: 'o1', status: 'completed' }, { id: 'o2', status: 'dispatched' });
        const renderer = await render();
        const all = texts(renderer);
        expect(all).toContain('คุณสมหญิง');
        expect(all).toContain('Signature');
        expect(all).toContain('SAMYAN MITRTOWN');
        expect(all).toContain('Next job (1)');
        await ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: 'done-next-job' }).props.onPress());
        expect(mockNav.replace).toHaveBeenCalledWith('Order', { order: { id: 'o2', status: 'dispatched' } });
    });

    it('only offers going back when there is no other job', async () => {
        mockActive.splice(0, mockActive.length);
        const renderer = await render();
        expect(renderer.root.findAllByProps({ testID: 'done-next-job' }).length).toBe(0);
        await ReactTestRenderer.act(async () => renderer.root.findByProps({ testID: 'done-back' }).props.onPress());
        expect(mockNav.popToTop).toHaveBeenCalled();
    });
});
