import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { FilePdf, File as FileIcon, Package, QrCode, Signature, X } from 'phosphor-react-native';
import FileViewer from 'react-native-file-viewer';
import RNFS from 'react-native-fs';
import useFleetbase from '../hooks/use-fleetbase';
import { format } from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { proofRows, itemGroups, itemCount, itemFacts, itemQuantity, fileKind, fileName, fileSize } from '../utils/order-details';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const when = (value) => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : format(date, 'd MMM yyyy HH:mm');
};

export const stopName = (stop) => {
    if (!stop) return '';
    const label = stop.role === 'pickup' ? tr('Pickup point') : stop.number ? tr('Stop {n}', { n: stop.number }) : '';
    const place = stop.place?.name ?? stop.place?.street1 ?? '';
    return [label, place].filter(Boolean).join(' · ');
};

const stopLabel = (stop) => (stop?.role === 'pickup' ? tr('Pickup point') : stop?.number ? tr('Stop {n}', { n: stop.number }) : '');

const SectionTitle = ({ title, count, note }) => (
    <View style={styles.sectionTitle}>
        <Text color={BRAND.navy} fontSize={17} fontWeight='700'>
            {title}
        </Text>
        {count ? (
            <View style={styles.count}>
                <Text color='#fff' fontSize={13} fontWeight='600'>
                    {count}
                </Text>
            </View>
        ) : null}
        {note ? (
            <Text color={BRAND.textSecondary} fontSize={13}>
                {note}
            </Text>
        ) : null}
    </View>
);

// 4F: empty box with a grey icon, a bold title and one short line
const Empty = ({ icon: Icon, title, note, testID }) => (
    <View style={[styles.box, styles.emptyBox]} testID={testID}>
        <View style={styles.emptyIcon}>
            <Icon size={26} color={EMPTY_ICON} />
        </View>
        <Text color={BRAND.navy} fontSize={15} fontWeight='700' textAlign='center'>
            {title}
        </Text>
        {note ? (
            <Text color={BRAND.textSecondary} fontSize={13} textAlign='center'>
                {note}
            </Text>
        ) : null}
    </View>
);

const ProofThumb = ({ row }) => {
    if (row.kind === 'scan' || !row.images[0]) {
        return (
            <View style={[styles.thumb, styles.thumbPlain]}>
                <QrCode size={36} color={BRAND.navy} />
            </View>
        );
    }
    return <Image source={{ uri: row.images[0] }} style={[styles.thumb, row.kind === 'signature' && styles.thumbSignature]} resizeMode={row.kind === 'signature' ? 'contain' : 'cover'} />;
};

const EMPTY_ICON = '#8A96A8';

const PROOF_TITLES = { signature: 'Signature', photo: 'Photo', scan: 'Scan QR' };

