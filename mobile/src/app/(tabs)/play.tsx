import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TRoom, TRooms } from '@dutch-pub/shared';

import { FriendsBar, InviteSheet } from '@/components/friends';
import { CreateRoomModal } from '@/components/rooms/CreateRoomModal';
import { GuestJoinForm } from '@/components/rooms/GuestJoinForm';
import { RoomCard } from '@/components/rooms/RoomCard';
import { RoomSettingsSheet } from '@/components/rooms/RoomSettingsSheet';
import { Button, Screen } from '@/components/ui';
import { roomSettingsOf } from '@/hooks/useRoomSettings';
import { isInvited, isRoomVisible, useRooms, type NewRoom } from '@/hooks/useRooms';
import { useAppDispatch, useAppSelector } from '@/store';
import { clearInviteAfterCreate, createRequestHandled, openFriends } from '@/store/friendsSlice';

type RoomItem = { id: number; room: TRoom };

/** Give up on the refresh spinner if no `rooms-listed` arrives (e.g. a lost reply). */
const REFRESH_TIMEOUT_MS = 2000;

function NotConnectedHint() {
    const { t } = useTranslation();
    return (
        <View accessibilityLiveRegion="polite" className="rounded-md bg-yellow-100 px-3 py-2">
            <Text className="text-sm font-medium text-yellow-800">{t('play.notConnected')}</Text>
        </View>
    );
}

function EmptyRooms() {
    const { t } = useTranslation();
    return (
        <View className="items-center gap-2 py-8">
            <Text className="text-lg text-gray-900">{t('play.emptyTitle')}</Text>
            <Text className="text-center text-base text-gray-700">{t('play.emptyText')}</Text>
        </View>
    );
}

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
        shareInviteLink,
        declineInvite,
        refresh,
    } = useRooms();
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
    // The rooms list a refresh started from: the spinner stops as soon as a new list arrives.
    const [refreshedFrom, setRefreshedFrom] = useState<TRooms | null>(null);
    const refreshing = refreshedFrom !== null && refreshedFrom === rooms;

    // Your room first, then the ones you were invited to, the ones you can join, the rest;
    // running games last. Private rooms only for their players and the invited.
    const items = useMemo<RoomItem[]>(() => {
        const rank = ({ id, room }: RoomItem) =>
            id === currentRoomId ? 0 : room.inGame ? 4 : isInvited(room, user?.username) ? 1 : permissionsFor(id, room).canJoin ? 2 : 3;
        return Object.entries(rooms)
            .map(([id, room]) => ({ id: Number(id), room }))
            .filter(({ room }) => isRoomVisible(room, user))
            .sort((a, b) => rank(a) - rank(b) || a.id - b.id);
    }, [rooms, currentRoomId, permissionsFor, user]);

    // Invite in the friends sheet without a table of your own opens "Create table" here (if
    // you can create one: otherwise the invitation is dropped).
    useEffect(() => {
        if (!createRequested || canCreateRoom) return;
        dispatch(createRequestHandled());
        dispatch(clearInviteAfterCreate());
    }, [createRequested, canCreateRoom, dispatch]);

    useEffect(() => {
        if (!refreshing) return;
        const timer = setTimeout(() => setRefreshedFrom(null), REFRESH_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [refreshing]);

    const onRefresh = () => {
        if (!connected) return;
        setRefreshedFrom(rooms);
        refresh();
    };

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
            {/* Practice with bots (guests too: one tap, a game at once) and Create table (accounts). */}
            {canCreateRoom || (user && !isInAnyRoom) ? (
                <View className="flex-row gap-3 border-t border-gray-200 bg-gray-50 px-4 py-3">
                    {user && !isInAnyRoom ? (
                        <Button
                            label={t('play.practice')}
                            variant="outline"
                            disabled={!connected}
                            onPress={startPractice}
                            accessibilityHint={t('play.practiceHint')}
                            testID="start-practice"
                            className="flex-1"
                        />
                    ) : null}
                    {canCreateRoom ? (
                        <Button label={t('play.createRoom')} variant="green" disabled={!connected} onPress={() => setCreateVisible(true)} className="flex-1" />
                    ) : null}
                </View>
            ) : null}
            {/* Hidden as soon as the user can no longer create a room (e.g. joined one meanwhile). */}
            <CreateRoomModal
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
