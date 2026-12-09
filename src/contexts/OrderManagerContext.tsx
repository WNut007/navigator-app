import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'tamagui';
import { format, orderLocalDay } from '../utils/dates';
import { Order } from '@fleetbase/sdk';
import { useAuth } from './AuthContext';
import useFleetbase from '../hooks/use-fleetbase';
import useStorage from '../hooks/use-storage';
import { isArray } from '../utils';
import { toast } from '../utils/toast';
import { tr } from '../utils/tr';

function serializeCollection(collection) {
    return collection.map((resource) => resource.serialize());
}

function restoreCollection(collection, adapter) {
    return collection.map((json) => new Order(json, adapter));
}

const OrderManagerContext = createContext(null);

export const OrderManagerProvider: React.FC = ({ children }) => {
    const theme = useTheme();
    const { driver } = useAuth();
    const { fleetbase, adapter } = useFleetbase();
    const today = format(new Date(), 'yyyy-MM-dd HH:mm:ssXXX');

    // Current date is stored in provider state with default value of today.
    const [currentDate, setCurrentDate] = useState(today);

    // Local storage for caching orders
    const [allRecentOrders, setAllRecentOrders] = useStorage(`${driver?.id}_all_recent_orders`, []);
    const [allActiveOrders, setAllActiveOrders] = useStorage(`${driver?.id}_all_active_orders`, []);
    // These are adhoc orders available
    const [nearbyOrders, setNearbyOrders] = useStorage(`${driver?.id}_nearby_orders`, []);
    // ShipCode: the orders of a day are derived from the active orders. /driver/v1 has no per-day query
    // (the adapter fetched scope=active and filtered it anyway), so a second request returned the same list.
    const currentDay = currentDate.slice(0, 10);
    const todayDay = today.slice(0, 10);
    const currentOrders = useMemo(() => allActiveOrders.filter((order) => orderLocalDay(order) === currentDay), [allActiveOrders, currentDay]);
    const ordersToday = useMemo(() => allActiveOrders.filter((order) => orderLocalDay(order) === todayDay), [allActiveOrders, todayDay]);
    // Dismissed adhoc orders
    const [dismissedOrders, setDimissedOrders] = useState([]);

    const [isFetchingActiveOrders, setIsFetchingActiveOrders] = useState(false);
    const [isFetchingRecentOrders, setIsFetchingRecentOrders] = useState(false);
    // 4G: the last load failed (the screens show "could not load" + retry instead of an empty list)
    const [activeOrdersError, setActiveOrdersError] = useState<string | null>(null);
    const [recentOrdersError, setRecentOrdersError] = useState<string | null>(null);
    const [isFetchingNearbyOrders, setIsFetchingNearbyOrders] = useState(false);

    // Define statuses to exclude from active orders
    const nonActiveOrderStatuses = useMemo(() => new Set(['completed', 'created', 'canceled', 'order_canceled']), []);

    // Derive active orders from all recent orders
    const recentActiveOrders = useMemo(() => {
        return allRecentOrders.filter((order) => !nonActiveOrderStatuses.has(order.status));
    }, [allRecentOrders, nonActiveOrderStatuses]);

    // Create a marked dates array for calendar strip from active orders
    const activeOrderMarkedDates = useMemo(() => {
        // Group orders by formatted date string (e.g., "2025-03-06")
        const ordersGroupedByDate = allActiveOrders.reduce((acc, order) => {
            // ShipCode: mark the same day the order is listed under (scheduled, else created)
            const dateKey = orderLocalDay(order);
            if (!dateKey) {
                return acc;
            }
            if (!acc[dateKey]) {
                acc[dateKey] = [];
            }
            acc[dateKey].push(order);
            return acc;
        }, {});

        // Map each group into the required format
        return Object.entries(ordersGroupedByDate).map(([date, orders]) => ({
            date: new Date(date),
            dots: orders.map(() => ({
                color: theme['$red-600'].val,
                // You can optionally add selectedColor here if needed
            })),
        }));
    }, [allActiveOrders, theme]);

    // Generic function to query orders from Fleetbase API
    const queryOrders = useCallback(
        async (params = {}, setIsFetching) => {
            if (!fleetbase) return;
            if (setIsFetching) setIsFetching(true);
            // params.with_tracker_data = true;
            params.sort = '-created_at';
            try {
                const orders = await fleetbase.orders.query(params);
                return orders;
            } catch (error) {
                console.warn('Error fetching orders:', error);
                throw error;
            } finally {
                if (setIsFetching) setIsFetching(false);
            }
        },
        [fleetbase]
    );

    // Refs to ensure orders are loaded only once per driver session
    const hasLoadedActiveRef = useRef(false);
    const hasLoadedRecentRef = useRef(false);
    const hasLoadedNearbyRef = useRef(false);

    // Refs to hold in-flight promises to guard against duplicate requests
    const activeOrdersPromiseRef = useRef<Promise<any> | null>(null);
    const recentOrdersPromiseRef = useRef<Promise<any> | null>(null);
    const nearbyOrdersPromiseRef = useRef<Promise<any> | null>(null);

    // Fetch active orders. One request at a time: a caller that arrives while a fetch is running shares
    // it (on open, the provider and the Orders screen both ask: that used to be 4 identical requests).
    // options.force refetches even when already loaded; options.setLoadingFlag=false is a background poll.
    const fetchActiveOrders = useCallback(
        async (params: Record<string, any> = {}, options: { force?: boolean; setLoadingFlag?: boolean } = {}) => {
            if (!driver || !fleetbase) return;
            if (activeOrdersPromiseRef.current) return activeOrdersPromiseRef.current;
            if (hasLoadedActiveRef.current && !options.force) return;
            const setLoadingFlag = options.setLoadingFlag ?? true;
            const run = (async () => {
                try {
                    const fetchedOrders = await queryOrders({ driver_assigned: driver.id, active: true, limit: -1, ...params }, setLoadingFlag ? setIsFetchingActiveOrders : null);
                    setAllActiveOrders(serializeCollection(fetchedOrders));
                    hasLoadedActiveRef.current = true;
                    setActiveOrdersError(null);
                } catch (error) {
                    console.warn('Unable to load active orders for driver:', error);
                    if (setLoadingFlag) setActiveOrdersError(error?.message ? String(error.message) : tr('Unable to load orders. Pull down to try again.'));
                    // Keep the cached list (e.g. no signal): the driver still sees their jobs
                    if (setLoadingFlag) {
                        toast.error(error?.message ? String(error.message) : tr('Unable to load orders. Pull down to try again.'));
                    }
                } finally {
                    activeOrdersPromiseRef.current = null;
                }
            })();
            activeOrdersPromiseRef.current = run;
            return run;
        },
        [fleetbase, driver, queryOrders, setAllActiveOrders]
    );

    // Fetch recent orders
    const fetchRecentOrders = useCallback(
        async (params = {}, options = {}) => {
            if (!driver || !fleetbase || hasLoadedRecentRef.current || recentOrdersPromiseRef.current) return;
            const setLoadingFlag = options.setLoadingFlag ?? true;
            try {
                recentOrdersPromiseRef.current = queryOrders({ driver_assigned: driver.id, limit: 30, ...params }, setLoadingFlag ? setIsFetchingRecentOrders : null);
                const fetchedOrders = await recentOrdersPromiseRef.current;
                setAllRecentOrders(serializeCollection(fetchedOrders));
                hasLoadedRecentRef.current = true;
                setRecentOrdersError(null);
            } catch (error) {
                console.warn('Unable to load recent orders for driver:', error);
                setAllRecentOrders([]);
                setRecentOrdersError(error?.message ? String(error.message) : tr('Unable to load orders. Pull down to try again.'));
            } finally {
                recentOrdersPromiseRef.current = null;
            }
        },
        [fleetbase, driver, queryOrders, setAllRecentOrders]
    );

    // Fetch recent orders
    const fetchNearbyOrders = useCallback(
        async (params = {}, options = {}) => {
            if (!driver || !fleetbase || hasLoadedNearbyRef.current || nearbyOrdersPromiseRef.current) return;
            const setLoadingFlag = options.setLoadingFlag ?? true;
            try {
                nearbyOrdersPromiseRef.current = queryOrders(
                    { nearby: driver.id, adhoc: 1, unassigned: 1, dispatched: 1, limit: -1, ...params },
                    setLoadingFlag ? setIsFetchingNearbyOrders : null
                );
                const fetchedOrders = await nearbyOrdersPromiseRef.current;
                setNearbyOrders(serializeCollection(fetchedOrders));
                hasLoadedNearbyRef.current = true;
            } catch (error) {
                console.warn('Unable to load nearby orders for driver:', error);
                setNearbyOrders([]);
            } finally {
                nearbyOrdersPromiseRef.current = null;
            }
        },
        [fleetbase, driver, queryOrders, setNearbyOrders]
    );

    // Allows an update of a sigle order in the storage
    const updateStorageOrder = (order, storageKey = 'current') => {
        const storageMap = {
            // the day's orders are derived from the active orders
            current: { storage: allActiveOrders, update: setAllActiveOrders },
            recent: { storage: allRecentOrders, update: setAllRecentOrders },
            active: { storage: allActiveOrders, update: setAllActiveOrders },
        };

        if (isArray(storageKey)) {
            // 'current' and 'active' are the same list now: update it once
            const keys = storageKey.map((key) => (key === 'current' ? 'active' : key)).filter((key, index, all) => all.indexOf(key) === index);
            keys.forEach((key) => updateStorageOrder(order, key));
            return;
        }

        const { storage, update } = storageMap[storageKey] || storageMap.current;
        const updatedStorage = storage.map((storedOrder) => (storedOrder.id === order.id ? { ...order, tracker_data: order.tracker_data ?? storedOrder.tracker_data } : storedOrder));

        update(updatedStorage);
    };

    // Trigger active and recent order fetches when driver and fleetbase are available.
    useEffect(() => {
        if (driver && fleetbase) {
            fetchActiveOrders();
        }
    }, [driver, fleetbase, fetchActiveOrders]);

    // Trigger to load nearby available orders.
    useEffect(() => {
        if (driver && fleetbase) {
            fetchNearbyOrders();
        }
    }, [driver, fleetbase, fetchNearbyOrders]);

    // A different driver signed in on this phone: load their orders, not "already loaded"
    useEffect(() => {
        hasLoadedActiveRef.current = false;
        hasLoadedRecentRef.current = false;
        hasLoadedNearbyRef.current = false;
    }, [driver?.id]);

    // Manual reload functions.
    const reloadOrders = useCallback(
        (params = {}, options = {}) => {
            hasLoadedRecentRef.current = false;
            hasLoadedNearbyRef.current = false;
            recentOrdersPromiseRef.current = null;
            nearbyOrdersPromiseRef.current = null;
            fetchActiveOrders(params, { ...options, force: true });
            fetchRecentOrders(params, options);
            fetchNearbyOrders(params, options);
        },
        [fetchActiveOrders, fetchRecentOrders]
    );

    const reloadRecentOrders = useCallback(
        (params = {}, options = {}) => {
            hasLoadedRecentRef.current = false;
            recentOrdersPromiseRef.current = null;
            fetchRecentOrders(params, options);
        },
        [fetchRecentOrders]
    );

    // Joins a fetch that is already running instead of starting a second one
    const reloadActiveOrders = useCallback(
        (params: Record<string, any> = {}, options: { setLoadingFlag?: boolean } = {}) => fetchActiveOrders(params, { ...options, force: true }),
        [fetchActiveOrders]
    );

    // The day's orders come from the active orders
    const reloadCurrentOrders = reloadActiveOrders;

    const reloadNearbyOrders = useCallback(
        (params = {}, options = {}) => {
            hasLoadedNearbyRef.current = false;
            nearbyOrdersPromiseRef.current = null;
            fetchNearbyOrders(params);
        },
        [fetchNearbyOrders]
    );

    const value = useMemo(
        () => ({
            queryOrders,
            currentDate,
            setCurrentDate,
            allRecentOrders: restoreCollection(allRecentOrders, adapter),
            recentActiveOrders: restoreCollection(recentActiveOrders, adapter),
            allActiveOrders: restoreCollection(allActiveOrders, adapter),
            ordersToday: restoreCollection(ordersToday, adapter),
            currentOrders: restoreCollection(currentOrders, adapter),
            nearbyOrders: restoreCollection(nearbyOrders, adapter),
            reloadOrders,
            reloadRecentOrders,
            reloadActiveOrders,
            reloadCurrentOrders,
            isFetchingActiveOrders,
            isFetchingRecentOrders,
            activeOrdersError,
            recentOrdersError,
            isFetchingCurrentOrders: isFetchingActiveOrders,
            activeOrderMarkedDates,
            updateStorageOrder,
            fetchNearbyOrders,
            reloadNearbyOrders,
            dismissedOrders,
            setDimissedOrders,
        }),
        [
            queryOrders,
            currentDate,
            allRecentOrders,
            recentActiveOrders,
            allActiveOrders,
            ordersToday,
            currentOrders,
            nearbyOrders,
            adapter,
            reloadOrders,
            isFetchingActiveOrders,
            isFetchingRecentOrders,
            activeOrdersError,
            recentOrdersError,
            activeOrderMarkedDates,
            reloadRecentOrders,
            reloadActiveOrders,
            fetchNearbyOrders,
            reloadNearbyOrders,
            dismissedOrders,
            setDimissedOrders,
        ]
    );

    return <OrderManagerContext.Provider value={value}>{children}</OrderManagerContext.Provider>;
};

export const useOrderManager = () => {
    const context = useContext(OrderManagerContext);
    if (!context) {
        throw new Error('useOrderManager must be used within an OrderManagerProvider');
    }
    return context;
};
