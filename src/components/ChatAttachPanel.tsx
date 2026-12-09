import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'tamagui';
import { Broadcast, Camera, FileText, Image as ImageIcon, MapPin, UserCircle } from 'phosphor-react-native';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

/**
 * 10P: what the driver can attach in a chat (LINE-style + menu, shown where the keyboard was). New kinds go here:
 * add an item; `soon: true` shows it greyed out until the server takes it.
 */
export const ATTACH_ITEMS = [
    { key: 'camera', label: 'Camera', icon: Camera, color: BRAND.navy },
    { key: 'gallery', label: 'Photo library', icon: ImageIcon, color: '#1E66F5' },
    { key: 'location', label: 'Location', icon: MapPin, color: BRAND.orange },
    { key: 'live', label: 'Live location', icon: Broadcast, color: BRAND.green },
    { key: 'file', label: 'File', icon: FileText, color: BRAND.textSecondary, soon: true },
    { key: 'contact', label: 'Contact', icon: UserCircle, color: BRAND.textSecondary, soon: true },
];

const ChatAttachPanel = ({ onPick, bottomGap = 10, items = ATTACH_ITEMS }) => (
    <View style={[styles.panel, { paddingBottom: bottomGap + 6 }]} testID='chat-attach-panel'>
        {items.map(({ key, label, icon: Icon, color, soon }) => (
            <Pressable
                key={key}
                onPress={soon ? undefined : () => onPick(key)}
                disabled={!!soon}
                style={({ pressed }) => [styles.item, soon && styles.soon, pressed && styles.pressed]}
                accessibilityRole='button'
                accessibilityState={{ disabled: !!soon }}
                accessibilityLabel={tr(label)}
                testID={`chat-attach-${key}`}
            >
                <View style={[styles.icon, { backgroundColor: color }]}>
                    <Icon size={28} color='#fff' />
                </View>
                <Text color={BRAND.navy} fontSize={13} fontWeight='600' textAlign='center' numberOfLines={1}>
                    {tr(label)}
                </Text>
                {soon ? (
                    <Text color={BRAND.textSecondary} fontSize={11}>
                        {tr('Coming soon')}
                    </Text>
                ) : null}
            </Pressable>
        ))}
    </View>
);

const styles = StyleSheet.create({
    panel: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border, paddingTop: 16, paddingHorizontal: 8, rowGap: 16 },
    item: { width: '25%', alignItems: 'center', gap: 6 },
    soon: { opacity: 0.45 },
    pressed: { opacity: 0.7 },
    icon: { width: 60, height: 60, borderRadius: BRAND.radius, alignItems: 'center', justifyContent: 'center' },
});

export default ChatAttachPanel;
