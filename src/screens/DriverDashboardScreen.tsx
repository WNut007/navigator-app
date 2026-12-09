import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRight, CalendarBlank, CaretLeft, CaretRight, Clock, CloudSlash, Package, XCircle } from 'phosphor-react-native';
import { toast } from '@backpackapp-io/react-native-toast';
import { useAuth } from '../contexts/AuthContext';
import { useOrderManager } from '../contexts/OrderManagerContext';
import { buildWeek, orderSummary, orderDay, plainOrder } from '../utils/home-week';
import { nextJob, todayStats } from '../utils/home-today';
import { NextJobCard, TodayCard } from '../components/HomeToday';
import EmptyState from '../components/EmptyState';
import { format, addDays } from '../utils/dates';
import { titleize } from '../utils/format';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const HERO_HEIGHT = 300;

const initials = (name) =>
    String(name ?? '')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0))
        .join('')
        .toUpperCase();

const Avatar = ({ uri, name, size }) => {
    const [failed, setFailed] = useState(false);
    if (uri && !failed) {
        return <Image source={{ uri }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityLabel={name} />;
    }
    return (
        <View style={[styles.initials, { width: size, height: size, borderRadius: size / 2 }]}>
            <Text color='#fff' fontWeight='700' fontSize={size * 0.36}>
                {initials(name) || '?'}
            </Text>
        </View>
    );
};

const DayButton = ({ day, selected, onPress }) => (
    <Pressable onPress={onPress} style={[styles.day, selected ? styles.daySelected : null]} accessibilityRole='button' accessibilityState={{ selected }} testID={`day-${day.key}`}>
        <Text color={selected ? BRAND.orangeText : '#fff'} fontSize={13} fontWeight={selected ? '700' : '500'}>
            {day.weekday}
        </Text>
        <View style={[styles.dayNumber, selected ? { backgroundColor: BRAND.orange } : null]}>
            <Text color={selected ? '#fff' : BRAND.navy} fontSize={15} fontWeight='700'>
                {day.day}
            </Text>
            {day.count > 0 && !selected ? <View style={styles.dayDot} /> : null}
        </View>
    </Pressable>
);

const JobCard = ({ order, onPress }) => {
    const summary = orderSummary(order);
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed ? { opacity: 0.9 } : null]} accessibilityRole='button' testID={`job-${summary.id}`}>
            <View style={styles.cardRow}>
                <View style={styles.cardIcon}>
                    <Package size={22} color={BRAND.orangeText} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text color={BRAND.textSecondary} fontSize={13} numberOfLines={1}>
                        {summary.trackingNumber} · {tr(titleize(summary.status))}
                    </Text>
                    <Text color={BRAND.navy} fontSize={17} fontWeight='700' numberOfLines={1}>
                        {summary.goingTo === 'pickup' ? tr('Pick up at {place}', { place: summary.place ?? '-' }) : tr('Deliver to {place}', { place: summary.place ?? '-' })}
                    </Text>
                </View>
                <View style={styles.arrow}>
                    <ArrowRight size={20} color={BRAND.navy} />
                </View>
            </View>
            {summary.scheduledAt ? (
                <View style={styles.chips}>
                    <View style={styles.chip}>
                        <CalendarBlank size={16} color={BRAND.orangeText} />
                        <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                            {format(summary.scheduledAt, 'd MMM yyyy')}
                        </Text>
                    </View>
                    <View style={styles.chip}>
                        <Clock size={16} color={BRAND.orangeText} />
                        <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                            {format(summary.scheduledAt, 'HH:mm')}
                        </Text>
                    </View>
                </View>
            ) : null}
        </Pressable>
    );
};

/**
 * ShipCode home: greeting, driver card (orange, photo, online switch) with the week on frosted glass, and the
 * selected day's jobs.
 */
const DriverDashboardScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { driver, isOnline, toggleOnline, isUpdating } = useAuth();
    const { allActiveOrders, allRecentOrders, isFetchingActiveOrders, activeOrdersError, reloadActiveOrders, reloadRecentOrders } = useOrderManager();
    const todayKey = format(new Date(), 'yyyy-MM-dd');
    const [selectedKey, setSelectedKey] = useState(todayKey);
    const [weekAnchor, setWeekAnchor] = useState(new Date());

    const name = driver?.getAttribute?.('name') ?? '';
    const firstName = name.split(/\s+/)[0] || name;
    const photo = driver?.getAttribute?.('photo_url');
    const vehicle = driver?.getAttribute?.('vehicle.plate_number') ?? driver?.getAttribute?.('vehicle_name') ?? driver?.getAttribute?.('vehicle.name');

    const week = useMemo(() => buildWeek(weekAnchor, allActiveOrders), [weekAnchor, allActiveOrders]);
    // finished jobs leave the active list: the recent list brings today's completed ones for the counts
    useEffect(() => {
        reloadRecentOrders?.({}, { setLoadingFlag: false });
    }, [driver?.id]);
    const current = useMemo(() => nextJob(allActiveOrders), [allActiveOrders]);
    const stats = useMemo(() => todayStats([...(allActiveOrders ?? []), ...(allRecentOrders ?? [])], todayKey), [allActiveOrders, allRecentOrders, todayKey]);
    const refresh = () => {
        reloadActiveOrders();
        reloadRecentOrders?.({}, { setLoadingFlag: false });
    };

    const dayOrders = useMemo(() => (allActiveOrders ?? []).filter((order) => orderDay(order) === selectedKey), [allActiveOrders, selectedKey]);

    const handleToggleOnline = useCallback(async () => {
        try {
            await toggleOnline(!isOnline);
        } catch (error) {
            toast.error(error?.message ?? tr('Could not change your online status. Please try again.'));
        }
    }, [isOnline, toggleOnline]);

    const openOrder = (order) => navigation.navigate('DriverTaskTab', { screen: 'Order', params: { order: plainOrder(order) } });
    const moveWeek = (days) => setWeekAnchor((date) => addDays(date, days));
    const listTitle = selectedKey === todayKey ? tr("Today's jobs") : tr('Jobs on {date}', { date: format(new Date(`${selectedKey}T00:00:00`), 'd MMM') });

    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: BRAND.background }}
            contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 24, gap: 14 }}
            refreshControl={<RefreshControl refreshing={isFetchingActiveOrders} onRefresh={refresh} colors={[BRAND.orange]} />}
        >
            <View style={styles.greeting}>
                <View style={styles.logoBox}>
                    <Image source={require('../../assets/images/shipcode-mark-white.png')} style={styles.logoMark} accessibilityLabel='ShipCode' />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text color={BRAND.navy} fontSize={20} fontWeight='700' numberOfLines={1}>
                        {tr('Hello {name}', { name: firstName })}
                    </Text>
                    <Text color={BRAND.textSecondary} fontSize={14} numberOfLines={1}>
                        {format(new Date(), 'EEEE d MMM yyyy')}
                    </Text>
                </View>
                <Avatar uri={photo} name={name} size={44} />
            </View>

            <View style={styles.hero}>
                <LinearGradient colors={BRAND.heroGradient} start={{ x: 0, y: 0.35 }} end={{ x: 1, y: 0.65 }} style={StyleSheet.absoluteFill} />
                <View style={styles.heroGlow} />
                {photo ? (
                    <View style={styles.photoWrap} pointerEvents='none'>
                        <Image source={{ uri: photo }} style={styles.photo} />
                        {/* blend the photo into the card: fade its left and bottom edges */}
                        <LinearGradient colors={['#DE6019', 'rgba(222,96,25,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 0.45, y: 0.5 }} style={StyleSheet.absoluteFill} />
                        <LinearGradient colors={['rgba(240,120,50,0)', '#EF7832']} start={{ x: 0.5, y: 0.75 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
                    </View>
                ) : null}
                <View style={styles.heroText}>
                    <Pressable
                        onPress={handleToggleOnline}
                        disabled={isUpdating}
                        style={[styles.onlineTag, { opacity: isUpdating ? 0.7 : 1 }]}
                        accessibilityRole='switch'
                        accessibilityState={{ checked: !!isOnline }}
                        testID='online-toggle'
                    >
                        {isUpdating ? <Spinner size='small' color='#fff' /> : <View style={[styles.onlineDot, { backgroundColor: isOnline ? '#4ADE80' : '#CBD5E1' }]} />}
                        <Text color='#fff' fontSize={13} fontWeight='600'>
                            {isOnline ? tr('Driver · online') : tr('Driver · offline (tap to go online)')}
                        </Text>
                    </Pressable>
                    <Text color='#fff' fontSize={26} fontWeight='700' numberOfLines={2} maxWidth={photo ? 200 : undefined}>
                        {name}
                    </Text>
                    {vehicle ? (
                        <Text color='#fff' fontSize={14}>
                            {tr('Vehicle {plate}', { plate: vehicle })}
                        </Text>
                    ) : null}
                </View>

                <View style={styles.glass}>
                    <View style={styles.weekHeader}>
                        <Pressable onPress={() => moveWeek(-7)} style={styles.weekArrow} accessibilityRole='button' accessibilityLabel={tr('Previous week')}>
                            <CaretLeft size={18} color='#fff' weight='bold' />
                        </Pressable>
                        <Text color='#fff' fontSize={15} fontWeight='600'>
                            {format(week[3].date, 'LLLL yyyy')}
                        </Text>
                        <Pressable onPress={() => moveWeek(7)} style={styles.weekArrow} accessibilityRole='button' accessibilityLabel={tr('Next week')}>
                            <CaretRight size={18} color='#fff' weight='bold' />
                        </Pressable>
                    </View>
                    <View style={styles.days}>
                        {week.map((day) => (
                            <DayButton key={day.key} day={day} selected={day.key === selectedKey} onPress={() => setSelectedKey(day.key)} />
                        ))}
                    </View>
                </View>
            </View>

            {current ? (
                <>
                    <Text style={styles.sectionTitle}>{tr('Next job')}</Text>
                    <NextJobCard job={current} vehicle={vehicle} onPress={() => openOrder(current.order)} />
                </>
            ) : null}

            {stats.jobs.total ? (
                <>
                    <Text style={styles.sectionTitle}>{tr('Today')}</Text>
                    <TodayCard stats={stats} />
                </>
            ) : null}

            <View style={styles.listHeader}>
                <Text color={BRAND.navy} fontSize={18} fontWeight='700'>
                    {listTitle}
                </Text>
                <View style={styles.countTag}>
                    <Text color='#fff' fontSize={13} fontWeight='700'>
                        {dayOrders.length}
                    </Text>
                </View>
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => navigation.navigate('DriverTaskTab')} accessibilityRole='button'>
                    <Text color={BRAND.orangeText} fontSize={15} fontWeight='600' textDecorationLine='underline'>
                        {tr('See all')}
                    </Text>
                </Pressable>
            </View>

            {isFetchingActiveOrders && !dayOrders.length ? (
                <View style={styles.empty}>
                    <Spinner color={BRAND.orange} />
                    <Text color={BRAND.textSecondary}>{tr('Loading jobs...')}</Text>
                </View>
            ) : dayOrders.length ? (
                dayOrders.map((order) => <JobCard key={order.id} order={order} onPress={() => openOrder(order)} />)
            ) : activeOrdersError ? (
                <EmptyState
                    icon={CloudSlash}
                    tone='error'
                    title={tr('Could not load jobs')}
                    note={tr('Could not reach the server. Check the internet and try again.')}
                    actionLabel={tr('Try again')}
                    onAction={refresh}
                    testID='home-jobs-error'
                />
            ) : !isOnline ? (
                <EmptyState
                    icon={XCircle}
                    title={selectedKey === todayKey ? tr('No jobs today') : tr('No jobs on {date}', { date: format(new Date(`${selectedKey}T00:00:00`), 'd MMM') })}
                    note={tr('You are offline. Go online so the office can send you jobs.')}
                    actionLabel={tr('Go online')}
                    onAction={handleToggleOnline}
                    busy={isUpdating}
                    testID='home-jobs-offline'
                />
            ) : (
                <EmptyState
                    icon={CalendarBlank}
                    title={selectedKey === todayKey ? tr('No jobs today') : tr('No jobs on {date}', { date: format(new Date(`${selectedKey}T00:00:00`), 'd MMM') })}
                    note={tr('Pick another day in the week strip above, or pull down to refresh.')}
                    testID='home-jobs-empty'
                />
            )}
        </ScrollView>
    );
};

const styles = StyleSheet.create({
    greeting: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    initials: { backgroundColor: BRAND.navy, alignItems: 'center', justifyContent: 'center' },
    logoBox: { width: 44, height: 44, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, overflow: 'hidden' },
    // the splash logo file has wide margins: show only the mark (same crop as the login screen, scaled)
    logoMark: { position: 'absolute', width: 101, height: 101, left: -29, top: -27 },
    sectionTitle: { fontFamily: 'Anuphan', fontSize: 15, fontWeight: '600', color: BRAND.textSecondary, marginBottom: -6 },
    hero: { minHeight: HERO_HEIGHT, borderRadius: BRAND.radius, overflow: 'hidden' },
    heroGlow: { position: 'absolute', right: -60, top: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,255,255,0.10)' },
    photoWrap: { position: 'absolute', right: 0, top: 0, width: 176, height: 192 },
    photo: { width: '100%', height: '100%', resizeMode: 'cover' },
    // text and week strip flow down the card, so a long name (2 lines) pushes the week down instead of under it
    heroText: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 14, gap: 8, alignItems: 'flex-start' },
    onlineTag: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 32,
        paddingHorizontal: 10,
        borderRadius: BRAND.tagRadius,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.6)',
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    onlineDot: { width: 8, height: 8, borderRadius: 4 },
    // frosted glass look without a native blur: works the same on every Android phone
    glass: {
        marginTop: 'auto',
        marginHorizontal: 10,
        marginBottom: 10,
        padding: 10,
        gap: 8,
        borderRadius: BRAND.radius,
        backgroundColor: 'rgba(255,255,255,0.16)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.35)',
    },
    weekHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    weekArrow: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
    days: { flexDirection: 'row', gap: 4 },
    day: {
        flex: 1,
        height: 74,
        borderRadius: BRAND.radius,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.35)',
        backgroundColor: 'rgba(255,255,255,0.12)',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
    daySelected: { backgroundColor: '#fff', borderColor: '#fff' },
    dayNumber: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    dayDot: { position: 'absolute', right: -1, top: -1, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFD7BD' },
    listHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
    countTag: { minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: BRAND.tagRadius, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    card: { backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, padding: 14, gap: 12 },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    cardIcon: { width: 44, height: 44, borderRadius: BRAND.radius, backgroundColor: BRAND.orangeSoft, alignItems: 'center', justifyContent: 'center' },
    arrow: { width: 44, height: 44, borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, alignItems: 'center', justifyContent: 'center' },
    chips: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 8, borderRadius: BRAND.radius, backgroundColor: BRAND.background },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    empty: { alignItems: 'center', gap: 8, paddingVertical: 24 },
});

export default DriverDashboardScreen;
