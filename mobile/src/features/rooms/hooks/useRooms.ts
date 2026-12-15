import { useCallback, useMemo } from 'react';
import type { RoomSettings, TRoom } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { showToast } from '@/lib/toast';

import { canCreateRoom, deriveRooms, NO_PERMISSIONS, PRACTICE_BOTS, roomPermissions, type NewRoom, type RoomPermissions, type RoomVisibility } from '../logic/rooms';

/**
 * Rooms lobby: derived state from the store (kept in sync by GameSync) plus actions that
 * only emit socket events.
 */
export function useRooms() {
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const rooms = useAppSelector(state => state.rooms);
    const user = useAppSelector(state => state.user);

    const derived = useMemo(() => deriveRooms(rooms, user), [rooms, user]);

    const toast = useCallback(
        (id: string, message: string) => showToast(dispatch, 'success', message, { id }),
        [dispatch],
    );

    const createRoom = useCallback(
        ({ name, slots, visibility, settings }: NewRoom) => {
            if (!user) return;
            socket.emit('create-room', { name, owner: user.username, slots, visibility, settings });
            toast(`create-room-${name}-success`, i18n.t('rooms.toast.created', { name }));
        },
        [socket, user, toast],
    );

    const joinRoom = useCallback(
        (roomId: number, name: string) => {
            if (!user) return;
            socket.emit('join-room', { username: user.username, roomId });
            toast(`join-room-${roomId}-success`, i18n.t('rooms.toast.joined', { name }));
        },
        [socket, user, toast],
    );

    const leaveRoom = useCallback(
        (roomId: number, name: string) => {
            if (!user) return;
            socket.emit('leave-room', { username: user.username, roomId });
            toast(`leave-room-${roomId}-success`, i18n.t('rooms.toast.left', { name }));
        },
        [socket, user, toast],
    );

    // A bot takes a free seat / leaves (the owner, before the game; the server checks).
    const addBot = useCallback((roomId: number) => socket.emit('add-bot', roomId), [socket]);
    const removeBot = useCallback((roomId: number, username: string) => socket.emit('remove-bot', { roomId, username }), [socket]);

    // One tap: a private table with two bots, started at once (the server deals; game-started takes you there).
    const startPractice = useCallback(() => socket.emit('start-practice', { name: i18n.t('play.practiceName'), bots: PRACTICE_BOTS }), [socket]);

    const deleteRoom = useCallback(
        (roomId: number, name: string) => {
            socket.emit('delete-room', roomId);
            toast(`delete-room-${roomId}-success`, i18n.t('rooms.toast.deleted', { name }));
        },
        [socket, toast],
    );

    const startGame = useCallback(
        (roomId: number, name: string) => {
            socket.emit('start-game', roomId, socket.id);
            toast(`start-room-${roomId}-success`, i18n.t('rooms.toast.started', { name }));
        },
        [socket, toast],
    );

    /** Owner only; the server broadcasts the new rooms list (or rejects with a toast). */
    const updateRoomSettings = useCallback(
        (roomId: number, settings: Partial<RoomSettings>) => {
            socket.emit('update-room-settings', { roomId, settings });
        },
        [socket],
    );

    /** Owner only, before the game starts: makes the room public or private (guests can't join private rooms). */
    const updateRoomVisibility = useCallback(
        (roomId: number, visibility: RoomVisibility) => {
            socket.emit('update-room-settings', { roomId, visibility });
        },
        [socket],
    );

    /** Owner only, before the game starts: the number of seats (2-8, not below the players seated). */
    const updateRoomSlots = useCallback(
        (roomId: number, slots: number) => {
            socket.emit('update-room-settings', { roomId, slots });
        },
        [socket],
    );

    /** Owner only: invites friend `username` (they get a toast, or a notification when away). */
    const inviteToRoom = useCallback((roomId: number, username: string) => socket.emit('invite-to-room', { roomId, username }), [socket]);
    const withdrawInvite = useCallback((roomId: number, username: string) => socket.emit('withdraw-invite', { roomId, username }), [socket]);
    /** The invited player says no: the room leaves their list. */
    const declineInvite = useCallback((roomId: number) => socket.emit('decline-invite', roomId), [socket]);

    const refresh = useCallback(() => {
        socket.emit('list-rooms');
    }, [socket]);

    /** Which actions the signed-in user has on a room (all false when signed out). */
    const permissionsFor = useCallback(
        (roomId: number, room: TRoom): RoomPermissions =>
            user ? roomPermissions(roomId, room, user, derived) : NO_PERMISSIONS,
        [user, derived],
    );

    return {
        rooms,
        user,
        connected,
        ...derived,
        canCreateRoom: canCreateRoom(user, derived),
        permissionsFor,
        createRoom,
        joinRoom,
        leaveRoom,
        addBot,
        removeBot,
        startPractice,
        deleteRoom,
        startGame,
        updateRoomSettings,
        updateRoomVisibility,
        updateRoomSlots,
        inviteToRoom,
        withdrawInvite,
        declineInvite,
        refresh,
    };
}
