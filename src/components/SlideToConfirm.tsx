import React, { useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { Text, Spinner } from 'tamagui';
import { CaretDoubleRight } from 'phosphor-react-native';
import { BRAND } from '../constants/brand';

const HEIGHT = 60;
const KNOB = 52;
const PAD = 4;

/**
 * ShipCode: slide the knob to the end to confirm a step (no accidental taps in the pocket).
 * Screen readers get a plain "activate" action instead of the gesture.
 */
const SlideToConfirm = ({ label, onConfirm, loading = false, disabled = false, color = BRAND.orange, testID = 'slide-to-confirm' }) => {
    const [width, setWidth] = useState(0);
    const x = useRef(new Animated.Value(0)).current;
    const maxRef = useRef(0);
    maxRef.current = Math.max(0, width - KNOB - PAD * 2);
    const lockedRef = useRef(false);
    lockedRef.current = loading || disabled;
    const confirmRef = useRef(onConfirm);
    confirmRef.current = onConfirm;

    const reset = () => Animated.spring(x, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start();

    const responder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => !lockedRef.current,
            onMoveShouldSetPanResponder: (_, g) => !lockedRef.current && Math.abs(g.dx) > 4,
            onPanResponderTerminationRequest: () => false,
            onPanResponderMove: (_, g) => x.setValue(Math.min(Math.max(0, g.dx), maxRef.current)),
            onPanResponderRelease: (_, g) => {
                if (maxRef.current > 0 && g.dx >= maxRef.current * 0.85) {
                    Animated.timing(x, { toValue: maxRef.current, duration: 80, useNativeDriver: false }).start(() => {
                        confirmRef.current?.();
                        reset();
                    });
                } else {
                    reset();
                }
            },
            onPanResponderTerminate: reset,
        })
    ).current;

    const textOpacity = x.interpolate({ inputRange: [0, Math.max(1, maxRef.current * 0.6)], outputRange: [1, 0], extrapolate: 'clamp' });
    const fill = Animated.add(x, KNOB + PAD);

    return (
        <View
            style={[styles.track, { opacity: disabled ? 0.5 : 1 }]}
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityRole='button'
            accessibilityLabel={label}
            accessibilityState={{ disabled: disabled || loading, busy: loading }}
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={() => !lockedRef.current && onConfirm?.()}
            testID={testID}
        >
            <Animated.View style={[styles.fill, { width: fill, backgroundColor: color }]} />
            <Animated.View style={[styles.labelBox, { opacity: loading ? 1 : textOpacity }]} pointerEvents='none'>
                <Text color={BRAND.navy} fontSize={18} fontWeight='700' numberOfLines={1}>
                    {label}
                </Text>
            </Animated.View>
            <Animated.View style={[styles.knob, { backgroundColor: color, transform: [{ translateX: x }] }]} {...responder.panHandlers}>
                {loading ? <Spinner color='#fff' /> : <CaretDoubleRight size={26} color='#fff' weight='bold' />}
            </Animated.View>
        </View>
    );
};

const styles = StyleSheet.create({
    track: {
        height: HEIGHT,
        borderRadius: BRAND.radius,
        backgroundColor: BRAND.orangeSoft,
        justifyContent: 'center',
        overflow: 'hidden',
    },
    fill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.25 },
    labelBox: { position: 'absolute', left: KNOB + PAD * 2, right: 12, alignItems: 'center' },
    knob: {
        position: 'absolute',
        left: PAD,
        width: KNOB,
        height: KNOB,
        borderRadius: BRAND.radius,
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default SlideToConfirm;
