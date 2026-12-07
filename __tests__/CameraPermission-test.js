jest.mock('../src/utils/tr', () => ({ tr: (s) => s }));

describe('ensureCameraPermission', () => {
    const load = (checked, result) => {
        jest.resetModules();
        const RN = require('react-native');
        RN.Platform.OS = 'android';
        RN.PermissionsAndroid.check = jest.fn().mockResolvedValue(checked);
        RN.PermissionsAndroid.request = jest.fn().mockResolvedValue(result);
        RN.Alert.alert = jest.fn();
        return { RN, ensure: require('../src/utils/camera-permission').ensureCameraPermission };
    };

    it('asks before the first photo and opens the camera once allowed', async () => {
        const { RN, ensure } = load(false, 'granted');
        await expect(ensure()).resolves.toBe(true);
        expect(RN.PermissionsAndroid.request).toHaveBeenCalledWith(RN.PermissionsAndroid.PERMISSIONS.CAMERA);
    });

    it('does not ask again when already allowed', async () => {
        const { RN, ensure } = load(true, 'denied');
        await expect(ensure()).resolves.toBe(true);
        expect(RN.PermissionsAndroid.request).not.toHaveBeenCalled();
    });

    it('explains and offers the settings when the camera is blocked', async () => {
        const { RN, ensure } = load(false, 'never_ask_again');
        await expect(ensure()).resolves.toBe(false);
        expect(RN.Alert.alert).toHaveBeenCalledWith('Camera is off', expect.any(String), expect.any(Array));
    });
});
