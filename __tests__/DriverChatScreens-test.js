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
    const Map = ({ children }) => <View>{children}</View>;
    return { __esModule: true, default: Map, Marker: () => null, Polyline: () => null };
});
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));
jest.mock('../src/utils/camera-permission', () => ({ ensureCameraPermission: jest.fn(async () => true) }));
jest.mock('../src/hooks/use-bottom-gap', () => () => 10);
jest.mock('../src/hooks/use-fleetbase', () => () => ({ adapter: { get: jest.fn() } }));
jest.mock('../src/contexts/OrderManagerContext', () => ({ useOrderManager: () => ({ allActiveOrders: [] }) }));
jest.mock('../src/contexts/LocationContext', () => ({ useLocation: () => ({ location: null, trackLocation: jest.fn() }) }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
    useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
    useFocusEffect: (fn) => require('react').useEffect(fn, []),
}));
let mockChat;
jest.mock('../src/contexts/DriverChatContext', () => ({
    // the outbox (sending/failed messages) is real state, like the provider's
    useDriverChat: () => {
        const React = require('react');
        const [outbox, setOutbox] = React.useState({});
        const putLocal = React.useCallback(
            (roomId, message) => setOutbox((current) => ({ ...current, [roomId]: [...(current[roomId] ?? []).filter((m) => m.local_id !== message.local_id), message] })),
            []
        );
        const dropLocal = React.useCallback((roomId, localId) => setOutbox((current) => ({ ...current, [roomId]: (current[roomId] ?? []).filter((m) => m.local_id !== localId) })), []);
        return { outbox, putLocal, dropLocal, ...mockChat };
    },
}));
const mockSpeech = { start: jest.fn(), stop: jest.fn(), cancel: jest.fn(), listener: null };
jest.mock('../src/native/speech', () => ({
    ...jest.requireActual('../src/native/speech'),
    speechSupported: true,
    ensureMicPermission: jest.fn(async () => true),
    isSpeechAvailable: jest.fn(async () => true),
    startSpeech: (...a) => mockSpeech.start(...a),
    stopSpeech: () => mockSpeech.stop(),
    cancelSpeech: () => mockSpeech.cancel(),
    onSpeech: (handler) => {
        mockSpeech.listener = handler;
        return () => (mockSpeech.listener = null);
    },
}));

const { Text, TextInput } = require('react-native');
const DriverChatListScreen = require('../src/screens/DriverChatListScreen').default;
const DriverChatRoomScreen = require('../src/screens/DriverChatRoomScreen').default;
const VoiceTyping = require('../src/components/VoiceTyping').default;
const ChatNoticeBanner = require('../src/components/ChatNoticeBanner').default;

const texts = (renderer) =>
    renderer.root.findAllByType(Text).map((node) =>
        []
            .concat(node.props.children)
            .filter((c) => typeof c === 'string' || typeof c === 'number')
            .join('')
    );
const byTestId = (renderer, id) => renderer.root.findAll((node) => node.props.testID === id && typeof node.type !== 'string')[0];
const flush = () => new Promise((resolve) => setImmediate(resolve));
jest.setTimeout(20000);

const baseChat = (overrides = {}) => ({
    rooms: [],
    status: 'ok',
    error: null,
    unread: 0,
    loadRooms: jest.fn(async () => null),
    updateRoom: jest.fn(),
    getMessages: jest.fn(async () => []),
    sendMessage: jest.fn(async (id, body) => ({ id: 'm-new', from_me: true, created_at: new Date().toISOString(), ...body })),
    startLive: jest.fn(),
    stopLive: jest.fn(),
    markRead: jest.fn(async () => null),
    ...overrides,
});

