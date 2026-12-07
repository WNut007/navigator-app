import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from 'tamagui';
import { useDriverChat } from '../contexts/DriverChatContext';
import { RoomAvatar } from '../screens/DriverChatListScreen';
import { noticeLine } from '../utils/driver-chat';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const SHOW_MS = 4000;

/**
 * 9N: a new chat message while the driver is elsewhere in the app. Drops in at the top for 4 s; swipe up to close,
 * tap to open the room. No banner for the room on screen (DriverChatContext skips it).
 */
const ChatNoticeBanner = ({ onOpen }) => {
    const insets = useSafeAreaInsets();
    const { notice, dismissNotice } = useDriverChat();
    const offset = useRef(new Animated.Value(-160)).current;

    const hide = () => Animated.timing(offset, { toValue: -160, duration: 180, useNativeDriver: true }).start(() => dismissNotice());

    useEffect(() => {
        if (!notice) return undefined;
        offset.setValue(-160);
        Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
        const timer = setTimeout(hide, SHOW_MS);
        return () => clearTimeout(timer);
    }, [notice?.at]);

    const pan = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8,
            onPanResponderMove: (_, gesture) => offset.setValue(Math.min(0, gesture.dy)),
            onPanResponderRelease: (_, gesture) => (gesture.dy < -30 ? hide() : Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start()),
        })
    ).current;

    if (!notice) return null;
    const { room, more } = notice;
    const open = () => {
        dismissNotice();
        onOpen?.(room);
    };

    return (
        <Animated.View style={[styles.wrap, { top: insets.top + 6, transform: [{ translateY: offset }] }]} {...pan.panHandlers} testID='chat-notice'>
            <Pressable onPress={open} style={styles.card} accessibilityRole='button' accessibilityLabel={tr('Open chat')}>
                <RoomAvatar room={{ ...room, unread: 1 }} size={40} />
                <View style={styles.flex}>
                    <View style={styles.line}>
                        <Text color='#fff' fontSize={15} fontWeight='700' numberOfLines={1} style={styles.flex}>
                            {room.title}
                        </Text>
                        <Text color={BRAND.navyMuted} fontSize={12}>
                            {tr('Now')}
                        </Text>
                    </View>
                    <Text color='#E8EDF4' fontSize={14} numberOfLines={1}>
                        {noticeLine(room.last_message)}
                    </Text>
                    <Text color='#FDBA8C' fontSize={12} fontWeight='600'>
                        {more > 0 ? `${tr('+{n} messages', { n: more })} · ${tr('Tap to open')}` : tr('Tap to open')}
                    </Text>
                </View>
            </Pressable>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    wrap: { position: 'absolute', left: 10, right: 10, zIndex: 100, elevation: 12 },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderRadius: BRAND.radius,
        backgroundColor: BRAND.navy,
        shadowColor: BRAND.navy,
        shadowOpacity: 0.35,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
    },
    line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});

export default ChatNoticeBanner;
