import { useContext } from 'react';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Bottom padding for a footer: the tab bar already sits above the phone's navigation bar, so inside the tabs
 * only the safe-area inset outside them counts (otherwise the footer floats above the tab bar).
 */
export default function useBottomGap(extra = 12) {
    const insets = useSafeAreaInsets();
    const tabBarHeight = useContext(BottomTabBarHeightContext);
    return (tabBarHeight ? 0 : insets.bottom) + extra;
}
