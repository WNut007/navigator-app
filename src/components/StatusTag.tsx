import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'tamagui';
import { titleize } from '../utils/format';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

// ShipCode status tags: 2px square corners, all the same width (not pills)
const COLORS = {
    created: ['#374151', '#E5E7EB'],
    dispatched: ['#1E3A8A', '#E0E7FF'],
    started: [BRAND.orangeText, BRAND.orangeSoft],
    enroute: ['#7C2D12', '#FED7AA'],
    driver_enroute: ['#7C2D12', '#FED7AA'],
    arrived: ['#7C2D12', '#FED7AA'],
    completed: ['#14532D', BRAND.greenSoft],
    canceled: ['#7F1D1D', '#FEE2E2'],
    cancelled: ['#7F1D1D', '#FEE2E2'],
};

export const StatusTag = ({ status, width = 104 }) => {
    const [fg, bg] = COLORS[status] ?? ['#374151', '#E5E7EB'];
    return (
        <View style={[styles.tag, { backgroundColor: bg, width }]}>
            <Text color={fg} fontSize={13} fontWeight='600' numberOfLines={1}>
                {tr(titleize(status ?? ''))}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    tag: { borderRadius: BRAND.tagRadius, paddingVertical: 4, alignItems: 'center', justifyContent: 'center' },
});

export default StatusTag;
