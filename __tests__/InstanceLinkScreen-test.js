import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockSetInstanceLinkConfig = jest.fn();
const mockClear = jest.fn();
const mockCheckServer = jest.fn();

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, top: 0 }) }));
jest.mock('@fortawesome/react-native-fontawesome', () => ({ FontAwesomeIcon: () => null }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));
jest.mock('../src/hooks/use-app-theme', () => () => ({ isDarkMode: false }));
jest.mock('../src/utils', () => ({
    toBoolean: (v) => v === true || v === 'true',
    config: (key, fallback) => (key === 'FLEETBASE_HOST' ? '' : fallback),
}));
jest.mock('../src/contexts/ConfigContext', () => ({
    useConfig: () => ({ instanceLinkConfig: {}, setInstanceLinkConfig: mockSetInstanceLinkConfig, clearInstanceLinkConfig: mockClear }),
}));
jest.mock('../src/utils/server-check', () => ({
    ...jest.requireActual('../src/utils/server-check'),
    checkServer: (...args) => mockCheckServer(...args),
}));
jest.mock('tamagui', () => {
    const React = require('react');
    const { View, Text, TextInput, Pressable } = require('react-native');
    const Box = ({ children }) => React.createElement(View, null, children);
    const Button = ({ children, onPress, disabled }) => React.createElement(Pressable, { onPress, disabled, testID: 'button' }, children);
    Button.Icon = Box;
    Button.Text = ({ children }) => React.createElement(Text, null, children);
    const Switch = ({ children }) => React.createElement(View, null, children);
    Switch.Thumb = () => null;
    return {
        YStack: Box,
        XStack: Box,
        Text: ({ children }) => React.createElement(Text, null, children),
        Input: ({ value, onChangeText, placeholder }) => React.createElement(TextInput, { value, onChangeText, placeholder }),
        Button,
        Switch,
        Spinner: () => null,
    };
});

const InstanceLinkScreen = require('../src/screens/InstanceLinkScreen').default;

const texts = (root) =>
    root
        .findAll((node) => typeof node.props?.children === 'string')
        .map((node) => node.props.children)
        .join(' | ');

const pressButton = (root, label) => {
    const button = root.findAll((node) => node.props?.testID === 'button').find((node) => texts(node).includes(label));
    return ReactTestRenderer.act(async () => {
        await button.props.onPress();
    });
};

const typeHost = (root, value) =>
    ReactTestRenderer.act(() => {
        root.findByProps({ placeholder: 'http://192.168.1.163:8000' }).props.onChangeText(value);
    });

describe('InstanceLinkScreen (server settings)', () => {
    let root;

    beforeEach(async () => {
        jest.clearAllMocks();
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<InstanceLinkScreen />);
        });
        root = renderer.root;
    });

    it('saves a valid address (trimmed, no trailing slash) and goes back to Boot', async () => {
        await typeHost(root, ' http://192.168.1.163:8000/ ');
        await pressButton(root, 'Save');

        expect(mockSetInstanceLinkConfig).toHaveBeenCalledWith('FLEETBASE_HOST', 'http://192.168.1.163:8000');
        expect(mockNavigate).toHaveBeenCalledWith('Boot');
    });

    it('refuses an address without http:// and says why', async () => {
        await typeHost(root, '192.168.1.163:8000');
        await pressButton(root, 'Save');

        expect(mockSetInstanceLinkConfig).not.toHaveBeenCalled();
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(texts(root)).toContain('Enter an address like http://192.168.1.163:8000');
    });

    it('shows the connection test result on the screen', async () => {
        mockCheckServer.mockResolvedValueOnce({ ok: true, ms: 300 });
        await typeHost(root, 'http://192.168.1.163:8000');
        await pressButton(root, 'Test connection');
        expect(mockCheckServer).toHaveBeenCalledWith('http://192.168.1.163:8000');
        expect(texts(root)).toContain('Connected (0.3 s)');

        mockCheckServer.mockResolvedValueOnce({ ok: false, reason: 'network' });
        await pressButton(root, 'Test connection');
        expect(texts(root)).toContain('Cannot connect.');
    });

    it('has no API key field', () => {
        expect(texts(root).toLowerCase()).not.toContain('key');
    });
});
