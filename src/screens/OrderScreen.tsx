import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { ScrollView, RefreshControl, StyleSheet, Alert, Platform, Pressable, View, Linking, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { Warning, ArrowLeft, NavigationArrow, Phone, User, Signature, Camera, QrCode, Package, Check, X } from 'phosphor-react-native';
import { PortalHost } from '@gorhom/portal';
import { Order, Place } from '@fleetbase/sdk';
import { format as formatDate } from '../utils/dates';
import { getCoordinates } from '../utils/location';
import { toast } from '../utils/toast';
import { coalesce } from '../utils/coalesce';
import { useAuth } from '../contexts/AuthContext';
import { useOrderManager } from '../contexts/OrderManagerContext';
import { useTempStore } from '../contexts/TempStoreContext';
import useSocketClusterClient from '../hooks/use-socket-cluster-client';
import usePromiseWithLoading from '../hooks/use-promise-with-loading';
import useFleetbase from '../hooks/use-fleetbase';
import LiveOrderRoute from '../components/LiveOrderRoute';
import OrderMoreDetails, { stopName } from '../components/OrderMoreDetails';
import { recipientFor } from '../utils/order-details';
import OrderActivitySelect from '../components/OrderActivitySelect';
import LoadingOverlay from '../components/LoadingOverlay';
import StatusTag from '../components/StatusTag';
import SlideToConfirm from '../components/SlideToConfirm';
import { restoreFleetbasePlace } from '../utils/location';
import { jobStops, jobStage, dropSummary, shortArea, stepLabel, placeAddress, googleMapsLinks, phoneLink } from '../utils/order-steps';
import { routeLine } from '../utils/route-line';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';
import useBottomGap from '../hooks/use-bottom-gap';

// two letters for the recipient avatar: first letters of the first two words, skipping Thai titles
const initials = (name) => {
    const words = String(name ?? '').replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '').trim().split(/\s+/).filter(Boolean);
    return words.slice(0, 2).map((word) => Array.from(word).find((char) => !'เแโใไ'.includes(char)) ?? '').join('').toUpperCase();
};

const isOldAndroid = Platform.OS === 'android' && Platform.Version <= 31;

