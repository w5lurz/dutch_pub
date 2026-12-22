import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

/** Shown above the rooms while the socket is down (the buttons are disabled meanwhile). */
export function NotConnectedHint() {
    const { t } = useTranslation();
    return (
        <View accessibilityLiveRegion="polite" className="rounded-md bg-yellow-100 px-3 py-2">
            <Text className="text-sm font-medium text-yellow-800">{t('play.notConnected')}</Text>
        </View>
    );
}
