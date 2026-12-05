import React from 'react';
import { SafeAreaView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import DeviceInfo from 'react-native-device-info';
import { faGear } from '@fortawesome/free-solid-svg-icons';
import { Button } from 'tamagui';
import { config } from '../utils';
import { tr } from '../utils/tr';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faExclamationTriangle, faExclamation } from '@fortawesome/free-solid-svg-icons';
import { Stack, YStack, XStack, Text, useTheme } from 'tamagui';
import { useLanguage } from '../contexts/LanguageContext';
import { useConfig } from '../contexts/ConfigContext';

// ShipCode: the driver app talks only to /driver/v1, so the one value it needs before it can start is the
// server address — set by the instance link (stored on the device) or FLEETBASE_HOST in the build env.
// The company API key and the Storefront key are not used by the driver flow, so they are not listed here.
const SetupWarningScreen = ({ error }: { error?: Error }) => {
    const { t } = useLanguage();
    const theme = useTheme();
    const navigation = useNavigation();
    const { resolveConnectionConfig } = useConfig();
    // what the build itself carries (FLEETBASE_HOST in .env): shown to help find a missing address
    const bakedHost = config('FLEETBASE_HOST', '') || tr('(none)');
    const host = resolveConnectionConfig('FLEETBASE_HOST');
    const hostMissing = !(typeof host === 'string' && host.length > 0);

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: 'white' }}>
            <YStack flex={1} alignItems='center' justifyContent='center' bg='white' px='$5'>
                <Stack alignItems='center' justifyContent='center' mb='$4'>
                    <YStack alignItems='center' justifyContent='center' bg='$yellow-100' borderRadius={999} width={225} height={225} mb='$4'>
                        <FontAwesomeIcon icon={faExclamationTriangle} size={88} color={theme['$yellow-600'].val} />
                    </YStack>
                    <Text fontSize='$8' fontWeight='bold' color='$gray-900' textAlign='center' mb='$2'>
                        {t('SetupWarningScreen.configurationMissing')}
                    </Text>
                    <Text fontSize='$5' color='$gray-700' fontWeight='600' textAlign='center' maxWidth={240}>
                        {t('SetupWarningScreen.unconfiguredApp')}
                    </Text>
                </Stack>

                <YStack width='100%'>
                    {hostMissing && (
                        <XStack alignItems='flex-start' bg='$red1' borderRadius='$2' px='$3' py='$2'>
                            <FontAwesomeIcon icon={faExclamation} size={12} color='#7F1D1D' style={{ marginRight: 8, marginTop: 4 }} />
                            {/* one wrapping text block: label and status flow onto the next line on narrow (~360dp) screens */}
                            <Text flex={1} flexShrink={1} color='$red900' fontWeight='500'>
                                <Text color='$red900' fontWeight='bold'>
                                    {t('common.serverAddress')}
                                </Text>{' '}
                                {t('SetupWarningScreen.envMissing')}
                                {'\n'}
                                {t('SetupWarningScreen.openInstanceLink')}
                            </Text>
                        </XStack>
                    )}
                    <Text color='$gray-600' fontSize={13} textAlign='center' mt='$3'>
                        {tr('Address that came with the app: {host}', { host: bakedHost })}
                    </Text>
                    <Button mt='$4' size='$5' bg='#F26B1D' borderRadius={4} pressStyle={{ opacity: 0.85 }} onPress={() => navigation.navigate('InstanceLink')}>
                        <Button.Icon>
                            <FontAwesomeIcon icon={faGear} color='white' />
                        </Button.Icon>
                        <Button.Text color='$white' fontWeight='bold'>
                            {tr('Server settings')}
                        </Button.Text>
                    </Button>
                    {error && (
                        <XStack alignSelf='center' alignItems='center' justifyContent='center' maxWidth='100%' bg='$red-100' borderWidth={1} borderColor='$red-400' borderRadius='$4' px='$4' py='$2' mt='$2'>
                            <Text flexShrink={1} textAlign='center' color='$red-700' fontWeight='600' fontSize={14}>
                                {error.message}
                            </Text>
                        </XStack>
                    )}
                </YStack>
            </YStack>
            <Text color='$gray-500' fontSize={12} textAlign='center' pb='$3'>
                v{DeviceInfo.getVersion()} #{DeviceInfo.getBuildNumber()}
            </Text>
        </SafeAreaView>
    );
};

export default SetupWarningScreen;
