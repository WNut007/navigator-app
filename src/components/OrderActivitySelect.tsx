import React, { useEffect, useState, useRef, useMemo, forwardRef, useImperativeHandle } from 'react';
import { Animated, SafeAreaView, Pressable, FlatList, LayoutAnimation, UIManager, Platform } from 'react-native';
import { Button, Text, YStack, XStack, Separator, useTheme } from 'tamagui';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faLightbulb, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { toast, ToastPosition } from '@backpackapp-io/react-native-toast';
import { useNavigation } from '@react-navigation/native';
import { WaypointItem } from './OrderWaypointList';
import BottomSheet, { BottomSheetView, BottomSheetFlatList } from '@gorhom/bottom-sheet';
import { Portal } from '@gorhom/portal';
import { formattedAddressFromPlace, formatAddressSecondaryIdentifier } from '../utils/location';
import { getColorFromStatus } from '../utils/format';
import useAppTheme from '../hooks/use-app-theme';
import PlaceMapView from './PlaceMapView';
import Spacer from './Spacer';
import Badge from './Badge';
import SafeSpinner from './SafeSpinner';
import { tr } from '../utils/tr';
import { stepLabel } from '../utils/order-steps';
import { BRAND } from '../constants/brand';

const OrderActivitySelect = forwardRef(({ onChange, waypoint, activities = [], snapTo = '100%', isLoading = false, activityLoading, portalHost = 'MainPortal', ...props }, ref) => {
    const theme = useTheme();
    const navigation = useNavigation();
    const { isDarkMode } = useAppTheme();
    const bottomSheetRef = useRef(null);
    const snapPoints = useMemo(() => [snapTo], [snapTo]);

    // Expose methods to the parent via ref.
    useImperativeHandle(
        ref,
        () => ({
            openBottomSheet: () => bottomSheetRef.current?.snapToPosition(snapTo),
            closeBottomSheet: () => bottomSheetRef.current?.close(),
            getBottomSheetRef: () => bottomSheetRef.current,
        }),
        [snapTo]
    );

    const openBottomSheet = () => {
        bottomSheetRef.current?.snapToPosition(snapTo);
    };

    const closeBottomSheet = () => {
        bottomSheetRef.current?.close();
    };

    const handleActivitySelect = async (activity) => {
        closeBottomSheet();
        if (typeof onChange === 'function') {
            onChange(activity);
        }
    };

    const renderActivity = ({ item: activity }) => {
        // ShipCode: one brand style for every step; the name comes in Thai from stepLabel
        const backgroundColor = '#fff';
        const borderColor = BRAND.orange;
        const fontColor = BRAND.navy;

        return (
            <Pressable onPress={() => handleActivitySelect(activity)} style={{ marginBottom: 14 }}>
                <YStack bg={backgroundColor} borderWidth={1.5} borderColor={borderColor} px='$3' py='$3' alignItems='center' justifyContent='flex-start' borderRadius={BRAND.radius}>
                    <XStack alignItems='flex-start'>
                        {activityLoading === activity.code && (
                            <YStack mt='$1' mr='$2'>
                                <SafeSpinner color={BRAND.orange} />
                            </YStack>
                        )}
                        <YStack flex={1} space='$1'>
                            <YStack space='$1'>
                                <Text fontSize={18} color={fontColor} fontWeight='bold' numberOfLines={1}>
                                    {stepLabel(activity)}
                                </Text>
                                {activity._resolved_details ?? activity.details ? <Text color={BRAND.textSecondary}>{tr(activity._resolved_details ?? activity.details)}</Text> : null}
                            </YStack>

                            {activity.require_pod && (
                                <XStack
                                    alignSelf='flex-start'
                                    bg='$warning'
                                    borderWidth={1}
                                    borderColor='$warningBorder'
                                    borderRadius='$4'
                                    px='$3'
                                    py='$2'
                                    mt='$2'
                                    alignItems='center'
                                    space='$2'
                                >
                                    <FontAwesomeIcon icon={faLightbulb} color={theme['$warningText'].val} />
                                    <Text color='$warningText'>{tr("Requires proof of delivery")}</Text>
                                </XStack>
                            )}
                        </YStack>
                    </XStack>
                </YStack>
            </Pressable>
        );
    };

    return (
        <YStack>
            <Portal hostName={portalHost}>
                <BottomSheet
                    ref={bottomSheetRef}
                    index={-1}
                    snapPoints={snapPoints}
                    keyboardBehavior='extend'
                    keyboardBlurBehavior='none'
                    enableDynamicSizing={false}
                    enablePanDownToClose={true}
                    enableOverDrag={false}
                    style={{ flex: 1, width: '100%' }}
                    backgroundStyle={{ backgroundColor: isDarkMode ? theme.surface.val : theme.background.val, borderWidth: 1, borderColor: theme.borderColorWithShadow.val }}
                    handleIndicatorStyle={{ backgroundColor: theme.secondary.val }}
                >
                    <BottomSheetView style={{ flex: 1, backgroundColor: isDarkMode ? theme.surface.val : theme.background.val }}>
                        <YStack>
                            <XStack alignItems='center' justifyContent='space-between' px='$5' mb='$4'>
                                <Text fontSize='$6' color='$textPrimary' fontWeight='bold'>{tr("Choose the next step")}</Text>
                            </XStack>
                            {waypoint && (
                                <YStack px='$3' pt='$4' mb='$4' borderTopWidth={1} borderBottomWidth={1} borderColor='$infoBorder' bg='$info'>
                                    <Text color='$infoText' fontWeight={17} fontWeight='bold' mb='$2' textTransform='uppercase'>{tr("Updating activity for:")}</Text>
                                    <WaypointItem
                                        waypoint={waypoint.serialize()}
                                        icon={faLocationDot}
                                        iconColor={theme['$infoText'].val}
                                        textStyle={{ fontSize: 14, fontWeight: 'bold', color: theme['$infoText'].val }}
                                    />
                                </YStack>
                            )}
                            {isLoading ? (
                                <YStack alignItems='center' justifyContent='center' height={200} width='100%'>
                                    <SafeSpinner color={theme['$textPrimary'].val} size='$6' />
                                </YStack>
                            ) : (
                                <BottomSheetFlatList
                                    data={activities}
                                    keyExtractor={(item, index) => index.toString()}
                                    showsVerticalScrollIndicator={false}
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={{ paddingLeft: 18, paddingRight: 18 }}
                                    renderItem={renderActivity}
                                    ListFooterComponent={<Spacer height={200} />}
                                />
                            )}
                            <Spacer height={200} />
                        </YStack>
                    </BottomSheetView>
                </BottomSheet>
            </Portal>
        </YStack>
    );
});

export default OrderActivitySelect;
