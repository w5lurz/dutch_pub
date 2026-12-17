import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

/** The rooms list when there is no room to show. */
export function EmptyRooms() {
    const { t } = useTranslation();
    return (
        <View className="items-center gap-2 py-8">
            <Text className="text-lg text-gray-900">{t('play.emptyTitle')}</Text>
            <Text className="text-center text-base text-gray-700">{t('play.emptyText')}</Text>
        </View>
    );
}
