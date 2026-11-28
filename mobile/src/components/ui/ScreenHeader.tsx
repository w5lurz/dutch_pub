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

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/play'));

/**
 * A stack screen's header drawn by the screen itself (gray-700, as the native one), for a screen
 * shown with `headerShown: false`. Needed where the content measures itself on screen
 * (KeyboardSpacer): under the native Android header those measurements came out a header's
 * height too high, so the keyboard covered half of the chat's input.
 */
export function ScreenHeader({ title, right, onBack }: ScreenHeaderProps) {
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    return (
        <View className="bg-gray-700" style={{ paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
            <View className="h-14 flex-row items-center gap-2 px-2">
                <IconButton icon="arrow-back" size={24} color="#ffffff" accessibilityLabel={t('common.back')} onPress={onBack ?? goBack} className="active:bg-gray-600" />
                <Text accessibilityRole="header" numberOfLines={1} className="flex-1 text-xl font-semibold text-white">
                    {title}
                </Text>
                {right}
            </View>
        </View>
    );
}

export default ScreenHeader;
