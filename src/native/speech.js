import { NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';

// ShipCode voice typing (10V): wraps the app's own Android module (android/.../speech/SpeechToTextModule.kt).
const Native = Platform.OS === 'android' ? NativeModules.ShipCodeSpeech : null;
const emitter = Native ? new NativeEventEmitter(Native) : null;

export const speechSupported = Boolean(Native);

export async function ensureMicPermission() {
    if (Platform.OS !== 'android') return false;
    const permission = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
    if (await PermissionsAndroid.check(permission)) return true;
    const result = await PermissionsAndroid.request(permission);
    if (result === PermissionsAndroid.RESULTS.GRANTED) return true;
    return result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : false;
}

export const isSpeechAvailable = async () => (Native ? Boolean(await Native.isAvailable()) : false);
export const startSpeech = (locale = 'th-TH') => Native?.start(locale);
export const stopSpeech = () => Native?.stop();
export const cancelSpeech = () => Native?.cancel();

/** Listen to recognizer events: { type: start|partial|final|rms|error|end, text?, value?, code? }. */
export function onSpeech(handler) {
    if (!emitter) return () => {};
    const subscription = emitter.addListener('ShipCodeSpeech', handler);
    return () => subscription.remove();
}

// Android SpeechRecognizer error codes → what to tell the driver
export function speechErrorKey(code) {
    switch (code) {
        case 6: // ERROR_SPEECH_TIMEOUT
        case 7: // ERROR_NO_MATCH
            return "Didn't catch that. Tap the mic and speak again.";
        case 9: // ERROR_INSUFFICIENT_PERMISSIONS
            return 'Allow the microphone to use voice typing.';
        case 1: // ERROR_NETWORK_TIMEOUT
        case 2: // ERROR_NETWORK
            return 'Voice typing needs the internet. Check the connection.';
        case 8: // ERROR_RECOGNIZER_BUSY
            return 'The microphone is busy. Try again.';
        default:
            return 'Voice typing stopped. Tap the mic to try again.';
    }
}

/** The text so far: what was confirmed plus what is still being heard. */
export const joinSpeech = (confirmed, partial) =>
    [confirmed, partial]
        .map((part) => String(part ?? '').trim())
        .filter(Boolean)
        .join(' ');
