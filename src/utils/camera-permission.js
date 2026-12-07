import { PermissionsAndroid, Platform, Linking, Alert } from 'react-native';
import { tr } from './tr';

/**
 * ShipCode: ask for the camera before opening it. The app declares CAMERA, so on Android the image picker's
 * camera fails until the driver has allowed it; before, the first tap did nothing and it only worked after the
 * QR scanner had asked. Returns true when the camera may be used; explains and offers Settings when blocked.
 */
export async function ensureCameraPermission() {
    if (Platform.OS !== 'android') return true;
    const permission = PermissionsAndroid.PERMISSIONS.CAMERA;
    if (await PermissionsAndroid.check(permission)) return true;
    const result = await PermissionsAndroid.request(permission);
    if (result === PermissionsAndroid.RESULTS.GRANTED) return true;
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        Alert.alert(tr('Camera is off'), tr('Allow the camera for ShipCode Driver in the phone settings to take photos.'), [
            { text: tr('Cancel'), style: 'cancel' },
            { text: tr('Open settings'), onPress: () => Linking.openSettings() },
        ]);
    }
    return false;
}
