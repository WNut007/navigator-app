import React, { useMemo, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { ArrowLeft, Camera, CaretRight, X } from 'phosphor-react-native';
import { launchCamera } from 'react-native-image-picker';
import { ensureCameraPermission } from '../utils/camera-permission';
import { toast } from '../utils/toast';
import { useOrderManager } from '../contexts/OrderManagerContext';
import useFleetbase from '../hooks/use-fleetbase';
import { plainOrder } from '../utils/home-week';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';
import useBottomGap from '../hooks/use-bottom-gap';

// What the driver can report (mockup 12). Accidents go to the office as high priority.
export const ISSUE_TYPES = [
    { key: 'vehicle_breakdown', label: 'Vehicle breakdown', priority: 'high' },
    { key: 'accident', label: 'Accident', priority: 'critical' },
    { key: 'damaged_goods', label: 'Damaged goods', priority: 'high' },
    { key: 'failed_delivery', label: 'Cannot deliver', priority: 'medium' },
    { key: 'traffic', label: 'Road closed / traffic', priority: 'low' },
    { key: 'other', label: 'Other', priority: 'medium' },
];
const MAX_PHOTOS = 3;

export function buildIssue({ type, orderId, report, photos }) {
    const issueType = ISSUE_TYPES.find((item) => item.key === type);
    const body = { category: 'driver', type, priority: issueType?.priority ?? 'medium', report: String(report ?? '').trim() };
    if (orderId) body.order_id = orderId;
    if (photos?.length) body.photos = photos;
    return body;
}

const trackingOf = (order) => order?.tracking_number?.tracking_number ?? order?.tracking ?? order?.id;

/**
 * ShipCode: report a problem to the office (flat tyre, accident, damaged goods…), optionally for a job, with photos.
 */
const ReportIssueScreen = ({ route }) => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const bottomGap = useBottomGap();
    const { adapter } = useFleetbase();
    const { allActiveOrders = [] } = useOrderManager();
    const activeJobs = useMemo(() => (allActiveOrders ?? []).map(plainOrder).filter((order) => order?.id), [allActiveOrders]);
    const initialOrderId = route?.params?.orderId ?? activeJobs.find((order) => !['created', 'dispatched'].includes(order.status))?.id ?? null;
    const [type, setType] = useState(null);
    const [orderId, setOrderId] = useState(initialOrderId);
    const [report, setReport] = useState('');
    const [photos, setPhotos] = useState([]);
    const [isPicking, setIsPicking] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState(null);
    const selectedJob = activeJobs.find((order) => order.id === orderId) ?? (orderId ? { id: orderId } : null);

    const takePhoto = async () => {
        if (!(await ensureCameraPermission())) return;
        launchCamera({ mediaType: 'photo', includeBase64: true, maxWidth: 1280, maxHeight: 1280, quality: 0.7, saveToPhotos: false }, (response) => {
            if (response?.didCancel) return;
            const asset = response?.assets?.[0];
            if (response?.errorCode || !asset?.base64) {
                toast.error(tr('Unable to take the photo. Please try again.'));
                return;
            }
            setPhotos((current) => [...current, `data:${asset.type ?? 'image/jpeg'};base64,${asset.base64}`].slice(0, MAX_PHOTOS));
        });
    };

    const send = async () => {
        if (!type) {
            setError(tr('Choose what happened.'));
            return;
        }
        if (report.trim().length < 3) {
            setError(tr('Tell the office what happened.'));
            return;
        }
        setError(null);
        setIsSending(true);
        try {
            await adapter.post('issues', buildIssue({ type, orderId, report, photos }), { timeoutMs: 120000 });
            toast.success(tr('Sent to the office.'));
            navigation.goBack();
        } catch (err) {
            setError(err?.name === 'FeatureNotAvailableError' ? tr('Reporting is not available on the server yet. Please call the office.') : err?.message || tr('Unable to send. Please try again.'));
        } finally {
            setIsSending(false);
        }
    };

    return (
        <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
                <Pressable onPress={() => navigation.goBack()} style={styles.headerButton} accessibilityRole='button' accessibilityLabel={tr('Back')}>
                    <ArrowLeft size={24} color={BRAND.navy} weight='bold' />
                </Pressable>
                <Text color={BRAND.navy} fontSize={20} fontWeight='700'>
                    {tr('Report an issue')}
                </Text>
            </View>

            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps='handled'>
                <Text style={styles.label}>{tr('What happened')}</Text>
                <View style={styles.grid}>
                    {ISSUE_TYPES.map((item) => {
                        const active = type === item.key;
                        return (
                            <Pressable
                                key={item.key}
                                onPress={() => {
                                    setType(item.key);
                                    setError(null);
                                }}
                                style={[styles.choice, active ? styles.choiceActive : null]}
                                accessibilityRole='radio'
                                accessibilityState={{ selected: active }}
                                testID={`issue-type-${item.key}`}
                            >
                                <Text color={active ? BRAND.orangeText : BRAND.navy} fontSize={16} fontWeight='700' textAlign='center'>
                                    {tr(item.label)}
                                </Text>
                            </Pressable>
                        );
                    })}
                </View>

                <Text style={styles.label}>{tr('Related job')}</Text>
                <Pressable onPress={() => setIsPicking(true)} style={styles.field} accessibilityRole='button' testID='issue-job'>
                    <Text color={selectedJob ? BRAND.navy : BRAND.textSecondary} fontSize={17} fontWeight={selectedJob ? '600' : '400'} flex={1} numberOfLines={1}>
                        {selectedJob ? trackingOf(selectedJob) : tr('Not about a job')}
                    </Text>
                    <CaretRight size={18} color={BRAND.textSecondary} />
                </Pressable>

                <Text style={styles.label}>{tr('Details')}</Text>
                <TextInput
                    value={report}
                    onChangeText={(text) => {
                        setReport(text);
                        setError(null);
                    }}
                    placeholder={tr('e.g. flat tyre, parked at the petrol station near Samyan')}
                    placeholderTextColor='#9AA4B2'
                    multiline
                    textAlignVertical='top'
                    style={[styles.field, styles.textArea]}
                    accessibilityLabel={tr('Details')}
                    testID='issue-report'
                />

                <Text style={styles.label}>{tr('Photos')}</Text>
                <View style={styles.photos}>
                    {photos.map((uri, index) => (
                        <View key={index} style={styles.photo}>
                            <Image source={{ uri }} style={StyleSheet.absoluteFill} />
                            <Pressable onPress={() => setPhotos((current) => current.filter((_, i) => i !== index))} style={styles.removePhoto} accessibilityRole='button' accessibilityLabel={tr('Remove photo')}>
                                <X size={14} color='#fff' weight='bold' />
                            </Pressable>
                        </View>
                    ))}
                    {photos.length < MAX_PHOTOS ? (
                        <Pressable onPress={takePhoto} style={[styles.photo, styles.addPhoto]} accessibilityRole='button' accessibilityLabel={tr('Take a photo')} testID='issue-photo'>
                            <Camera size={26} color={BRAND.textSecondary} />
                        </Pressable>
                    ) : null}
                </View>

                {error ? (
                    <Text color={BRAND.red} fontSize={15} testID='issue-error'>
                        {error}
                    </Text>
                ) : null}
            </ScrollView>

            <View style={[styles.footer, { paddingBottom: bottomGap }]}>
                <Pressable onPress={send} disabled={isSending} style={[styles.submit, isSending ? { opacity: 0.75 } : null]} accessibilityRole='button' testID='issue-send'>
                    {isSending ? <Spinner color='#fff' /> : null}
                    <Text color='#fff' fontSize={18} fontWeight='700'>
                        {isSending ? tr('Sending...') : error ? tr('Try again') : tr('Send to the office')}
                    </Text>
                </Pressable>
            </View>

            <Modal visible={isPicking} transparent animationType='fade' onRequestClose={() => setIsPicking(false)}>
                <Pressable style={styles.backdrop} onPress={() => setIsPicking(false)}>
                    <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
                        <Text color={BRAND.navy} fontSize={19} fontWeight='700'>
                            {tr('Related job')}
                        </Text>
                        {[null, ...activeJobs].map((job) => (
                            <Pressable
                                key={job?.id ?? 'none'}
                                onPress={() => {
                                    setOrderId(job?.id ?? null);
                                    setIsPicking(false);
                                }}
                                style={[styles.option, (job?.id ?? null) === orderId ? styles.choiceActive : null]}
                                accessibilityRole='button'
                            >
                                <Text color={BRAND.navy} fontSize={16} fontWeight='600'>
                                    {job ? trackingOf(job) : tr('Not about a job')}
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                </Pressable>
            </Modal>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: BRAND.background },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: BRAND.border },
    headerButton: { width: 44, height: 44, borderRadius: BRAND.radius, alignItems: 'center', justifyContent: 'center' },
    body: { padding: 16, gap: 10 },
    label: { fontFamily: 'Anuphan', fontSize: 15, fontWeight: '600', color: BRAND.navy, marginTop: 6 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: { width: '48.5%', height: 48, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    choiceActive: { borderColor: BRAND.orange, backgroundColor: BRAND.orangeSoft },
    field: { minHeight: 52, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, backgroundColor: '#fff', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' },
    textArea: { height: 130, paddingTop: 12, fontFamily: 'Anuphan', fontSize: 17, color: BRAND.navy },
    photos: { flexDirection: 'row', gap: 10 },
    photo: { width: 84, height: 84, borderRadius: BRAND.radius, overflow: 'hidden', backgroundColor: BRAND.navyMuted },
    addPhoto: { backgroundColor: '#fff', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#9AA4B2', alignItems: 'center', justifyContent: 'center' },
    removePhoto: { position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(11,31,58,0.75)', alignItems: 'center', justifyContent: 'center' },
    footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: BRAND.border },
    submit: { height: 56, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    backdrop: { flex: 1, backgroundColor: 'rgba(11,31,58,0.45)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: '#fff', borderTopLeftRadius: BRAND.radius, borderTopRightRadius: BRAND.radius, padding: 16, gap: 8 },
    option: { minHeight: 52, borderRadius: BRAND.radius, borderWidth: 1.5, borderColor: BRAND.border, paddingHorizontal: 14, justifyContent: 'center' },
});

export default ReportIssueScreen;
