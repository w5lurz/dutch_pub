import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { BottomSheet, Button, IconButton, TextField } from '@/components/ui';
import { useFriends } from '@/hooks/useFriends';
import { isInvited, useRooms } from '@/hooks/useRooms';
import { useAppDispatch } from '@/store';
import { chatFromFriends, createTableFor } from '@/store/friendsSlice';
import { setToast } from '@/store/generalSlice';

import { FriendMenu } from './FriendMenu';
import { FriendRow, FriendSection, StatusText } from './FriendRow';

/** A toast (outside the component: its id needs the time). */
const toast = (type: 'success' | 'info', message: string, duration: number) => setToast({ id: `friends-${type}-${Date.now()}`, type, message, duration });

export type FriendsSheetProps = {
    visible: boolean;
    onClose: () => void;
};

/**
 * Your friends: add one by username, answer the requests you got, see who is online (or in a
 * table, playing), chat with one (tap them), mute, report, remove or block one (⋯, FriendMenu),
 * invite one to your table (without a table of your own: the Play tab opens "Create table", and
 * the invitation goes out once it exists), take back a request you sent, unblock a player.
 */
export function FriendsSheet({ visible, onClose }: FriendsSheetProps) {
    const { t } = useTranslation();
    const { friends, incoming, outgoing, blocked, loaded, connected, addFriend, acceptFriend, removeFriend, unblock } = useFriends();
    const dispatch = useAppDispatch();
    const { user, isInAnyRoom, currentRoomId, currentRoom, inviteToRoom } = useRooms();
    // Your own table before its game, with a free seat: invite straight into it.
    const ownTable = currentRoomId !== null && currentRoom && currentRoom.owner === user?.username && !currentRoom.inGame && currentRoom.players.length < currentRoom.slots ? currentRoomId : null;
    // In nobody's table: Invite first creates one. (At someone else's table, or playing: no inviting.)
    const canInvite = ownTable !== null || !isInAnyRoom;

    const openChat = (username: string) => {
        // Back from the chat, the sheet opens again (chatClosed).
        dispatch(chatFromFriends());
        router.push({ pathname: '/chat/[username]', params: { username } });
    };

    const invite = (username: string) => {
        if (ownTable !== null) {
            inviteToRoom(ownTable, username);
            dispatch(toast('success', t('friends.toast.inviteSent', { name: username }), 3000));
            return;
        }
        dispatch(createTableFor(username));
        dispatch(toast('info', t('friends.toast.createFirst', { name: username }), 4000));
        router.navigate('/play');
    };
    const [name, setName] = useState('');
    // Whose ⋯ menu is open.
    const [menuFor, setMenuFor] = useState<string | null>(null);
    const menuFriend = friends.find(friend => friend.username === menuFor);

    const submit = () => {
        if (!name.trim() || !connected) return;
        addFriend(name);
        setName('');
    };

    return (
        <BottomSheet visible={visible} title={t('friends.title')} onClose={onClose}>
            {/* Adding a friend stays in place; only the lists below scroll. */}
            <View className="flex-row items-end gap-2">
                <TextField
                    label={t('friends.addLabel')}
                    value={name}
                    onChangeText={setName}
                    placeholder={t('friends.addPlaceholder')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="send"
                    onSubmitEditing={submit}
                    containerClassName="flex-1"
                />
                <Button label={t('friends.add')} variant="green" disabled={!connected || !name.trim()} onPress={submit} />
            </View>

            {/* Room on the right for the scrollbar (a long list), so the buttons don't touch it. */}
            <ScrollView className="shrink" keyboardShouldPersistTaps="handled" contentContainerClassName="gap-5 pb-2 pr-3">
                {incoming.length > 0 ? (
                    <FriendSection title={t('friends.requests')}>
                        {incoming.map(request => (
                            <FriendRow key={request.username} username={request.username} avatar={request.avatar} detail={t('friends.wantsToBeFriends')}>
                                <Button
                                    label={t('friends.accept')}
                                    variant="green"
                                    size="sm"
                                    disabled={!connected}
                                    onPress={() => acceptFriend(request.username)}
                                    accessibilityLabel={t('friends.acceptLabel', { name: request.username })}
                                />
                                <Button
                                    label={t('friends.decline')}
                                    variant="outline"
                                    size="sm"
                                    disabled={!connected}
                                    onPress={() => removeFriend(request.username)}
                                    accessibilityLabel={t('friends.declineLabel', { name: request.username })}
                                />
                            </FriendRow>
                        ))}
                    </FriendSection>
                ) : null}

                <FriendSection title={t('friends.yourFriends')}>
                    {friends.length === 0 ? (
                        <Text className="py-2 text-base text-gray-600">{loaded ? t('friends.none') : t('friends.loading')}</Text>
                    ) : (
                        friends.map(friend => (
                            <FriendRow
                                key={friend.username}
                                username={friend.username}
                                avatar={friend.avatar}
                                detail={<StatusText status={friend.status} />}
                                unread={friend.unread ?? 0}
                                muted={!!friend.muted}
                                onPress={() => openChat(friend.username)}
                                pressLabel={t('friends.chatLabel', { name: friend.username })}
                            >
                                {canInvite && !(currentRoom?.players.some(player => player.username === friend.username) && ownTable !== null) ? (
                                    <Button
                                        label={ownTable !== null && currentRoom && isInvited(currentRoom, friend.username) ? t('friends.inviteAgain') : t('friends.invite')}
                                        variant="green"
                                        size="sm"
                                        disabled={!connected}
                                        onPress={() => invite(friend.username)}
                                        accessibilityLabel={t('friends.inviteLabel', { name: friend.username })}
                                    />
                                ) : null}
                                <IconButton icon="chatbubble-ellipses-outline" size={24} accessibilityLabel={t('friends.chatLabel', { name: friend.username })} onPress={() => openChat(friend.username)} />
                                <IconButton icon="ellipsis-horizontal" size={22} accessibilityLabel={t('friends.moreLabel', { name: friend.username })} onPress={() => setMenuFor(friend.username)} />
                            </FriendRow>
                        ))
                    )}
                </FriendSection>

                {outgoing.length > 0 ? (
                    <FriendSection title={t('friends.sent')}>
                        {outgoing.map(request => (
                            <FriendRow key={request.username} username={request.username} avatar={request.avatar} detail={t('friends.waitingForAnswer')}>
                                <Button
                                    label={t('friends.takeBack')}
                                    variant="outline"
                                    size="sm"
                                    disabled={!connected}
                                    onPress={() => removeFriend(request.username)}
                                    accessibilityLabel={t('friends.takeBackLabel', { name: request.username })}
                                />
                            </FriendRow>
                        ))}
                    </FriendSection>
                ) : null}
                {blocked.length > 0 ? (
                    <FriendSection title={t('friends.blocked')}>
                        {blocked.map(player => (
                            <FriendRow key={player.username} username={player.username} avatar={player.avatar}>
                                <Button
                                    label={t('friends.unblock')}
                                    variant="outline"
                                    size="sm"
                                    disabled={!connected}
                                    onPress={() => unblock(player.username)}
                                    accessibilityLabel={t('friends.unblockLabel', { name: player.username })}
                                />
                            </FriendRow>
                        ))}
                    </FriendSection>
                ) : null}
            </ScrollView>
            <FriendMenu username={menuFor} onClose={() => setMenuFor(null)} isFriend={!!menuFriend} muted={!!menuFriend?.muted} />
        </BottomSheet>
    );
}

export default FriendsSheet;
