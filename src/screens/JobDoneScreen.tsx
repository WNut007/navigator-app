import React, { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from 'tamagui';
import { CheckCircle } from 'phosphor-react-native';
import { useOrderManager } from '../contexts/OrderManagerContext';
import { plainOrder } from '../utils/home-week';
import { format } from '../utils/dates';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';
import useBottomGap from '../hooks/use-bottom-gap';

const POD_NAMES = { signature: 'Signature', photo: 'Photo', scan: 'QR code', qr_code: 'QR code' };

/**
 * ShipCode: shown after the last step of a job. Offers the next job straight away.
 */
const JobDoneScreen = ({ route }) => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const bottomGap = useBottomGap();
    const { allActiveOrders = [] } = useOrderManager();
    const order = route.params?.order ?? {};
    const proofMethod = route.params?.proofMethod ?? (order.pod_required ? order.pod_method : null);
    const dropoff = order.payload?.dropoff ?? order.payload?.waypoints?.[order.payload.waypoints.length - 1];
    const trackingNumber = order.tracking_number?.tracking_number ?? order.id;

    const nextJobs = useMemo(
        () => (allActiveOrders ?? []).map(plainOrder).filter((job) => job?.id && job.id !== order.id && !['completed', 'canceled'].includes(job.status)),
        [allActiveOrders, order.id]
    );

    const rows = [
        [tr('Recipient'), order.customer?.name],
        [tr('Proof'), proofMethod ? tr(POD_NAMES[proofMethod] ?? proofMethod) : null],
        [tr('Delivered to'), dropoff?.name ?? dropoff?.street1],
    ].filter(([, value]) => value);

    const backToJobs = () => {
        if (navigation.canGoBack()) navigation.popToTop();
        else navigation.navigate('DriverTaskTab', { screen: 'DriverOrderManagement' });
    };

    return (
        <View style={[styles.page, { paddingTop: insets.top + 40, paddingBottom: bottomGap }]}>
            <View style={styles.center}>
                <CheckCircle size={96} color={BRAND.green} weight='fill' />
                <Text color={BRAND.navy} fontSize={30} fontWeight='700'>
                    {tr('Delivered successfully')}
                </Text>
                <Text color={BRAND.textSecondary} fontSize={16}>
                    {trackingNumber} · {format(new Date(), 'd MMM yyyy HH:mm')}
                </Text>
            </View>

            {rows.length ? (
                <View style={styles.card}>
                    {rows.map(([label, value], index) => (
                        <View key={label} style={[styles.row, index < rows.length - 1 ? styles.divider : null]}>
                            <Text color={BRAND.textSecondary} fontSize={15} width={96}>
                                {label}
                            </Text>
                            <Text color={BRAND.navy} fontSize={16} fontWeight='600' flex={1}>
                                {value}
                            </Text>
                        </View>
                    ))}
                </View>
            ) : null}

            <View style={styles.flex} />

            <View style={styles.actions}>
                {nextJobs.length ? (
                    <Pressable
                        onPress={() => navigation.replace('Order', { order: nextJobs[0] })}
                        style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}
                        accessibilityRole='button'
                        testID='done-next-job'
                    >
                        <Text color='#fff' fontSize={18} fontWeight='700'>
                            {tr('Next job ({n})', { n: nextJobs.length })}
                        </Text>
                    </Pressable>
                ) : null}
                <Pressable onPress={backToJobs} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.85 }]} accessibilityRole='button' testID='done-back'>
                    <Text color={BRAND.navy} fontSize={18} fontWeight='700'>
                        {tr('Back to jobs')}
                    </Text>
                </Pressable>
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    page: { flex: 1, backgroundColor: BRAND.background, paddingHorizontal: 16, gap: 24 },
    center: { alignItems: 'center', gap: 8 },
    card: { backgroundColor: '#fff', borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, paddingHorizontal: 16 },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 8 },
    divider: { borderBottomWidth: 1, borderBottomColor: BRAND.border },
    actions: { gap: 10 },
    primary: { height: 56, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    secondary: { height: 56, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});

export default JobDoneScreen;
