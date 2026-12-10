import { useState, useRef, useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, YStack, Button, Input, useTheme } from 'tamagui';
import { ArrowLeft, Flashlight, Keyboard } from 'phosphor-react-native';
import StatusTag from '../components/StatusTag';
import { BRAND } from '../constants/brand';
import { Order, Place } from '@fleetbase/sdk';
import { titleize } from 'inflected';
import { SectionHeader, SectionInfoLine } from '../components/Content';
import { isNone, resizePhoto } from '../utils';
import RNFS from 'react-native-fs';
import { toast } from '../utils/toast';
import { tr } from '../utils/tr';
import useBottomGap from '../hooks/use-bottom-gap';
import { useTempStore } from '../contexts/TempStoreContext';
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
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    // ShipCode: phone turned sideways → wide signature pad (layout follows the phone's auto-rotate)
    const isLandscape = windowWidth > windowHeight;
    const [isLoading, setIsLoading] = useState(false);
    const insets = useSafeAreaInsets();
    const bottomGap = useBottomGap();
    const [loadingOverlayMessage, setLoadingOverlayMessage] = useState(tr('Saving the proof of delivery...'));
    const [recipientName, setRecipientName] = useState('');
    const [torch, setTorch] = useState(false);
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

    // ShipCode: the pad's own footer is hidden; Clear / Confirm are native buttons below it
    const signatureWebStyle = `.m-signature-pad { box-shadow: none; border: none; margin: 0; }
              .m-signature-pad--body { border: none; }
              .m-signature-pad--footer { display: none; }
              body,html { width: 100%; height: 100%; margin: 0; }`;
    const trackingNumber = order.getAttribute('tracking_number.tracking_number') ?? order.id;
    const placeName = waypoint?.getAttribute('name') ?? waypoint?.getAttribute('street1');

    const header = (title, onBack = () => navigation.goBack(), dark = false) => (
        <View style={[styles.header, { paddingTop: insets.top + 8 }, dark ? styles.headerDark : null]}>
            <Pressable onPress={onBack} style={[styles.headerButton, dark ? styles.headerButtonDark : null]} accessibilityRole='button' accessibilityLabel={tr('Back')}>
                <ArrowLeft size={24} color={dark ? '#fff' : BRAND.navy} weight='bold' />
            </Pressable>
            <Text color={dark ? '#fff' : BRAND.navy} fontSize={20} fontWeight='700' flex={1} numberOfLines={1}>
                {title}
            </Text>
        </View>
    );

    const handleQrCodeScan = useCallback(
        async (data) => {
            setIsLoading(true);

            try {
                const proof = await order.captureQrCode(subject, { code: data.value, data, waypoint: waypoint?.id });
                setValue('proof', { proof, activity, order: order.id, waypoint: waypoint?.id, entity: entity?.id });
                navigation.goBack();
            } catch (err) {
                toast.error(err?.message || tr('Unable to validate the QR code. Please try again.'));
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
                const remarks = recipientName.trim() ? tr('Received by {name}', { name: recipientName.trim() }) : undefined;
                const proof = await order.captureSignature(subject, { signature, remarks });
                setValue('proof', { proof, activity, order: order.id, waypoint: waypoint?.id, entity: entity?.id });
                navigation.goBack();
            } catch (err) {
                toast.error(err?.message || tr('Unable to save the signature. Please try again.'));
                console.warn('Error capturing signature as proof:', err);
            } finally {
                setIsLoading(false);
            }
        },
        [navigation, recipientName]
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
                toast.error(err?.message || tr('Unable to upload the photos. Please try again.'));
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
                {header(tr('Photo of the label or goods'), () => setManualStep('code'))}
                <CameraCapture onDone={handleManualPhoto} />
            </YStack>
        );
    }

    if (method === 'scan' && manualStep === 'code') {
        return (
            <YStack bg='$background' flex={1}>
                {header(tr('Type the code'), () => setManualStep(null))}
                <YStack px='$4' pt='$4' space='$3'>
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
                <Button size='$5' bg={BRAND.orange} borderRadius={BRAND.radius} disabled={manualCode.trim().length < 4} opacity={manualCode.trim().length < 4 ? 0.5 : 1} onPress={() => setManualStep('photo')}>
                    <Button.Text color='$white' fontWeight='bold'>
                        {tr('Next: take a photo')}
                    </Button.Text>
                </Button>
                </YStack>
            </YStack>
        );
    }

    if (method === 'scan') {
        return (
            <View style={styles.dark}>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor='$white' />
                <QrCodeScanner onScan={handleQrCodeScan} torch={torch} />
                <View style={StyleSheet.absoluteFill} pointerEvents='box-none'>
                    {header(tr('Scan the QR on the parcel'), undefined, true)}
                    <View style={styles.flex} pointerEvents='none' />
                    <View style={[styles.scanFooter, { paddingBottom: bottomGap + 8 }]}>
                        <Text color='#fff' fontSize={17} fontWeight='600' textAlign='center'>
                            {tr('Fit the QR on the parcel inside the frame')}
                        </Text>
                        <Text color={BRAND.navyMuted} fontSize={15} textAlign='center'>
                            {tr('Job {tracking}', { tracking: trackingNumber })}
                        </Text>
                        <View style={styles.scanButtons}>
                            <Pressable
                                onPress={() => setTorch((value) => !value)}
                                style={[styles.scanButton, torch ? { backgroundColor: BRAND.orange, borderColor: BRAND.orange } : null]}
                                accessibilityRole='button'
                            >
                                <Flashlight size={22} color='#fff' weight={torch ? 'fill' : 'regular'} />
                                <Text color='#fff' fontSize={16} fontWeight='600'>
                                    {tr('Flashlight')}
                                </Text>
                            </Pressable>
                            <Pressable onPress={() => setManualStep('code')} style={styles.scanButton} accessibilityRole='button'>
                                <Keyboard size={22} color='#fff' />
                                <Text color='#fff' fontSize={16} fontWeight='600'>
                                    {tr('Type the code')}
                                </Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </View>
        );
    }

    if (method === 'photo') {
        return (
            <YStack bg='transparent' flex={1} position='relative'>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor={isDarkMode ? '$textPrimary' : '$white'} />
                {header(tr('Photo proof of delivery'))}
                <CameraCapture onDone={handlePhotosCaptured} />
            </YStack>
        );
    }

    if (method === 'signature') {
        const pad = (
            <View style={styles.pad}>
                <SignatureCanvas
                    ref={signatureScreenRef}
                    onOK={handleSignatureCompleted}
                    // only the signature itself, not the whole (mostly blank) pad
                    trimWhitespace={true}
                    onEmpty={() => toast.error(tr('Ask the recipient to sign first.'))}
                    descriptionText=''
                    backgroundColor='white'
                    style={styles.flex}
                    webStyle={signatureWebStyle}
                />
                <Text color='#9AA4B2' fontSize={14} style={styles.padHint} pointerEvents='none'>
                    {tr('Ask the recipient to sign inside this box')}
                </Text>
            </View>
        );
        const clearButton = (
            <Pressable onPress={() => signatureScreenRef.current?.clearSignature()} style={[styles.clearButton, isLandscape ? styles.wide : null]} accessibilityRole='button' testID='signature-clear'>
                <Text color={BRAND.navy} fontSize={17} fontWeight='700'>
                    {tr('Clear')}
                </Text>
            </Pressable>
        );
        const confirmButton = (
            <Pressable
                onPress={() => signatureScreenRef.current?.readSignature()}
                disabled={isLoading}
                style={[styles.confirmButton, isLandscape ? styles.wide : null, isLoading ? { opacity: 0.7 } : null]}
                accessibilityRole='button'
                testID='signature-confirm'
            >
                <Text color='#fff' fontSize={17} fontWeight='700'>
                    {tr('Confirm delivery')}
                </Text>
            </Pressable>
        );
        const nameInput = (compact = false) => (
            <TextInput
                value={recipientName}
                onChangeText={setRecipientName}
                placeholder={compact ? tr('Recipient name') : tr('Who received the parcel (optional)')}
                placeholderTextColor='#9AA4B2'
                style={[styles.input, compact ? styles.inputCompact : null]}
                returnKeyType='done'
                accessibilityLabel={tr('Recipient name')}
            />
        );

        if (isLandscape) {
            return (
                <View style={[styles.landscape, { paddingLeft: insets.left, paddingRight: insets.right }]} testID='signature-landscape'>
                    <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor='$white' />
                    <View style={[styles.aside, { paddingTop: insets.top + 12, paddingBottom: bottomGap }]}>
                        <View style={styles.asideTitle}>
                            <Pressable onPress={() => navigation.goBack()} style={styles.headerButton} accessibilityRole='button' accessibilityLabel={tr('Back')}>
                                <ArrowLeft size={22} color={BRAND.navy} weight='bold' />
                            </Pressable>
                            <Text color={BRAND.navy} fontSize={18} fontWeight='700' flex={1} numberOfLines={1}>
                                {tr('Recipient signature')}
                            </Text>
                        </View>
                        {placeName ? (
                            <Text color={BRAND.textSecondary} fontSize={13} numberOfLines={1}>
                                {tr('Deliver to {place}', { place: placeName })}
                            </Text>
                        ) : null}
                        <Text color={BRAND.navy} fontSize={15} fontWeight='700' numberOfLines={1}>
                            {trackingNumber}
                        </Text>
                        {nameInput(true)}
                        <View style={styles.flex} />
                        {clearButton}
                        {confirmButton}
                    </View>
                    <View style={[styles.flex, { padding: 12, paddingTop: insets.top + 12, paddingBottom: bottomGap }]}>{pad}</View>
                </View>
            );
        }

        return (
            <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined} testID='signature-portrait'>
                <LoadingOverlay visible={isLoading} text={loadingOverlayMessage} textColor='$white' />
                {header(tr('Recipient signature'))}
                <View style={styles.body}>
                    <View style={styles.infoCard}>
                        <View style={styles.flex}>
                            {placeName ? (
                                <Text color={BRAND.navy} fontSize={16} fontWeight='700' numberOfLines={1}>
                                    {tr('Deliver to {place}', { place: placeName })}
                                </Text>
                            ) : null}
                            <Text color={BRAND.textSecondary} fontSize={14} numberOfLines={1}>
                                {trackingNumber}
                            </Text>
                        </View>
                        <StatusTag status={order.getAttribute('status')} />
                    </View>
                    <View style={styles.field}>
                        <Text color={BRAND.navy} fontSize={15} fontWeight='600'>
                            {tr('Recipient name')}
                        </Text>
                        {nameInput()}
                    </View>
                    <View style={styles.padLabel}>
                        <Text color={BRAND.navy} fontSize={15} fontWeight='600'>
                            {tr('Recipient signature')}
                        </Text>
                        <Text color={BRAND.textSecondary} fontSize={13}>
                            {tr('Turn the phone sideways for a bigger box')}
                        </Text>
                    </View>
                    {pad}
                </View>
                <View style={[styles.actions, { paddingBottom: bottomGap }]}>
                    {clearButton}
                    {confirmButton}
                </View>
            </KeyboardAvoidingView>
        );
    }

    return <YStack flex={1}></YStack>;
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    page: { flex: 1, backgroundColor: BRAND.background },
    dark: { flex: 1, backgroundColor: '#000' },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: BRAND.border },
    headerDark: { backgroundColor: 'rgba(11,31,58,0.85)', borderBottomWidth: 0 },
    headerButton: { width: 44, height: 44, borderRadius: BRAND.radius, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BRAND.border },
    headerButtonDark: { borderColor: 'rgba(255,255,255,0.4)' },
    body: { flex: 1, padding: 16, gap: 12 },
    infoCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, padding: 12 },
    field: { gap: 6 },
    input: { height: 52, borderWidth: 1.5, borderColor: BRAND.border, borderRadius: BRAND.radius, backgroundColor: '#fff', paddingHorizontal: 14, fontFamily: 'Anuphan', fontSize: 17, color: BRAND.navy },
    pad: { flex: 1, minHeight: 200, borderWidth: 1.5, borderColor: BRAND.navyMuted, borderStyle: 'dashed', borderRadius: BRAND.radius, backgroundColor: '#fff', overflow: 'hidden' },
    padHint: { position: 'absolute', bottom: 10, left: 0, right: 0, textAlign: 'center' },
    actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border },
    clearButton: { width: 110, height: 56, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, alignItems: 'center', justifyContent: 'center' },
    confirmButton: { flex: 1, height: 56, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    landscape: { flex: 1, flexDirection: 'row', backgroundColor: BRAND.background },
    aside: { width: 250, backgroundColor: '#fff', borderRightWidth: 1, borderRightColor: BRAND.border, paddingHorizontal: 16, gap: 8 },
    asideTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    inputCompact: { height: 44, fontSize: 15 },
    wide: { width: '100%', flex: 0, height: 50 },
    padLabel: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
    scanFooter: { backgroundColor: 'rgba(11,31,58,0.85)', paddingHorizontal: 16, paddingTop: 16, gap: 6 },
    scanButtons: { flexDirection: 'row', gap: 10, marginTop: 10 },
    scanButton: { flex: 1, height: 52, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});

export default ProofOfDeliveryScreen;
