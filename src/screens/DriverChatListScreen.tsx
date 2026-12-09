import React, { useCallback, useMemo, useState } from 'react';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { MagnifyingGlass, Checks, ChatCircleText, Buildings, WarningCircle, X } from 'phosphor-react-native';
import { useDriverChat } from '../contexts/DriverChatContext';
import { format } from '../utils/dates';
import { roomSections, roomSubtitle, messagePreview, initials } from '../utils/driver-chat';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'office', label: 'Office' },
    { key: 'recipient', label: 'Recipients' },
];

const timeLabel = (value) => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const today = new Date();
    return date.toDateString() === today.toDateString() ? format(date, 'HH:mm') : format(date, 'd MMM');
};

export const RoomAvatar = ({ room, size = 48 }) => {
    if (room?.kind === 'office') {
        return (
            <View style={[styles.officeAvatar, { width: size, height: size }]}>
                <Buildings size={size * 0.55} color='#fff' />
            </View>
        );
    }
    const unread = room?.unread > 0;
    return (
        <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }, !unread && styles.avatarQuiet]}>
            <Text color={unread ? '#fff' : BRAND.navy} fontSize={size >= 44 ? 16 : 14} fontWeight='700'>
                {initials(room?.title) || '?'}
            </Text>
        </View>
    );
};

const RoomRow = ({ room, onPress, dim, failed = false }) => {
    const unread = room.unread > 0;
    const last = room.last_message;
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [styles.row, dim && styles.dim, pressed && styles.pressed]} accessibilityRole='button' testID={`chat-room-${room.id}`}>
            <RoomAvatar room={room} />
            <View style={styles.flex}>
                <View style={styles.line}>
                    <Text color={BRAND.navy} fontSize={16} fontWeight='700' numberOfLines={1} style={styles.flex}>
                        {room.title}
                    </Text>
                    <Text color={unread ? BRAND.orangeText : BRAND.textSecondary} fontSize={12} fontWeight={unread ? '700' : '400'}>
                        {timeLabel(last?.created_at)}
                    </Text>
                </View>
                <Text color={BRAND.orangeText} fontSize={12} fontWeight='600' numberOfLines={1}>
                    {roomSubtitle(room)}
                </Text>
                <View style={styles.line}>
                    {failed ? (
                        <View style={[styles.line, styles.flex]} testID={`chat-room-failed-${room.id}`}>
                            <WarningCircle size={16} color={BRAND.red} />
                            <Text color={BRAND.red} fontSize={14} fontWeight='600' numberOfLines={1} style={styles.flex}>
                                {tr('Not sent')}
                            </Text>
                        </View>
                    ) : (
                        <Text color={unread ? BRAND.navy : BRAND.textSecondary} fontSize={14} fontWeight={unread ? '600' : '400'} numberOfLines={1} style={styles.flex}>
                            {messagePreview(last)}
                        </Text>
                    )}
                    {unread ? (
                        <View style={styles.badge}>
                            <Text color='#fff' fontSize={12} fontWeight='700'>
                                {room.unread > 99 ? '99+' : room.unread}
                            </Text>
                        </View>
                    ) : last?.from_me && last?.read_at ? (
                        <Checks size={18} color={BRAND.green} weight='bold' />
                    ) : null}
                </View>
            </View>
        </Pressable>
    );
};

const DriverChatListScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { rooms, status, error, loadRooms, outbox } = useDriverChat();
    const [filter, setFilter] = useState('all');
    const [query, setQuery] = useState('');
    const [refreshing, setRefreshing] = useState(false);

    useFocusEffect(
        useCallback(() => {
            loadRooms({ quiet: true });
        }, [loadRooms])
    );

    const sections = useMemo(() => roomSections(rooms, { filter, query }), [rooms, filter, query]);

    const onRefresh = async () => {
        setRefreshing(true);
        await loadRooms();
        setRefreshing(false);
    };

    const openRoom = (room) => navigation.navigate('ChatRoom', { roomId: room.id, room });

    const renderSection = ({ item: section }) => (
        <View>
            <View style={styles.sectionHead}>
                <Text color={BRAND.textSecondary} fontSize={13} fontWeight='700'>
                    {section.title}
                </Text>
                {section.tag ? (
                    <View style={styles.tag}>
                        <Text color={BRAND.orangeText} fontSize={12} fontWeight='600'>
                            {section.tag}
                        </Text>
                    </View>
                ) : null}
            </View>
            <View style={styles.group}>
                {section.rooms.map((room) => (
                    <RoomRow key={room.id} room={room} dim={section.closed} failed={Boolean(outbox?.[room.id]?.some((message) => message.failed))} onPress={() => openRoom(room)} />
                ))}
            </View>
        </View>
    );

    const empty = () => {
        if (status === 'loading' || status === 'idle') {
            return (
                <View style={styles.center}>
                    <Spinner color={BRAND.orange} />
                </View>
            );
        }
        if (status === 'unavailable') {
            return <Notice title={tr('Chat is not available yet')} note={tr('The server does not have chat yet. Call the office for now.')} testID='chat-unavailable' />;
        }
        if (status === 'error') {
            return (
                <Notice title={tr('Could not load chats')} note={error ?? tr('Check the connection and try again.')} testID='chat-error'>
                    <Pressable onPress={() => loadRooms()} style={styles.retry} accessibilityRole='button' testID='chat-retry'>
                        <Text color={BRAND.orangeText} fontSize={15} fontWeight='700'>
                            {tr('Retry')}
                        </Text>
                    </Pressable>
                </Notice>
            );
        }
        return <Notice title={query ? tr('No chats match') : tr('No chats yet')} note={query ? '' : tr('Chats with the office and recipients show here.')} testID='chat-empty' />;
    };

    return (
        <View style={styles.page}>
            <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
                <Text color={BRAND.navy} fontSize={24} fontWeight='700'>
                    {tr('Chat')}
                </Text>
                <View style={styles.search}>
                    <MagnifyingGlass size={20} color='#8A96A8' />
                    <TextInput
                        value={query}
                        onChangeText={setQuery}
                        placeholder={tr('Search name or tracking no.')}
                        placeholderTextColor='#8A96A8'
                        style={styles.searchInput}
                        testID='chat-search'
                    />
                    {query ? (
                        <Pressable onPress={() => setQuery('')} style={styles.clear} accessibilityRole='button' accessibilityLabel={tr('Clear')}>
                            <X size={18} color={BRAND.textSecondary} />
                        </Pressable>
                    ) : null}
                </View>
                <View style={styles.filters}>
                    {FILTERS.map((item) => (
                        <Pressable
                            key={item.key}
                            onPress={() => setFilter(item.key)}
                            style={[styles.filter, filter === item.key && styles.filterOn]}
                            accessibilityRole='button'
                            accessibilityState={{ selected: filter === item.key }}
                            testID={`chat-filter-${item.key}`}
                        >
                            <Text color={filter === item.key ? '#fff' : BRAND.navy} fontSize={14} fontWeight={filter === item.key ? '700' : '600'}>
                                {tr(item.label)}
                            </Text>
                        </Pressable>
                    ))}
                </View>
            </View>
            <FlatList
                data={sections}
                keyExtractor={(section) => section.key}
                renderItem={renderSection}
                ListEmptyComponent={empty}
                ListFooterComponent={
                    sections.length ? (
                        <Text color={BRAND.textSecondary} fontSize={12} style={styles.footer}>
                            {tr('Recipient chats close 24 h after their stop is delivered. The office chat is always open.')}
                        </Text>
                    ) : null
                }
                contentContainerStyle={{ flexGrow: 1, paddingBottom: 16 }}
                keyboardShouldPersistTaps='handled'
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[BRAND.orange]} tintColor={BRAND.orange} />}
            />
        </View>
    );
};

const Notice = ({ title, note, testID, children }) => (
    <View style={styles.center} testID={testID}>
        <View style={styles.noticeIcon}>
            <ChatCircleText size={28} color='#8A96A8' />
        </View>
        <Text color={BRAND.navy} fontSize={16} fontWeight='700' textAlign='center'>
            {title}
        </Text>
        {note ? (
            <Text color={BRAND.textSecondary} fontSize={14} textAlign='center'>
                {note}
            </Text>
        ) : null}
        {children}
    </View>
);

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: BRAND.background },
    flex: { flex: 1, minWidth: 0 },
    header: { backgroundColor: '#fff', paddingHorizontal: 16, paddingBottom: 12, gap: 12, borderBottomWidth: 1, borderBottomColor: BRAND.border },
    search: { height: 44, borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12 },
    searchInput: { flex: 1, height: '100%', fontFamily: 'Anuphan', fontSize: 15, color: BRAND.navy },
    clear: { width: 44, height: '100%', alignItems: 'center', justifyContent: 'center' },
    filters: { flexDirection: 'row', gap: 8 },
    filter: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, backgroundColor: '#fff' },
    filterOn: { backgroundColor: BRAND.navy, borderColor: BRAND.navy },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
    tag: { backgroundColor: BRAND.orangeSoft, borderRadius: BRAND.tagRadius, paddingHorizontal: 6, paddingVertical: 1 },
    group: { borderBottomWidth: 1, borderBottomColor: BRAND.border },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border },
    dim: { opacity: 0.6 },
    pressed: { backgroundColor: '#F8FAFC' },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    avatar: { backgroundColor: BRAND.navy, alignItems: 'center', justifyContent: 'center' },
    avatarQuiet: { backgroundColor: '#E8EDF4' },
    officeAvatar: { borderRadius: BRAND.radius, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    footer: { paddingHorizontal: 16, paddingTop: 10 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
    noticeIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#E8EDF4', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
    retry: { paddingHorizontal: 16, paddingVertical: 10 },
});

export default DriverChatListScreen;
