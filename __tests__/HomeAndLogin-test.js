import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { toThaiE164, formatThaiLocal } from '../src/utils/phone-th';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));

const { buildWeek, orderSummary } = require('../src/utils/home-week');

describe('toThaiE164', () => {
    it('accepts the ways drivers type a Thai number', () => {
        for (const value of ['080 961 9658', '0809619658', '+66 80 961 9658', '66809619658', '+66809619658', '80-961-9658']) {
            expect(toThaiE164(value)).toBe('+66809619658');
        }
        expect(toThaiE164('02 123 4567')).toBe('+6621234567');
    });

    it('refuses what cannot be a Thai number', () => {
        for (const value of ['', '123', '+1 415 555 0100', '080 961 96589 1']) {
            expect(toThaiE164(value)).toBeNull();
        }
    });

    it('formats the stored number back for the field', () => {
        expect(formatThaiLocal('+66809619658')).toBe('080 961 9658');
        expect(formatThaiLocal(null)).toBe('');
    });
});

describe('home week and job summary', () => {
    it('builds Monday to Sunday with job counts per local day', () => {
        const sunday = new Date(2026, 11, 6, 10, 0);
        const at = (d, h) => new Date(2026, 11, d, h, 0).toISOString();
        const week = buildWeek(sunday, [{ scheduled_at: at(6, 9) }, { scheduled_at: at(6, 14) }, { scheduled_at: at(5, 6) }, { scheduled_at: at(7, 6) }]);
        expect(week.map((day) => day.day)).toEqual(['30', '1', '2', '3', '4', '5', '6']);
        expect(week[6].count).toBe(2);
        expect(week[5].count).toBe(1);
    });

    it('points at the pickup before pickup and the drop-off after', () => {
        const order = { id: 'order_1', status: 'started', tracking_number: { tracking_number: 'DSV1TH' }, payload: { pickup: { name: 'CENTRAL WORLD' }, dropoff: { name: 'EMQUARTIER' } } };
        expect(orderSummary(order)).toMatchObject({ trackingNumber: 'DSV1TH', goingTo: 'pickup', place: 'CENTRAL WORLD' });
        expect(orderSummary({ ...order, status: 'enroute' })).toMatchObject({ goingTo: 'dropoff', place: 'EMQUARTIER' });
        expect(orderSummary({ id: 'order_2', status: 'dispatched', payload: { waypoints: [{ street1: '1 ถ.พระราม 4' }] } })).toMatchObject({ place: '1 ถ.พระราม 4' });
    });
});

describe('LoginScreen', () => {
    const mockLogin = jest.fn();
    jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
    jest.doMock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
    jest.doMock('react-native-device-info', () => ({ getVersion: () => '1.0', getBuildNumber: () => '1' }));
    jest.doMock('@backpackapp-io/react-native-toast', () => ({ toast: Object.assign(jest.fn(), { error: jest.fn() }) }));
    jest.doMock('../src/contexts/AuthContext', () => ({ useAuth: () => ({ loginWithPassword: mockLogin, isVerifyingCode: false, phone: null }) }));
    jest.doMock('phosphor-react-native', () => ({ Eye: () => null, EyeSlash: () => null, HardDrives: () => null }));
    jest.doMock('react-native-svg', () => {
        const Stub = ({ children }) => children ?? null;
        return { __esModule: true, default: Stub, G: Stub, Path: Stub, Circle: Stub };
    });
    jest.doMock('tamagui', () => {
        const React = require('react');
        const { Text } = require('react-native');
        return { Text: ({ children }) => React.createElement(Text, null, children), Spinner: () => null };
    });

    const render = async () => {
        const LoginScreen = require('../src/screens/LoginScreen').default;
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<LoginScreen />);
        });
        return renderer.root;
    };
    const type = (root, label, value) => ReactTestRenderer.act(() => root.findByProps({ accessibilityLabel: label }).props.onChangeText(value));
    const press = (root) => ReactTestRenderer.act(async () => root.findByProps({ testID: 'login-button' }).props.onPress());

    beforeEach(() => mockLogin.mockReset());

    it('shrinks the hero to one bar while the keyboard is up', async () => {
        const { Keyboard } = require('react-native');
        const listeners = {};
        const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation((event, fn) => {
            listeners[event] = fn;
            return { remove: () => {} };
        });
        const root = await render();
        expect(root.findAllByProps({ testID: 'login-hero-compact' })).toHaveLength(0);
        await ReactTestRenderer.act(async () => listeners.keyboardDidShow());
        root.findByProps({ testID: 'login-hero-compact' });
        await ReactTestRenderer.act(async () => listeners.keyboardDidHide());
        expect(root.findAllByProps({ testID: 'login-hero-compact' })).toHaveLength(0);
        spy.mockRestore();
    });

    it('signs in with the number in +66 form', async () => {
        const root = await render();
        await type(root, 'Phone number', '080 961 9658');
        await type(root, 'Password', 'secret');
        await press(root);
        expect(mockLogin).toHaveBeenCalledWith('+66809619658', 'secret');
    });

    it('shows the reason on the screen instead of sending a bad number', async () => {
        const root = await render();
        await type(root, 'Phone number', '12');
        await type(root, 'Password', 'secret');
        await press(root);
        expect(mockLogin).not.toHaveBeenCalled();
        expect(root.findByProps({ testID: 'login-error' }).props.children).toContain('080 123 4567');
    });

    it('shows the server error when sign-in fails', async () => {
        mockLogin.mockRejectedValueOnce(new Error('รหัสผ่านไม่ถูกต้อง'));
        const root = await render();
        await type(root, 'Phone number', '0809619658');
        await type(root, 'Password', 'wrong');
        await press(root);
        expect(root.findByProps({ testID: 'login-error' }).props.children).toBe('รหัสผ่านไม่ถูกต้อง');
    });
});

describe('home helpers with SDK orders', () => {
    it('reads SDK Order models the same as plain JSON', () => {
        const json = { id: 'order_9', status: 'started', scheduled_at: new Date(2026, 11, 6, 9).toISOString(), payload: { pickup: { name: 'A' }, dropoff: { name: 'B' } } };
        const model = { id: 'order_9', status: 'started', serialize: () => json };
        expect(buildWeek(new Date(2026, 11, 6), [model])[6].count).toBe(1);
        expect(orderSummary(model)).toMatchObject({ place: 'A', goingTo: 'pickup' });
    });
});
