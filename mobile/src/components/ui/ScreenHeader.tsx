import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from './IconButton';

export type ScreenHeaderProps = {
    title: string;
    /** E.g. an IconButton on the right (white icon). */
    right?: ReactNode;
    /** Default: back in the navigation history (or to Play when there is none, e.g. after a notification tap). */
    onBack?: () => void;
};

/** gray-700, as the native header and the web navbar (the theme turns the gray-700 class light in dark mode). */
const HEADER_COLOR = '#374151';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/play'));

/**
 * A stack screen's header drawn by the screen itself (gray-700, as the native one), for a screen
 * shown with `headerShown: false`. Needed where the content measures itself on screen
 * (KeyboardSpacer) or sits in its own Modal window, which the native header doesn't reach.
 */
export function ScreenHeader({ title, right, onBack }: ScreenHeaderProps) {
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    return (
        // A fixed colour, not a theme class: dark in both themes, as the native header.
        <View style={{ backgroundColor: HEADER_COLOR, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
            <View className="h-14 flex-row items-center gap-2 px-2">
                <IconButton icon="arrow-back" size={24} color="#ffffff" accessibilityLabel={t('common.back')} onPress={onBack ?? goBack} className="active:opacity-60" />
                <Text accessibilityRole="header" numberOfLines={1} className="flex-1 text-xl font-semibold" style={{ color: '#ffffff' }}>
                    {title}
                </Text>
                {right}
            </View>
        </View>
    );
}

export default ScreenHeader;
