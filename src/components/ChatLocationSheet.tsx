import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { Broadcast, MapPin } from 'phosphor-react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { useLocation } from '../contexts/LocationContext';
import { distanceMeters, distanceLabel, LIVE_DURATIONS } from '../utils/driver-chat';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const coordsOf = (location) => {
    const coords = location?.coords ?? location;
    const latitude = Number(coords?.latitude);
    const longitude = Number(coords?.longitude);
    return Number.isFinite(latitude) && Number.isFinite(longitude) && !(latitude === 0 && longitude === 0) ? { latitude, longitude } : null;
};

export const placePoint = (place) => {
    const pair = place?.location?.coordinates;
    if (Array.isArray(pair) && pair.length >= 2) return coordsOf({ latitude: pair[1], longitude: pair[0] });
    return coordsOf({ latitude: place?.latitude, longitude: place?.longitude });
};

/**
 * 10L: send the driver's position in a chat — live (default; stops by itself at the chosen time or when the stop
 * is delivered) or once. `onSend({ mode: 'live', until } | { mode: 'once', lat, lng })` returns a promise.
 */
const ChatLocationSheet = ({ visible, name, stopPlace, canLiveUntilStop = true, initialMode = 'live', onClose, onSend }) => {
    const insets = useSafeAreaInsets();
    const { location, trackLocation } = useLocation();
    const [mode, setMode] = useState('live');
    const [until, setUntil] = useState(canLiveUntilStop ? 'arrival' : 30);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const me = coordsOf(location);
    const stop = placePoint(stopPlace);
    const meters = useMemo(() => distanceMeters(me, stop), [me?.latitude, me?.longitude, stop?.latitude, stop?.longitude]);

    useEffect(() => {
        if (visible) {
            setError(null);
            // 10P: "Location" opens on send once, "Live location" on live
            setMode(initialMode === 'once' ? 'once' : 'live');
            // a fresh fix for the map and the "send once" position
            trackLocation?.();
        }
    }, [visible]);

    const durations = LIVE_DURATIONS.filter((item) => canLiveUntilStop || item.key !== 'arrival');

    const send = async () => {
        if (mode === 'once' && !me) {
            setError(tr('Your position is not known yet. Turn on location and try again.'));
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await onSend(mode === 'live' ? { mode, until } : { mode, lat: me.latitude, lng: me.longitude });
            onClose();
        } catch (err) {
            setError(err?.message || tr('Unable to send. Please try again.'));
        } finally {
            setBusy(false);
        }
    };

    const region = me ?? stop;
    return (
        <Modal visible={visible} transparent animationType='slide' onRequestClose={onClose}>
            <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={tr('Close')} />
            <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} testID='chat-location-sheet'>
                <View style={styles.grip} />
                <Text color={BRAND.navy} fontSize={18} fontWeight='700'>
                    {tr('Send location to {name}', { name })}
                </Text>
                <View style={styles.map}>
                    {region ? (
                        <MapView
                            style={StyleSheet.absoluteFill}
                            liteMode
                            initialRegion={{ ...region, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
                            scrollEnabled={false}
                            zoomEnabled={false}
                            pointerEvents='none'
                        >
                            {me ? <Marker coordinate={me} pinColor='#1E66F5' /> : null}
                            {stop ? <Marker coordinate={stop} pinColor={BRAND.navy} /> : null}
                            {me && stop ? <Polyline coordinates={[me, stop]} strokeColor={BRAND.orange} strokeWidth={3} lineDashPattern={[8, 6]} /> : null}
                        </MapView>
                    ) : (
                        <View style={styles.mapEmpty}>
                            <Spinner color={BRAND.orange} />
                        </View>
                    )}
                    {meters != null ? (
                        <View style={styles.distance}>
                            <Text color={BRAND.navy} fontSize={12} fontWeight='600'>
                                {tr('{distance} away', { distance: distanceLabel(meters) })}
                            </Text>
                        </View>
                    ) : null}
                </View>

                <Pressable
                    onPress={() => setMode('live')}
                    style={[styles.option, mode === 'live' && styles.optionOn]}
                    accessibilityRole='radio'
                    accessibilityState={{ checked: mode === 'live' }}
                    testID='location-live'
                >
                    <View style={[styles.optionIcon, { backgroundColor: BRAND.orange }]}>
                        <Broadcast size={22} color='#fff' />
                    </View>
                    <View style={styles.flex}>
                        <Text color={BRAND.navy} fontSize={16} fontWeight='700'>
                            {tr('Share live location')}
                        </Text>
                        <Text color={BRAND.textSecondary} fontSize={13}>
                            {tr('They see the car move on the map. Stops by itself at the stop or after the time you pick.')}
                        </Text>
                    </View>
                </Pressable>
                {mode === 'live' ? (
                    <View style={styles.durations}>
                        {durations.map((item) => (
                            <Pressable
                                key={item.key}
                                onPress={() => setUntil(item.key)}
                                style={[styles.duration, until === item.key && styles.durationOn]}
                                accessibilityRole='radio'
                                accessibilityState={{ checked: until === item.key }}
                                testID={`location-until-${item.key}`}
                            >
                                <Text color={until === item.key ? '#fff' : BRAND.navy} fontSize={14} fontWeight={until === item.key ? '700' : '600'} numberOfLines={1}>
                                    {tr(item.label)}
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                ) : null}
                <Pressable
                    onPress={() => setMode('once')}
                    style={[styles.option, mode === 'once' && styles.optionOn]}
                    accessibilityRole='radio'
                    accessibilityState={{ checked: mode === 'once' }}
                    testID='location-once'
                >
                    <View style={[styles.optionIcon, { backgroundColor: '#E8EDF4' }]}>
                        <MapPin size={22} color={BRAND.navy} />
                    </View>
                    <View style={styles.flex}>
                        <Text color={BRAND.navy} fontSize={16} fontWeight='700'>
                            {tr('Send current location')}
                        </Text>
                        <Text color={BRAND.textSecondary} fontSize={13}>
                            {tr('Once. They can open it in Google Maps.')}
                        </Text>
                    </View>
                </Pressable>
                {error ? (
                    <Text color={BRAND.red} fontSize={14} testID='location-error'>
                        {error}
                    </Text>
                ) : null}
                <Pressable onPress={send} disabled={busy} style={[styles.button, busy && styles.busy]} accessibilityRole='button' testID='location-send'>
                    {busy ? (
                        <Spinner color='#fff' />
                    ) : (
                        <Text color='#fff' fontSize={17} fontWeight='700'>
                            {mode === 'live' ? tr('Start sharing live location') : tr('Send this location')}
                        </Text>
                    )}
                </Pressable>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    backdrop: { flex: 1, backgroundColor: 'rgba(11,31,58,0.45)' },
    sheet: { backgroundColor: BRAND.background, borderTopLeftRadius: BRAND.radius, borderTopRightRadius: BRAND.radius, paddingHorizontal: 16, paddingTop: 10, gap: 10 },
    grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: BRAND.navyMuted },
    map: { height: 150, borderRadius: BRAND.radius, overflow: 'hidden', backgroundColor: '#DDE6F0' },
    mapEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    distance: { position: 'absolute', left: 8, bottom: 8, backgroundColor: '#fff', borderRadius: BRAND.tagRadius, paddingHorizontal: 8, paddingVertical: 2 },
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, backgroundColor: '#fff' },
    optionOn: { borderWidth: 2, borderColor: BRAND.orange },
    optionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    durations: { flexDirection: 'row', gap: 6 },
    duration: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: BRAND.tagRadius, borderWidth: 1, borderColor: BRAND.border, backgroundColor: '#fff' },
    durationOn: { backgroundColor: BRAND.navy, borderColor: BRAND.navy },
    button: { height: 52, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    busy: { opacity: 0.8 },
});

export default ChatLocationSheet;
