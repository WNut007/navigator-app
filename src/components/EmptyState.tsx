import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, Spinner } from 'tamagui';
import { BRAND } from '../constants/brand';

const ICON = '#8A96A8';

/**
 * 4F/4G: an empty list says so with an icon, a title, a short note and, where it helps, one action
 * ("Try again", "Go online", "Clear search"). tone="error" tints the icon orange for a failed load.
 */
const EmptyState = ({ icon: Icon, title, note = null, actionLabel = null, onAction = null, busy = false, tone = 'neutral', style = null, testID = 'empty-state' }) => (
    <View style={[styles.box, style]} testID={testID}>
        <View style={[styles.icon, tone === 'error' && styles.iconError]}>{Icon ? <Icon size={28} color={tone === 'error' ? BRAND.orangeText : ICON} /> : null}</View>
        <Text color={BRAND.navy} fontSize={16} fontWeight='700' textAlign='center'>
            {title}
        </Text>
        {note ? (
            <Text color={BRAND.textSecondary} fontSize={13} textAlign='center' style={styles.note}>
                {note}
            </Text>
        ) : null}
        {actionLabel && onAction ? (
            <Pressable onPress={onAction} disabled={busy} style={({ pressed }) => [styles.action, pressed && styles.pressed]} accessibilityRole='button' testID={`${testID}-action`}>
                {busy ? (
                    <Spinner size='small' color={BRAND.orange} />
                ) : (
                    <Text color={BRAND.orangeText} fontSize={15} fontWeight='700'>
                        {actionLabel}
                    </Text>
                )}
            </Pressable>
        ) : null}
    </View>
);

const styles = StyleSheet.create({
    box: { backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, paddingVertical: 22, paddingHorizontal: 16, alignItems: 'center', gap: 6 },
    icon: { width: 52, height: 52, borderRadius: 26, backgroundColor: BRAND.background, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
    iconError: { backgroundColor: BRAND.orangeSoft },
    note: { maxWidth: 290, lineHeight: 20 },
    action: {
        marginTop: 6,
        minWidth: 120,
        height: 40,
        paddingHorizontal: 16,
        borderRadius: BRAND.radius,
        borderWidth: 1,
        borderColor: BRAND.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pressed: { backgroundColor: BRAND.background },
});

export default EmptyState;
