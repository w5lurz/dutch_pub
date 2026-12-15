import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ChevronIcon } from '@/components/icons';
import { Avatar } from '@/components/ui';

import { useFriends } from './hooks/useFriends';

/** At most this many avatars of friends who are around. */
const SHOWN = 5;

/**
 * On the Play tab, for registered users: how many friends are around (online, in a room or
 * playing), their avatars, and the requests waiting. Tapping it opens the friends sheet.
 */
export function FriendsBar({ onPress }: { onPress: () => void }) {
    const { t } = useTranslation();
    const { friends, incoming, onlineCount, unread } = useFriends();
    const around = friends.filter(friend => friend.status !== 'offline');
    const summary = [
        friends.length === 0 ? t('friends.barEmpty') : t('friends.barOnline', { count: onlineCount }),
        ...(incoming.length > 0 ? [t('friends.barRequests', { count: incoming.length })] : []),
        ...(unread > 0 ? [t('friends.barMessages', { count: unread })] : []),
    ].join(' · ');

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('friends.title')}: ${summary}`}
            onPress={onPress}
            className="flex-row items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm active:opacity-70"
        >
            <View className="flex-1 gap-1">
                <Text className="text-base font-semibold text-gray-900">{t('friends.title')}</Text>
                <Text className={`text-sm ${incoming.length > 0 || unread > 0 ? 'font-semibold text-blue-700' : 'text-gray-600'}`}>{summary}</Text>
            </View>
            {around.length > 0 ? (
                <View className="flex-row">
                    {around.slice(0, SHOWN).map((friend, i) => (
                        <View key={friend.username} className={i > 0 ? '-ml-2' : ''}>
                            <Avatar username={friend.username} avatar={friend.avatar} size={28} />
                        </View>
                    ))}
                </View>
            ) : null}
            <ChevronIcon />
        </Pressable>
    );
}

export default FriendsBar;