describe('chat list (9C)', () => {
    it('shows rooms by section and opens a room', async () => {
        mockChat = baseChat({
            rooms: [
                { id: 'o', kind: 'office', title: 'ShipCode Office', unread: 1, last_message: { type: 'text', text: 'Call me', created_at: new Date().toISOString() } },
                {
                    id: 'r1',
                    kind: 'recipient',
                    title: 'Somchai',
                    order_id: 'o1',
                    tracking: 'SC-1',
                    stop_number: 1,
                    place_name: 'SIAM',
                    unread: 0,
                    last_message: { type: 'text', text: 'Thanks', from_me: true },
                },
            ],
        });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatListScreen />);
            await flush();
        });
        const all = texts(renderer);
        expect(all).toEqual(expect.arrayContaining(['Office', 'ShipCode Office', 'Jobs in progress', 'SC-1', 'Somchai', 'Recipient · Stop 1 · SIAM', 'You: Thanks']));
        expect(mockChat.loadRooms).toHaveBeenCalledWith({ quiet: true });
        await ReactTestRenderer.act(async () => byTestId(renderer, 'chat-room-r1').props.onPress());
        expect(mockNavigate).toHaveBeenCalledWith('ChatRoom', expect.objectContaining({ roomId: 'r1' }));
        ReactTestRenderer.act(() => renderer.unmount());
    });

    it('says when the server has no chat, and retries on error', async () => {
        mockChat = baseChat({ status: 'unavailable' });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatListScreen />);
        });
        expect(texts(renderer)).toContain('Chat is not available yet');
        mockChat = baseChat({ status: 'error', error: 'offline' });
        await ReactTestRenderer.act(async () => renderer.update(<DriverChatListScreen />));
        expect(texts(renderer)).toContain('offline');
        await ReactTestRenderer.act(async () => byTestId(renderer, 'chat-retry').props.onPress());
        expect(mockChat.loadRooms).toHaveBeenCalledWith();
        ReactTestRenderer.act(() => renderer.unmount());
    });
});

describe('chat room (10C)', () => {
    const room = { id: 'r1', kind: 'recipient', title: 'Somchai', order_id: 'o1', stop_number: 1, phone: '0812345678' };

    it('loads messages, marks them read and sends text and quick replies', async () => {
        mockChat = baseChat({
            rooms: [room],
            getMessages: jest.fn(async () => [{ id: 'm1', type: 'text', text: 'Where are you?', from_me: false, created_at: new Date().toISOString() }]),
        });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'r1', room } }} />);
            await flush();
        });
        expect(mockChat.getMessages).toHaveBeenCalledWith('r1', { limit: 50 });
        expect(texts(renderer)).toContain('Where are you?');
        expect(mockChat.markRead).toHaveBeenCalledWith('r1', 'm1');
        expect(mockChat.updateRoom).toHaveBeenCalledWith('r1', { unread: 0 });

        const input = renderer.root.findAll((node) => node.type === TextInput && node.props.testID === 'chat-input')[0];
        await ReactTestRenderer.act(async () => input.props.onChangeText('On my way'));
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-send').props.onPress();
            await flush();
        });
        expect(mockChat.sendMessage).toHaveBeenCalledWith('r1', { type: 'text', text: 'On my way' });
        expect(texts(renderer)).toContain('On my way');

        await ReactTestRenderer.act(async () => {
            renderer.root.findAll((node) => node.props.testID === 'chat-quick' && typeof node.type !== 'string')[0].props.onPress();
            await flush();
        });
        expect(mockChat.sendMessage).toHaveBeenLastCalledWith('r1', { type: 'text', text: 'Arrived' });
        ReactTestRenderer.act(() => renderer.unmount());
    });

    it('keeps a failed message with a retry', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        mockChat = baseChat({
            rooms: [room],
            sendMessage: jest
                .fn()
                .mockRejectedValueOnce(new Error('offline'))
                .mockResolvedValueOnce({ id: 'm9', type: 'text', text: 'Hello', from_me: true, created_at: new Date().toISOString() }),
        });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'r1', room } }} />);
            await flush();
        });
        const input = renderer.root.findAll((node) => node.type === TextInput && node.props.testID === 'chat-input')[0];
        await ReactTestRenderer.act(async () => input.props.onChangeText('Hello'));
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-send').props.onPress();
            await flush();
        });
        expect(texts(renderer)).toContain('Not sent. Tap to try again.\noffline');
        ReactTestRenderer.act(() => renderer.unmount());
    });

    it('shows a closed note instead of the composer', async () => {
        mockChat = baseChat({ rooms: [{ ...room, closed: true }] });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'r1' } }} />);
            await flush();
        });
        expect(texts(renderer)).toContain('This chat is closed. Call if you still need to talk.');
        expect(byTestId(renderer, 'chat-input')).toBeUndefined();
        ReactTestRenderer.act(() => renderer.unmount());
    });
});

