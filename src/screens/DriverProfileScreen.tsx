import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import { ClockCounterClockwise, Warning, GasPump, Translate, HardDrives, SignOut, CaretRight } from 'phosphor-react-native';
import DeviceInfo from 'react-native-device-info';
import { showActionSheet } from '../utils';
import { toast } from '../utils/toast';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { formatThaiLocal } from '../utils/phone-th';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const initials = (name = '') =>
    String(name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0))
        .join('')
        .toUpperCase();

const MenuRow = ({ icon: Icon, title, value, onPress, soon = false, danger = false, busy = false, last = false, testID }) => (
    <Pressable
        onPress={soon ? () => toast(tr('Coming soon: this needs a server update first.')) : onPress}
        style={({ pressed }) => [styles.row, !last && styles.rowDivider, pressed && { backgroundColor: BRAND.background }]}
        accessibilityRole='button'
        testID={testID}
    >
        <Icon size={24} color={danger ? BRAND.red : soon ? '#9AA4B2' : BRAND.navy} />
        <Text flex={1} fontSize={17} fontWeight='600' color={danger ? BRAND.red : soon ? '#7A8594' : BRAND.navy}>
            {title}
        </Text>
        {soon ? (
            <View style={styles.soonTag}>
                <Text fontSize={12} fontWeight='600' color={BRAND.textSecondary}>
                    {tr('Coming soon')}
                </Text>
            </View>
        ) : null}
        {value ? (
            <Text fontSize={15} color={BRAND.textSecondary}>
                {value}
            </Text>
        ) : null}
        {busy ? <Spinner color={BRAND.red} /> : danger ? null : <CaretRight size={18} color={BRAND.textSecondary} />}
    </Pressable>
);

/**
 * ShipCode: the Account tab. Profile, job history, reports (once the API exists), language, server, sign out.
 */
const DriverProfileScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { language, languages, setLocale } = useLanguage();
    const { driver, logout, isSigningOut } = useAuth();
    const name = driver?.getAttribute('name') ?? '';
    const phone = driver?.getAttribute('phone');
    const photo = driver?.getAttribute('photo_url');
    const vehicle = driver?.getAttribute('vehicle');
    const plate = vehicle?.plate_number ?? driver?.getAttribute('vehicle_name') ?? vehicle?.name;

    const handleLanguage = useCallback(() => {
        const options = [...languages.map((lang) => lang.native), tr('Cancel')];
        showActionSheet({
            options,
            cancelButtonIndex: options.length - 1,
            onSelect: (index) => {
                if (index !== options.length - 1) {
                    setLocale(languages[index].code);
                }
            },
        });
    }, [languages, setLocale]);

    const handleSignOut = useCallback(() => {
        Alert.alert(tr('Sign out?'), tr('You will need your phone number and password to sign in again.'), [
            { text: tr('Cancel'), style: 'cancel' },
            {
                text: tr('Sign out'),
                style: 'destructive',
                onPress: async () => {
                    try {
                        await logout();
                    } catch (err) {
                        toast.error(tr('Unable to sign out. Please try again.'));
                    }
                },
            },
        ]);
    }, [logout]);

    return (
        <ScrollView style={styles.page} contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 32, paddingHorizontal: 16, gap: 16 }}>
            <Text color={BRAND.navy} fontSize={28} fontWeight='700'>
                {tr('Account')}
            </Text>

            <View style={styles.profile}>
                {photo ? (
                    <Image source={{ uri: photo }} style={styles.avatar} />
                ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text color='#fff' fontSize={22} fontWeight='700'>
                            {initials(name)}
                        </Text>
                    </View>
                )}
                <View style={styles.flex}>
                    <Text color='#fff' fontSize={20} fontWeight='700' numberOfLines={1}>
                        {name}
                    </Text>
                    <Text color={BRAND.navyMuted} fontSize={15} numberOfLines={1}>
                        {[phone ? formatThaiLocal(phone) || phone : null, plate ? tr('Vehicle {plate}', { plate }) : null].filter(Boolean).join(' · ')}
                    </Text>
                </View>
            </View>

            <View style={styles.card}>
                <MenuRow
                    icon={ClockCounterClockwise}
                    title={tr('Job history')}
                    onPress={() => navigation.navigate('DriverTaskTab', { screen: 'DriverOrderManagement', params: { segment: 'history' } })}
                    testID='account-history'
                />
                <MenuRow icon={Warning} title={tr('Report an issue')} onPress={() => navigation.navigate('ReportIssue')} testID='account-report' />
                <MenuRow icon={GasPump} title={tr('Fuel log')} soon last />
            </View>

            <View style={styles.card}>
                <MenuRow icon={Translate} title={tr('Language')} value={language?.native} onPress={handleLanguage} />
                <MenuRow icon={HardDrives} title={tr('Server settings')} onPress={() => navigation.navigate('InstanceLink')} />
                <MenuRow icon={SignOut} title={tr('Sign out')} onPress={handleSignOut} danger busy={isSigningOut} last testID='account-signout' />
            </View>

            <Text alignSelf='center' color={BRAND.textSecondary} fontSize={13}>
                ShipCode Driver v{DeviceInfo.getVersion()} #{DeviceInfo.getBuildNumber()}
            </Text>
        </ScrollView>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    page: { flex: 1, backgroundColor: BRAND.background },
    profile: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: BRAND.navy, borderRadius: BRAND.radius, padding: 16 },
    avatar: { width: 60, height: 60, borderRadius: 30 },
    avatarFallback: { backgroundColor: BRAND.orange, alignItems: 'center', justifyContent: 'center' },
    card: { backgroundColor: '#fff', borderRadius: BRAND.radius, borderWidth: 1, borderColor: BRAND.border, overflow: 'hidden' },
    row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16 },
    rowDivider: { borderBottomWidth: 1, borderBottomColor: BRAND.border },
    soonTag: { backgroundColor: BRAND.background, borderRadius: BRAND.tagRadius, paddingHorizontal: 6, paddingVertical: 2 },
});

export default DriverProfileScreen;
