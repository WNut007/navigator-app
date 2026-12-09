import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('react-native-i18n', () => ({ __esModule: true, default: { locale: 'en' } }));
jest.mock('../src/utils/tr', () => ({ isThai: () => true, tr: (s, vars) => (vars ? Object.entries(vars).reduce((t, [k, v]) => t.split(`{${k}}`).join(String(v)), s) : s) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('phosphor-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('tamagui', () => {
    const { Text } = require('react-native');
    return { Text: ({ children, testID }) => <Text testID={testID}>{children}</Text>, Spinner: () => <Text>spinner</Text> };
});
jest.mock('react-native-maps', () => {
    const { View } = require('react-native');
    return { __esModule: true, default: ({ children }) => <View>{children}</View>, Marker: () => null, Polyline: () => null };
});
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn() }));
jest.mock('../src/utils/camera-permission', () => ({ ensureCameraPermission: jest.fn(async () => true) }));
jest.mock('../src/hooks/use-bottom-gap', () => () => 10);
jest.mock('../src/contexts/OrderManagerContext', () => ({ useOrderManager: () => ({ allActiveOrders: [] }) }));
jest.mock('../src/contexts/LocationContext', () => ({ useLocation: () => ({ location: null, trackLocation: jest.fn() }) }));
jest.mock('../src/contexts/AuthContext', () => ({ useAuth: () => ({ driver: { id: 'driver_1' } }) }));
jest.mock('../src/native/speech', () => ({ speechSupported: false }));
jest.mock('@react-navigation/native', () => ({
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
    useFocusEffect: (fn) => require('react').useEffect(fn, []),
}));
const room = { id: 'chat_1', kind: 'recipient', title: 'Somchai', unread: 0 };
const mockAdapter = {
    get: jest.fn(async (path) => (path === 'chats' ? [room] : [])),
    post: jest.fn(),
    delete: jest.fn(),
};
jest.mock('../src/hooks/use-fleetbase', () => () => ({ adapter: mockAdapter }));

const { Text, View } = require('react-native');
const { DriverChatProvider } = require('../src/contexts/DriverChatContext');
const DriverChatRoomScreen = require('../src/screens/DriverChatRoomScreen').default;
const DriverChatListScreen = require('../src/screens/DriverChatListScreen').default;

const texts = (renderer) =>
    renderer.root.findAllByType(Text).map((node) =>
        []
            .concat(node.props.children)
            .filter((c) => typeof c === 'string')
            .join('')
    );
const byTestId = (renderer, id) => renderer.root.findAll((node) => node.props.testID === id && typeof node.type !== 'string')[0];
const flush = () => new Promise((resolve) => setImmediate(resolve));
jest.setTimeout(20000);

describe('a chat message that fails never disappears', () => {
    it('stays as "not sent · tap to send again" after leaving the room, and the list flags the room', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const tooMany = Object.assign(new Error('Too Many Attempts.'), { status: 429 });
        mockAdapter.post.mockImplementation(async (path, body) => {
            if (path.endsWith('/messages')) throw tooMany;
            return null;
        });
        let renderer;
        const App = ({ inRoom }) => <DriverChatProvider>{inRoom ? <DriverChatRoomScreen route={{ params: { roomId: 'chat_1', room } }} /> : <DriverChatListScreen />}</DriverChatProvider>;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<App inRoom />);
            await flush();
        });
        // send once the room is open (as "share location → send this location" does)
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-quick').props.onPress();
            await flush();
        });
        expect(texts(renderer).join('|')).toContain('Not sent. Tap to try again.\nToo Many Attempts.');

        // leave the room: the list shows the room as not sent
        await ReactTestRenderer.act(async () => {
            renderer.update(<App inRoom={false} />);
            await flush();
        });
        expect(byTestId(renderer, 'chat-room-failed-chat_1')).toBeDefined();

        // come back: the failed bubble is still there; tapping sends it again
        await ReactTestRenderer.act(async () => {
            renderer.update(<App inRoom />);
            await flush();
        });
        expect(texts(renderer)).toContain('Arrived');
        expect(texts(renderer).join('|')).toContain('Not sent. Tap to try again.');
        mockAdapter.post.mockImplementation(async (path, body) => ({ id: 'chat_message_9', from_me: true, created_at: new Date().toISOString(), ...body }));
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-retry-send').props.onPress();
            await flush();
        });
        expect(texts(renderer).join('|')).not.toContain('Not sent');
        expect(mockAdapter.post).toHaveBeenLastCalledWith('chats/chat_1/messages', { type: 'text', text: 'Arrived' }, {});
        ReactTestRenderer.act(() => renderer.unmount());
    });
});
