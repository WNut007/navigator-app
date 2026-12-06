import React, { useState, useCallback, useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Image, Pressable, ScrollView, TextInput, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Spinner } from 'tamagui';
import Svg, { G, Path, Circle } from 'react-native-svg';
import { Eye, EyeSlash, HardDrives } from 'phosphor-react-native';
import { toast } from '@backpackapp-io/react-native-toast';
import DeviceInfo from 'react-native-device-info';
import { useAuth } from '../contexts/AuthContext';
import { toThaiE164, formatThaiLocal } from '../utils/phone-th';
import { BRAND } from '../constants/brand';
import { tr } from '../utils/tr';

const HERO_HEIGHT = 400;

// Map-like background: faint roads and one orange route ending in a pin (decor only)
const HeroRoute = () => (
    <Svg width='100%' height={HERO_HEIGHT} viewBox='0 0 390 400' preserveAspectRatio='xMidYMid slice' style={StyleSheet.absoluteFill}>
        <G stroke='#132B4F' strokeWidth={14} fill='none' strokeLinecap='round'>
            <Path d='M-20 90H410M-20 336H410M60 -20V420M330 -20V420' />
            <Path d='M-20 230L120 160 410 210' />
        </G>
        <G stroke='#102542' strokeWidth={6} fill='none'>
            <Path d='M-20 290H410M200 -20V40M250 380V420M-20 30L90 -20' />
        </G>
        <Path
            d='M46 336H150Q170 336 182 322L222 280Q236 266 256 266H340Q352 266 352 254V244'
            fill='none'
            stroke={BRAND.orange}
            strokeWidth={5}
            strokeLinecap='round'
            strokeLinejoin='round'
        />
        <Circle cx={46} cy={336} r={9} fill={BRAND.navy} stroke='#fff' strokeWidth={4} />
        <Path d='M352 240c0 0-15-14-15-26a15 15 0 0130 0c0 12-15 26-15 26z' fill={BRAND.orange} />
        <Circle cx={352} cy={214} r={5.5} fill='#fff' />
    </Svg>
);

/**
 * ShipCode: sign in with phone + password on the driver API (one screen, no SMS code).
 */
const LoginScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { loginWithPassword, isVerifyingCode: isSigningIn, phone: rememberedPhone } = useAuth();
    const [phone, setPhone] = useState(formatThaiLocal(rememberedPhone));
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState(null);
    // mockup 1K: while the keyboard is up the navy hero shrinks to one bar so the password field stays visible
    const [isKeyboardUp, setIsKeyboardUp] = useState(false);
    useEffect(() => {
        const shown = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardUp(true));
        const hidden = Keyboard.addListener('keyboardDidHide', () => setIsKeyboardUp(false));
        return () => {
            shown.remove();
            hidden.remove();
        };
    }, []);

    const handleLogin = useCallback(async () => {
        if (isSigningIn) return;
        const e164 = toThaiE164(phone);
        if (!e164) {
            setError(tr('Enter your phone number, e.g. 080 123 4567'));
            return;
        }
        if (!password) {
            setError(tr('Please enter your password.'));
            return;
        }
        setError(null);
        Keyboard.dismiss();
        try {
            await loginWithPassword(e164, password);
            // The navigator switches to the driver screens once the session exists
        } catch (err) {
            setError(err?.message ?? tr('Sign in failed. Please try again.'));
        }
    }, [isSigningIn, phone, password, loginWithPassword]);

    const handleForgotPassword = () => {
        toast(tr('Ask the office to reset your password.'));
    };

    return (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView style={styles.flex} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps='handled' bounces={false}>
                {isKeyboardUp ? (
                    <View style={[styles.compactHero, { paddingTop: insets.top + 18 }]} testID='login-hero-compact'>
                        <View style={styles.compactMarkBox}>
                            <Image source={require('../../assets/images/shipcode-mark-white.png')} style={styles.compactMark} accessibilityLabel='ShipCode' />
                        </View>
                        <Text color='#fff' fontSize={24} fontWeight='700'>
                            ShipCode
                        </Text>
                        <View style={styles.driverTag}>
                            <Text color='#fff' fontSize={13} fontWeight='700' letterSpacing={1}>
                                DRIVER
                            </Text>
                        </View>
                    </View>
                ) : (
                    <View style={[styles.hero, { height: HERO_HEIGHT + insets.top }]}>
                        <HeroRoute />
                        <View style={[styles.brand, { paddingTop: insets.top + 56 }]}>
                            <View style={styles.markBox}>
                                <Image source={require('../../assets/images/shipcode-mark-white.png')} style={styles.mark} accessibilityLabel='ShipCode' />
                            </View>
                            <View style={styles.wordmarkRow}>
                                <Text color='#fff' fontSize={36} fontWeight='700'>
                                    ShipCode
                                </Text>
                                <View style={styles.driverTag}>
                                    <Text color='#fff' fontSize={15} fontWeight='700' letterSpacing={1}>
                                        DRIVER
                                    </Text>
                                </View>
                            </View>
                            <Text color={BRAND.navyMuted} fontSize={16}>
                                {tr('Jobs, deliveries and proof, all in one app')}
                            </Text>
                        </View>
                    </View>
                )}

                <View style={[styles.sheet, isKeyboardUp ? styles.sheetCompact : null, { paddingBottom: insets.bottom + 20 }]}>
                    <Text color={BRAND.navy} fontSize={24} fontWeight='700'>
                        {tr('Sign in')}
                    </Text>

                    <View style={styles.field}>
                        <Text color={BRAND.navy} fontSize={15} fontWeight='600'>
                            {tr('Phone number')}
                        </Text>
                        <View style={[styles.inputBox, error && !toThaiE164(phone) ? styles.inputError : null]}>
                            <View style={styles.prefix}>
                                <Text color={BRAND.navy} fontSize={17} fontWeight='600'>
                                    TH +66
                                </Text>
                            </View>
                            <TextInput
                                value={phone}
                                onChangeText={(text) => {
                                    setPhone(text);
                                    setError(null);
                                }}
                                placeholder='080 123 4567'
                                placeholderTextColor='#9AA4B2'
                                keyboardType='phone-pad'
                                autoComplete='tel'
                                textContentType='telephoneNumber'
                                style={styles.input}
                                accessibilityLabel={tr('Phone number')}
                            />
                        </View>
                    </View>

                    <View style={styles.field}>
                        <Text color={BRAND.navy} fontSize={15} fontWeight='600'>
                            {tr('Password')}
                        </Text>
                        <View style={styles.inputBox}>
                            <TextInput
                                value={password}
                                onChangeText={(text) => {
                                    setPassword(text);
                                    setError(null);
                                }}
                                secureTextEntry={!showPassword}
                                autoCapitalize='none'
                                autoCorrect={false}
                                returnKeyType='go'
                                onSubmitEditing={handleLogin}
                                style={styles.input}
                                accessibilityLabel={tr('Password')}
                            />
                            <Pressable
                                onPress={() => setShowPassword((value) => !value)}
                                style={styles.eye}
                                accessibilityRole='button'
                                accessibilityLabel={showPassword ? tr('Hide password') : tr('Show password')}
                            >
                                {showPassword ? <EyeSlash size={22} color={BRAND.textSecondary} /> : <Eye size={22} color={BRAND.textSecondary} />}
                            </Pressable>
                        </View>
                    </View>

                    {error ? (
                        <Text color={BRAND.red} fontSize={14} testID='login-error'>
                            {error}
                        </Text>
                    ) : null}

                    <Pressable
                        onPress={handleLogin}
                        disabled={isSigningIn}
                        style={({ pressed }) => [styles.button, { opacity: isSigningIn ? 0.75 : pressed ? 0.85 : 1 }]}
                        accessibilityRole='button'
                        testID='login-button'
                    >
                        {isSigningIn ? <Spinner color='#fff' /> : null}
                        <Text color='#fff' fontSize={19} fontWeight='700'>
                            {isSigningIn ? tr('Signing in...') : tr('Sign in')}
                        </Text>
                    </Pressable>

                    <Pressable onPress={handleForgotPassword} style={styles.center} accessibilityRole='button'>
                        <Text color={BRAND.orangeText} fontSize={15} fontWeight='600' textDecorationLine='underline'>
                            {tr('Forgot your password? Call the office')}
                        </Text>
                    </Pressable>

                    <View style={styles.flex} />

                    <Pressable onPress={() => navigation.navigate('InstanceLink')} style={styles.serverLink} accessibilityRole='button'>
                        <HardDrives size={16} color={BRAND.textSecondary} />
                        <Text color={BRAND.textSecondary} fontSize={13}>
                            {tr('Server settings')} · v{DeviceInfo.getVersion()} #{DeviceInfo.getBuildNumber()}
                        </Text>
                    </Pressable>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    hero: { backgroundColor: BRAND.navy, overflow: 'hidden' },
    brand: { alignItems: 'center', gap: 10 },
    markBox: { width: 120, height: 120, overflow: 'hidden' },
    // the splash logo file has wide margins: show only the mark
    mark: { position: 'absolute', width: 276, height: 276, left: -80, top: -74 },
    wordmarkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    driverTag: { backgroundColor: BRAND.orange, borderRadius: BRAND.tagRadius, paddingHorizontal: 8, paddingVertical: 3 },
    sheet: {
        flexGrow: 1,
        marginTop: -40,
        backgroundColor: '#fff',
        borderTopLeftRadius: BRAND.radius,
        borderTopRightRadius: BRAND.radius,
        paddingHorizontal: 24,
        paddingTop: 28,
        gap: 18,
    },
    sheetCompact: { marginTop: 0, paddingTop: 22, gap: 16 },
    compactHero: { backgroundColor: BRAND.navy, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingBottom: 18 },
    compactMarkBox: { width: 44, height: 44, borderRadius: BRAND.radius, backgroundColor: BRAND.orange, overflow: 'hidden' },
    compactMark: { position: 'absolute', width: 101, height: 101, left: -29, top: -27 },
    field: { gap: 6 },
    inputBox: {
        height: 56,
        borderWidth: 1.5,
        borderColor: BRAND.border,
        borderRadius: BRAND.radius,
        backgroundColor: '#fff',
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
    },
    inputError: { borderColor: BRAND.red },
    prefix: { height: '100%', paddingHorizontal: 12, justifyContent: 'center', borderRightWidth: 1, borderRightColor: BRAND.border, backgroundColor: BRAND.background },
    input: { flex: 1, height: '100%', paddingHorizontal: 14, fontFamily: 'Anuphan', fontSize: 18, fontWeight: '500', color: BRAND.navy },
    eye: { width: 52, height: '100%', alignItems: 'center', justifyContent: 'center' },
    button: {
        height: 56,
        borderRadius: BRAND.radius,
        backgroundColor: BRAND.orange,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 6,
    },
    center: { alignSelf: 'center', paddingVertical: 6 },
    serverLink: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
});

export default LoginScreen;
