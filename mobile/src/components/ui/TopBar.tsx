import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppLogo } from '@/components/icons';

import { HomeLink } from './HomeLink';

export type TopBarProps = {
    /** Buttons for the right-hand corner (white icons: the bar is dark in both themes). */
    right?: ReactNode;
    /** The content's width (a desktop browser's centred column): the bar's ends line up with it. */
    maxWidth?: number;
};

/** gray-700, as the native header and the web navbar (a fixed colour: dark in both themes). */
const BAR_COLOR = '#374151';

/**
 * The slim bar above the tab screens, under the status bar: the app's logo and name (to Home) on
 * the left, `right` (e.g. the looks store) in the right-hand corner. Not a title bar: the
 * highlighted tab says where you are.
 */
export function TopBar({ right, maxWidth }: TopBarProps) {
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    return (
        <View style={{ backgroundColor: BAR_COLOR, paddingLeft: insets.left, paddingRight: insets.right }}>
            <View className="h-12 flex-row items-center justify-between pl-3 pr-1" style={{ width: '100%', maxWidth, alignSelf: 'center' }}>
                <HomeLink className="flex-row items-center gap-2">
                    {/* blue-300, the app icon's lettering colour (light on the dark bar). */}
                    <AppLogo size={26} color="#93c5fd" accessibilityLabel="" />
                    <Text className="text-base font-semibold" style={{ color: '#ffffff' }}>
                        {t('app.name')}
                    </Text>
                </HomeLink>
                <View className="flex-row items-center">{right}</View>
            </View>
        </View>
    );
}

export default TopBar;
