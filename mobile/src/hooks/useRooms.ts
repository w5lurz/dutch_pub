import { useCallback, useMemo, useRef } from 'react';
import type { RoomSettings, TRoom, TRooms, User } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { shareLink } from '@/lib/shareLink';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { setToast } from '@/store/generalSlice';

export type RoomVisibility = 'public' | 'private';

export type NewRoom = { name: string; slots: number; visibility: RoomVisibility; settings: RoomSettings };

/** Same rule as the web's `isPrivate` (utils/utilFunctions.ts). */
export const isPrivate = (visibility: string) => visibility === 'private';

/** Whether `username` is on the room's invitation list. */
export const isInvited = (room: TRoom, username: string | undefined) => !!username && (room.invited ?? []).includes(username);

/**
 * Whether the room shows in the list for `user`: public rooms for everyone, a private one only
 * for its players and the ones its owner invited (nobody else could join it).
 */
export const isRoomVisible = (room: TRoom, user: User) =>
    !isPrivate(room.visibility ?? 'private') ||
    (!!user && (room.owner === user.username || room.players.some(player => player.username === user.username) || isInvited(room, user.username)));

export type RoomsDerived = {
    isInAnyRoom: boolean;
    currentRoomId: number | null;
    currentRoom: TRoom | null;
    isAlreadyOwner: boolean;
};

/** Pure derived state, as the web `useRooms` (kept separate so it can be checked without React). */
export function deriveRooms(rooms: TRooms, user: User): RoomsDerived {
    const username = user?.username;
    const entries = Object.entries(rooms) as [string, TRoom][];
    const current = username ? entries.find(([, room]) => room.players.some(player => player.username === username)) : undefined;
    return {
        isInAnyRoom: !!current,
        currentRoomId: current ? Number(current[0]) : null,
        currentRoom: current ? current[1] : null,
        isAlreadyOwner: !!username && entries.some(([, room]) => room.owner === username),
    };
}

export type RoomPermissions = {
    canJoin: boolean;
    canLeave: boolean;
    canDelete: boolean;
    canStart: boolean;
    /** Open the room settings sheet: the owner (to change them) and the players in the room (read-only). */
    canViewSettings: boolean;
    /** Change the room settings: the owner, before the game starts (as the server checks). */
    canEditSettings: boolean;
    /** Invite friends: the owner, before the game, while a seat is free. */
    canInvite: boolean;
    /** The owner invited you and you are not in it yet: you may join or decline. */
    invitedYou: boolean;
};

const NO_PERMISSIONS: RoomPermissions = {
    canJoin: false,
    canLeave: false,
    canDelete: false,
    canStart: false,
    canViewSettings: false,
    canEditSettings: false,
    canInvite: false,
    invitedYou: false,
};

/**
 * Button rules from the web `Rooms.tsx`, plus: no joining a room whose game already started,
 * and a private room only with an invitation (as the server checks).
 */
export function roomPermissions(roomId: number, room: TRoom, user: NonNullable<User>, derived: RoomsDerived): RoomPermissions {
    const { players, slots, owner, inGame = false, visibility = 'private' } = room;
    const isOwner = owner === user.username;
    // A guest is on the list only through an invitation link (guests have no friends to invite them).
    const invited = isInvited(room, user.username);
    const inThisRoom = derived.currentRoomId === roomId;
    return {
        canJoin: players.length < slots && !derived.isInAnyRoom && !inGame && (!isPrivate(visibility) || invited),
        canLeave: derived.currentRoomId === roomId && !isOwner,
        canDelete: isOwner,
        canStart: isOwner && players.length > 1,
        canViewSettings: isOwner || derived.currentRoomId === roomId,
        canEditSettings: isOwner && !inGame,
        canInvite: isOwner && !inGame && !user.isGuest && players.length < slots,
        invitedYou: invited && !isOwner && !inThisRoom && !inGame,
    };
}

/** Bots at a one-tap practice table (`startPractice`): a 3-player game. */
export const PRACTICE_BOTS = 2;

/** Whether the "Create room" button shows, as the web `CreateRoomForm` (registered users only). */
export const canCreateRoom = (user: User, derived: RoomsDerived) => !!user?.email && !derived.isAlreadyOwner && !derived.isInAnyRoom;

/**
 * Rooms lobby: derived state from the store (kept in sync by GameSync) plus actions that
 * only emit socket events. Toasts match the web app.
 */
export function useRooms() {
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const rooms = useAppSelector(state => state.rooms);
    const user = useAppSelector(state => state.user);

    const derived = useMemo(() => deriveRooms(rooms, user), [rooms, user]);

    const toast = useCallback(
        (id: string, message: string) => dispatch(setToast({ id, type: 'success', message, duration: 3000 })),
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
    const pendingLink = useRef<((link: { roomId: number; url: string | null }) => void) | null>(null);
    /**
     * The owner shares the table's invitation link (the server signs it: `invite-link`); whoever
     * opens it goes on the invitation list. Errors (no PUBLIC_URL, the game started) come as a toast.
     */
    const shareInviteLink = useCallback(
        (roomId: number, name: string) => {
            const onLink = ({ roomId: linkRoom, url }: { roomId: number; url: string | null }) => {
                if (linkRoom !== roomId) return;
                socket.off('invite-link', onLink);
                pendingLink.current = null;
                if (!url) return;
                void shareLink(i18n.t('friends.shareLinkMessage', { room: name, url }), url).then(result => {
                    if (result === 'copied') toast(`invite-link-${roomId}`, i18n.t('friends.linkCopied'));
                });
            };
            // A second tap before the link arrived replaces the first one's listener, and only that
            // one: a bare `off('invite-link')` would also remove anyone else's.
            if (pendingLink.current) socket.off('invite-link', pendingLink.current);
            pendingLink.current = onLink;
            socket.on('invite-link', onLink);
            socket.emit('get-invite-link', roomId);
        },
        [socket, toast],
    );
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
        shareInviteLink,
        declineInvite,
        refresh,
    };
}

export default useRooms;
