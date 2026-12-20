import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { isSearchable, SEARCH_MIN_CHARS } from '@dutch-pub/shared';

import { BottomSheet, Button, IconButton, TextField } from '@/components/ui';
import { isInvited, useRooms } from '@/features/rooms';
import { useAppDispatch } from '@/store';
import { chatFromFriends, createTableFor } from '@/store/friendsSlice';
import { showToast } from '@/lib/toast';

import { useFriends } from './hooks/useFriends';
import { usePlayerSearch } from './hooks/usePlayerSearch';
import { FriendMenu } from './FriendMenu';
import { FriendRow, FriendSection, StatusText } from './FriendRow';
import { PlayerSuggestions } from './PlayerSuggestions';

export type FriendsSheetProps = {
    visible: boolean;
    onClose: () => void;
};

/**
 * Your friends: add one by username (with suggestions while typing: PlayerSuggestions), answer the requests you got, see who is online (or in a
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
            showToast(dispatch, 'success', t('friends.toast.inviteSent', { name: username }));
            return;
        }
        dispatch(createTableFor(username));
        showToast(dispatch, 'info', t('friends.toast.createFirst', { name: username }), 4000);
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
        // Done: the keyboard closes and the field lets go, so the request shows under "Sent".
        stopSuggesting();
    };

    // Suggestions while the field is in use: from focusing it until a name is picked, the field
    // loses focus, the keyboard closes or a tap lands outside the dropdown. Losing focus hides them
    // a moment later: on the web a tap on a suggestion blurs the field first, and it must still land.
    const [suggesting, setSuggesting] = useState(false);
    const input = useRef<ComponentRef<typeof TextInput>>(null);
    const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(blurTimer.current), []);
    // The sheet closed: no dropdown when it opens again (reset while rendering, not in an effect).
    const [wasVisible, setWasVisible] = useState(visible);
    if (visible !== wasVisible) {
        setWasVisible(visible);
        if (!visible) setSuggesting(false);
    }
    /** Done with the field: no dropdown, no keyboard, and no focus (so a tap on it shows the dropdown again). */
    const stopSuggesting = () => {
        setSuggesting(false);
        Keyboard.dismiss();
        input.current?.blur();
    };
    // The keyboard closed (Android's back or the keyboard's own button): the field stays focused
    // then, so it is blurred too.
    useEffect(() => {
        if (!suggesting) return;
        const subscription = Keyboard.addListener('keyboardDidHide', () => {
            setSuggesting(false);
            input.current?.blur();
        });
        return () => subscription.remove();
    }, [suggesting]);
    const search = usePlayerSearch(name, visible && suggesting);
    // Not whom you already know (the list may have changed since the search), nor the name typed in full.
    const known = new Set([...friends, ...incoming, ...outgoing, ...blocked].map(person => person.username));
    const suggestions = search.players.filter(player => !known.has(player.username) && player.username !== name.trim());
    const pick = (username: string) => {
        setName(username);
        setSuggesting(false);
    };
    // The dropdown floats under the field, over the lists (not pushing them down): placed by the
    // field's measured size. While it is open the area is at least as tall as it, since Android
    // doesn't pass taps to the part of a view outside its parent.
    const [field, setField] = useState({ width: 0, bottom: 0 });
    const [dropdownHeight, setDropdownHeight] = useState(0);
    const dropdownTop = field.bottom + 4;
    const showSuggestions = suggesting && connected && isSearchable(name);
    // Too short to search yet: a hint instead, in the gap under the field (nothing moves).
    const showSearchHint = suggesting && connected && !isSearchable(name);
    const searchHint = t('friends.searchHint', { min: SEARCH_MIN_CHARS });

    return (
        <BottomSheet visible={visible} title={t('friends.title')} onClose={onClose}>
            <View className="shrink gap-4" style={showSuggestions ? { minHeight: dropdownTop + dropdownHeight + 8 } : undefined}>
            {/* Adding a friend stays in place; only the lists below scroll. */}
            <View
                className="flex-row items-end gap-2"
                onLayout={event => setField(current => ({ ...current, bottom: event.nativeEvent.layout.y + event.nativeEvent.layout.height }))}
            >
                <View className="flex-1" onLayout={event => setField(current => ({ ...current, width: event.nativeEvent.layout.width }))}>
                <TextField
                    ref={input}
                    label={t('friends.addLabel')}
                    value={name}
                    onChangeText={text => {
                        setName(text);
                        setSuggesting(true);
                    }}
                    onFocus={() => {
                        clearTimeout(blurTimer.current);
                        setSuggesting(true);
                    }}
                    onBlur={() => {
                        blurTimer.current = setTimeout(() => setSuggesting(false), 250);
                    }}
                    placeholder={t('friends.addPlaceholder')}
                    accessibilityHint={searchHint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="send"
                    onSubmitEditing={submit}
                />
                </View>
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
            {showSearchHint ? (
                <Text
                    testID="search-hint"
                    numberOfLines={1}
                    // The gap is 16dp high: with a larger system font it would cover the first title.
                    maxFontSizeMultiplier={1}
                    // Read out with the field (its accessibilityHint).
                    importantForAccessibility="no"
                    accessibilityElementsHidden
                    className="text-xs text-gray-600"
                    style={{ position: 'absolute', top: field.bottom, left: 0, right: 0, pointerEvents: 'none' }}
                >
                    {searchHint}
                </Text>
            ) : null}
            {/* Under the field, while the dropdown is open: a tap outside it closes it (and the keyboard). */}
            {showSuggestions ? (
                <Pressable
                    testID="suggestions-backdrop"
                    importantForAccessibility="no"
                    accessibilityElementsHidden
                    onPress={stopSuggesting}
                    style={{ position: 'absolute', top: field.bottom, left: 0, right: 0, bottom: 0, zIndex: 40 }}
                />
            ) : null}
            {/* Last, so it is drawn over the lists. */}
            {showSuggestions ? (
                <PlayerSuggestions
                    players={suggestions}
                    settled={search.settled}
                    query={name}
                    onPick={pick}
                    onLayout={event => setDropdownHeight(event.nativeEvent.layout.height)}
                    // The field's width; full width until it is measured.
                    style={[{ position: 'absolute', top: dropdownTop, left: 0, zIndex: 50 }, field.width > 0 ? { width: field.width } : { right: 0 }]}
                />
            ) : null}
            </View>
            <FriendMenu username={menuFor} onClose={() => setMenuFor(null)} isFriend={!!menuFriend} muted={!!menuFriend?.muted} />
        </BottomSheet>
    );
}
