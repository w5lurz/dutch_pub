import { ScrollView, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TRoom } from '@dutch-pub/shared';

import { BottomSheet, Button } from '@/components/ui';
import { useFriends } from '@/hooks/useFriends';
import { isInvited, isPrivate } from '@/hooks/useRooms';

import { FriendRow, StatusText } from './FriendRow';

export type InviteSheetProps = {
    visible: boolean;
    room: TRoom;
    /** Disables the buttons (e.g. while the socket is disconnected). */
    disabled?: boolean;
    onInvite: (username: string) => void;
    onWithdraw: (username: string) => void;
    /** Shares the table's invitation link (anyone, not only friends); without it there is no button. */
    onShareLink?: () => void;
    onClose: () => void;
};

/**
 * The room owner invites friends: online ones first. An invited friend gets a toast, or a
 * notification when their app is away; in a private room only they can join. "Invite again"
 * sends another one (the server allows it every 30 seconds).
 */
export function InviteSheet({ visible, room, disabled = false, onInvite, onWithdraw, onShareLink, onClose }: InviteSheetProps) {
    const { t } = useTranslation();
    const { friends, loaded } = useFriends();
    const inRoom = (username: string) => room.players.some(player => player.username === username);

    return (
        <BottomSheet visible={visible} title={t('friends.inviteTitle', { room: room.name })} onClose={onClose}>
            {onShareLink ? (
                <>
                    <Button
                        label={t('friends.shareLink')}
                        variant="blue"
                        disabled={disabled}
                        onPress={onShareLink}
                        accessibilityHint={t('friends.shareLinkHint')}
                        testID="share-invite-link"
                        className="w-full"
                    />
                    <Text className="text-sm text-gray-600">{t('friends.shareLinkHint')}</Text>
                </>
            ) : null}
            <Text className="text-sm text-gray-600">{t(isPrivate(room.visibility) ? 'friends.invitePrivate' : 'friends.invitePublic')}</Text>
            <ScrollView className="shrink" contentContainerClassName="gap-1 pb-2">
                {friends.length === 0 ? (
                    <Text className="py-2 text-base text-gray-600">{loaded ? t('friends.inviteNone') : t('friends.loading')}</Text>
                ) : (
                    friends.map(friend => {
                        const invited = isInvited(room, friend.username);
                        return (
                            <FriendRow
                                key={friend.username}
                                username={friend.username}
                                avatar={friend.avatar}
                                detail={inRoom(friend.username) ? t('friends.inThisRoom') : invited ? t('friends.invited') : <StatusText status={friend.status} />}
                            >
                                {inRoom(friend.username) ? null : invited ? (
                                    <>
                                        <Button
                                            label={t('friends.inviteAgain')}
                                            variant="outline"
                                            size="sm"
                                            disabled={disabled}
                                            onPress={() => onInvite(friend.username)}
                                            accessibilityLabel={t('friends.inviteLabel', { name: friend.username })}
                                        />
                                        <Button
                                            label={t('friends.withdraw')}
                                            variant="outline"
                                            size="sm"
                                            disabled={disabled}
                                            onPress={() => onWithdraw(friend.username)}
                                            accessibilityLabel={t('friends.withdrawLabel', { name: friend.username })}
                                        />
                                    </>
                                ) : (
                                    <Button
                                        label={t('friends.invite')}
                                        variant="green"
                                        size="sm"
                                        disabled={disabled}
                                        onPress={() => onInvite(friend.username)}
                                        accessibilityLabel={t('friends.inviteLabel', { name: friend.username })}
                                    />
                                )}
                            </FriendRow>
                        );
                    })
                )}
            </ScrollView>
        </BottomSheet>
    );
}

export default InviteSheet;
