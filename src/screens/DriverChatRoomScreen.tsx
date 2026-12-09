import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { FlatList, Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { ArrowDown, ArrowLeft, Plus, Checks, Check, Microphone, PaperPlaneRight, Phone, WarningCircle, X } from 'phosphor-react-native';
import MapView, { Marker } from 'react-native-maps';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useDriverChat } from '../contexts/DriverChatContext';
import { useOrderManager } from '../contexts/OrderManagerContext';
import { useLocation } from '../contexts/LocationContext';
import useFleetbase from '../hooks/use-fleetbase';
import useBottomGap from '../hooks/use-bottom-gap';
import ChatLocationSheet from '../components/ChatLocationSheet';
import ChatAttachPanel from '../components/ChatAttachPanel';
import VoiceTyping, { voiceTypingSupported } from '../components/VoiceTyping';
import { RoomAvatar } from './DriverChatListScreen';
import { ensureCameraPermission } from '../utils/camera-permission';
import { format } from '../utils/dates';
import { plainOrder } from '../utils/home-week';
import { jobStops, phoneLink } from '../utils/order-steps';
import { QUICK_REPLIES, unreadDividerId, unseenIncoming, mergeMessages, lastServerId, lastIncomingId, roomSubtitle, mapsLink } from '../utils/driver-chat';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const ROOM_POLL_MS = 5000;
const QUICK_BAR_HEIGHT = 52;

const hhmm = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? format(date, 'HH:mm') : '';
};

const dayLabel = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return tr('Today');
    if (date.toDateString() === yesterday.toDateString()) return tr('Yesterday');
    return format(date, 'd MMM yyyy');
};

const pointOf = (location) => {
    const latitude = Number(location?.lat ?? location?.latitude);
    const longitude = Number(location?.lng ?? location?.longitude);
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
};

/** Rows for the list: day dividers between messages of different days, and the "new messages" line (10N-B). */
export function chatRows(messages = [], { dividerId = null, dividerCount = 0 } = {}) {
    const rows = [];
    let lastDay = null;
    messages.forEach((message) => {
        const day = message.created_at ? new Date(message.created_at).toDateString() : lastDay;
        if (day && day !== lastDay) {
            rows.push({ key: `day-${day}`, kind: 'day', label: dayLabel(message.created_at) });
            lastDay = day;
        }
        if (dividerId && message.id === dividerId) rows.push({ key: 'new-messages', kind: 'new', count: dividerCount });
        rows.push({ key: message.id ?? message.local_id, kind: 'message', message });
    });
    return rows;
}

