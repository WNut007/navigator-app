import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { Text } from 'tamagui';
import { CaretRight, PenNib, Camera, QrCode, Package } from 'phosphor-react-native';
import StatusTag from './StatusTag';
import { plainOrder } from '../utils/home-week';
import { format } from '../utils/dates';
import { shortArea, dropSummary } from '../utils/order-steps';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

// ShipCode: place name + short area (district, province, postcode) on one line (mockup 3B)
const placeLine = (place) => (place ? { name: place.name ?? place.street1 ?? '', area: place.name ? shortArea(place) : '' } : null);

const POD = {
    signature: [PenNib, 'Signature'],
    photo: [Camera, 'Photo'],
    scan: [QrCode, 'Scan QR'],
    qr_code: [QrCode, 'Scan QR'],
};

/** A job in the jobs list: status, tracking no., time, pickup → drop-off and the proof it needs. */
const JobListCard = ({ order: input, onPress }) => {
    const order = plainOrder(input) ?? {};
    const payload = order.payload ?? {};
    const waypoints = payload.waypoints ?? [];
    const pickup = placeLine(payload.pickup ?? waypoints[0]);
    const dropoff = placeLine(payload.dropoff ?? waypoints[waypoints.length - 1]);
    const multi = dropSummary(order);
    const when = order.scheduled_at ?? order.created_at;
    const [PodIcon, podLabel] = order.pod_required ? (POD[order.pod_method] ?? [Package, 'Proof of delivery']) : [null, null];

    return (
        <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed ? { opacity: 0.9 } : null]} accessibilityRole='button' testID={`job-card-${order.id}`}>
            <View style={styles.top}>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.titleRow}>
                        <Text color={BRAND.navy} fontSize={16} fontWeight='700' numberOfLines={1} flexShrink={1}>
                            {order.tracking_number?.tracking_number ?? order.tracking ?? order.id}
                        </Text>
                        {multi ? (
                            <View style={styles.countTag}>
                                <Text color='#fff' fontSize={12} fontWeight='700'>
                                    {tr('{n} drops', { n: multi.total })}
                                </Text>
                            </View>
                        ) : null}
                    </View>
                    {when ? (
                        <Text color={BRAND.textSecondary} fontSize={13}>
                            {format(new Date(when), 'd MMM yyyy HH:mm')}
                        </Text>
                    ) : null}
                </View>
                <StatusTag status={order.status} />
            </View>
            {multi ? (
                <View style={{ gap: 6 }}>
                    {multi.pickup ? (
                        <View style={styles.stop}>
                            <View style={[styles.dot, { borderRadius: 5, backgroundColor: multi.pickup.done ? BRAND.green : BRAND.navy }]} />
                            <Text color={BRAND.navy} fontSize={14} numberOfLines={1} flex={1}>
                                <Text color={multi.pickup.done ? BRAND.textSecondary : BRAND.navy} fontSize={14} fontWeight='600' textDecorationLine={multi.pickup.done ? 'line-through' : 'none'}>
                                    {multi.pickup.place?.name ?? multi.pickup.place?.street1}
                                </Text>
                                {multi.pickup.done ? (
                                    <Text color={BRAND.green} fontSize={13}>{`  · ${tr('Picked up')}`}</Text>
                                ) : (
                                    <Text color={BRAND.textSecondary} fontSize={13}>{`  · ${shortArea(multi.pickup.place)}`}</Text>
                                )}
                            </Text>
                        </View>
                    ) : null}
                    <View style={styles.stop}>
                        <View style={styles.numberBox}>
                            <Text color='#fff' fontSize={11} fontWeight='700'>
                                {multi.nextDrop.number}
                            </Text>
                        </View>
                        <Text color={BRAND.navy} fontSize={14} numberOfLines={1} flex={1}>
                            <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                                {multi.nextDrop.place?.name ?? multi.nextDrop.place?.street1}
                            </Text>
                            <Text color={BRAND.textSecondary} fontSize={13}>{`  · ${shortArea(multi.nextDrop.place)}`}</Text>
                        </Text>
                    </View>
                    <View style={[styles.stop, { paddingLeft: 17 }]} testID='job-card-drops'>
                        <View style={styles.dropDots}>
                            {multi.drops.slice(0, 8).map((drop) => (
                                <View
                                    key={drop.number}
                                    style={[styles.dropDot, drop.done ? styles.dropDone : drop === multi.nextDrop ? styles.dropNow : styles.dropLater]}
                                >
                                    <Text fontSize={11} fontWeight='700' color={drop.done || drop === multi.nextDrop ? '#fff' : BRAND.textSecondary}>
                                        {drop.done ? '✓' : drop.number}
                                    </Text>
                                </View>
                            ))}
                        </View>
                        <Text color={BRAND.textSecondary} fontSize={13} numberOfLines={1} flexShrink={1}>
                            {tr('Delivered {done} of {total}', { done: multi.doneCount, total: multi.total })}
                        </Text>
                    </View>
                </View>
            ) : (
            <View style={{ gap: 6 }}>
                {pickup ? (
                    <View style={styles.stop}>
                        <View style={[styles.dot, { borderRadius: 5, backgroundColor: BRAND.navy }]} />
                        <Text color={BRAND.navy} fontSize={14} numberOfLines={1} flex={1}>
                            <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                                {pickup.name}
                            </Text>
                            {pickup.area ? (
                                <Text color={BRAND.textSecondary} fontSize={13}>
                                    {`  · ${pickup.area}`}
                                </Text>
                            ) : null}
                        </Text>
                    </View>
                ) : null}
                {dropoff ? (
                    <View style={styles.stop}>
                        <View style={[styles.dot, { borderRadius: 2, backgroundColor: BRAND.orange }]} />
                        <Text color={BRAND.navy} fontSize={14} numberOfLines={1} flex={1}>
                            <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                                {dropoff.name}
                            </Text>
                            {dropoff.area ? (
                                <Text color={BRAND.textSecondary} fontSize={13}>
                                    {`  · ${dropoff.area}`}
                                </Text>
                            ) : null}
                        </Text>
                    </View>
                ) : null}
            </View>
            )}
            <View style={styles.bottom}>
                {PodIcon ? (
                    <View style={styles.pod}>
                        <PodIcon size={16} color={BRAND.textSecondary} />
                        <Text color={BRAND.textSecondary} fontSize={13}>
                            {tr(podLabel)}
                        </Text>
                    </View>
                ) : (
                    <View />
                )}
                <CaretRight size={18} color={BRAND.textSecondary} />
            </View>
        </Pressable>
    );
};

const styles = StyleSheet.create({
    card: { backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, padding: 14, gap: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dot: { width: 9, height: 9 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    countTag: { backgroundColor: BRAND.navy, borderRadius: BRAND.tagRadius, paddingHorizontal: 6, paddingVertical: 1 },
    numberBox: { width: 16, height: 16, marginHorizontal: -3.5, borderRadius: 2, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    dropDots: { flexDirection: 'row', gap: 4 },
    dropDot: { width: 20, height: 20, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
    dropDone: { backgroundColor: BRAND.green },
    dropNow: { backgroundColor: BRAND.orange },
    dropLater: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: BRAND.navyMuted },
    bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    pod: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});

export default JobListCard;
