import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { FlatList, RefreshControl, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { CalendarBlank, ClipboardText, ClockCounterClockwise, CloudSlash, MagnifyingGlass, QrCode, X } from 'phosphor-react-native';
import { toast } from '@backpackapp-io/react-native-toast';
import { format } from '../utils/dates';
import { useOrderManager } from '../contexts/OrderManagerContext';
import { useNotification } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import useSocketClusterClient from '../hooks/use-socket-cluster-client';
import JobListCard from '../components/JobListCard';
import EmptyState from '../components/EmptyState';
import { QrCodeScanner } from '../components/QrCodeScanner';
import { groupJobs, matchesQuery } from '../utils/job-search';
import { plainOrder } from '../utils/home-week';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

// Upstream had 6000 * n here, i.e. every 30 s / 90 s instead of the minutes the names say
const REFRESH_NEARBY_ORDERS_MS = 60000 * 5; // 5 mins
const REFRESH_ORDERS_MS = 60000 * 15; // 15 mins

/**
 * ShipCode jobs list: search (tracking no., house no., name), scan a parcel to open its job, and tabs for
 * today / upcoming / history.
 */
const DriverOrderManagementScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const listenerRef = useRef();
    const { driver } = useAuth();
    const {
        allActiveOrders,
        allRecentOrders,
        reloadCurrentOrders,
        reloadActiveOrders,
        reloadRecentOrders,
        isFetchingCurrentOrders,
        isFetchingRecentOrders,
        activeOrdersError,
        recentOrdersError,
        reloadNearbyOrders,
    } = useOrderManager();
    const { listen } = useSocketClusterClient();
    const { addNotificationListener, removeNotificationListener } = useNotification();

    useEffect(() => {
        const handlePushNotification = async (notification, action) => {
            const { payload } = notification;
            const id = payload.id;
            const type = payload.type;

            // If any order related push notification comes just reload current orders
            if (typeof id === 'string' && id.startsWith('order_')) {
                reloadCurrentOrders();
            }
        };

        addNotificationListener(handlePushNotification);

        return () => {
            removeNotificationListener(handlePushNotification);
        };
    }, [addNotificationListener, removeNotificationListener]);

    useFocusEffect(
        useCallback(() => {
            const handleReloadNearbyOrders = () => {
                reloadNearbyOrders({}, { setLoadingFlag: false });
            };

            // ShipCode: the driver API has no nearby (ad-hoc) orders, so don't poll for them: each
            // empty reload re-rendered the list and made it jump back while scrolling
            void handleReloadNearbyOrders;
            void REFRESH_NEARBY_ORDERS_MS;
            return () => {};
        }, [])
    );

    // ShipCode: one request when the tab gets focus (the day's orders are derived from the active orders,
    // so changing the date needs no request), then a silent refresh every REFRESH_ORDERS_MS
    const reloadActiveOrdersRef = useRef(reloadActiveOrders);
    reloadActiveOrdersRef.current = reloadActiveOrders;
    useFocusEffect(
        useCallback(() => {
            reloadActiveOrdersRef.current();

            const interval = setInterval(() => reloadActiveOrdersRef.current({}, { setLoadingFlag: false }), REFRESH_ORDERS_MS);
            return () => clearInterval(interval);
        }, [])
    );

    useFocusEffect(
        useCallback(() => {
            const listenForOrderUpdates = async () => {
                const listener = await listen(`driver.${driver.id}`, ({ event }) => {
                    if (typeof event === 'string' && event === 'order.ready') {
                        reloadCurrentOrders();
                    }
                    if (typeof event === 'string' && event === 'order.ping') {
                        reloadNearbyOrders();
                    }
                });
                if (listener) {
                    listenerRef.current = listener;
                }
            };

            listenForOrderUpdates();

            return () => {
                if (listenerRef.current) {
                    listenerRef.current.stop();
                }
            };
        }, [listen, driver.id])
    );

    const [tab, setTab] = useState('today');
    const [query, setQuery] = useState('');
    const [isScanning, setIsScanning] = useState(false);
    const todayKey = format(new Date(), 'yyyy-MM-dd');
    const groups = useMemo(() => groupJobs(allActiveOrders, allRecentOrders, todayKey), [allActiveOrders, allRecentOrders, todayKey]);
    const searching = query.trim().length > 0;
    // While searching, look through every tab so the driver need not know where the job is
    const listData = useMemo(() => {
        if (!searching) return groups[tab];
        return [...groups.today, ...groups.upcoming, ...groups.history].filter((order) => matchesQuery(order, query));
    }, [groups, tab, query, searching]);

    const openOrder = useCallback((order) => navigation.navigate('Order', { order: plainOrder(order) }), [navigation]);

    const selectTab = (key) => {
        setTab(key);
        if (key === 'history') reloadRecentOrders();
    };

    // Opened from Account > Job history: start on that tab
    const route = useRoute();
    const requestedTab = route?.params?.segment;
    useEffect(() => {
        if (requestedTab && ['today', 'upcoming', 'history'].includes(requestedTab)) {
            selectTab(requestedTab);
            navigation.setParams({ segment: undefined });
        }
    }, [requestedTab]);

    const handleScan = useCallback(
        (code) => {
            const value = String(code?.value ?? code ?? '').trim();
            setIsScanning(false);
            if (!value) return;
            setQuery(value);
            const matches = [...groups.today, ...groups.upcoming, ...groups.history].filter((order) => matchesQuery(order, value));
            if (matches.length === 1) openOrder(matches[0]);
            else if (!matches.length) toast.error(tr('No job matches the scanned code {code}', { code: value }));
        },
        [groups, openOrder]
    );

    const refreshing = tab === 'history' && !searching ? isFetchingRecentOrders : isFetchingCurrentOrders;
    const onRefresh = tab === 'history' && !searching ? () => reloadRecentOrders() : () => reloadActiveOrders();
    const tabs = [
        ['today', tr('Today ({n})', { n: groups.today.length })],
        ['upcoming', tr('Upcoming ({n})', { n: groups.upcoming.length })],
        ['history', tr('History')],
    ];

    // 4G: an icon box for each empty case instead of a plain line (and a retry when the load failed)
    const loadError = tab === 'history' && !searching ? recentOrdersError : activeOrdersError;
    const Empty = () => {
        if (refreshing) {
            return (
                <View style={styles.empty}>
                    <Spinner color={BRAND.orange} />
                    <Text color={BRAND.textSecondary} textAlign='center'>
                        {tr('Loading jobs...')}
                    </Text>
                </View>
            );
        }
        const box = (props) => (
            <View style={styles.emptyWrap}>
                <EmptyState {...props} />
            </View>
        );
        if (searching) {
            return box({
                icon: MagnifyingGlass,
                title: tr('No job matches "{q}"', { q: query.trim() }),
                note: tr('Try the tracking no., house no., place, customer name or phone.'),
                actionLabel: tr('Clear search'),
                onAction: () => setQuery(''),
                testID: 'jobs-empty-search',
            });
        }
        if (loadError) {
            return box({
                icon: CloudSlash,
                tone: 'error',
                title: tr('Could not load jobs'),
                note: tr('Could not reach the server. Check the internet and try again.'),
                actionLabel: tr('Try again'),
                onAction: onRefresh,
                testID: 'jobs-error',
            });
        }
        if (tab === 'history')
            return box({ icon: ClockCounterClockwise, title: tr('No finished jobs yet'), note: tr('Jobs you have delivered are kept here.'), testID: 'jobs-empty-history' });
        if (tab === 'upcoming') return box({ icon: CalendarBlank, title: tr('No upcoming jobs yet'), note: tr('Jobs for the next days show here.'), testID: 'jobs-empty-upcoming' });
        return box({ icon: ClipboardText, title: tr('No jobs today'), note: tr('New jobs from the office show here. Pull down to refresh.'), testID: 'jobs-empty-today' });
    };

    return (
        <View style={{ flex: 1, backgroundColor: BRAND.background }}>
            <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
                <Text color={BRAND.navy} fontSize={22} fontWeight='700' flex={1}>
                    {tr('Jobs')}
                </Text>
                <Text color={BRAND.textSecondary} fontSize={14}>
                    {format(new Date(), 'EEEE d MMM yyyy')}
                </Text>
            </View>
            <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                    <MagnifyingGlass size={20} color={BRAND.textSecondary} />
                    <TextInput
                        value={query}
                        onChangeText={setQuery}
                        placeholder={tr('Search tracking no., house no., name')}
                        placeholderTextColor='#8A94A3'
                        returnKeyType='search'
                        autoCorrect={false}
                        style={styles.searchInput}
                        accessibilityLabel={tr('Search jobs')}
                        testID='job-search'
                    />
                    {searching ? (
                        <Pressable onPress={() => setQuery('')} accessibilityRole='button' accessibilityLabel={tr('Clear search')} style={styles.clear}>
                            <X size={18} color={BRAND.textSecondary} />
                        </Pressable>
                    ) : null}
                </View>
                <Pressable onPress={() => setIsScanning(true)} style={styles.scanButton} accessibilityRole='button' accessibilityLabel={tr('Scan a parcel to find its job')}>
                    <QrCode size={24} color={BRAND.orangeText} />
                </Pressable>
            </View>
            {!searching ? (
                <View style={styles.segment}>
                    {tabs.map(([key, label], index) => (
                        <Pressable
                            key={key}
                            onPress={() => selectTab(key)}
                            style={[styles.segmentItem, index > 0 ? styles.segmentDivider : null, tab === key ? styles.segmentActive : null]}
                            accessibilityRole='tab'
                            accessibilityState={{ selected: tab === key }}
                            testID={`tab-${key}`}
                        >
                            <Text color={tab === key ? '#fff' : BRAND.navy} fontSize={15} fontWeight={tab === key ? '600' : '400'}>
                                {label}
                            </Text>
                        </Pressable>
                    ))}
                </View>
            ) : (
                <Text color={BRAND.textSecondary} fontSize={14} px={20} pt={12}>
                    {tr('{n} jobs found', { n: listData.length })}
                </Text>
            )}
            <FlatList
                data={listData}
                keyExtractor={(order, index) => `${order.id}_${index}`}
                renderItem={({ item }) => <JobListCard order={item} onPress={() => openOrder(item)} />}
                contentContainerStyle={{ padding: 16, paddingTop: 12, gap: 10, flexGrow: 1 }}
                keyboardShouldPersistTaps='handled'
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[BRAND.orange]} tintColor={BRAND.orange} />}
                ListEmptyComponent={<Empty />}
            />
            <Modal visible={isScanning} animationType='slide' onRequestClose={() => setIsScanning(false)}>
                <View style={{ flex: 1, backgroundColor: '#111827' }}>
                    {/* fill the whole screen so the frame sits in the middle, not at the top under the header */}
                    {isScanning ? (
                        <View style={StyleSheet.absoluteFill} testID='scan-camera'>
                            <QrCodeScanner onScan={handleScan} fullScreen />
                        </View>
                    ) : null}
                    <View style={[styles.scanHeader, { paddingTop: insets.top + 8 }]}>
                        <Pressable onPress={() => setIsScanning(false)} style={styles.scanClose} accessibilityRole='button' accessibilityLabel={tr('Close')}>
                            <X size={24} color='#fff' />
                        </Pressable>
                        <Text color='#fff' fontSize={18} fontWeight='700'>
                            {tr('Scan a parcel to find its job')}
                        </Text>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: BRAND.border },
    searchRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 12 },
    searchBox: {
        flex: 1,
        height: 48,
        borderWidth: 1,
        borderColor: BRAND.border,
        borderRadius: BRAND.radius,
        backgroundColor: '#fff',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingLeft: 12,
    },
    searchInput: { flex: 1, height: '100%', fontFamily: 'Anuphan', fontSize: 15, color: BRAND.navy },
    clear: { width: 44, height: '100%', alignItems: 'center', justifyContent: 'center' },
    scanButton: { width: 48, height: 48, borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    segment: {
        flexDirection: 'row',
        marginHorizontal: 16,
        marginTop: 12,
        borderWidth: 1,
        borderColor: BRAND.border,
        borderRadius: BRAND.radius,
        overflow: 'hidden',
        backgroundColor: '#fff',
    },
    segmentItem: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' },
    segmentDivider: { borderLeftWidth: 1, borderLeftColor: BRAND.border },
    segmentActive: { backgroundColor: BRAND.navy },
    empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 24 },
    emptyWrap: { paddingHorizontal: 16, paddingTop: 16 },
    scanHeader: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingBottom: 8,
        backgroundColor: 'rgba(17,24,39,0.6)',
    },
    scanClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});

export default DriverOrderManagementScreen;
