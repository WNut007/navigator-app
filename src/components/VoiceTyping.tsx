import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from 'tamagui';
import { Microphone, Stop } from 'phosphor-react-native';
import { cancelSpeech, ensureMicPermission, isSpeechAvailable, joinSpeech, onSpeech, speechErrorKey, speechSupported, startSpeech, stopSpeech } from '../native/speech';
import { BRAND } from '../constants/brand';
import { tr, isThai } from '../utils/tr';

export const voiceTypingSupported = speechSupported;

const BARS = 7;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * 10V: voice typing in the chat composer. Speech becomes editable text; it never sends by itself.
 * Stops listening after 2 s of silence (in the native module).
 */
const VoiceTyping = ({ onCancel, onSend, bottomGap = 10 }) => {
    // listening | idle | error | blocked
    const [state, setState] = useState('idle');
    const [confirmed, setConfirmed] = useState('');
    const [partial, setPartial] = useState('');
    const [level, setLevel] = useState(0);
    const [seconds, setSeconds] = useState(0);
    const [error, setError] = useState(null);
    const confirmedRef = useRef('');
    confirmedRef.current = confirmed;

    const listen = useCallback(async () => {
        setError(null);
        const permission = await ensureMicPermission();
        if (permission !== true) {
            setState(permission === 'blocked' ? 'blocked' : 'error');
            setError(tr('Allow the microphone to use voice typing.'));
            return;
        }
        try {
            if (!(await isSpeechAvailable())) {
                setState('error');
                setError(tr('This phone has no voice typing. Install or turn on Google voice typing.'));
                return;
            }
            setPartial('');
            setSeconds(0);
            setState('listening');
            await startSpeech(isThai() ? 'th-TH' : 'en-US');
        } catch (err) {
            setState('error');
            setError(err?.message || tr('Voice typing stopped. Tap the mic to try again.'));
        }
    }, []);

    useEffect(() => {
        const off = onSpeech((event) => {
            switch (event?.type) {
                case 'partial':
                    setPartial(event.text ?? '');
                    break;
                case 'final':
                    setConfirmed((current) => joinSpeech(current, event.text));
                    setPartial('');
                    break;
                case 'rms':
                    setLevel(Math.max(0, Math.min(1, (Number(event.value) + 2) / 12)));
                    break;
                case 'error':
                    setPartial('');
                    setState('error');
                    setError(tr(speechErrorKey(event.code)));
                    break;
                case 'end':
                    setLevel(0);
                    setState((current) => (current === 'listening' ? 'idle' : current));
                    break;
                default:
                    break;
            }
        });
        listen();
        return () => {
            off();
            cancelSpeech();
        };
    }, [listen]);

    useEffect(() => {
        if (state !== 'listening') return undefined;
        const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
        return () => clearInterval(timer);
    }, [state]);

    const listening = state === 'listening';
    const textValue = joinSpeech(confirmed, partial);

    const toggle = () => {
        if (listening) {
            stopSpeech();
            return;
        }
        if (state === 'blocked') {
            Linking.openSettings();
            return;
        }
        listen();
    };

    const send = () => {
        const value = joinSpeech(confirmedRef.current, partial);
        if (!value) return;
        cancelSpeech();
        onSend(value);
    };

    const cancel = () => {
        cancelSpeech();
        onCancel();
    };

    return (
        <View style={[styles.panel, { paddingBottom: bottomGap }]} testID='voice-typing'>
            <View style={styles.head}>
                <View style={[styles.dot, !listening && styles.dotOff]} />
                <Text color={BRAND.navy} fontSize={15} fontWeight='700' style={styles.flex}>
                    {listening
                        ? isThai()
                            ? tr('Listening… speak Thai')
                            : tr('Listening…')
                        : state === 'error' || state === 'blocked'
                          ? tr('Voice typing stopped')
                          : tr('Tap the mic to speak again')}
                </Text>
                {listening ? (
                    <Text color={BRAND.textSecondary} fontSize={13} testID='voice-timer'>
                        {clock(seconds)}
                    </Text>
                ) : null}
            </View>

            {listening && partial ? (
                <View style={styles.box} testID='voice-transcript'>
                    <Text color={BRAND.navy} fontSize={16}>
                        {confirmed ? `${confirmed} ` : ''}
                        <Text color='#8A96A8' fontSize={16}>
                            {partial}
                        </Text>
                    </Text>
                </View>
            ) : (
                <TextInput
                    value={confirmed}
                    onChangeText={setConfirmed}
                    placeholder={tr('What you say shows here')}
                    placeholderTextColor='#8A96A8'
                    multiline
                    style={[styles.box, styles.input]}
                    testID='voice-text'
                />
            )}

            {error ? (
                <Pressable onPress={toggle} accessibilityRole='button' testID='voice-error'>
                    <Text color={BRAND.red} fontSize={14}>
                        {error} {state === 'blocked' ? tr('Open settings') : tr('Retry')}
                    </Text>
                </Pressable>
            ) : null}

            <View style={styles.bars} accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
                {Array.from({ length: BARS }).map((_, index) => {
                    const shape = 1 - Math.abs(index - (BARS - 1) / 2) / BARS;
                    return <View key={index} style={[styles.bar, { height: 6 + (listening ? level * shape * 26 : 0) }]} />;
                })}
            </View>

            <View style={styles.actions}>
                <Pressable onPress={cancel} style={styles.side} accessibilityRole='button' testID='voice-cancel'>
                    <Text color={BRAND.navy} fontSize={16} fontWeight='600'>
                        {tr('Cancel')}
                    </Text>
                </Pressable>
                <Pressable
                    onPress={toggle}
                    style={[styles.micButton, listening && styles.micOn]}
                    accessibilityRole='button'
                    accessibilityLabel={listening ? tr('Stop listening') : tr('Speak')}
                    testID='voice-mic'
                >
                    {listening ? <Stop size={28} color='#fff' weight='fill' /> : <Microphone size={30} color='#fff' weight='fill' />}
                </Pressable>
                <Pressable onPress={send} disabled={!textValue} style={[styles.side, !textValue && styles.off]} accessibilityRole='button' testID='voice-send'>
                    <Text color={BRAND.orangeText} fontSize={16} fontWeight='700'>
                        {tr('Send')}
                    </Text>
                </Pressable>
            </View>
            <Text color={BRAND.textSecondary} fontSize={12} textAlign='center'>
                {tr('Stops listening after 2 s of silence · Edit before sending · Never sends by itself')}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    panel: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border, paddingHorizontal: 16, paddingTop: 12, gap: 10 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: BRAND.red },
    dotOff: { backgroundColor: BRAND.navyMuted },
    box: { minHeight: 64, maxHeight: 140, borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, padding: 10, backgroundColor: BRAND.background },
    input: { fontFamily: 'Anuphan', fontSize: 16, color: BRAND.navy, textAlignVertical: 'top' },
    bars: { height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
    bar: { width: 5, borderRadius: 2, backgroundColor: BRAND.orange },
    actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    side: { minWidth: 80, height: 48, alignItems: 'center', justifyContent: 'center' },
    off: { opacity: 0.4 },
    micButton: { width: 68, height: 68, borderRadius: 34, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    micOn: { backgroundColor: BRAND.orangeText },
});

export default VoiceTyping;