describe('voice typing (10V)', () => {
    it('listens in Thai, shows the words and sends only when tapped', async () => {
        const onSend = jest.fn();
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<VoiceTyping onCancel={jest.fn()} onSend={onSend} />);
            await flush();
        });
        expect(mockSpeech.start).toHaveBeenCalledWith('th-TH');
        expect(texts(renderer)).toContain('Listening… speak Thai');
        await ReactTestRenderer.act(async () => mockSpeech.listener({ type: 'partial', text: 'ถึงแล้ว' }));
        expect(texts(renderer).join('|')).toContain('ถึงแล้ว');
        await ReactTestRenderer.act(async () => {
            mockSpeech.listener({ type: 'final', text: 'ถึงแล้วครับ' });
            mockSpeech.listener({ type: 'end' });
        });
        expect(onSend).not.toHaveBeenCalled();
        const box = renderer.root.findAll((node) => node.type === TextInput && node.props.testID === 'voice-text')[0];
        expect(box.props.value).toBe('ถึงแล้วครับ');
        await ReactTestRenderer.act(async () => box.props.onChangeText('ถึงแล้วครับ รอหน้าตึก'));
        await ReactTestRenderer.act(async () => byTestId(renderer, 'voice-send').props.onPress());
        expect(onSend).toHaveBeenCalledWith('ถึงแล้วครับ รอหน้าตึก');
        ReactTestRenderer.act(() => renderer.unmount());
    });

    it('shows recognizer errors inline with a retry', async () => {
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<VoiceTyping onCancel={jest.fn()} onSend={jest.fn()} />);
            await flush();
        });
        mockSpeech.start.mockClear();
        await ReactTestRenderer.act(async () => mockSpeech.listener({ type: 'error', code: 7 }));
        expect(texts(renderer).join('|')).toContain("Didn't catch that. Tap the mic and speak again.");
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'voice-error').props.onPress();
            await flush();
        });
        expect(mockSpeech.start).toHaveBeenCalledTimes(1);
        ReactTestRenderer.act(() => renderer.unmount());
    });
});

describe('chat room against the live server', () => {
    it('shows office sender names, and a 409 closes the room without a retry', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const office = { id: 'o', kind: 'office', title: 'DSV Contract Logistics', subtitle: 'ฝ่ายประสานงาน' };
        const closedError = Object.assign(new Error('ห้องแชทนี้ปิดแล้ว (ส่งของเสร็จเกิน 24 ชั่วโมง)'), { status: 409 });
        mockChat = baseChat({
            rooms: [office],
            getMessages: jest.fn(async () => [{ id: 'm1', type: 'text', text: 'รับทราบ', from_me: false, sender_name: 'Nut', created_at: new Date().toISOString() }]),
            sendMessage: jest.fn().mockRejectedValueOnce(closedError),
        });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'o' } }} />);
            await flush();
        });
        expect(texts(renderer)).toContain('Nut');
        const input = renderer.root.findAll((node) => node.type === TextInput && node.props.testID === 'chat-input')[0];
        await ReactTestRenderer.act(async () => input.props.onChangeText('hi'));
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-send').props.onPress();
            await flush();
        });
        expect(texts(renderer)).toContain('ห้องแชทนี้ปิดแล้ว (ส่งของเสร็จเกิน 24 ชั่วโมง)');
        expect(byTestId(renderer, 'chat-retry-send')).toBeUndefined();
        expect(mockChat.updateRoom).toHaveBeenCalledWith('o', { closed: true });
        ReactTestRenderer.act(() => renderer.unmount());
    });
});

describe('new messages (10N / 9N)', () => {
    const room = { id: 'o', kind: 'office', title: 'DSV Contract Logistics', unread: 2 };
    const at = (m) => new Date(Date.now() - (10 - m) * 60000).toISOString();

    it('opens on a "new messages" line and counts messages that arrive while reading further up', async () => {
        const first = [
            { id: 'm1', type: 'text', text: 'old', from_me: false, created_at: at(1) },
            { id: 'm2', type: 'text', text: 'mine', from_me: true, created_at: at(2) },
            { id: 'm3', type: 'text', text: 'new one', from_me: false, created_at: at(3) },
            { id: 'm4', type: 'text', text: 'new two', from_me: false, created_at: at(4) },
        ];
        const getMessages = jest
            .fn()
            .mockResolvedValueOnce(first)
            .mockResolvedValue([{ id: 'm5', type: 'text', text: 'later', from_me: false, created_at: at(5) }]);
        mockChat = baseChat({ rooms: [room], getMessages, setActiveRoom: jest.fn() });
        jest.useFakeTimers();
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'o' } }} />);
        });
        await ReactTestRenderer.act(async () => {
            await Promise.resolve();
        });
        expect(mockChat.setActiveRoom).toHaveBeenCalledWith('o');
        expect(texts(renderer)).toContain('New messages 2');
        const all = texts(renderer);
        expect(all.indexOf('New messages 2')).toBeLessThan(all.indexOf('new one'));
        expect(all.indexOf('New messages 2')).toBeGreaterThan(all.indexOf('mine'));

        const list = renderer.root.findAll((node) => node.props.onScroll && node.props.testID === undefined && typeof node.type !== 'string')[0];
        await ReactTestRenderer.act(async () => list.props.onScroll({ nativeEvent: { contentOffset: { y: 0 }, contentSize: { height: 2000 }, layoutMeasurement: { height: 600 } } }));
        await ReactTestRenderer.act(async () => {
            jest.advanceTimersByTime(5000);
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(texts(renderer)).toContain('later');
        expect(texts(renderer)).toContain('New messages 1');
        await ReactTestRenderer.act(async () => byTestId(renderer, 'chat-new-pill').props.onPress());
        expect(byTestId(renderer, 'chat-new-pill')).toBeUndefined();
        ReactTestRenderer.act(() => renderer.unmount());
        jest.useRealTimers();
    });

    it('shows a banner that opens the room', async () => {
        const onOpen = jest.fn();
        const notice = { room: { ...room, last_message: { id: 'm9', type: 'text', text: 'รับทราบ', sender_name: 'นุช', from_me: false } }, more: 2, at: 1 };
        mockChat = baseChat({ notice, dismissNotice: jest.fn() });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<ChatNoticeBanner onOpen={onOpen} />);
        });
        const all = texts(renderer);
        expect(all).toEqual(expect.arrayContaining(['DSV Contract Logistics', 'นุช: รับทราบ', '+2 messages · Tap to open']));
        const card = renderer.root.findAll((node) => node.props.accessibilityLabel === 'Open chat' && typeof node.type !== 'string')[0];
        await ReactTestRenderer.act(async () => card.props.onPress());
        expect(mockChat.dismissNotice).toHaveBeenCalled();
        expect(onOpen).toHaveBeenCalledWith(notice.room);
        ReactTestRenderer.act(() => renderer.unmount());
    });
});

