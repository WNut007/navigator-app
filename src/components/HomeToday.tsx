import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'tamagui';
import { Package, Play } from 'phosphor-react-native';
import StatusTag from './StatusTag';
import { placeAddress } from '../utils/order-steps';
import { format } from '../utils/dates';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const MAX_SEGMENTS = 10;

// done = green, in progress = orange, the rest grey; long counts become one bar filled to scale
const Segments = ({ total, done, active = 0, height = 5 }) => {
    if (!total) return <View style={[styles.segment, { height }]} />;
    if (total > MAX_SEGMENTS) {
        return (
            <View style={[styles.segmentRow, styles.segment, { height, overflow: 'hidden' }]}>
                <View style={{ flex: done, backgroundColor: BRAND.green }} />
                <View style={{ flex: active, backgroundColor: BRAND.orange }} />
                <View style={{ flex: Math.max(total - done - active, 0) }} />
            </View>
        );
    }
    return (
        <View style={styles.segmentRow}>
            {Array.from({ length: total }, (_, index) => (
                <View key={index} style={[styles.segment, { height }, index < done ? styles.segmentDone : index < done + active ? styles.segmentActive : null]} />
            ))}
        </View>
    );
};

/**
 * ShipCode home (mockup 2R): the started job, the stop it is heading to and a button straight into it.
 */
export const NextJobCard = ({ job, vehicle, onPress }) => {
    const { order, stops, stop, position } = job;
    const scheduled = order.scheduled_at ? new Date(order.scheduled_at) : null;
    const isPickup = stop?.role === 'pickup';
    const doneCount = stops.filter((item) => item.done).length;
    return (
        <View style={styles.card} testID='home-next-job'>
            <View style={styles.rowBetween}>
                <StatusTag status={order.status} />
                {stops.length ? (
                    <Text color={BRAND.textSecondary} fontSize={14}>
                        {tr('Stop {n} of {total}', { n: position, total: stops.length })}
                    </Text>
                ) : null}
            </View>
            <View>
                <Text color={BRAND.navy} fontSize={24} fontWeight='700' numberOfLines={1}>
                    {order.tracking_number?.tracking_number ?? order.tracking ?? order.id}
                </Text>
                <Text color={BRAND.textSecondary} fontSize={14} numberOfLines={1}>
                    {[vehicle ? tr('Vehicle {plate}', { plate: vehicle }) : null, stops.length ? tr('{n} stops', { n: stops.length }) : null].filter(Boolean).join(' · ')}
                </Text>
            </View>
            {stops.length ? <Segments total={stops.length} done={doneCount} active={stop && !stop.done ? 1 : 0} /> : null}
            {stop ? (
                <View style={styles.stopRow}>
                    <View style={styles.stopBox}>
                        {isPickup ? (
                            <Package size={18} color={BRAND.orangeText} weight='bold' />
                        ) : (
                            <Text color={BRAND.orangeText} fontSize={16} fontWeight='700'>
                                {stop.number}
                            </Text>
                        )}
                    </View>
                    <View style={styles.flex}>
                        <Text color={BRAND.textSecondary} fontSize={12} fontWeight='600'>
                            {isPickup ? tr('Pickup point') : tr('Drop-off point')}
                        </Text>
                        <Text color={BRAND.navy} fontSize={17} fontWeight='700' numberOfLines={1}>
                            {stop.place?.name ?? stop.place?.street1 ?? '-'}
                        </Text>
                        {placeAddress(stop.place) ? (
                            <Text color={BRAND.textSecondary} fontSize={13} numberOfLines={1}>
                                {placeAddress(stop.place)}
                            </Text>
                        ) : null}
                    </View>
                    {scheduled ? (
                        <Text color={BRAND.navy} fontSize={16} fontWeight='700'>
                            {format(scheduled, 'HH:mm')}
                        </Text>
                    ) : null}
                </View>
            ) : null}
            <Pressable onPress={onPress} style={({ pressed }) => [styles.goButton, pressed ? { opacity: 0.85 } : null]} accessibilityRole='button' testID='home-go-on'>
                <Play size={20} color='#fff' />
                <Text color='#fff' fontSize={19} fontWeight='700'>
                    {tr('Go on')}
                </Text>
            </Pressable>
        </View>
    );
};

const Stat = ({ label, value }) => (
    <View style={styles.stat}>
        <Text color={BRAND.textSecondary} fontSize={13}>
            {label}
        </Text>
        <Text color={BRAND.navy} fontSize={28} fontWeight='700' lineHeight={34}>
            {value.done}
            <Text color={BRAND.textSecondary} fontSize={15} fontWeight='500'>
                {` / ${value.total}`}
            </Text>
        </Text>
        <Segments total={value.total} done={value.done} active={value.active} />
    </View>
);

/**
 * ShipCode home: today's jobs, stops and deliveries, done of total.
 */
export const TodayCard = ({ stats }) => (
    <View style={[styles.card, styles.statsCard]} testID='home-today'>
        <Stat label={tr('Jobs')} value={stats.jobs} />
        <Stat label={tr('Stops')} value={stats.stops} />
        <Stat label={tr('Delivered so far')} value={stats.drops} />
    </View>
);

const styles = StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    card: { backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, padding: 16, gap: 12 },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    segmentRow: { flexDirection: 'row', gap: 4, alignSelf: 'stretch' },
    segment: { flex: 1, borderRadius: 2, backgroundColor: BRAND.border },
    segmentDone: { backgroundColor: BRAND.green },
    segmentActive: { backgroundColor: BRAND.orange },
    stopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    stopBox: { width: 32, height: 32, borderRadius: BRAND.radius, backgroundColor: BRAND.orangeSoft, alignItems: 'center', justifyContent: 'center' },
    goButton: { height: 56, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    statsCard: { flexDirection: 'row', padding: 14, gap: 14 },
    stat: { flex: 1, alignItems: 'center', gap: 6 },
});
