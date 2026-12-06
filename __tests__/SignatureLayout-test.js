import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));
jest.mock('react-native-mmkv', () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [], addOnValueChangedListener: () => ({ remove: () => {} }) }) }));
jest.mock('react-native-config', () => ({ __esModule: true, default: {} }));
jest.mock('react-native-fs', () => ({ readFile: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('tamagui', () => {
    const React = require('react');
    const { Text, View } = require('react-native');
    const Pass = ({ children }) => React.createElement(View, null, children);
    return { Text: ({ children }) => React.createElement(Text, null, children), YStack: Pass, Button: Object.assign(Pass, { Text: Pass }), Input: () => null, useTheme: () => ({}) };
});
jest.mock('../src/utils', () => ({ isNone: () => false, resizePhoto: jest.fn() }));
jest.mock('../src/utils/toast', () => ({ toast: { error: jest.fn() } }));
jest.mock('../src/contexts/TempStoreContext', () => ({ useTempStore: () => ({ setValue: jest.fn() }) }));
jest.mock('../src/hooks/use-fleetbase', () => () => ({ adapter: {} }));
jest.mock('../src/hooks/use-app-theme', () => () => ({ isDarkMode: false }));
jest.mock('@fleetbase/sdk', () => {
    class Model {
        constructor(a) {
            this.attributes = a ?? {};
            this.id = this.attributes.id;
        }
        getAttribute(path) {
            return path.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), this.attributes);
        }
    }
    return { Order: Model, Place: Model };
});
for (const name of ['QrCodeScanner', 'CameraCapture', 'BackButton', 'CustomHeader', 'LoadingOverlay', 'StatusTag', 'Content']) {
    jest.mock(`../src/components/${name}`, () => () => null);
}
jest.mock('react-native-signature-canvas', () => {
    const React = require('react');
    return React.forwardRef(() => null);
});

const mockDims = { width: 390, height: 844 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDims }));

const render = async () => {
    const Screen = require('../src/screens/ProofOfDeliveryScreen').default;
    let renderer;
    const params = { activity: { code: 'delivered', pod_method: 'signature' }, order: { id: 'o1', tracking_number: { tracking_number: 'DSV1TH' } }, waypoint: { id: 'p1', name: 'SAMYAN MITRTOWN' } };
    await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<Screen route={{ params }} />);
    });
    return renderer;
};

describe('signature layout', () => {
    it('uses the portrait layout on a tall screen', async () => {
        Object.assign(mockDims, { width: 390, height: 844 });
        const renderer = await render();
        expect(renderer.root.findAllByProps({ testID: 'signature-portrait' }).length).toBeGreaterThan(0);
        expect(renderer.root.findAllByProps({ testID: 'signature-landscape' }).length).toBe(0);
    });

    it('switches to the wide pad when the phone is sideways', async () => {
        Object.assign(mockDims, { width: 844, height: 390 });
        const renderer = await render();
        expect(renderer.root.findAllByProps({ testID: 'signature-landscape' }).length).toBeGreaterThan(0);
        expect(renderer.root.findAllByProps({ testID: 'signature-confirm' }).length).toBeGreaterThan(0);
    });
});