describe('+ menu (10P)', () => {
    it('opens the menu, sends from the photo library and opens the location sheet on the chosen option', async () => {
        const picker = require('react-native-image-picker');
        mockChat = baseChat({ rooms: [{ id: 'r1', kind: 'recipient', title: 'Somchai' }] });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'r1' } }} />);
            await flush();
        });
        expect(byTestId(renderer, 'chat-share-location')).toBeUndefined();
        await ReactTestRenderer.act(async () => byTestId(renderer, 'chat-attach').props.onPress());
        expect(byTestId(renderer, 'chat-attach-panel')).toBeDefined();
        expect(byTestId(renderer, 'chat-attach-file').props.disabled).toBe(true);

        picker.launchImageLibrary.mockImplementation((options, done) => done({ assets: [{ base64: 'AAA', type: 'image/jpeg', uri: 'file://a.jpg' }] }));
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-attach-gallery').props.onPress();
            await flush();
        });
        expect(mockChat.sendMessage).toHaveBeenCalledWith('r1', { type: 'photo', photo: 'data:image/jpeg;base64,AAA' });
        expect(byTestId(renderer, 'chat-attach-panel')).toBeUndefined();

        await ReactTestRenderer.act(async () => byTestId(renderer, 'chat-attach').props.onPress());
        await ReactTestRenderer.act(async () => byTestId(renderer, 'chat-attach-location').props.onPress());
        const sheet = renderer.root.findAll((node) => node.props.initialMode && typeof node.type !== 'string')[0];
        expect(sheet.props.visible).toBe(true);
        expect(sheet.props.initialMode).toBe('once');
        ReactTestRenderer.act(() => renderer.unmount());
    });
});

describe('after sending', () => {
    it('scrolls the list down to the new message even when the driver had scrolled up', async () => {
        mockChat = baseChat({ rooms: [{ id: 'r1', kind: 'recipient', title: 'Somchai' }] });
        let renderer;
        await ReactTestRenderer.act(async () => {
            renderer = ReactTestRenderer.create(<DriverChatRoomScreen route={{ params: { roomId: 'r1' } }} />);
            await flush();
        });
        const list = renderer.root.findAll((node) => node.props.onScroll && node.props.onContentSizeChange)[0];
        const scrollToEnd = jest.fn();
        list.instance && (list.instance.scrollToEnd = scrollToEnd);
        const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation((fn) => fn());
        ReactTestRenderer.act(() => list.props.onScroll({ nativeEvent: { contentOffset: { y: 0 }, contentSize: { height: 2000 }, layoutMeasurement: { height: 600 } } }));
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-input').props.onChangeText('ถึงแล้วครับ');
        });
        await ReactTestRenderer.act(async () => {
            byTestId(renderer, 'chat-send').props.onPress();
            await flush();
        });
        expect(raf).toHaveBeenCalled();
        raf.mockRestore();
        ReactTestRenderer.act(() => renderer.unmount());
    });
});