// The driver API answers errors in the driver's language ({"errors": ["…"]}); fall back to a generic message
export const errorMessage = (err, fallback) => {
    const message = typeof err?.message === 'string' ? err.message.trim() : '';
    return message.length ? message : fallback;
};
const OrderScreen = ({ route }) => {
    const params = route.params || {};
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const bottomGap = useBottomGap();
    const { adapter } = useFleetbase();
    const { driver } = useAuth();
    const { listen } = useSocketClusterClient();
    const { runWithLoading, isLoading } = usePromiseWithLoading();
    const { updateStorageOrder, setDimissedOrders } = useOrderManager();
    const { store, removeValue } = useTempStore();
    const [order, setOrder] = useState(new Order(params.order, adapter));
    const [activityLoading, setActivityLoading] = useState();
    const [nextActivity, setNextActivity] = useState([]);
    // ShipCode: the next steps, loaded ahead so the slide button can name the step
    const [upcomingSteps, setUpcomingSteps] = useState(null);
    // bumped after every step (done or refused) and on pull-to-refresh: the slider asks the server again,
    // even when the order's status and current stop did not change (e.g. enroute → arrived at the same stop)
    const [stepsVersion, setStepsVersion] = useState(0);
    const [loadingOverlayMessage, setLoadingOverlayMessage] = useState();
    const [isAccepting, setIsAccepting] = useState(false);
    const [showMore, setShowMore] = useState(false);
    const isUpdatingActivity = useRef(false);
    // ShipCode: a proof that was uploaded but whose status update failed; reused when the driver retries
    // the same step, so they don't have to sign/scan/photograph again
    const pendingProofRef = useRef<{ code: string; proof: any } | null>(null);
    // The order as last rendered: the socket listener outlives many renders and must not compare with an old copy
    const orderRef = useRef(order);
    orderRef.current = order;
    const reloadOrderRef = useRef(null);
    const activitySheetRef = useRef();
    const status = order.getAttribute('status');
    const isAdhoc = order.getAttribute('adhoc') === true;
    const isIncomingAdhoc = isAdhoc && order.getAttribute('driver_assigned') === null;
    const isDriverAssigned = order.getAttribute('driver_assigned') !== null;
    const isOrderPing = isDriverAssigned === false && isAdhoc === true && !['completed', 'canceled'].includes(status);
    const isFinished = ['completed', 'canceled'].includes(status);
    const isNotStarted = order.isNotStarted && !order.isCanceled && !isOrderPing && status !== 'completed';
    const isInProgress = order.isInProgress && !isFinished;
    const isMultipleWaypointOrder = (order.getAttribute('payload.waypoints', []) ?? []).length > 0;
    const showLoadingOverlay = isLoading('activityUpdate');
    // Alert destination changed state
    // mockup 5D: a short green banner when a stop is finished (replaces the old "destination changed" dialog)
    const [stopDone, setStopDone] = useState<any>(null);
    useEffect(() => {
        if (!stopDone) return;
        const timer = setTimeout(() => setStopDone(null), 3000);
        return () => clearTimeout(timer);
    }, [stopDone]);

    const plain = useMemo(() => order.serialize(), [order]);
    // ShipCode: multi-drop: the stop the driver chose to go to next (in the app; sent as `waypoint` with every step)
    const [chosenStopId, setChosenStopId] = useState(null);
    const [isChoosingStop, setIsChoosingStop] = useState(false);
    const chosenValid = useMemo(() => {
        if (!chosenStopId) return null;
        const chosen = jobStops(plain, chosenStopId).find((stop) => stop.place?.id === chosenStopId);
        return chosen && !chosen.done ? chosenStopId : null;
    }, [plain, chosenStopId]);
    const stops = useMemo(() => jobStops(plain, chosenValid), [plain, chosenValid]);
    const recipient = useMemo(() => recipientFor(order.getAttribute('customer'), stops), [order, stops]);
    const multi = useMemo(() => dropSummary(plain, chosenValid), [plain, chosenValid]);
    const stage = useMemo(() => jobStage(plain), [plain]);
    const currentStop = stops.find((stop) => stop.current) ?? stops[0];
    const stopsRef = useRef(stops);
    stopsRef.current = stops;
    const customer = order.getAttribute('customer');
    const entities = order.getAttribute('payload.entities', []) ?? [];
    const podMethod = order.getAttribute('pod_required') ? order.getAttribute('pod_method') : null;
    const scheduledAt = order.getAttribute('scheduled_at');
    const trackingNumber = order.getAttribute('tracking_number.tracking_number') ?? order.getAttribute('tracking') ?? order.id;
    const notes = order.getAttribute('notes');

    const destination = useMemo(() => {
        const pickup = order.getAttribute('payload.pickup');
        const waypoints = order.getAttribute('payload.waypoints', []) ?? [];
        const dropoff = order.getAttribute('payload.dropoff');
        const locations = [pickup, ...waypoints, dropoff].filter(Boolean);
        // the stop marked current (the driver's choice, the server's current waypoint, or the first unfinished one)
        const currentId = stops.find((stop) => stop.current)?.place?.id ?? order.getAttribute('payload.current_waypoint');
        const destination = locations.find((place) => place?.id === currentId) ?? locations[0];

        return new Place(destination, adapter);
    }, [order, adapter, stops]);

    // Pins for every stop (mockup 4P): pickup box, numbered drops; green done, orange now, white later
    const mapStops = useMemo(() => {
        if (stops.length < 2) return null;
        return stops.map((stop, index) => {
            let coordinate = null;
            try {
                const [latitude, longitude] = getCoordinates(new Place(stop.place, adapter));
                coordinate = { latitude: Number(latitude), longitude: Number(longitude) };
            } catch (err) {
                coordinate = null;
            }
            return {
                key: stop.place?.id ?? String(index),
                coordinate,
                label: stop.role === 'pickup' ? '' : String(stop.number),
                kind: stop.role === 'pickup' ? 'pickup' : 'drop',
                state: stop.done ? 'done' : stop.current ? 'now' : 'next',
            };
        });
    }, [stops, adapter]);

    // Road route through the stops from the server (request 12); null → the map draws straight lines
    const [routeCoords, setRouteCoords] = useState(null);
    const stopsKey = (mapStops ?? []).map((stop) => stop.key).join(',');
    useEffect(() => {
        let alive = true;
        if (!order?.id || !adapter?.get || (mapStops ?? []).length < 2) {
            setRouteCoords(null);
            return;
        }
        adapter
            .get(`orders/${order.id}/route`)
            .then((response) => alive && setRouteCoords(routeLine(response)))
            .catch((err) => {
                // decoration only: keep the straight lines, no toast
                console.warn('Route not loaded:', err?.message ?? err);
                if (alive) setRouteCoords(null);
            });
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [order?.id, stopsKey, adapter]);

    const waypointsInProgress = useMemo(() => {
        const waypoints = order.getAttribute('payload.waypoints', []) ?? [];
        const statusesToSkip = ['completed', 'canceled'];

        if (waypoints.length === 0) {
            const pickup = restoreFleetbasePlace(order.getAttribute('payload.pickup'), adapter);
            const dropoff = restoreFleetbasePlace(order.getAttribute('payload.dropoff'), adapter);

            return [pickup, dropoff];
        }

        return waypoints
            .filter((waypoint) => waypoint?.tracking && !statusesToSkip.includes(waypoint.tracking.toLowerCase()))
            .map((waypoint) => restoreFleetbasePlace(waypoint, adapter));
    }, [order, adapter]);

    // ShipCode: hand turn-by-turn over to Google Maps (the app keeps sending the driver's location meanwhile)
    const openGoogleMaps = useCallback(async () => {
        let links = null;
        try {
            const [latitude, longitude] = getCoordinates(destination);
            links = googleMapsLinks(latitude, longitude);
        } catch (err) {
            links = null;
        }
        if (!links) {
            toast.error(tr('This stop has no map location.'));
            return;
        }
        try {
            if (Platform.OS === 'android' && (await Linking.canOpenURL(links.app))) {
                await Linking.openURL(links.app);
            } else {
                await Linking.openURL(links.web);
            }
        } catch (err) {
            try {
                await Linking.openURL(links.web);
            } catch (error) {
                toast.error(tr('Unable to open Google Maps.'));
            }
        }
    }, [destination]);

    const callNumber = useCallback(async (phone) => {
        const link = phoneLink(phone);
        if (!link) {
            toast.error(tr('No phone number for this stop.'));
            return;
        }
        try {
            await Linking.openURL(link);
        } catch (err) {
            toast.error(tr('Unable to start the call.'));
        }
    }, []);

    const updateOrder = useCallback(
        (order) => {
            setOrder(order);
            updateStorageOrder(order.serialize(), ['current', 'active', 'recent']);
        },
        [setOrder, updateStorageOrder]
    );

    const reloadOrder = useCallback(async () => {
        try {
            const reloadedOrder = await runWithLoading(orderRef.current.reload(), 'isReloading');
            updateOrder(reloadedOrder);
            setStepsVersion((value) => value + 1);
        } catch (err) {
            console.warn('Error reloading order:', err);
            toast.error(errorMessage(err, tr('Unable to load the order. Pull down to try again.')));
        }
    }, [order]);
    reloadOrderRef.current = reloadOrder;

    const setOrderDestination = useCallback(
        async (waypoint) => {
            if (!waypoint) {
                return;
            }

            try {
                const updatedOrder = await runWithLoading(order.setDestination(waypoint.id), 'setOrderDestination');
                updateOrder(updatedOrder);
            } catch (err) {
                console.warn('Error changing order destination:', err);
                toast.error(errorMessage(err, tr('Unable to change the destination. Please try again.')));
            }
        },
        [order]
    );

    const startOrder = useCallback(
        async (params = {}) => {
            isUpdatingActivity.current = true;

            try {
                const updatedOrder = await runWithLoading(order.start(params), 'startOrder');
                updateOrder(updatedOrder);
            } catch (err) {
                console.warn('Error starting order:', err, err.message);
                const message = err?.message ?? '';
                if (message.startsWith('Order has not been dispatched')) {
                    return Alert.alert(tr("Order Not Dispatched Yet"), tr("This order is not yet dispatched, are you sure you want to continue?"), [
                        {
                            text: tr("Yes"),
                            onPress: () => {
                                return startOrder({ skipDispatch: true });
                            },
                        },
                        {
                            text: tr('Cancel'),
                            onPress: () => {
                                return reloadOrder();
                            },
                        },
                    ]);
                }
                toast.error(errorMessage(err, tr('Unable to start the order. Please try again.')));
            } finally {
                isUpdatingActivity.current = false;
            }
        },
        [order, adapter]
    );

    const sendOrderActivityUpdate = useCallback(
        async (activity, proof) => {
            // Retrying a step whose proof was already uploaded: reuse that proof
            if (!proof && pendingProofRef.current?.code === activity.code) {
                proof = pendingProofRef.current.proof;
            }

            if (activity.require_pod && !proof) {
                // ShipCode: don't mark the step as loading before leaving for the POD screen. It was only
                // cleared on the non-POD path, so backing out of the scanner left the step spinning.
                setActivityLoading(null);
                activitySheetRef.current?.closeBottomSheet();
                return navigation.navigate('ProofOfDelivery', { activity, order: order.serialize(), waypoint: destination.serialize() });
            }

            setActivityLoading(activity.code);


            isUpdatingActivity.current = true;
            setLoadingOverlayMessage(tr('Updating status: {status}', { status: tr(activity._resolved_status ?? activity.status) }));

            try {
                // the chosen stop goes with the step too; without a choice the server applies it to its current stop
                const updatedOrder = await runWithLoading(order.updateActivity({ activity, proof: proof?.id, ...(chosenValid ? { waypoint: chosenValid } : {}) }), 'activityUpdate');
                pendingProofRef.current = null;
                updateOrder(updatedOrder);
                setStepsVersion((value) => value + 1);
                if (activity.complete) setChosenStopId(null);
                setNextActivity([]);
                setLoadingOverlayMessage(null);
                if (!activity.complete) toast.success(tr('Status updated: {status}', { status: tr(activity._resolved_status ?? activity.status) }));

                // ShipCode: the last step finishes the job: show the delivered screen (it offers the next job)
                if (updatedOrder.getAttribute?.('status') === 'completed') {
                    navigation.replace('JobDone', { order: updatedOrder.serialize(), proofMethod: activity.pod_method ?? null });
                    return;
                }

                if (activity.complete) {
                    const before = stopsRef.current ?? [];
                    const finished = before.find((stop) => stop.place?.id === chosenValid) ?? before.find((stop) => stop.current);
                    const after = jobStops(updatedOrder.serialize ? updatedOrder.serialize() : updatedOrder);
                    const next = after.find((stop) => stop.current && stop.place?.id !== finished?.place?.id) ?? after.find((stop) => !stop.done && stop.place?.id !== finished?.place?.id);
                    if (finished) setStopDone({ key: Date.now(), finished, next });
                }
            } catch (err) {
                console.warn('Error updating order activity:', err);
                if (proof) {
                    pendingProofRef.current = { code: activity.code, proof };
                }
                toast.error(errorMessage(err, tr('Unable to update the order status. Please try again.')));
                // the server refused: reload the job and its steps so the slider shows what the server allows now
                try {
                    const reloadedOrder = await order.reload();
                    if (reloadedOrder) updateOrder(reloadedOrder);
                } catch (reloadError) {
                    console.warn('Error reloading order after a refused step:', reloadError);
                }
                setStepsVersion((value) => value + 1);
            } finally {
                isUpdatingActivity.current = false;
                setActivityLoading(null);
                setLoadingOverlayMessage(null);
                activitySheetRef.current?.closeBottomSheet();
            }
        },
        [order, destination, chosenValid, adapter, navigation, runWithLoading]
    );

    const completeOrder = useCallback(
        async (activity) => {
            setActivityLoading(activity.code);
            isUpdatingActivity.current = true;

            try {
                const updatedOrder = await runWithLoading(order.complete(), 'completeOrder');
                updateOrder(updatedOrder);
                setNextActivity([]);
            } catch (err) {
                console.warn('Error updating order activity:', err);
                toast.error(errorMessage(err, tr('Unable to complete the order. Please try again.')));
            } finally {
                isUpdatingActivity.current = false;
                setActivityLoading(null);
            }
        },
        [order]
    );

    const handleAdhocAccept = useCallback(async () => {
        Alert.alert(tr("Accept Ad-Hoc order?"), tr(
            "By accepting this ad-hoc order it will become assigned to you and the order will start immediatley."
        ), [
            {
                text: tr('Cancel'),
                style: 'cancel',
            },
            {
                text: tr('Accept'),
                onPress: async () => {
                    setIsAccepting(true);

                    try {
                        const startedOrder = await order.start({ assign: driver.id });
                        setOrder(startedOrder);
                    } catch (err) {
                        console.warn('Error assigning driver to ad-hoc order:', err);
                    } finally {
                        setIsAccepting(false);
                    }
                },
            },
        ]);
    }, [order, driver, setIsAccepting]);

    const handleAdhocDismissal = useCallback(() => {
        Alert.alert(tr("Dismiss Ad-Hoc order?"), tr(
            "By dimissing this ad-hoc order it will no longer display as an available order."
        ), [
            {
                text: tr('Cancel'),
                style: 'cancel',
            },
            {
                text: tr('OK'),
                onPress: () => {
                    setDimissedOrders((prevDismissedOrders) => [...prevDismissedOrders, order.id]);
                    navigation.goBack();
                },
            },
        ]);
    }, [order, setDimissedOrders]);

    useEffect(() => {
        if (!order) return;
        // If order has no adapter set - this is not good
        if (!order.adapter) {
            setOrder(order.setAdapter(adapter));
        }
    }, [adapter]);

    useEffect(() => {
        let stopped = false;
        let activeListener = null;
        // one reload for the burst of events a single status change sends
        const reloadOnce = coalesce(() => reloadOrderRef.current?.());

        const listenForUpdates = async () => {
            const listener = await listen(`order.${order.id}`, (event) => {
                // only reload order if status changed
                // need to prevent duplicate reload if order is reloaded from updating activity
                if (isUpdatingActivity && isUpdatingActivity.current === true) {
                    return;
                }
                if (orderRef.current.getAttribute('status') !== event?.data?.status) {
                    reloadOnce();
                }
            });
            if (stopped) {
                listener?.stop();
            } else {
                activeListener = listener;
            }
        };

        listenForUpdates();

        return () => {
            stopped = true;
            reloadOnce.cancel();
            activeListener?.stop();
        };
    }, [listen, order.id]);

    useEffect(() => {
        const updateActivityWithProof = async (activity, proof) => {
            try {
                await sendOrderActivityUpdate(activity, proof);
            } catch (err) {
                console.warn('Error attempting to update activity with proof:', err);
            } finally {
                removeValue('proof');
            }
        };

        if (store.proof) {
            // Storage has new proof
            const { activity, proof } = store.proof;
            updateActivityWithProof(activity, proof);
        }
    }, [store.proof]);

    const loadUpcomingSteps = useCallback(async () => {
        try {
            const result = await order.getNextActivity(chosenValid ? { waypoint: chosenValid } : {});
            const steps = (Array.isArray(result) ? result : [result]).filter((step) => step?.code && step.code !== 'dispatched');
            setUpcomingSteps(steps);
            return steps;
        } catch (err) {
            console.warn('Error loading next steps:', err);
            setUpcomingSteps(null);
            return null;
        }
    }, [order, chosenValid]);

    // ShipCode: the slide button takes the next step; when the order config offers several, the driver picks one
    const handleNextStep = useCallback(async () => {
        let steps = upcomingSteps;
        if (!steps?.length) {
            try {
                const result = await runWithLoading(order.getNextActivity(chosenValid ? { waypoint: chosenValid } : {}), 'nextOrderActivity');
                steps = (Array.isArray(result) ? result : [result]).filter((step) => step?.code && step.code !== 'dispatched');
            } catch (err) {
                console.warn('Error fetching next activity for order:', err);
                toast.error(errorMessage(err, tr('Unable to load the next steps. Please try again.')));
                return;
            }
        }
        if (!steps?.length) {
            toast.error(tr('There is no next step for this job. Pull down to refresh.'));
            return;
        }
        if (steps.length === 1) {
            return sendOrderActivityUpdate(steps[0]);
        }
        setNextActivity(steps);
        activitySheetRef.current?.openBottomSheet();
    }, [upcomingSteps, order, chosenValid, runWithLoading, sendOrderActivityUpdate]);

    const currentWaypointId = order.getAttribute('payload.current_waypoint');
    useEffect(() => {
        setUpcomingSteps(null);
        if (isInProgress) {
            loadUpcomingSteps();
        }
    }, [status, currentWaypointId, isInProgress, chosenValid, stepsVersion]);

    const STAGES = [tr('Start'), tr('To pickup'), tr('To drop-off'), tr('Delivered successfully')];
    const PodIcon = podMethod === 'signature' ? Signature : podMethod === 'photo' ? Camera : QrCode;
    const podName = { signature: tr('Signature'), photo: tr('Photo'), scan: tr('QR code'), qr_code: tr('QR code') }[podMethod] ?? podMethod;
    const stepBusy = isLoading('startOrder') || isLoading('nextOrderActivity') || isLoading('activityUpdate') || Boolean(activityLoading);
    const currentNumber = multi && currentStop?.role !== 'pickup' ? currentStop?.number : null;
    // Multi-drop flows share one step list for every stop (e.g. enroute → delivered), so name the step by the stop
    const nextStepLabel = (step) => {
        if (!multi) return stepLabel(step);
        if (currentStop?.role === 'pickup') {
            if (['enroute', 'driver_enroute'].includes(step.code)) return tr('Heading to pickup');
            if (['arrived', 'arrived_dropoff'].includes(step.code)) return tr('Arrived at pickup');
            if (['delivered', 'completed', 'picked_up'].includes(step.code)) return tr('Picked up');
            return stepLabel(step);
        }
        if (!currentNumber) return stepLabel(step);
        if (['enroute', 'driver_enroute', 'in_transit'].includes(step.code)) return tr('Heading to stop {n}', { n: currentNumber });
        if (['arrived', 'arrived_dropoff'].includes(step.code)) return tr('Arrived at stop {n}', { n: currentNumber });
        if (['delivered', 'completed'].includes(step.code)) return tr('Delivered stop {n}', { n: currentNumber });
        return `${stepLabel(step)} · ${tr('Stop {n}', { n: currentNumber })}`;
    };
    const slideLabel = isNotStarted
        ? tr('Slide to start the job')
        : upcomingSteps?.length === 1
          ? nextStepLabel(upcomingSteps[0])
          : tr('Slide to update status');
    const remainingDrops = multi ? multi.drops.filter((stop) => !stop.done) : [];
    const currentPlace = currentStop?.place;
    const recipientOf = (place) => place?.customer?.name ?? place?.contact?.name ?? place?.owner?.name ?? null;
    const stopPhone = currentPlace?.phone ?? currentPlace?.customer?.phone ?? currentPlace?.contact?.phone ?? (currentStop?.role === 'dropoff' ? customer?.phone : null);

    return (
        <View style={styles.flex}>
            <ScrollView
                style={styles.flex}
                showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={isLoading('isReloading')} onRefresh={reloadOrder} tintColor={BRAND.orange} colors={[BRAND.orange]} />}
            >
                <View style={{ height: 300 + insets.top }}>
                    <LiveOrderRoute
                        order={order}
                        zoom={4}
                        edgePaddingTop={insets.top + 70}
                        edgePaddingBottom={40}
                        edgePaddingLeft={40}
                        edgePaddingRight={40}
                        focusCurrentDestination={isMultipleWaypointOrder && !multi}
                        currentDestination={destination}
                        stops={mapStops}
                        routeCoordinates={routeCoords}
                    />
                </View>

                <View style={styles.sheet}>
                    <View style={styles.titleRow}>
                        <Text color={BRAND.navy} fontSize={21} fontWeight='700' flex={1} numberOfLines={1} selectable>
                            {trackingNumber}
                        </Text>
                        <StatusTag status={status} />
                    </View>
                    {scheduledAt ? (
                        <Text color={BRAND.textSecondary} fontSize={15} mt={-6}>
                            {tr('Scheduled {date}', { date: formatDate(new Date(scheduledAt), 'd MMM yyyy HH:mm') })}
                        </Text>
                    ) : null}

                    {multi && (isInProgress || status === 'completed') ? (
                        <View style={{ gap: 6 }} testID='multi-progress'>
                            <View style={styles.stages}>
                                {multi.stops.map((stop, index) => (
                                    <View key={stop.place?.id ?? index} style={[styles.stageBar, styles.flex, { backgroundColor: stop.done ? BRAND.green : stop.current ? BRAND.orange : BRAND.border }]} />
                                ))}
                            </View>
                            <View style={styles.multiInfo}>
                                <Text color={BRAND.textSecondary} fontSize={13} flex={1} numberOfLines={1}>
                                    {[multi.pickup?.done ? tr('Picked up') : null, tr('Delivered {done} of {total}', { done: multi.doneCount, total: multi.total })].filter(Boolean).join(' · ')}
                                </Text>
                                {isInProgress && remainingDrops.length > 1 ? (
                                    <Pressable onPress={() => setIsChoosingStop(true)} accessibilityRole='button' testID='change-stop' hitSlop={8}>
                                        <Text color={BRAND.orangeText} fontSize={13} fontWeight='700'>
                                            {tr('Change next stop')}
                                        </Text>
                                    </Pressable>
                                ) : null}
                            </View>
                        </View>
                    ) : null}

                    {!multi && (isInProgress || status === 'completed') && (
                        <View style={styles.stages}>
                            {STAGES.map((label, index) => (
                                <View key={label} style={styles.stage}>
                                    <View
                                        style={[
                                            styles.stageBar,
                                            { backgroundColor: index < stage.done && index !== stage.active ? BRAND.green : index === stage.active ? BRAND.orange : BRAND.border },
                                        ]}
                                    />
                                    <Text
                                        fontSize={12}
                                        fontWeight={index === stage.active ? '700' : '500'}
                                        color={index === stage.active ? BRAND.orangeText : index < stage.done ? BRAND.green : BRAND.textSecondary}
                                        numberOfLines={1}
                                    >
                                        {label}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {isInProgress && currentPlace && !multi ? (
                        <View style={styles.nowCard}>
                            <Text color={BRAND.orangeText} fontSize={14} fontWeight='700'>
                                {currentStop.role === 'dropoff' ? tr('Going to deliver at') : currentStop.role === 'pickup' ? tr('Going to pick up at') : tr('Going to')}
                            </Text>
                            <Text color={BRAND.navy} fontSize={19} fontWeight='700'>
                                {currentPlace.name ?? currentPlace.street1}
                            </Text>
                            <Text color={BRAND.textSecondary} fontSize={15}>
                                {placeAddress(currentPlace)}
                            </Text>
                            <View style={styles.row}>
                                <Pressable style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]} onPress={() => callNumber(stopPhone)} accessibilityRole='button'>
                                    <Phone size={20} color={BRAND.navy} weight='bold' />
                                    <Text color={BRAND.navy} fontSize={16} fontWeight='700'>
                                        {tr('Call')}
                                    </Text>
                                </Pressable>
                                <Pressable
                                    style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                                    onPress={openGoogleMaps}
                                    accessibilityRole='button'
                                    testID='open-google-maps'
                                >
                                    <NavigationArrow size={20} color='#fff' weight='fill' />
                                    <Text color='#fff' fontSize={16} fontWeight='700'>
                                        {tr('Navigate with Google Maps')}
                                    </Text>
                                </Pressable>
                            </View>
                        </View>
                    ) : null}

                    {multi ? (
                        <View style={[styles.card, { paddingVertical: 6 }]} testID='multi-stops'>
                            {multi.stops.map((stop, index) => {
                                const isNow = stop.current && isInProgress;
                                const person = recipientOf(stop.place);
                                const role = stop.role === 'pickup' ? tr('Pick up') : tr('Drop off');
                                return (
                                    <View key={stop.place?.id ?? index} style={[styles.multiStop, isNow ? styles.multiStopNow : null]}>
                                        <View
                                            style={[
                                                styles.stopMark,
                                                stop.role === 'pickup' ? { borderRadius: 11 } : null,
                                                stop.done ? styles.dropDone : isNow ? styles.dropNow : styles.dropLater,
                                            ]}
                                        >
                                            {stop.done ? (
                                                <Check size={13} color='#fff' weight='bold' />
                                            ) : (
                                                <Text fontSize={13} fontWeight='700' color={isNow ? '#fff' : BRAND.textSecondary}>
                                                    {stop.number ?? ''}
                                                </Text>
                                            )}
                                        </View>
                                        <View style={styles.flex}>
                                            <View style={styles.multiInfo}>
                                                <Text color={BRAND.textSecondary} fontSize={13} flex={1} numberOfLines={1}>
                                                    {person ? `${role} · ${person}` : role}
                                                </Text>
                                                {stop.done ? (
                                                    <Text color={BRAND.green} fontSize={13} fontWeight='700'>
                                                        {stop.role === 'pickup' ? tr('Picked up') : tr('Delivered')}
                                                    </Text>
                                                ) : isNow ? (
                                                    <Text color={BRAND.orangeText} fontSize={13} fontWeight='700'>
                                                        {tr('Now')}
                                                    </Text>
                                                ) : null}
                                            </View>
                                            <Text color={stop.done ? BRAND.textSecondary : BRAND.navy} fontSize={16} fontWeight='700'>
                                                {stop.place?.name ?? stop.place?.street1 ?? '-'}
                                            </Text>
                                            {!stop.done ? (
                                                <Text color={BRAND.textSecondary} fontSize={13}>
                                                    {isNow ? placeAddress(stop.place) : shortArea(stop.place)}
                                                </Text>
                                            ) : null}
                                        </View>
                                    </View>
                                );
                            })}
                        </View>
                    ) : (
                    <View style={styles.card}>
                        {stops.map((stop, index) => {
                            const last = index === stops.length - 1;
                            const label = stop.role === 'pickup' ? tr('Pick up') : stop.role === 'dropoff' ? tr('Drop off') : tr('Stop {n}', { n: index + 1 });
                            return (
                                <View key={`${stop.place?.id ?? index}`} style={styles.stop}>
                                    <View style={styles.rail}>
                                        <View
                                            style={[
                                                stop.role === 'dropoff' ? styles.squareDot : styles.roundDot,
                                                { backgroundColor: stop.done ? BRAND.green : stop.role === 'dropoff' ? BRAND.orange : BRAND.navy },
                                            ]}
                                        >
                                            {stop.done ? <Check size={10} color='#fff' weight='bold' /> : null}
                                        </View>
                                        {!last ? <View style={styles.railLine} /> : null}
                                    </View>
                                    <View style={[styles.flex, { paddingBottom: last ? 0 : 16 }]}>
                                        <Text color={stop.current ? BRAND.orangeText : BRAND.textSecondary} fontSize={13} fontWeight='700'>
                                            {label}
                                            {stop.current && isInProgress ? ` · ${tr('Now')}` : ''}
                                        </Text>
                                        <Text color={BRAND.navy} fontSize={17} fontWeight='700'>
                                            {stop.place?.name ?? stop.place?.street1 ?? '-'}
                                        </Text>
                                        <Text color={BRAND.textSecondary} fontSize={14}>
                                            {placeAddress(stop.place)}
                                        </Text>
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                    )}

                    {recipient ? (
                        <View style={[styles.card, styles.customerRow]} testID='order-recipient'>
                            <View style={styles.avatar}>
                                {initials(recipient.name) ? (
                                    <Text color='#fff' fontSize={16} fontWeight='700'>
                                        {initials(recipient.name)}
                                    </Text>
                                ) : (
                                    <User size={22} color='#fff' />
                                )}
                            </View>
                            <View style={styles.flex}>
                                <Text color={BRAND.textSecondary} fontSize={13} numberOfLines={1}>
                                    {recipient.stop ? `${tr('Recipient')} · ${stopName(recipient.stop)}` : tr('Customer')}
                                </Text>
                                <Text color={BRAND.navy} fontSize={17} fontWeight='700' numberOfLines={1}>
                                    {recipient.name || recipient.phone}
                                </Text>
                                {recipient.name && recipient.phone ? (
                                    <Text color={BRAND.textSecondary} fontSize={14}>
                                        {recipient.phone}
                                    </Text>
                                ) : null}
                            </View>
                            {recipient.phone ? (
                                <Pressable style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} onPress={() => callNumber(recipient.phone)} accessibilityRole='button' accessibilityLabel={tr('Call')}>
                                    <Phone size={22} color={BRAND.navy} weight='bold' />
                                </Pressable>
                            ) : null}
                        </View>
                    ) : null}

                    <View style={styles.chips}>
                        {podMethod ? (
                            <View style={styles.chip}>
                                <PodIcon size={18} color={BRAND.navy} />
                                <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                                    {tr('Proof: {method}', { method: podName })}
                                </Text>
                            </View>
                        ) : null}
                        {entities.length ? (
                            <View style={styles.chip}>
                                <Package size={18} color={BRAND.navy} />
                                <Text color={BRAND.navy} fontSize={14} fontWeight='600'>
                                    {tr('{n} items', { n: entities.length })}
                                </Text>
                            </View>
                        ) : null}
                    </View>

                    {notes ? (
                        <View style={styles.card}>
                            <Text color={BRAND.textSecondary} fontSize={13} fontWeight='700'>
                                {tr('Notes')}
                            </Text>
                            <Text color={BRAND.navy} fontSize={15}>
                                {notes}
                            </Text>
                        </View>
                    ) : null}

                    {!isFinished ? (
                        <Pressable onPress={() => navigation.navigate('ReportIssue', { orderId: order.id })} style={styles.reportLink} accessibilityRole='button' testID='order-report-issue'>
                            <Warning size={20} color={BRAND.red} />
                            <Text color={BRAND.red} fontSize={15} fontWeight='700'>
                                {tr('Report an issue')}
                            </Text>
                        </Pressable>
                    ) : null}
                    <Pressable onPress={() => setShowMore((value) => !value)} style={styles.moreToggle} accessibilityRole='button'>
                        <Text color={BRAND.orangeText} fontSize={15} fontWeight='700'>
                            {showMore ? tr('Hide details') : tr('More details')}
                        </Text>
                    </Pressable>
                    {showMore ? (
                        <OrderMoreDetails order={order} stops={stops} onItemPress={({ entity, waypoint }) => navigation.navigate('Entity', { entity, waypoint })} />
                    ) : null}
                    <View style={{ height: 24 }} />
                </View>
            </ScrollView>

            <Pressable
                onPress={() => navigation.goBack()}
                style={[styles.back, { top: insets.top + 10 }]}
                accessibilityRole='button'
                accessibilityLabel={tr('Back')}
                testID='order-back'
            >
                <ArrowLeft size={24} color={BRAND.navy} weight='bold' />
            </Pressable>

            {stopDone ? (
                <Pressable key={stopDone.key} onPress={() => setStopDone(null)} style={[styles.stopDone, { top: insets.top + 74 }]} accessibilityRole='alert' testID='stop-done'>
                    <View style={styles.stopDoneIcon}>
                        <Check size={18} color='#fff' weight='bold' />
                    </View>
                    <View style={styles.flex}>
                        <Text color='#fff' fontSize={16} fontWeight='700' numberOfLines={1}>
                            {stopDone.finished.role === 'pickup'
                                ? tr('Picked up · {place}', { place: stopDone.finished.place?.name ?? '' })
                                : tr('Delivered stop {n} · {place}', { n: stopDone.finished.number, place: stopDone.finished.place?.name ?? '' })}
                        </Text>
                        {stopDone.next ? (
                            <Text color={BRAND.greenSoft} fontSize={14} numberOfLines={1}>
                                {stopDone.next.role === 'pickup'
                                    ? tr('Next: pickup · {place}', { place: stopDone.next.place?.name ?? '' })
                                    : tr('Next: stop {n} · {place}', { n: stopDone.next.number, place: stopDone.next.place?.name ?? '' })}
                            </Text>
                        ) : null}
                    </View>
                </Pressable>
            ) : null}

            <View style={[styles.actionBar, { paddingBottom: bottomGap }]}>
                {isOldAndroid && showLoadingOverlay && loadingOverlayMessage ? (
                    <View style={styles.inlineLoading}>
                        <Spinner color={BRAND.orange} />
                        <Text color={BRAND.navy} fontSize={15}>
                            {loadingOverlayMessage}
                        </Text>
                    </View>
                ) : null}
                {isIncomingAdhoc ? (
                    <View style={styles.row}>
                        <Pressable onPress={handleAdhocAccept} disabled={isAccepting} style={[styles.navButton, { backgroundColor: BRAND.green }]} accessibilityRole='button'>
                            {isAccepting ? <Spinner color='#fff' /> : <Check size={20} color='#fff' weight='bold' />}
                            <Text color='#fff' fontSize={16} fontWeight='700'>
                                {tr('Accept Order')}
                            </Text>
                        </Pressable>
                        <Pressable onPress={handleAdhocDismissal} disabled={isAccepting} style={styles.outlineButton} accessibilityRole='button'>
                            <X size={20} color={BRAND.red} weight='bold' />
                            <Text color={BRAND.red} fontSize={16} fontWeight='700'>
                                {tr('Dismiss Order')}
                            </Text>
                        </Pressable>
                    </View>
                ) : isNotStarted ? (
                    <SlideToConfirm label={slideLabel} onConfirm={() => startOrder()} loading={isLoading('startOrder')} />
                ) : isInProgress ? (
                    <>
                        {multi && currentPlace ? (
                            <View style={[styles.row, { marginTop: 0 }]}>
                                <Pressable
                                    style={({ pressed }) => [styles.outlineButton, { height: 46, maxWidth: '45%' }, pressed && styles.pressed]}
                                    onPress={() => callNumber(stopPhone)}
                                    accessibilityRole='button'
                                    testID='call-stop'
                                >
                                    <Phone size={18} color={BRAND.navy} weight='bold' />
                                    <Text color={BRAND.navy} fontSize={15} fontWeight='700' numberOfLines={1} flexShrink={1}>
                                        {recipientOf(currentPlace) ? tr('Call {name}', { name: recipientOf(currentPlace) }) : tr('Call')}
                                    </Text>
                                </Pressable>
                                <Pressable style={({ pressed }) => [styles.navButton, { height: 46 }, pressed && styles.pressed]} onPress={openGoogleMaps} accessibilityRole='button' testID='open-google-maps'>
                                    <NavigationArrow size={18} color='#fff' weight='fill' />
                                    <Text color='#fff' fontSize={15} fontWeight='700' numberOfLines={1}>
                                        {currentNumber ? tr('Navigate to stop {n}', { n: currentNumber }) : tr('Navigate to pickup')}
                                    </Text>
                                </Pressable>
                            </View>
                        ) : null}
                        <SlideToConfirm label={slideLabel} onConfirm={handleNextStep} loading={stepBusy} />
                    </>
                ) : status === 'completed' ? (
                    <View style={[styles.finished, { backgroundColor: BRAND.greenSoft }]}>
                        <Check size={22} color={BRAND.green} weight='bold' />
                        <Text color={BRAND.green} fontSize={17} fontWeight='700'>
                            {tr('Job delivered')}
                        </Text>
                    </View>
                ) : status === 'canceled' ? (
                    <View style={[styles.finished, { backgroundColor: '#FEE2E2' }]}>
                        <X size={22} color={BRAND.red} weight='bold' />
                        <Text color={BRAND.red} fontSize={17} fontWeight='700'>
                            {tr('This job was canceled')}
                        </Text>
                    </View>
                ) : null}
            </View>

            <Modal visible={isChoosingStop} transparent animationType='fade' onRequestClose={() => setIsChoosingStop(false)}>
                <Pressable style={styles.modalBackdrop} onPress={() => setIsChoosingStop(false)}>
                    <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
                        <Text color={BRAND.navy} fontSize={19} fontWeight='700'>
                            {tr('Which stop next?')}
                        </Text>
                        {remainingDrops.map((stop) => (
                            <Pressable
                                key={stop.place?.id ?? stop.number}
                                onPress={() => {
                                    setChosenStopId(stop.place?.id ?? null);
                                    setIsChoosingStop(false);
                                }}
                                style={({ pressed }) => [styles.chooseRow, stop.current ? styles.multiStopNow : null, pressed && styles.pressed]}
                                accessibilityRole='button'
                                testID={`choose-stop-${stop.number}`}
                            >
                                <View style={[styles.stopMark, stop.current ? styles.dropNow : styles.dropLater]}>
                                    <Text fontSize={13} fontWeight='700' color={stop.current ? '#fff' : BRAND.textSecondary}>
                                        {stop.number}
                                    </Text>
                                </View>
                                <View style={styles.flex}>
                                    <Text color={BRAND.navy} fontSize={16} fontWeight='700' numberOfLines={1}>
                                        {stop.place?.name ?? stop.place?.street1}
                                    </Text>
                                    <Text color={BRAND.textSecondary} fontSize={13} numberOfLines={1}>
                                        {[recipientOf(stop.place), shortArea(stop.place)].filter(Boolean).join(' · ')}
                                    </Text>
                                </View>
                            </Pressable>
                        ))}
                    </View>
                </Pressable>
            </Modal>
            {isOldAndroid ? null : <LoadingOverlay text={loadingOverlayMessage} visible={showLoadingOverlay} spinnerColor='$white' textColor='$white' />}
            <OrderActivitySelect
                ref={activitySheetRef}
                onChange={sendOrderActivityUpdate}
                waypoint={destination}
                activities={nextActivity}
                activityLoading={activityLoading}
                isLoading={isLoading('nextOrderActivity')}
                snapTo='80%'
                portalHost='OrderScreenPortal'
            />
            <PortalHost name='OrderScreenPortal' />
        </View>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    sheet: {
        marginTop: -12,
        backgroundColor: BRAND.background,
        borderTopLeftRadius: BRAND.radius,
        borderTopRightRadius: BRAND.radius,
        paddingHorizontal: 16,
        paddingTop: 18,
        gap: 14,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stages: { flexDirection: 'row', gap: 6 },
    stage: { flex: 1, gap: 4 },
    stageBar: { height: 6, borderRadius: 2 },
    nowCard: { backgroundColor: '#fff', borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.orange, padding: 14, gap: 4 },
    row: { flexDirection: 'row', gap: 10, marginTop: 10 },
    outlineButton: {
        height: 50,
        paddingHorizontal: 16,
        borderRadius: BRAND.radius,
        borderWidth: 1.5,
        borderColor: BRAND.border,
        backgroundColor: '#fff',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    navButton: {
        flex: 1,
        height: 50,
        borderRadius: BRAND.radius,
        backgroundColor: BRAND.navy,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 10,
    },
    pressed: { opacity: 0.8 },
    card: { backgroundColor: '#fff', borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, padding: 14, gap: 2 },
    stop: { flexDirection: 'row', gap: 12 },
    rail: { width: 18, alignItems: 'center', paddingTop: 3 },
    roundDot: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    squareDot: { width: 16, height: 16, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
    railLine: { flex: 1, width: 2, backgroundColor: BRAND.border, marginTop: 4 },
    multiInfo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    multiStop: { flexDirection: 'row', gap: 10, paddingVertical: 8 },
    multiStopNow: { backgroundColor: BRAND.orangeSoft, marginHorizontal: -10, paddingHorizontal: 10, borderRadius: BRAND.radius },
    stopMark: { width: 22, height: 22, borderRadius: 2, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
    dropDone: { backgroundColor: BRAND.green },
    dropNow: { backgroundColor: BRAND.orange },
    dropLater: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: BRAND.navyMuted },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(11,31,58,0.45)', justifyContent: 'flex-end' },
    modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: BRAND.radius, borderTopRightRadius: BRAND.radius, padding: 16, gap: 8 },
    chooseRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border },
    customerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: BRAND.navy, alignItems: 'center', justifyContent: 'center' },
    iconButton: { width: 48, height: 48, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, alignItems: 'center', justifyContent: 'center' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, paddingHorizontal: 10, paddingVertical: 7 },
    reportLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: '#F3C4C4', backgroundColor: '#fff' },
    moreToggle: { alignSelf: 'center', paddingVertical: 8 },
    back: {
        position: 'absolute',
        left: 16,
        width: 46,
        height: 46,
        borderRadius: BRAND.radius,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 4,
        shadowColor: '#000',
        shadowOpacity: 0.15,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
    },
    stopDone: {
        position: 'absolute',
        left: 12,
        right: 12,
        zIndex: 50,
        elevation: 8,
        backgroundColor: BRAND.green,
        borderRadius: BRAND.radius,
        paddingHorizontal: 14,
        paddingVertical: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        shadowColor: BRAND.navy,
        shadowOpacity: 0.28,
        shadowRadius: 9,
        shadowOffset: { width: 0, height: 6 },
    },
    stopDoneIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
    actionBar: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border, paddingHorizontal: 16, paddingTop: 12, gap: 8 },
    inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    finished: { height: 56, borderRadius: BRAND.radius, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});

export default OrderScreen;
