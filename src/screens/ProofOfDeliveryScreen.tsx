import { useState, useRef, useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Image, Text, YStack, XStack, Spinner, Button, Input, useTheme } from 'tamagui';
import { Order, Place } from '@fleetbase/sdk';
import { titleize } from 'inflected';
import { SectionHeader, SectionInfoLine } from '../components/Content';
import { isNone, resizePhoto } from '../utils';
import RNFS from 'react-native-fs';
import { toast } from '../utils/toast';
import { tr } from '../utils/tr';
import { useTempStore } from '../contexts/TempStoreContext';
import useDimensions from '../hooks/use-dimensions';
import useFleetbase from '../hooks/use-fleetbase';
import useAppTheme from '../hooks/use-app-theme';
import QrCodeScanner from '../components/QrCodeScanner';
import CameraCapture from '../components/CameraCapture';
import BackButton from '../components/BackButton';
import CustomHeader from '../components/CustomHeader';
import LoadingOverlay from '../components/LoadingOverlay';
import SignatureCanvas from 'react-native-signature-canvas';

const ProofOfDeliveryScreen = ({ route }) => {
    const theme = useTheme();
    const navigation = useNavigation();
    const { isDarkMode } = useAppTheme();
    const { adapter } = useFleetbase();
    const { setValue } = useTempStore();
    const { screenWidth, screenHeight } = useDimensions();
    const [isLoading, setIsLoading] = useState(false);
    const [loadingOverlayMessage, setLoadingOverlayMessage] = useState('Capturing Proof of Delivery...');
    const signatureScreenRef = useRef();
    // ShipCode: QR typed by hand when the label can't be scanned — 'code' form, then a required 'photo'
    const [manualStep, setManualStep] = useState<null | 'code' | 'photo'>(null);
    const [manualCode, setManualCode] = useState('');
    const params = route.params ?? {};
    const activity = params.activity;
    const order = new Order(params.order, adapter);
    const waypoint = new Place(params.waypoint, adapter);
    const entity = params.entity;
    const method = activity.pod_method;
    const isWaypointActivity = waypoint && typeof waypoint.getAttribute('tracking') === 'string' && waypoint.getAttribute('tracking').length;
    const subject = entity ?? (isWaypointActivity ? waypoint : order);

    const signatureWebStyle = `.m-signature-pad { box-shadow: none; border: none; }
              .m-signature-pad--body { border: none; }
              .m-signature-pad--footer { position: absolute; bottom: 0; left: 0; right: 0; min-height: 80px; padding-bottom: 2rem; padding-top: 1.75rem; border-top: 1px ${theme['$borderColor'].val} solid; background-color: ${theme['$surface'].val} }
              .m-signature-pad--footer > .button { background-color: 'transparent'; font-size: 0.75rem; color: ${theme['$textPrimary'].val}; }
              .m-signature-pad--footer > .description { font-size: 0.75rem; color: ${theme['$textSecondary'].val}; }
              body,html { width: ${screenWidth}px; height: ${screenHeight}px; }`;

    const handleQrCodeScan = useCallback(
        async (data) => {
            setIsLoading(true);

            try {
                const proof = await order.captureQrCode(subject, { code: data.value, data, waypoint: waypoint?.id });
                setValue('proof', { proof, activity, order: order.id, waypoint: waypoint?.id, entity: entity?.id });
                navigation.goBack();
            } catch (err) {
                toast.error(err.message ?? 'Unable to validate captured QR Code.');
                console.warn('Error capturing QR code as proof:', err);
            } finally {
                setIsLoading(false);
            }
        },
        [navigation]
    );

    const handleSignatureCompleted = useCallback(
        async (signature) => {
            setIsLoading(true);

            try {
                const proof = await order.captureSignature(subject, { signature });
                setValue('proof', { proof, activity, order: order.id, waypoint: waypoint?.id, entity: entity?.id });
                navigation.goBack();
            } catch (err) {
                toast.error(err.message ?? 'Something went wrong saving the signature.');
                console.warn('Error capturing signature as proof:', err);
            } finally {
                setIsLoading(false);
            }
        },
        [navigation]
    );

    const handlePhotosCaptured = useCallback(
        async (photos = []) => {
            setIsLoading(true);

            // Resize all photos first in parallel
            try {
                // ShipCode: /driver/v1 takes photos as JPEG data URLs in JSON (resized to ≤1024 px first)
                const dataUrls = await Promise.all(
                    photos.map(async (p) => {
                        const smallUri = await resizePhoto(p.uri);
                        const path = String(smallUri).replace(/^file:\/\//, '');
                        const base64 = await RNFS.readFile(path, 'base64');
                        return `data:image/jpeg;base64,${base64}`;
                    })
                );

                // Same subject as the signature/QR proofs: the entity or waypoint, none for the whole order
                const subjectId = subject?.id && subject.id !== order.id ? subject.id : null;
                const proof = await adapter.post(`orders/${order.id}/capture-photo${subjectId ? `/${subjectId}` : ''}`, { photos: dataUrls });
                setValue('proof', { proof, activity, order: order.id, waypoint: waypoint?.id, entity: entity?.id });
                navigation.goBack();
            } catch (err) {
                toast.error(err.message ?? 'Unable to upload captured photos.');
                console.warn('Error capturing photos as proof:', err);
            } finally {
                setIsLoading(false);
            }
        },
        [adapter, navigation]
    );

    const toJpegDataUrl = async (uri) => {
        const smallUri = await resizePhoto(uri);
        const base64 = await RNFS.readFile(String(smallUri).replace(/^file:\/\//, ''), 'base64');
        return `data:image/jpeg;base64,${base64}`;
    };

    const handleManualPhoto = async (photos) => {
        if (!photos?.length) {
            return toast.error(tr('Take a photo of the label or the goods'));
        }
        setIsLoading(true);
        try {
            const photo = await toJpegDataUrl(photos[0].uri);
            const proof = await adapter.post(`orders/${order.id}/capture-qr/${subject.id}`, { code: manualCode.trim(), manual: true, photo });
            setValue('proof', { proof, activity, order: order.id, waypoint: waypoint?.id, entity: entity?.id });
            navigation.goBack();
        } catch (err) {
            // wrong code: back to the form so the driver can correct it
            toast.error(err.message ? tr(err.message) : tr('Unable to validate the code.'));
            setManualStep('code');
        } finally {
            setIsLoading(false);
        }
    };

    if (method === 'scan' && manualStep === 'photo') {
        return (
            <YStack bg='$background' flex={1}>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor={isDarkMode ? '$textPrimary' : '$white'} />
                <CustomHeader headerTransparent={true} headerShadowVisible={false} headerLeft={<BackButton onPress={() => setManualStep('code')} />} headerLeftStyle={{ paddingLeft: 10 }} />
                <CameraCapture onDone={handleManualPhoto} />
            </YStack>
        );
    }

    if (method === 'scan' && manualStep === 'code') {
        return (
            <YStack bg='$background' flex={1} px='$4' pt='$9' space='$3'>
                <CustomHeader headerTransparent={true} headerShadowVisible={false} headerLeft={<BackButton onPress={() => setManualStep(null)} />} headerLeftStyle={{ paddingLeft: 10 }} />
                <Text fontSize='$6' fontWeight='bold' color='$textPrimary'>
                    {tr('Enter the code by hand')}
                </Text>
                <Text color='$textSecondary'>{tr('Type the tracking number printed under the QR code. You will then take a photo of the label or the goods. The office will see that the code was entered by hand.')}</Text>
                <Input
                    size='$5'
                    value={manualCode}
                    onChangeText={setManualCode}
                    placeholder={tr('Tracking number')}
                    autoCapitalize='characters'
                    autoCorrect={false}
                    bg='$surface'
                    color='$textPrimary'
                />
                <Button size='$5' bg='$primary' disabled={manualCode.trim().length < 4} opacity={manualCode.trim().length < 4 ? 0.5 : 1} onPress={() => setManualStep('photo')}>
                    <Button.Text color='$white' fontWeight='bold'>
                        {tr('Next: take a photo')}
                    </Button.Text>
                </Button>
            </YStack>
        );
    }

    if (method === 'scan') {
        return (
            <YStack bg='transparent' flex={1}>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor={isDarkMode ? '$textPrimary' : '$white'} />
                <QrCodeScanner onScan={handleQrCodeScan} />
                {/* After the camera and on top of it: before, the live preview covered the bar with the back button */}
                <YStack position='absolute' top={0} left={0} right={0} zIndex={10}>
                    <CustomHeader
                        title={tr('Scan the QR code')}
                        titleColor='#fff'
                        backgroundColor='rgba(0,0,0,0.6)'
                        headerShadowVisible={false}
                        headerLeft={<BackButton bg='rgba(255,255,255,0.2)' iconColor='$white' />}
                        headerLeftStyle={{ paddingLeft: 10 }}
                    />
                </YStack>
                <YStack position='absolute' bottom={40} left={0} right={0} alignItems='center'>
                    <Button size='$4' bg='rgba(0,0,0,0.6)' borderColor='$white' borderWidth={1} onPress={() => setManualStep('code')}>
                        <Button.Text color='$white'>{tr('Enter code instead')}</Button.Text>
                    </Button>
                </YStack>
            </YStack>
        );
    }

    if (method === 'photo') {
        return (
            <YStack bg='transparent' flex={1} position='relative'>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor={isDarkMode ? '$textPrimary' : '$white'} />
                <CustomHeader
                    headerTransparent={true}
                    headerShadowVisible={false}
                    headerLeft={<BackButton />}
                    headerLeftStyle={{ paddingLeft: 10 }}
                    headerStyle={{ position: 'absolute', top: 0, left: 0, right: 0 }}
                />
                <CameraCapture onDone={handlePhotosCaptured} />
            </YStack>
        );
    }

    if (method === 'signature') {
        return (
            <YStack bg='$white' flex={1}>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor={isDarkMode ? '$textPrimary' : '$white'} />
                <CustomHeader headerTransparent={true} headerShadowVisible={false} headerLeft={<BackButton />} headerLeftStyle={{ paddingLeft: 10 }} />
                <SignatureCanvas
                    ref={signatureScreenRef}
                    onOK={handleSignatureCompleted}
                    // only the signature itself, not the whole (mostly blank) drawing area
                    trimWhitespace={true}
                    backgroundColor={'white'}
                    style={{ backgroundColor: 'white', flex: 1, width: '100%', height: '100%' }}
                    webStyle={signatureWebStyle}
                />
            </YStack>
        );
    }

    return <YStack flex={1}></YStack>;
};

export default ProofOfDeliveryScreen;
