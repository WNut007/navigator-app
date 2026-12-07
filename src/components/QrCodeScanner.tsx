import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, Text, useWindowDimensions } from 'react-native';
import { APP_FONT_FAMILY } from '../../tamagui.config';
import { Camera, useCameraDevice, useCodeScanner, useCameraPermission } from 'react-native-vision-camera';
import { tr } from '../utils/tr';

type QrCodeScannerProps = {
    onScan: (data: string) => void;
    width?: number | string;
    height?: number | string;
    overlayStyle?: object;
    scanCooldown?: number; // ms before allowing next scan
    torch?: boolean;
    fullScreen?: boolean; // place the frame in the middle of the screen, whatever height the parent gives
};

export const QrCodeScanner: React.FC<QrCodeScannerProps> = ({ onScan, width = '100%', height = '100%', overlayStyle = {}, scanCooldown = 3000, torch = false, fullScreen = false }) => {
    const window = useWindowDimensions();
    const device = useCameraDevice('back');
    // ShipCode: render the camera only once permission is granted. Before, the camera started while
    // Android's permission dialog was still open, failed, and stayed black until the screen was reopened.
    const { hasPermission, requestPermission } = useCameraPermission();
    const [isScanning, setIsScanning] = useState(true);
    const cooldownRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        if (!hasPermission) {
            requestPermission().then((granted) => {
                if (!granted) console.warn('Camera permission not granted');
            });
        }

        return () => {
            if (cooldownRef.current) {
                clearTimeout(cooldownRef.current);
            }
        };
    }, []);

    const codeScanner = useCodeScanner({
        codeTypes: ['qr'],
        onCodeScanned: (codes) => {
            if (!isScanning || codes.length === 0) return;

            const scanned = codes[0];
            setIsScanning(false);

            if (typeof onScan === 'function') {
                onScan(scanned, codes);
            }

            cooldownRef.current = setTimeout(() => {
                setIsScanning(true);
            }, scanCooldown);
        },
    });

    if (!hasPermission) {
        return (
            <View style={[styles.noCamera, { width, height }]}>
                <Text style={{ fontFamily: APP_FONT_FAMILY, color: '#fff', textAlign: 'center', paddingHorizontal: 24 }}>{tr('Allow camera access to scan the QR code')}</Text>
                <Text style={{ fontFamily: APP_FONT_FAMILY, color: '#60a5fa', marginTop: 16 }} onPress={() => requestPermission()}>
                    {tr('Allow camera')}
                </Text>
            </View>
        );
    }

    if (!device) {
        return (
            <View style={[styles.noCamera, { width, height }]}>
                <Text style={{ fontFamily: APP_FONT_FAMILY, color: '#fff' }}>{tr("No camera available")}</Text>
            </View>
        );
    }

    return (
        <View style={fullScreen ? { width: window.width, height: window.height } : { width, height, flexGrow: 1 }}>
            <Camera style={StyleSheet.absoluteFill} device={device} isActive={true} codeScanner={codeScanner} torch={torch && device.hasTorch ? 'on' : 'off'} />
            {fullScreen ? (
                <View
                    pointerEvents='none'
                    testID='scan-frame'
                    style={[styles.overlayBox, { position: 'absolute', top: (window.height - FRAME) / 2, left: (window.width - FRAME) / 2 }, overlayStyle]}
                />
            ) : (
                <View pointerEvents='none' style={styles.overlayContainer}>
                    <View style={[styles.overlayBox, overlayStyle]} />
                </View>
            )}
        </View>
    );
};

const FRAME = 240;

const styles = StyleSheet.create({
    noCamera: {
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#000',
    },
    overlayContainer: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'center',
        alignItems: 'center',
    },
    overlayBox: {
        width: FRAME,
        height: FRAME,
        borderWidth: 3,
        borderRadius: 4,
        borderColor: '#F26B1D',
    },
});

export default QrCodeScanner;
