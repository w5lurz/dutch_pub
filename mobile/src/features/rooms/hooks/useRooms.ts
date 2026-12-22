import type { RoomSettings, TRoom } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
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

    const derived = deriveRooms(rooms, user);

    const toast = (id: string, message: string) => showToast(dispatch, 'success', message, { id });

    const createRoom = ({ name, slots, visibility, settings }: NewRoom) => {
        if (!user) return;
        socket.emit('create-room', { name, owner: user.username, slots, visibility, settings });
        toast(`create-room-${name}-success`, i18n.t('rooms.toast.created', { name }));
    };

    const joinRoom = (roomId: number, name: string) => {
        if (!user) return;
        socket.emit('join-room', { username: user.username, roomId });
        toast(`join-room-${roomId}-success`, i18n.t('rooms.toast.joined', { name }));
    };

    const leaveRoom = (roomId: number, name: string) => {
        if (!user) return;
        socket.emit('leave-room', { username: user.username, roomId });
        toast(`leave-room-${roomId}-success`, i18n.t('rooms.toast.left', { name }));
    };

    // A bot takes a free seat / leaves (the owner, before the game; the server checks).
    const addBot = (roomId: number) => socket.emit('add-bot', roomId);
    const removeBot = (roomId: number, username: string) => socket.emit('remove-bot', { roomId, username });

    // One tap: a private table with two bots, started at once (the server deals; game-started takes you there).
    const startPractice = () => socket.emit('start-practice', { name: i18n.t('play.practiceName'), bots: PRACTICE_BOTS });

    const deleteRoom = (roomId: number, name: string) => {
        socket.emit('delete-room', roomId);
        toast(`delete-room-${roomId}-success`, i18n.t('rooms.toast.deleted', { name }));
    };

    const startGame = (roomId: number, name: string) => {
        socket.emit('start-game', roomId, socket.id);
        toast(`start-room-${roomId}-success`, i18n.t('rooms.toast.started', { name }));
    };

    /** Owner only; the server broadcasts the new rooms list (or rejects with a toast). */
    const updateRoomSettings = (roomId: number, settings: Partial<RoomSettings>) => {
        socket.emit('update-room-settings', { roomId, settings });
    };

    /** Owner only, before the game starts: makes the room public or private (guests can't join private rooms). */
    const updateRoomVisibility = (roomId: number, visibility: RoomVisibility) => {
        socket.emit('update-room-settings', { roomId, visibility });
    };

    /** Owner only, before the game starts: the number of seats (2-8, not below the players seated). */
    const updateRoomSlots = (roomId: number, slots: number) => {
        socket.emit('update-room-settings', { roomId, slots });
    };

    /** Owner only: invites friend `username` (they get a toast, or a notification when away). */
    const inviteToRoom = (roomId: number, username: string) => socket.emit('invite-to-room', { roomId, username });
    const withdrawInvite = (roomId: number, username: string) => socket.emit('withdraw-invite', { roomId, username });
    /** The invited player says no: the room leaves their list. */
    const declineInvite = (roomId: number) => socket.emit('decline-invite', roomId);

    const refresh = () => {
        socket.emit('list-rooms');
    };

    /** Which actions the signed-in user has on a room (all false when signed out). */
    const permissionsFor = (roomId: number, room: TRoom): RoomPermissions =>
        user ? roomPermissions(roomId, room, user, derived) : NO_PERMISSIONS;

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
