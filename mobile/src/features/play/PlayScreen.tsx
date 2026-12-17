import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FriendsBar, InviteSheet } from '@/features/friends';
import { Screen } from '@/components/ui';
import { useAppDispatch, useAppSelector } from '@/store';
import { clearInviteAfterCreate, createRequestHandled, openFriends } from '@/store/friendsSlice';
import { CreateRoomSheet, GuestJoinForm, RoomCard, RoomSettingsSheet, rankRooms, roomSettingsOf, useRooms, useShareInviteLink, type NewRoom } from '@/features/rooms';

import { EmptyRooms } from './EmptyRooms';
import { NotConnectedHint } from './NotConnectedHint';
import { PlayActions } from './PlayActions';
import { useRoomsRefresh } from './hooks/useRoomsRefresh';

export default function PlayScreen() {
    const { t } = useTranslation();
    const {
        rooms,
        user,
        connected,
        currentRoomId,
        canCreateRoom,
        permissionsFor,
        createRoom,
        joinRoom,
        leaveRoom,
        addBot,
        removeBot,
        startPractice,
        isInAnyRoom,
        deleteRoom,
        startGame,
        updateRoomSettings,
        updateRoomVisibility,
        updateRoomSlots,
        inviteToRoom,
        withdrawInvite,
        declineInvite,
        refresh,
    } = useRooms();
    const shareInviteLink = useShareInviteLink();
    const registered = !!user && !user.isGuest;
    const dispatch = useAppDispatch();
    const createRequested = useAppSelector(state => state.friends.createRequested);
    // The room whose invite sheet is open (its owner's).
    const [inviteRoomId, setInviteRoomId] = useState<number | null>(null);
    const inviteRoom = inviteRoomId !== null ? rooms[inviteRoomId] : undefined;
    const [createVisible, setCreateVisible] = useState(false);
    // The room whose settings sheet is open.
    const [settingsRoomId, setSettingsRoomId] = useState<number | null>(null);
    const settingsRoom = settingsRoomId !== null ? rooms[settingsRoomId] : undefined;

    // Your room first, the invited and joinable next, running games last (`rankRooms`).
    // useMemo kept: React Compiler alone leaves `items` unmemoized (the header's `t()` call), giving FlatList new data every render.
    const items = useMemo(() => rankRooms(rooms, user), [rooms, user]);

    // Invite in the friends sheet without a table of your own opens "Create table" here (if
    // you can create one: otherwise the invitation is dropped).
    useEffect(() => {
        if (!createRequested || canCreateRoom) return;
        dispatch(createRequestHandled());
        dispatch(clearInviteAfterCreate());
    }, [createRequested, canCreateRoom, dispatch]);

    const { refreshing, onRefresh } = useRoomsRefresh(rooms, connected, refresh);

    const onCreate = (room: NewRoom) => {
        createRoom(room);
        setCreateVisible(false);
        dispatch(createRequestHandled());
    };

    return (
        <Screen padded={false} background="gray">
            <FlatList
                data={items}
                keyExtractor={item => String(item.id)}
                contentContainerClassName="grow gap-3 p-4"
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                ListHeaderComponent={
                    <View className="gap-3">
                        {connected ? null : <NotConnectedHint />}
                        {/* Signed out: play as a guest on top, the rooms (read-only) below. */}
                        {user ? null : <GuestJoinForm disabled={!connected} />}
                        {registered ? <FriendsBar onPress={() => dispatch(openFriends())} /> : null}
                        {items.length > 0 ? (
                            <Text accessibilityRole="header" className="text-sm font-semibold uppercase tracking-wide text-gray-600">
                                {t('play.roomCount', { count: items.length })}
                            </Text>
                        ) : null}
                    </View>
                }
                renderItem={({ item: { id, room } }) => (
                    <RoomCard
                        room={room}
                        isCurrent={currentRoomId === id}
                        permissions={permissionsFor(id, room)}
                        disabled={!connected}
                        onJoin={() => joinRoom(id, room.name)}
                        onLeave={() => leaveRoom(id, room.name)}
                        onDelete={() => deleteRoom(id, room.name)}
                        onStart={() => startGame(id, room.name)}
                        onSettings={() => setSettingsRoomId(id)}
                        onAddBot={() => addBot(id)}
                        onRemoveBot={username => removeBot(id, username)}
                        onInvite={() => setInviteRoomId(id)}
                        onDecline={() => declineInvite(id)}
                    />
                )}
                ListEmptyComponent={EmptyRooms}
            />
            {/* Below the list, not in it: always in reach, however many rooms there are. */}
            <PlayActions
                canPractice={!!user && !isInAnyRoom}
                canCreate={canCreateRoom}
                disabled={!connected}
                onPractice={startPractice}
                onCreate={() => setCreateVisible(true)}
            />
            {/* Hidden as soon as the user can no longer create a room (e.g. joined one meanwhile). */}
            <CreateRoomSheet
                visible={(createVisible || createRequested) && canCreateRoom}
                onClose={() => {
                    setCreateVisible(false);
                    dispatch(createRequestHandled());
                    // No table after all: the friend waiting for its invitation gets none.
                    dispatch(clearInviteAfterCreate());
                }}
                onCreate={onCreate}
                disabled={!connected}
                ownerName={user?.username}
            />
            {/* Closes when the room goes away, or the game starts. */}
            {inviteRoom && inviteRoomId !== null && !inviteRoom.inGame ? (
                <InviteSheet
                    visible
                    room={inviteRoom}
                    disabled={!connected}
                    onInvite={username => inviteToRoom(inviteRoomId, username)}
                    onWithdraw={username => withdrawInvite(inviteRoomId, username)}
                    onShareLink={() => shareInviteLink(inviteRoomId, inviteRoom.name)}
                    onClose={() => setInviteRoomId(null)}
                />
            ) : null}
            {/* Unmounts when the room goes away (deleted, game won). */}
            {settingsRoom && settingsRoomId !== null ? (
                <RoomSettingsSheet
                    visible
                    roomName={settingsRoom.name}
                    settings={roomSettingsOf(settingsRoom.settings)}
                    canEdit={permissionsFor(settingsRoomId, settingsRoom).canEditSettings}
                    disabled={!connected}
                    onChange={change => updateRoomSettings(settingsRoomId, change)}
                    visibility={settingsRoom.visibility === 'public' ? 'public' : 'private'}
                    onVisibilityChange={visibility => updateRoomVisibility(settingsRoomId, visibility)}
                    slots={settingsRoom.slots}
                    minSlots={settingsRoom.players.length}
                    hasBots={settingsRoom.players.some(player => player.bot)}
                    // One person with bots: only the bots are timed (backend `timerAppliesTo`).
                    onlyBots={settingsRoom.players.some(player => player.bot) && settingsRoom.players.filter(player => !player.bot).length === 1}
                    onSlotsChange={slots => updateRoomSlots(settingsRoomId, slots)}
                    onClose={() => setSettingsRoomId(null)}
                />
            ) : null}
        </Screen>
    );
}