const OrderMoreDetails = ({ order, stops = [], onItemPress }) => {
    const { adapter } = useFleetbase();
    const adapterRef = useRef(adapter);
    adapterRef.current = adapter;
    const insets = useSafeAreaInsets();
    const id = order?.id;
    const [proofs, setProofs] = useState(null);
    const [proofError, setProofError] = useState(false);
    const [viewer, setViewer] = useState(null);
    const [opening, setOpening] = useState(null);
    const [fileError, setFileError] = useState(null);

    const entities = order?.getAttribute?.('payload.entities', []) ?? [];
    const files = order?.getAttribute?.('files', []) ?? [];
    const currency = order?.getAttribute?.('payload.cod_currency') ?? 'THB';

    const loadProofs = useCallback(async () => {
        const api = adapterRef.current;
        if (!api || !id) return;
        setProofError(false);
        setProofs(null);
        try {
            const result = await api.get(`orders/${id}/proofs`);
            setProofs(Array.isArray(result) ? result : (result?.data ?? []));
        } catch (error) {
            console.warn('Error loading order proofs:', error);
            setProofError(true);
        }
    }, [id, !!adapter]);

    useEffect(() => {
        loadProofs();
    }, [loadProofs]);

    // 4E: a multi-drop job opens on the stop being worked on (pickup: everything, as all goods are collected there)
    const currentStop = stops.length > 2 ? (stops.find((stop) => stop.current) ?? null) : null;
    const canFilter = Boolean(currentStop && currentStop.role !== 'pickup');
    const dropCount = stops.filter((stop) => stop.role !== 'pickup').length;
    const [scope, setScope] = useState(canFilter ? 'stop' : 'all');
    const currentKey = canFilter ? currentStop?.place?.id : null;
    useEffect(() => {
        setScope(currentKey ? 'stop' : 'all');
    }, [currentKey]);
    const onlyStop = canFilter && scope === 'stop';

    const allRows = useMemo(() => proofRows(proofs ?? [], stops), [proofs, stops]);
    const allGroups = useMemo(() => itemGroups(entities, stops), [entities, stops]);
    const rows = onlyStop ? allRows.filter((row) => row.stop === currentStop) : allRows;
    const groups = onlyStop ? allGroups.filter((group) => group.stop === currentStop) : allGroups;
    const totalPieces = itemCount(entities);
    const pieces = onlyStop ? groups.reduce((sum, group) => sum + itemCount(group.items), 0) : totalPieces;

    const openFile = async (file, index) => {
        if (!file?.url) return;
        setFileError(null);
        if (fileKind(file) === 'image') {
            setViewer(file.url);
            return;
        }
        setOpening(index);
        try {
            const name = fileName(file).replace(/[^\w.\-ก-๙]/g, '_');
            const localFile = `${RNFS.DocumentDirectoryPath}/${name}`;
            const result = await RNFS.downloadFile({ fromUrl: file.url, toFile: localFile }).promise;
            if (result.statusCode && result.statusCode >= 400) throw new Error(`HTTP ${result.statusCode}`);
            await FileViewer.open(localFile);
        } catch (error) {
            console.warn('Error opening file:', error);
            setFileError(index);
        } finally {
            setOpening(null);
        }
    };

    const proofSection = (
        <>
            <SectionTitle title={tr('Proof of delivery')} count={rows.length} note={onlyStop ? tr('for this stop') : null} />
            {proofError ? (
                <View style={[styles.box, styles.empty]}>
                    <Text color={BRAND.red} fontSize={14}>
                        {tr('Could not load proof of delivery')}
                    </Text>
                    <Pressable onPress={loadProofs} style={styles.retry} accessibilityRole='button' testID='proofs-retry'>
                        <Text color={BRAND.orangeText} fontSize={14} fontWeight='700'>
                            {tr('Retry')}
                        </Text>
                    </Pressable>
                </View>
            ) : proofs === null ? (
                <View style={[styles.box, styles.empty]}>
                    <Spinner color={BRAND.orange} />
                </View>
            ) : rows.length ? (
                <View style={styles.box}>
                    <Text color={BRAND.textSecondary} fontSize={13} style={styles.hint}>
                        {tr('Tap a picture to see it full screen')}
                    </Text>
                    {rows.map((row) => (
                        <Pressable key={row.id} onPress={() => (row.images[0] ? setViewer(row.images[0]) : null)} style={styles.row} accessibilityRole='button' testID={`proof-${row.kind}`}>
                            <ProofThumb row={row} />
                            <View style={styles.flex}>
                                <View style={styles.titleLine}>
                                    <Text color={BRAND.navy} fontSize={15} fontWeight='700'>
                                        {tr(PROOF_TITLES[row.kind])}
                                        {row.count > 1 ? ` (${tr('{n} pictures', { n: row.count })})` : ''}
                                    </Text>
                                    <View style={styles.doneTag}>
                                        <Text color='#14532D' fontSize={12} fontWeight='600'>
                                            {tr('Delivered')}
                                        </Text>
                                    </View>
                                </View>
                                {[stopName(row.stop), row.note, row.code ? tr('Code {code}', { code: row.code }) : '', when(row.createdAt)].filter(Boolean).map((line, index) => (
                                    <Text key={index} color={BRAND.textSecondary} fontSize={13} numberOfLines={2}>
                                        {line}
                                    </Text>
                                ))}
                            </View>
                        </Pressable>
                    ))}
                </View>
            ) : (
                <Empty icon={Signature} title={tr('No proof yet')} note={onlyStop ? tr('Shows here once this stop is delivered') : tr('Shows here once a stop is delivered')} testID='empty-proofs' />
            )}
        </>
    );

    const itemSection = (
        <>
            <SectionTitle title={tr('Items')} count={pieces ? tr('{n} pcs', { n: pieces }) : null} note={onlyStop && totalPieces > pieces ? tr('of {n}', { n: totalPieces }) : null} />
            {groups.length ? (
                <View style={[styles.box, styles.clip]}>
                    {groups.map((group, groupIndex) => (
                        <View key={groupIndex}>
                            {group.stop || groups.length > 1 ? (
                                <View style={[styles.groupHead, groupIndex > 0 && styles.divider]}>
                                    <Text color={BRAND.orangeText} fontSize={13} fontWeight='700' numberOfLines={1}>
                                        {group.stop ? [stopName(group.stop), group.stop.place?.customer?.name].filter(Boolean).join(' · ') : tr('Other items')}
                                    </Text>
                                </View>
                            ) : null}
                            {group.items.map((entity, index) => {
                                const facts = itemFacts(entity);
                                const value = entity.declared_value ?? entity.price;
                                return (
                                    <Pressable
                                        key={entity.id ?? index}
                                        onPress={() => onItemPress?.({ entity, waypoint: group.stop?.place })}
                                        style={[styles.row, styles.rowTop]}
                                        accessibilityRole='button'
                                        testID='order-item'
                                    >
                                        {entity.photo_url ? (
                                            <Image source={{ uri: entity.photo_url }} style={styles.itemThumb} />
                                        ) : (
                                            <View style={[styles.itemThumb, styles.thumbPlain]}>
                                                <Package size={26} color={BRAND.navy} />
                                            </View>
                                        )}
                                        <View style={styles.flex}>
                                            <View style={styles.titleLine}>
                                                <Text color={BRAND.navy} fontSize={15} fontWeight='700' style={styles.flex}>
                                                    {entity.name ?? '-'}
                                                </Text>
                                                <Text color={BRAND.navy} fontSize={15} fontWeight='700'>
                                                    x{itemQuantity(entity)}
                                                </Text>
                                            </View>
                                            {facts ? (
                                                <Text color={BRAND.textSecondary} fontSize={13}>
                                                    {facts}
                                                </Text>
                                            ) : null}
                                            {value != null && value !== '' && Number(value) > 0 ? (
                                                <Text color={BRAND.navy} fontSize={13} fontWeight='600'>
                                                    {tr('Value {amount}', { amount: formatCurrency(value, entity.currency ?? currency) })}
                                                </Text>
                                            ) : null}
                                        </View>
                                    </Pressable>
                                );
                            })}
                        </View>
                    ))}
                </View>
            ) : (
                <Empty icon={Package} title={tr('No items listed')} note={onlyStop ? tr('The office has not added items for this stop') : tr('The office has not added items to this job')} testID='empty-items' />
            )}
        </>
    );

    const fileSection = (
        <>
            <SectionTitle title={tr('Documents and files')} count={files.length || null} note={onlyStop && files.length ? tr('whole job') : null} />
            {files.length ? (
                <View style={styles.box}>
                    {files.map((file, index) => {
                        const kind = fileKind(file);
                        const meta = [fileSize(file.file_size), when(file.created_at)].filter(Boolean).join(' · ');
                        return (
                            <Pressable
                                key={file.id ?? index}
                                onPress={() => openFile(file, index)}
                                disabled={opening === index}
                                style={[styles.row, index > 0 && styles.divider]}
                                accessibilityRole='button'
                                testID='order-file'
                            >
                                {kind === 'image' ? (
                                    <Image source={{ uri: file.url }} style={styles.fileThumb} />
                                ) : (
                                    <View style={[styles.fileThumb, kind === 'pdf' ? styles.pdf : styles.thumbPlain]}>
                                        {kind === 'pdf' ? <FilePdf size={24} color='#B91C1C' /> : <FileIcon size={24} color={BRAND.navy} />}
                                    </View>
                                )}
                                <View style={styles.flex}>
                                    <Text color={BRAND.navy} fontSize={15} fontWeight='600' numberOfLines={1}>
                                        {fileName(file)}
                                    </Text>
                                    {meta ? (
                                        <Text color={BRAND.textSecondary} fontSize={13}>
                                            {meta}
                                        </Text>
                                    ) : null}
                                    {fileError === index ? (
                                        <Text color={BRAND.red} fontSize={13}>
                                            {tr('Could not open the file. Tap to try again.')}
                                        </Text>
                                    ) : null}
                                </View>
                                {opening === index ? (
                                    <Spinner color={BRAND.orange} />
                                ) : (
                                    <Text color={BRAND.orangeText} fontSize={14} fontWeight='700'>
                                        {tr('Open')}
                                    </Text>
                                )}
                            </Pressable>
                        );
                    })}
                </View>
            ) : (
                <Empty icon={FileIcon} title={tr('No documents or files')} note={tr('The office has not attached files to this job')} testID='empty-files' />
            )}
        </>
    );

    const sections = onlyStop ? [itemSection, proofSection, fileSection] : [proofSection, itemSection, fileSection];

    return (
        <View style={styles.wrap} testID='order-more-details'>
            {canFilter ? (
                <View style={styles.tabs} accessibilityRole='tablist'>
                    {[
                        { key: 'stop', label: `${stopLabel(currentStop)} (${tr('this stop')})` },
                        { key: 'all', label: tr('All ({n} stops)', { n: dropCount }) },
                    ].map((tab) => (
                        <Pressable
                            key={tab.key}
                            onPress={() => setScope(tab.key)}
                            style={[styles.tab, scope === tab.key && styles.tabOn]}
                            accessibilityRole='tab'
                            accessibilityState={{ selected: scope === tab.key }}
                            testID={`details-${tab.key}`}
                        >
                            <Text color={scope === tab.key ? '#fff' : BRAND.navy} fontSize={15} fontWeight={scope === tab.key ? '700' : '600'} numberOfLines={1}>
                                {tab.label}
                            </Text>
                        </Pressable>
                    ))}
                </View>
            ) : null}
            {sections.map((section, index) => (
                <React.Fragment key={index}>{section}</React.Fragment>
            ))}

            <Modal visible={!!viewer} animationType='fade' transparent onRequestClose={() => setViewer(null)}>
                <View style={styles.viewer}>
                    {viewer ? <Image source={{ uri: viewer }} style={styles.viewerImage} resizeMode='contain' /> : null}
                    <Pressable onPress={() => setViewer(null)} style={[styles.viewerClose, { top: insets.top + 12 }]} accessibilityRole='button' accessibilityLabel={tr('Close')}>
                        <X size={24} color='#fff' weight='bold' />
                    </Pressable>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    wrap: { gap: 10 },
    emptyBox: { paddingVertical: 20, paddingHorizontal: 16, alignItems: 'center', gap: 6 },
    emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: BRAND.background, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
    tabs: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius, marginTop: 6 },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderRadius: BRAND.tagRadius },
    tabOn: { backgroundColor: BRAND.navy },
    flex: { flex: 1, minWidth: 0 },
    sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
    count: { backgroundColor: BRAND.navy, borderRadius: BRAND.tagRadius, paddingHorizontal: 8, paddingVertical: 1 },
    box: { backgroundColor: '#fff', borderWidth: 1, borderColor: BRAND.border, borderRadius: BRAND.radius },
    clip: { overflow: 'hidden' },
    empty: { padding: 16, alignItems: 'center', gap: 8 },
    retry: { paddingHorizontal: 14, paddingVertical: 8 },
    hint: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderTopWidth: 1, borderTopColor: BRAND.border },
    rowTop: { alignItems: 'flex-start' },
    divider: { borderTopWidth: 1, borderTopColor: BRAND.border },
    titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    thumb: { width: 72, height: 72, borderRadius: BRAND.radius, backgroundColor: '#FAFBFC' },
    thumbSignature: { width: 96, borderWidth: 1, borderColor: BRAND.border },
    thumbPlain: { backgroundColor: '#F5F6F8', alignItems: 'center', justifyContent: 'center' },
    doneTag: { backgroundColor: BRAND.greenSoft, borderRadius: BRAND.tagRadius, paddingHorizontal: 6, paddingVertical: 1 },
    groupHead: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, backgroundColor: '#F5F6F8' },
    itemThumb: { width: 56, height: 56, borderRadius: BRAND.radius },
    fileThumb: { width: 44, height: 52, borderRadius: BRAND.radius },
    pdf: { backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center' },
    viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
    viewerImage: { width: '100%', height: '100%' },
    viewerClose: {
        position: 'absolute',
        right: 16,
        width: 46,
        height: 46,
        borderRadius: BRAND.radius,
        backgroundColor: 'rgba(255,255,255,0.15)',
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default OrderMoreDetails;
