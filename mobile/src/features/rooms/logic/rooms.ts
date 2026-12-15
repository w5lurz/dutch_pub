import type { RoomSettings, TRoom, TRooms, User } from '@dutch-pub/shared';

export type RoomVisibility = 'public' | 'private';

export type NewRoom = { name: string; slots: number; visibility: RoomVisibility; settings: RoomSettings };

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

/** Pure derived state (kept separate so it can be checked without React). */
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

export const NO_PERMISSIONS: RoomPermissions = {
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
 * Which room buttons show. No joining a room whose game already started, and a private room
 * only with an invitation (as the server checks).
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

/** Whether the "Create room" button shows (registered users only). */
export const canCreateRoom = (user: User, derived: RoomsDerived) => !!user?.email && !derived.isAlreadyOwner && !derived.isInAnyRoom;

export type RoomItem = { id: number; room: TRoom };

/**
 * The rooms list as shown on the Play tab: your room first, then the ones you were invited to,
 * the ones you can join, the rest; running games last (ties by room id). Private rooms only
 * for their players and the invited (`isRoomVisible`).
 */
export function rankRooms(rooms: TRooms, user: User): RoomItem[] {
    const derived = deriveRooms(rooms, user);
    const canJoin = (id: number, room: TRoom) => !!user && roomPermissions(id, room, user, derived).canJoin;
    const rank = ({ id, room }: RoomItem) =>
        id === derived.currentRoomId ? 0 : room.inGame ? 4 : isInvited(room, user?.username) ? 1 : canJoin(id, room) ? 2 : 3;
    return Object.entries(rooms)
        .map(([id, room]) => ({ id: Number(id), room }))
        .filter(({ room }) => isRoomVisible(room, user))
        .sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}