const MapBubble = ({ point, live }) => (
    <View style={styles.mapBubble}>
        {point ? (
            <MapView
                style={StyleSheet.absoluteFill}
                liteMode
                initialRegion={{ ...point, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
                scrollEnabled={false}
                zoomEnabled={false}
                pointerEvents='none'
            >
                <Marker coordinate={point} pinColor={live ? '#1E66F5' : BRAND.orange} />
            </MapView>
        ) : null}
    </View>
);

const Bubble = ({ message, onRetry, onOpenPhoto, onStopLive, myPosition, showSender = false }) => {
    if (message.type === 'system') {
        return (
            <View style={styles.system}>
                <Text color={BRAND.textSecondary} fontSize={12}>
                    {message.text}
                </Text>
            </View>
        );
    }
    const mine = Boolean(message.from_me);
    const fg = mine ? '#fff' : BRAND.navy;
    let body;
    if (message.type === 'photo') {
        body = (
            <View style={styles.gap}>
                <Pressable onPress={() => onOpenPhoto(message.photo_url ?? message.local_photo)} accessibilityRole='imagebutton' accessibilityLabel={tr('Photo')}>
                    <Image source={{ uri: message.photo_url ?? message.local_photo }} style={styles.photo} />
                </Pressable>
                {message.text ? (
                    <Text color={fg} fontSize={15}>
                        {message.text}
                    </Text>
                ) : null}
            </View>
        );
    } else if (message.type === 'location') {
        const link = mapsLink(message.location);
        body = (
            <Pressable onPress={() => link && Linking.openURL(link)} style={styles.gap} accessibilityRole='link' testID='chat-location'>
                <MapBubble point={pointOf(message.location)} />
                <Text color={fg} fontSize={14}>
                    {mine ? tr('My location') : tr('Location')} · {tr('Open in Google Maps')}
                </Text>
            </Pressable>
        );
    } else if (message.type === 'live_location') {
        const active = message.live?.active !== false;
        const point = mine && active ? myPosition : pointOf(message.location);
        body = (
            <View style={styles.gap} testID='chat-live'>
                <MapBubble point={point} live />
                <View style={styles.liveLine}>
                    <View style={[styles.liveDot, !active && styles.liveOff]} />
                    <Text color={fg} fontSize={15} fontWeight='700'>
                        {active ? tr('Live location') : tr('Live location ended')}
                    </Text>
                </View>
                {active && message.live?.expires_at ? (
                    <Text color={mine ? BRAND.navyMuted : BRAND.textSecondary} fontSize={13}>
                        {tr('Until {time}', { time: hhmm(message.live.expires_at) })}
                    </Text>
                ) : active && message.live?.until_stop ? (
                    <Text color={mine ? BRAND.navyMuted : BRAND.textSecondary} fontSize={13}>
                        {tr('Stops by itself at the stop')}
                    </Text>
                ) : null}
                {mine && active ? (
                    <Pressable onPress={() => onStopLive(message)} style={styles.stopLive} accessibilityRole='button' testID='chat-stop-live'>
                        <Text color='#fff' fontSize={14} fontWeight='700' textDecorationLine='underline'>
                            {message.stopError ? tr('Could not stop. Tap to try again.') : tr('Stop sharing')}
                        </Text>
                    </Pressable>
                ) : null}
            </View>
        );
    } else {
        body = (
            <Text color={fg} fontSize={15}>
                {message.text}
            </Text>
        );
    }
    const status = message.failed ? null : message.pending ? tr('Sending…') : mine ? (message.read_at ? tr('Read') : tr('Sent')) : null;
    return (
        <View style={[styles.messageWrap, mine ? styles.right : styles.left]}>
            {showSender && !mine && message.sender_name ? (
                <Text color={BRAND.textSecondary} fontSize={12} fontWeight='600' testID='chat-sender'>
                    {message.sender_name}
                </Text>
            ) : null}
            <View style={[styles.bubble, mine ? styles.mine : styles.theirs, message.pending && styles.pending]}>{body}</View>
            {message.failed && message.closed ? (
                <View style={styles.meta} testID='chat-send-closed'>
                    <WarningCircle size={14} color={BRAND.red} />
                    <Text color={BRAND.red} fontSize={12}>
                        {message.error || tr('This chat is closed. Call if you still need to talk.')}
                    </Text>
                </View>
            ) : message.failed ? (
                <Pressable onPress={() => onRetry(message)} style={styles.meta} accessibilityRole='button' testID='chat-retry-send'>
                    <WarningCircle size={14} color={BRAND.red} />
                    <Text color={BRAND.red} fontSize={12} style={styles.failText}>
                        {tr('Not sent. Tap to try again.')}
                        {message.error ? `\n${message.error}` : ''}
                    </Text>
                </Pressable>
            ) : (
                <View style={styles.meta}>
                    <Text color={BRAND.textSecondary} fontSize={11}>
                        {[hhmm(message.created_at), status].filter(Boolean).join(' · ')}
                    </Text>
                    {mine && !message.pending ? message.read_at ? <Checks size={14} color={BRAND.green} weight='bold' /> : <Check size={14} color={BRAND.textSecondary} /> : null}
                </View>
            )}
        </View>
    );
};

const DriverChatRoomScreen = ({ route }) => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const bottomGap = useBottomGap(10);
    const { adapter } = useFleetbase();
    const { rooms, outbox, updateRoom, setActiveRoom, putLocal, dropLocal, getMessages, sendMessage, startLive, stopLive, markRead } = useDriverChat();
    const { allActiveOrders = [] } = useOrderManager();
    const { location } = useLocation();
    const roomId = route?.params?.roomId;
    const room = rooms.find((item) => item.id === roomId) ?? route?.params?.room ?? { id: roomId };
    // server messages; sending/failed ones live in the chat context (outbox) so they survive leaving the room
    const [serverMessages, setMessages] = useState([]);
    const localMessages = outbox?.[roomId];
    const messages = useMemo(() => (localMessages?.length ? mergeMessages(serverMessages, localMessages) : serverMessages), [serverMessages, localMessages]);
    const [loadState, setLoadState] = useState('loading');
    const [draft, setDraft] = useState('');
    const [photo, setPhoto] = useState(null);
    // location sheet: false | 'live' | 'once' (which option it opens on); 10P + menu open or not
    const [sheet, setSheet] = useState(false);
    const [attach, setAttach] = useState(false);
    const [voice, setVoice] = useState(false);
    const listRef = useRef(null);
    const messagesRef = useRef(messages);
    messagesRef.current = messages;
    const readRef = useRef(null);
    // 10N: unread count when the room opened (for the "new messages" line), whether the list sits at the bottom,
    // messages from them already seen, and how many came in while the driver was reading further up
    const openUnreadRef = useRef(room.unread ?? 0);
    const [divider, setDivider] = useState(null);
    const atBottomRef = useRef(true);
    const seenRef = useRef(null);
    const jumpedRef = useRef(false);
    const [newCount, setNewCount] = useState(0);

    useFocusEffect(
        useCallback(() => {
            setActiveRoom?.(roomId);
            return () => setActiveRoom?.(null);
        }, [roomId, setActiveRoom])
    );

    const order = useMemo(() => (allActiveOrders ?? []).map(plainOrder).find((item) => item?.id === room.order_id) ?? null, [allActiveOrders, room.order_id]);
    const stop = useMemo(() => (order ? (jobStops(order).find((item) => item.place?.id === room.stop_id) ?? null) : null), [order, room.stop_id]);
    const myPosition = location?.coords ? { latitude: location.coords.latitude, longitude: location.coords.longitude } : null;

    const load = useCallback(
        async (initial = false) => {
            if (!roomId) return;
            try {
                const after = initial ? null : lastServerId(messagesRef.current);
                const result = await getMessages(roomId, after ? { after } : { limit: 50 });
                const list = Array.isArray(result) ? result : (result?.data ?? []);
                setMessages((current) => mergeMessages(initial ? [] : current, list));
                if (initial && openUnreadRef.current > 0) {
                    const id = unreadDividerId(list, openUnreadRef.current);
                    if (id) setDivider({ id, count: openUnreadRef.current });
                }
                setLoadState('ok');
            } catch (err) {
                if (initial) {
                    console.warn('Error loading messages:', err);
                    setLoadState('error');
                }
            }
        },
        [roomId, getMessages]
    );

    useEffect(() => {
        setLoadState('loading');
        load(true);
        const timer = setInterval(() => load(false), ROOM_POLL_MS);
        return () => clearInterval(timer);
    }, [load]);

    // count messages from them that arrive while the driver reads further up (the first load counts as seen)
    useEffect(() => {
        if (loadState !== 'ok') return;
        if (!seenRef.current) {
            seenRef.current = new Set(unseenIncoming(messages));
            return;
        }
        const fresh = unseenIncoming(messages, seenRef.current);
        if (!fresh.length) return;
        fresh.forEach((id) => seenRef.current.add(id));
        if (!atBottomRef.current) setNewCount((count) => count + fresh.length);
    }, [messages, loadState]);

    const onScroll = (event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const atBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 80;
        atBottomRef.current = atBottom;
        if (atBottom && newCount) setNewCount(0);
    };

    const toBottom = (animated = true) => {
        atBottomRef.current = true;
        setNewCount(0);
        listRef.current?.scrollToEnd?.({ animated });
    };

    // mark the other side's messages read, and clear the badge
    useEffect(() => {
        const lastId = lastIncomingId(messages);
        if (!lastId || readRef.current === lastId) return;
        readRef.current = lastId;
        updateRoom(roomId, { unread: 0 });
        markRead(roomId, lastId).catch((err) => console.warn('Error marking chat read:', err));
    }, [messages, roomId]);

    const send = useCallback(
        async (body, local = {}) => {
            const localId = local.local_id ?? `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const placeholder = { from_me: true, created_at: new Date().toISOString(), ...body, ...local, local_id: localId, pending: true, failed: false, error: null, body };
            putLocal(roomId, placeholder);
            // a new message (text, photo, location…) brings the list down to it; a retry keeps the place
            if (!local.local_id) {
                atBottomRef.current = true;
                setNewCount(0);
                requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
            }
            try {
                const saved = await sendMessage(roomId, body);
                dropLocal(roomId, localId);
                if (saved) {
                    setMessages((current) => mergeMessages(current, [saved]));
                    updateRoom(roomId, { last_message: saved });
                }
                return true;
            } catch (err) {
                console.warn('Error sending chat message:', err);
                // 409: the room closed (24 h after the stop); no retry, the composer turns into the closed note
                const closedNow = err?.status === 409;
                putLocal(roomId, { ...placeholder, pending: false, failed: true, closed: closedNow, error: err?.message ?? null });
                if (closedNow) updateRoom(roomId, { closed: true });
                return false;
            }
        },
        [roomId, sendMessage, updateRoom, putLocal, dropLocal]
    );

    // same bubble, sent again (keeps its place and photo)
    const retry = (message) =>
        send(message.body, {
            local_id: message.local_id,
            created_at: message.created_at,
            ...(message.local_photo ? { local_photo: message.local_photo } : {}),
            ...(message.location ? { location: message.location } : {}),
        });

    const sendText = (value = draft) => {
        toBottom(false);
        const textValue = String(value ?? '').trim();
        if (!textValue) return;
        if (value === draft) setDraft('');
        send({ type: 'text', text: textValue });
    };

    const PHOTO_OPTIONS = { mediaType: 'photo', includeBase64: true, maxWidth: 1280, maxHeight: 1280, quality: 0.7 };
    const sendPicked = (response) => {
        if (response?.didCancel) return;
        const asset = response?.assets?.[0];
        if (response?.errorCode || !asset?.base64) return;
        const dataUrl = `data:${asset.type ?? 'image/jpeg'};base64,${asset.base64}`;
        send({ type: 'photo', photo: dataUrl }, { local_photo: asset.uri ?? dataUrl });
    };
    const pickFromGallery = () => launchImageLibrary({ ...PHOTO_OPTIONS, selectionLimit: 1 }, sendPicked);

    // 10P: the + menu
    const toggleAttach = () => {
        if (!attach) Keyboard.dismiss();
        setAttach(!attach);
    };
    const onAttach = (key) => {
        setAttach(false);
        if (key === 'camera') takePhoto();
        else if (key === 'gallery') pickFromGallery();
        else if (key === 'location') setSheet('once');
        else if (key === 'live') setSheet('live');
    };

    const takePhoto = async () => {
        if (!(await ensureCameraPermission())) return;
        launchCamera({ ...PHOTO_OPTIONS, saveToPhotos: false }, (response) => {
            if (response?.didCancel) return;
            const asset = response?.assets?.[0];
            if (response?.errorCode || !asset?.base64) return;
            const dataUrl = `data:${asset.type ?? 'image/jpeg'};base64,${asset.base64}`;
            send({ type: 'photo', photo: dataUrl }, { local_photo: asset.uri ?? dataUrl });
        });
    };

    const shareLocation = async (choice) => {
        if (choice.mode === 'live') {
            const saved = await startLive(roomId, choice.until);
            if (saved) {
                atBottomRef.current = true;
                setNewCount(0);
                setMessages((current) => mergeMessages(current, [saved]));
                updateRoom(roomId, { last_message: saved });
                requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
            }
            return;
        }
        const ok = await send({ type: 'location', lat: choice.lat, lng: choice.lng }, { location: { lat: choice.lat, lng: choice.lng } });
        if (!ok) throw new Error(tr('Unable to send. Please try again.'));
    };

    const endLive = async (message) => {
        setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, stopError: false } : item)));
        try {
            const saved = await stopLive(roomId);
            setMessages((current) =>
                current.map((item) => (item.id === message.id ? { ...item, ...(saved ?? {}), live: { ...(item.live ?? {}), ...(saved?.live ?? {}), active: false } } : item))
            );
        } catch (err) {
            console.warn('Error stopping live location:', err);
            setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, failed: false, stopError: true } : item)));
        }
    };

    const openJob = async () => {
        if (order) {
            navigation.navigate('DriverTaskTab', { screen: 'Order', params: { order }, initial: false });
            return;
        }
        if (!room.order_id || !adapter) return;
        try {
            const fetched = await adapter.get(`orders/${room.order_id}`);
            navigation.navigate('DriverTaskTab', { screen: 'Order', params: { order: plainOrder(fetched) }, initial: false });
        } catch (err) {
            console.warn('Error opening the job from chat:', err);
        }
    };

    const rows = useMemo(() => chatRows(messages, { dividerId: divider?.id, dividerCount: divider?.count }), [messages, divider]);

    const onContentSize = () => {
        // first time with a "new messages" line: show from the line instead of the bottom
        if (!jumpedRef.current && divider) {
            jumpedRef.current = true;
            const index = rows.findIndex((row) => row.kind === 'new');
            if (index > 0) {
                atBottomRef.current = false;
                listRef.current?.scrollToIndex?.({ index, animated: false, viewPosition: 0.15 });
                return;
            }
        }
        if (atBottomRef.current) listRef.current?.scrollToEnd?.({ animated: false });
    };
    const call = phoneLink(room.phone);
    const stopState = stop ? (stop.done ? tr('Delivered') : stop.current ? tr('Heading there now') : tr('Not yet')) : null;
    const closed = room.closed === true;

    return (
        <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
                <Pressable onPress={() => navigation.goBack()} style={styles.headerButton} accessibilityRole='button' accessibilityLabel={tr('Back')} testID='chat-back'>
                    <ArrowLeft size={24} color={BRAND.navy} weight='bold' />
                </Pressable>
                <RoomAvatar room={{ ...room, unread: 1 }} size={40} />
                <View style={styles.flex}>
                    <Text color={BRAND.navy} fontSize={17} fontWeight='700' numberOfLines={1}>
                        {room.title ?? ''}
                    </Text>
                    <Text color={BRAND.textSecondary} fontSize={12} numberOfLines={1}>
                        {roomSubtitle(room)}
                    </Text>
                </View>
                {call ? (
                    <Pressable onPress={() => Linking.openURL(call)} style={styles.callButton} accessibilityRole='button' accessibilityLabel={tr('Call')} testID='chat-call'>
                        <Phone size={22} color={BRAND.navy} />
                    </Pressable>
                ) : null}
            </View>
            {room.tracking ? (
                <Pressable onPress={openJob} style={styles.jobStrip} accessibilityRole='button' testID='chat-open-job'>
                    <Text color={BRAND.orangeText} fontSize={13} fontWeight='700'>
                        {room.tracking}
                    </Text>
                    <Text color={BRAND.navy} fontSize={13} numberOfLines={1} style={styles.flex}>
                        {[room.stop_number ? tr('Stop {n}', { n: room.stop_number }) : null, stopState].filter(Boolean).join(' · ')}
                    </Text>
                    <Text color={BRAND.orangeText} fontSize={13} fontWeight='700'>
                        {tr('View job')}
                    </Text>
                </Pressable>
            ) : null}

            {loadState === 'loading' && !messages.length ? (
                <View style={styles.center}>
                    <Spinner color={BRAND.orange} />
                </View>
            ) : loadState === 'error' && !messages.length ? (
                <View style={styles.center} testID='chat-room-error'>
                    <Text color={BRAND.red} fontSize={15}>
                        {tr('Could not load the messages')}
                    </Text>
                    <Pressable onPress={() => load(true)} style={styles.retry} accessibilityRole='button' testID='chat-room-retry'>
                        <Text color={BRAND.orangeText} fontSize={15} fontWeight='700'>
                            {tr('Retry')}
                        </Text>
                    </Pressable>
                </View>
            ) : (
                <View style={styles.list}>
                    <FlatList
                        ref={listRef}
                        style={styles.list}
                        onScroll={onScroll}
                        scrollEventThrottle={100}
                        onScrollToIndexFailed={({ index, averageItemLength }) => {
                            listRef.current?.scrollToOffset?.({ offset: Math.max(0, index * averageItemLength - 80), animated: false });
                            setTimeout(() => listRef.current?.scrollToIndex?.({ index, animated: false, viewPosition: 0.15 }), 50);
                        }}
                        data={rows}
                        keyExtractor={(row) => row.key}
                        renderItem={({ item: row }) =>
                            row.kind === 'new' ? (
                                <View style={styles.newLine} testID='chat-new-line'>
                                    <View style={styles.newRule} />
                                    <Text color={BRAND.orangeText} fontSize={12} fontWeight='700'>
                                        {tr('New messages {n}', { n: row.count })}
                                    </Text>
                                    <View style={styles.newRule} />
                                </View>
                            ) : row.kind === 'day' ? (
                                <View style={styles.system}>
                                    <Text color={BRAND.textSecondary} fontSize={12}>
                                        {row.label}
                                    </Text>
                                </View>
                            ) : (
                                <Bubble message={row.message} onRetry={retry} onOpenPhoto={setPhoto} onStopLive={endLive} myPosition={myPosition} showSender={room.kind === 'office'} />
                            )
                        }
                        contentContainerStyle={styles.messages}
                        onContentSizeChange={onContentSize}
                        ListEmptyComponent={
                            <Text color={BRAND.textSecondary} fontSize={14} textAlign='center' style={{ paddingTop: 24 }}>
                                {tr('No messages yet. Say hello.')}
                            </Text>
                        }
                        keyboardShouldPersistTaps='handled'
                    />
                    {newCount > 0 ? (
                        <View style={styles.pillWrap} pointerEvents='box-none'>
                            <Pressable onPress={() => toBottom()} style={styles.pill} accessibilityRole='button' testID='chat-new-pill'>
                                <ArrowDown size={16} color='#fff' weight='bold' />
                                <Text color='#fff' fontSize={14} fontWeight='700'>
                                    {tr('New messages {n}', { n: newCount })}
                                </Text>
                            </Pressable>
                        </View>
                    ) : null}
                </View>
            )}

            {closed ? (
                <View style={[styles.closed, { paddingBottom: bottomGap }]} testID='chat-closed'>
                    <Text color={BRAND.textSecondary} fontSize={14} textAlign='center'>
                        {tr('This chat is closed. Call if you still need to talk.')}
                    </Text>
                </View>
            ) : voice ? (
                <VoiceTyping
                    onCancel={() => setVoice(false)}
                    onSend={(spoken) => {
                        setVoice(false);
                        sendText(spoken);
                    }}
                    bottomGap={bottomGap}
                />
            ) : (
                <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickBar} contentContainerStyle={styles.quick} keyboardShouldPersistTaps='handled'>
                        {QUICK_REPLIES.map((reply) => (
                            <Pressable key={reply} onPress={() => sendText(tr(reply))} style={styles.quickChip} accessibilityRole='button' testID='chat-quick'>
                                <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                                    {tr(reply)}
                                </Text>
                            </Pressable>
                        ))}
                    </ScrollView>
                    <View style={[styles.composer, { paddingBottom: attach ? 10 : bottomGap }]}>
                        <Pressable
                            onPress={toggleAttach}
                            style={[styles.iconButton, attach && styles.iconButtonOn]}
                            accessibilityRole='button'
                            accessibilityLabel={attach ? tr('Close') : tr('Attach')}
                            accessibilityState={{ expanded: attach }}
                            testID='chat-attach'
                        >
                            {attach ? <X size={22} color='#fff' weight='bold' /> : <Plus size={24} color={BRAND.navy} weight='bold' />}
                        </Pressable>
                        <View style={styles.inputBox}>
                            <TextInput
                                value={draft}
                                onChangeText={setDraft}
                                onFocus={() => setAttach(false)}
                                placeholder={tr('Type a message…')}
                                placeholderTextColor='#8A96A8'
                                style={styles.input}
                                multiline
                                testID='chat-input'
                            />
                            {voiceTypingSupported ? (
                                <Pressable onPress={() => setVoice(true)} style={styles.mic} accessibilityRole='button' accessibilityLabel={tr('Voice typing')} testID='chat-mic'>
                                    <Microphone size={22} color={BRAND.navy} />
                                </Pressable>
                            ) : null}
                        </View>
                        <Pressable
                            onPress={() => sendText()}
                            disabled={!draft.trim()}
                            style={[styles.sendButton, !draft.trim() && styles.sendOff]}
                            accessibilityRole='button'
                            accessibilityLabel={tr('Send')}
                            testID='chat-send'
                        >
                            <PaperPlaneRight size={22} color='#fff' weight='fill' />
                        </Pressable>
                    </View>
                    {attach ? <ChatAttachPanel onPick={onAttach} bottomGap={bottomGap} /> : null}
                </>
            )}

            <ChatLocationSheet
                visible={!!sheet}
                initialMode={sheet === 'once' ? 'once' : 'live'}
                name={room.title ?? ''}
                stopPlace={stop?.place}
                canLiveUntilStop={Boolean(room.stop_id) && !stop?.done}
                onClose={() => setSheet(false)}
                onSend={shareLocation}
            />

            <Modal visible={!!photo} transparent animationType='fade' onRequestClose={() => setPhoto(null)}>
                <View style={styles.viewer}>
                    {photo ? <Image source={{ uri: photo }} style={styles.viewerImage} resizeMode='contain' /> : null}
                    <Pressable onPress={() => setPhoto(null)} style={[styles.viewerClose, { top: insets.top + 12 }]} accessibilityRole='button' accessibilityLabel={tr('Close')}>
                        <X size={24} color='#fff' weight='bold' />
                    </Pressable>
                </View>
            </Modal>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: BRAND.background },
    flex: { flex: 1, minWidth: 0 },
    gap: { gap: 6 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: BRAND.border },
    headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    callButton: { width: 44, height: 44, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, alignItems: 'center', justifyContent: 'center' },
    jobStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: BRAND.orangeSoft },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
    retry: { paddingHorizontal: 16, paddingVertical: 10 },
    messages: { padding: 16, gap: 10, flexGrow: 1 },
    system: { alignSelf: 'center', backgroundColor: '#E8EDF4', borderRadius: BRAND.tagRadius, paddingHorizontal: 10, paddingVertical: 3 },
    messageWrap: { gap: 2, maxWidth: '78%' },
    left: { alignSelf: 'flex-start', alignItems: 'flex-start' },
    right: { alignSelf: 'flex-end', alignItems: 'flex-end' },
    bubble: { borderRadius: BRAND.radius, paddingHorizontal: 12, paddingVertical: 9 },
    mine: { backgroundColor: BRAND.navy },
    theirs: { backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border },
    pending: { opacity: 0.7 },
    meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    photo: { width: 220, height: 220, borderRadius: BRAND.tagRadius, backgroundColor: '#DDE6F0' },
    mapBubble: { width: 240, height: 100, borderRadius: BRAND.tagRadius, overflow: 'hidden', backgroundColor: '#DDE6F0' },
    liveLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22C55E' },
    liveOff: { backgroundColor: BRAND.navyMuted },
    stopLive: { alignSelf: 'flex-start', paddingVertical: 2 },
    list: { flex: 1 },
    failText: { textAlign: 'right', flexShrink: 1, maxWidth: 280 },
    newLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 4 },
    newRule: { flex: 1, height: 1, backgroundColor: BRAND.orange },
    pillWrap: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: BRAND.orange,
        borderRadius: BRAND.radius,
        paddingHorizontal: 14,
        paddingVertical: 8,
        elevation: 4,
        shadowColor: BRAND.navy,
        shadowOpacity: 0.25,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
    },
    // fixed one-line bar: without flexGrow 0 it shares the height with the message list (tall when empty, squashed when full)
    // fixed heights: on Android a horizontal ScrollView left to size itself got squashed by the message list
    quickBar: { height: QUICK_BAR_HEIGHT, minHeight: QUICK_BAR_HEIGHT, maxHeight: QUICK_BAR_HEIGHT, flexGrow: 0, flexShrink: 0 },
    quick: { gap: 8, paddingHorizontal: 16, alignItems: 'center', height: QUICK_BAR_HEIGHT },
    quickChip: { height: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, backgroundColor: '#fff' },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingTop: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border },
    iconButton: { width: 44, height: 44, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, alignItems: 'center', justifyContent: 'center' },
    iconButtonOn: { backgroundColor: BRAND.navy, borderColor: BRAND.navy },
    inputBox: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, flexDirection: 'row', alignItems: 'center', paddingLeft: 12 },
    input: { flex: 1, maxHeight: 110, fontFamily: 'Anuphan', fontSize: 15, color: BRAND.navy, paddingVertical: 8 },
    mic: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    sendButton: { width: 44, height: 44, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    sendOff: { opacity: 0.45 },
    closed: { paddingHorizontal: 16, paddingTop: 14, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border },
    viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
    viewerImage: { width: '100%', height: '100%' },
    viewerClose: {
        position: 'absolute',
        right: 16,
        width: 46,
        height: 46,
        borderRadius: BRAND.radius,
        backgroundColor: 'rgba(255,255,255,0.15)',
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default DriverChatRoomScreen;
