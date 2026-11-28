import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Avatar } from '@/components/ui';
import { useTheme } from '@/lib/theme';
import type { FriendStatus } from '@/hooks/useFriends';

const DOT: Record<FriendStatus, string> = {
    online: 'bg-green-500',
    inRoom: 'bg-blue-500',
    playing: 'bg-yellow-500',
    offline: 'bg-gray-300',
};

/** A friend's status as a coloured dot and a word ("Online", "In a room", ...). */
export function StatusText({ status }: { status: FriendStatus }) {
    const { t } = useTranslation();
    return (
        <View className="flex-row items-center gap-1.5">
            <View className={`h-2 w-2 rounded-full ${DOT[status]}`} />
            <Text className="text-sm text-gray-600">{t(`friends.status.${status}`)}</Text>
        </View>
    );
}

export type FriendRowProps = {
    username: string;
    avatar: string | null;
    /** Under the name: a status, or a short note ("Waiting for an answer"). */
    detail?: ReactNode;
    /** Buttons on the right. */
    children?: ReactNode;
    /** Tapping the row (e.g. opens the chat), and what a screen reader says it does. */
    onPress?: () => void;
    pressLabel?: string;
    /** Chat messages not read yet: a count by the name. */
    unread?: number;
    /** Their notifications are off: a bell-off icon by the name. */
    muted?: boolean;
};

/**
 * One person in the friends and invite sheets: avatar, name (with unread chat messages), a line
 * under it, actions on the right. With `onPress` the row itself is a button too.
 */
export function FriendRow({ username, avatar, detail, children, onPress, pressLabel, unread = 0, muted = false }: FriendRowProps) {
    const { t } = useTranslation();
    const colors = useTheme();
    const main = (
        <>
            <Avatar username={username} avatar={avatar} size={36} />
            <View className="flex-1 gap-0.5">
                <View className="flex-row items-center gap-2">
                    <Text numberOfLines={1} className="shrink text-base font-semibold text-gray-900">
                        {username}
                    </Text>
                    {muted ? (
                        <View accessible accessibilityLabel={t('friends.mutedLabel')}>
                            <Ionicons name="notifications-off-outline" size={16} color={colors.textMuted} />
                        </View>
                    ) : null}
                    {unread > 0 ? (
                        <View accessibilityLabel={t('friends.unreadLabel', { count: unread })} className="min-w-5 items-center rounded-full bg-blue-600 px-1.5">
                            <Text className="text-xs font-bold text-white">{unread > 99 ? '99+' : unread}</Text>
                        </View>
                    ) : null}
                </View>
                {typeof detail === 'string' ? <Text className="text-sm text-gray-600">{detail}</Text> : detail}
            </View>
        </>
    );
    return (
        <View className="flex-row items-center gap-3 py-1.5">
            {onPress ? (
                <Pressable accessibilityRole="button" accessibilityLabel={pressLabel} onPress={onPress} className="flex-1 flex-row items-center gap-3 active:opacity-70">
                    {main}
                </Pressable>
            ) : (
                main
            )}
            {children ? <View className="flex-row items-center gap-2">{children}</View> : null}
        </View>
    );
}

/** A titled group of rows. */
export function FriendSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <View className="gap-1">
            <Text accessibilityRole="header" className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                {title}
            </Text>
            {children}
        </View>
    );
}

export default FriendRow;
