import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Button, Text, XStack, YStack, useTheme } from 'tamagui';
import { format as formatDate } from '../utils/dates';
import { tr } from '../utils/tr';
import useFleetbase from '../hooks/use-fleetbase';
import BackButton from '../components/BackButton';
import Badge from '../components/Badge';
import SafeSpinner from '../components/SafeSpinner';
import Spacer from '../components/Spacer';

const PAGE_SIZE = 20;

/** Last stop of the order: where the job ended */
const lastStop = (order) => {
    const payload = order.getAttribute('payload') ?? {};
    const stops = [payload.pickup, ...(payload.waypoints ?? []), payload.dropoff].filter(Boolean);
    return stops[stops.length - 1];
};

/** ShipCode: the driver's finished jobs (completed and canceled), newest first. */
const OrderHistoryScreen = () => {
    const theme = useTheme();
    const navigation = useNavigation();
    const { fleetbase } = useFleetbase();
    const [orders, setOrders] = useState([]);
    const [state, setState] = useState<'loading' | 'refreshing' | 'more' | 'idle' | 'error'>('loading');
    const pageRef = useRef(0);
    const lastRequestRef = useRef([1, 'loading']);
    const isLastPageRef = useRef(false);
    const isBusyRef = useRef(false);

    const load = useCallback(
        async (page, nextState) => {
            if (!fleetbase || isBusyRef.current) return;
            isBusyRef.current = true;
            lastRequestRef.current = [page, nextState];
            setState(nextState);
            try {
                const found = Array.from(await fleetbase.orders.query({ history: true, limit: PAGE_SIZE, page }));
                pageRef.current = page;
                isLastPageRef.current = found.length < PAGE_SIZE;
                // an order finished while scrolling shifts the pages: keep one row per order
                setOrders((previous) => {
                    const kept = page === 1 ? [] : previous;
                    const known = new Set(kept.map((order) => order.id));
                    return [...kept, ...found.filter((order) => !known.has(order.id))];
                });
                setState('idle');
            } catch (err) {
                console.warn('Error loading order history:', err);
                setState('error');
            } finally {
                isBusyRef.current = false;
            }
        },
        [fleetbase]
    );

    useEffect(() => {
        load(1, 'loading');
    }, [load]);

    const loadMore = () => {
        if (state === 'idle' && !isLastPageRef.current) {
            load(pageRef.current + 1, 'more');
        }
    };

    const renderOrder = ({ item: order }) => {
        const stop = lastStop(order);
        const finishedAt = order.getAttribute('updated_at') ?? order.getAttribute('created_at');

        return (
            <Pressable onPress={() => navigation.navigate('Order', { order: order.serialize() })}>
                <YStack bg='$background' px='$4' py='$3' borderBottomWidth={1} borderColor='$borderColorWithShadow' space='$1'>
                    <XStack alignItems='center' justifyContent='space-between' space='$2'>
                        <Text flex={1} color='$textPrimary' fontSize={16} fontWeight='bold' numberOfLines={1}>
                            {order.getAttribute('tracking_number.tracking_number') ?? order.id}
                        </Text>
                        <Badge status={order.getAttribute('status')} />
                    </XStack>
                    {stop && (
                        <Text color='$textSecondary' fontSize={14} numberOfLines={2}>
                            {[stop.name, stop.address ?? stop.street1].filter(Boolean).join(' · ')}
                        </Text>
                    )}
                    {finishedAt && (
                        <Text color='$textSecondary' fontSize={13}>
                            {formatDate(new Date(finishedAt), 'PP HH:mm')}
                        </Text>
                    )}
                </YStack>
            </Pressable>
        );
    };

    const renderEmpty = () => {
        if (state === 'loading') {
            return (
                <YStack py='$8' alignItems='center'>
                    <SafeSpinner color={theme['$textPrimary'].val} />
                </YStack>
            );
        }
        if (state === 'error') return null;

        return (
            <YStack py='$8' px='$4' alignItems='center'>
                <Text color='$textSecondary' fontSize={16}>
                    {tr('No finished jobs yet')}
                </Text>
            </YStack>
        );
    };

    const renderFooter = () => (
        <YStack>
            {state === 'more' && (
                <YStack py='$4' alignItems='center'>
                    <SafeSpinner color={theme['$textPrimary'].val} />
                </YStack>
            )}
            {state === 'error' && (
                <YStack py='$5' px='$4' alignItems='center' space='$3'>
                    <Text color='$textSecondary' fontSize={16}>
                        {tr('Could not load the job history')}
                    </Text>
                    <Button onPress={() => load(...lastRequestRef.current)}>
                        <Button.Text>{tr('Retry')}</Button.Text>
                    </Button>
                </YStack>
            )}
            <Spacer height={200} />
        </YStack>
    );

    return (
        <YStack flex={1} bg='$surface'>
            <XStack alignItems='center' bg='$background' px='$3' py='$3' space='$3' borderBottomWidth={1} borderColor='$borderColorWithShadow'>
                <BackButton />
                <Text flex={1} color='$textPrimary' fontSize='$7' fontWeight='bold' numberOfLines={1}>
                    {tr('Job history')}
                </Text>
            </XStack>
            <FlatList
                data={orders}
                keyExtractor={(order) => String(order.id)}
                renderItem={renderOrder}
                refreshControl={<RefreshControl refreshing={state === 'refreshing'} onRefresh={() => load(1, 'refreshing')} tintColor={theme['$blue-500'].val} />}
                onEndReached={loadMore}
                onEndReachedThreshold={0.4}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={renderEmpty()}
                ListFooterComponent={renderFooter()}
            />
        </YStack>
    );
};

export default OrderHistoryScreen;
