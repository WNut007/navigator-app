import React, { useState, useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, Pressable } from 'react-native';
import { YStack, XStack, Text, Input, Switch, Button, Spinner } from 'tamagui';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faRotate, faCircleCheck, faCircleXmark, faChevronRight, faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { useConfig } from '../contexts/ConfigContext';
import { toBoolean, config } from '../utils';
import { normalizeHost, isValidHost, checkServer } from '../utils/server-check';
import useAppTheme from '../hooks/use-app-theme';
import { tr } from '../utils/tr';

// ShipCode design: Driver orange, orange text on white, navy headings, 4px corners
const ORANGE = '#F26B1D';
const ORANGE_TEXT = '#B4470A';
const NAVY = '#0B1F3A';
const RADIUS = 4;

const resultText = (result) => {
    if (!result) return null;
    if (result.ok) return tr('Connected ({seconds} s)', { seconds: (result.ms / 1000).toFixed(1) });
    switch (result.reason) {
        case 'not_driver_api':
            return tr('The server answered, but it has no driver API (/driver/v1). Check the address and port.');
        case 'http':
            return tr('The server answered with an error ({status}). Try again later.', { status: result.status });
        case 'timeout':
        case 'network':
        default:
            return tr('Cannot connect. Check that the phone and the computer are on the same Wi-Fi and that the port is open.');
    }
};

/**
 * ShipCode: server settings. The driver app needs only the API address; it can come with the build
 * (FLEETBASE_HOST) or be set here. Reached from the setup warning and the plug button on the login screen.
 */
const InstanceLinkScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { isDarkMode } = useAppTheme();
    const { instanceLinkConfig, setInstanceLinkConfig, clearInstanceLinkConfig } = useConfig();
    const bakedHost = config('FLEETBASE_HOST', '') || '';
    const [host, setHost] = useState(instanceLinkConfig.FLEETBASE_HOST || bakedHost);
    const [socketClusterHost, setSocketClusterHost] = useState(instanceLinkConfig.SOCKETCLUSTER_HOST);
    const [socketClusterPort, setSocketClusterPort] = useState(instanceLinkConfig.SOCKETCLUSTER_PORT);
    const [socketClusterSecure, setSocketClusterSecure] = useState(toBoolean(instanceLinkConfig.SOCKETCLUSTER_SECURE ?? true));
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [isChecking, setIsChecking] = useState(false);
    const [checkResult, setCheckResult] = useState(null);
    const [formError, setFormError] = useState(null);

    const inputProps = {
        borderWidth: 1,
        color: '$textPrimary',
        borderColor: '$borderColor',
        borderRadius: RADIUS,
        bg: '$surface',
        autoCapitalize: 'none',
        autoComplete: 'off',
        autoCorrect: false,
        placeholderTextColor: isDarkMode ? '$gray-700' : '$gray-400',
    };

    const validate = useCallback(() => {
        if (!isValidHost(host)) {
            setFormError(tr('Enter an address like http://192.168.1.163:8000'));
            return false;
        }
        setFormError(null);
        return true;
    }, [host]);

    const handleCheck = useCallback(async () => {
        if (!validate()) return;
        setIsChecking(true);
        setCheckResult(null);
        try {
            setCheckResult(await checkServer(host));
        } finally {
            setIsChecking(false);
        }
    }, [host, validate]);

    const handleSave = useCallback(() => {
        if (!validate()) return;
        setInstanceLinkConfig('FLEETBASE_HOST', normalizeHost(host));
        setInstanceLinkConfig('SOCKETCLUSTER_HOST', socketClusterHost || undefined);
        setInstanceLinkConfig('SOCKETCLUSTER_PORT', socketClusterPort || undefined);
        setInstanceLinkConfig('SOCKETCLUSTER_SECURE', socketClusterSecure);
        // Boot checks the settings again and goes on to the login screen
        navigation.navigate('Boot');
    }, [host, socketClusterHost, socketClusterPort, socketClusterSecure, validate, setInstanceLinkConfig, navigation]);

    const handleReset = useCallback(() => {
        clearInstanceLinkConfig();
        setHost(bakedHost);
        setSocketClusterHost(null);
        setSocketClusterPort(null);
        setSocketClusterSecure(true);
        setCheckResult(null);
        setFormError(null);
    }, [clearInstanceLinkConfig, bakedHost]);

    return (
        <YStack flex={1} bg='$background'>
            <ScrollView keyboardShouldPersistTaps='handled' showsVerticalScrollIndicator={false}>
                <YStack gap='$4' px='$4' py='$4' pb={insets.bottom + 24}>
                    <YStack gap='$2'>
                        <Text color={isDarkMode ? '$textPrimary' : NAVY} fontWeight='bold'>
                            {tr('Server address')}
                        </Text>
                        <Input
                            {...inputProps}
                            value={host}
                            onChangeText={(text) => {
                                setHost(text);
                                setCheckResult(null);
                            }}
                            placeholder='http://192.168.1.163:8000'
                            keyboardType='url'
                            borderColor={formError ? '$red-500' : '$borderColor'}
                        />
                        <Text color={formError ? '$red-600' : '$textSecondary'} fontSize={13}>
                            {formError ?? tr('Example: http://192.168.1.163:8000')}
                        </Text>
                    </YStack>

                    <Button size='$4' bg='$background' borderWidth={1} borderColor={ORANGE} borderRadius={RADIUS} onPress={handleCheck} disabled={isChecking}>
                        <Button.Icon>{isChecking ? <Spinner color={ORANGE_TEXT} /> : <FontAwesomeIcon icon={faRotate} color={ORANGE_TEXT} />}</Button.Icon>
                        <Button.Text color={ORANGE_TEXT} fontWeight='bold'>
                            {isChecking ? tr('Checking...') : tr('Test connection')}
                        </Button.Text>
                    </Button>

                    {checkResult && (
                        <XStack gap='$2' alignItems='flex-start' px='$3' py='$2' borderRadius={RADIUS} bg={checkResult.ok ? '$green-100' : '$red-100'}>
                            <FontAwesomeIcon icon={checkResult.ok ? faCircleCheck : faCircleXmark} color={checkResult.ok ? '#15803d' : '#b91c1c'} style={{ marginTop: 2 }} />
                            <Text flex={1} color={checkResult.ok ? '$green-800' : '$red-800'}>
                                {resultText(checkResult)}
                            </Text>
                        </XStack>
                    )}

                    <Pressable onPress={() => setShowAdvanced((value) => !value)}>
                        <XStack gap='$2' alignItems='center' py='$2'>
                            <FontAwesomeIcon icon={showAdvanced ? faChevronDown : faChevronRight} size={12} color={isDarkMode ? '#9ca3af' : '#4b5563'} />
                            <Text color='$textSecondary'>{tr('Advanced (socket)')}</Text>
                        </XStack>
                    </Pressable>

                    {showAdvanced && (
                        <YStack gap='$3'>
                            <YStack gap='$2'>
                                <Text color='$textPrimary'>{tr('Socket host')}</Text>
                                <Input {...inputProps} value={socketClusterHost ?? ''} onChangeText={setSocketClusterHost} placeholder='socket.example.com' />
                            </YStack>
                            <YStack gap='$2'>
                                <Text color='$textPrimary'>{tr('Socket port')}</Text>
                                <Input {...inputProps} value={socketClusterPort ? String(socketClusterPort) : ''} onChangeText={setSocketClusterPort} placeholder='8000' keyboardType='number-pad' />
                            </YStack>
                            <XStack alignItems='center' justifyContent='space-between'>
                                <Text color='$textPrimary'>{tr('Secure socket (wss)')}</Text>
                                <Switch checked={socketClusterSecure} onCheckedChange={setSocketClusterSecure} bg={socketClusterSecure ? ORANGE : '$gray-500'}>
                                    <Switch.Thumb animation='quick' />
                                </Switch>
                            </XStack>
                        </YStack>
                    )}

                    <Button size='$5' bg={ORANGE} borderRadius={RADIUS} pressStyle={{ opacity: 0.85 }} onPress={handleSave}>
                        <Button.Text color='$white' fontWeight='bold'>
                            {tr('Save')}
                        </Button.Text>
                    </Button>

                    <Pressable onPress={handleReset}>
                        <Text textAlign='center' color='$textSecondary' textDecorationLine='underline' py='$2'>
                            {tr('Reset (use the address that came with the app)')}
                        </Text>
                    </Pressable>
                </YStack>
            </ScrollView>
        </YStack>
    );
};

export default InstanceLinkScreen;
