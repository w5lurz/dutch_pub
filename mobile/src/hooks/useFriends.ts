import { useCallback, useMemo } from 'react';
import type { Friend, TRooms } from '@dutch-pub/shared';

import { unblockPlayer } from '@/lib/blockedPlayers';
import { useSocket } from '@/providers/SocketProvider';
import { useAppSelector } from '@/store';

/** What a friend is doing: playing a game, waiting in a room, in the app, or not. */
export type FriendStatus = 'playing' | 'inRoom' | 'online' | 'offline';

export type FriendWithStatus = Friend & {
    status: FriendStatus;
    /** The room they are in (from the room list), or null. */
    roomId: number | null;
};

/**
 * `friend`'s status. Being in a room comes from the room list (it has every room's players);
 * online from the server. Someone in a room counts as there even with the app away for a moment.
 */
export function friendStatus(friend: Friend, rooms: TRooms): FriendWithStatus {
    const entry = Object.entries(rooms).find(([, room]) => room.players.some(player => player.username === friend.username));
    const roomId = entry ? Number(entry[0]) : null;
    const status: FriendStatus = entry ? (entry[1].inGame ? 'playing' : 'inRoom') : friend.online ? 'online' : 'offline';
    return { ...friend, status, roomId };
}

const RANK: Record<FriendStatus, number> = { online: 0, inRoom: 1, playing: 2, offline: 3 };

/** Friends who can come and play first (online, then in a room, playing, offline), each by name. */
export const sortFriends = (friends: FriendWithStatus[]) =>
    [...friends].sort((a, b) => RANK[a.status] - RANK[b.status] || a.username.localeCompare(b.username));

/** Unread chat messages from friends who aren't muted (the badges and the Friends bar). */
export const unreadCount = (friends: readonly Friend[]) => friends.reduce((sum, friend) => sum + (friend.muted ? 0 : (friend.unread ?? 0)), 0);

/**
 * The signed-in user's friends (with their status), the requests, and the actions: they only
 * emit; the server answers with a new `friends-listed` (GameSync) or `action-rejected` (a toast).
 */
export function useFriends() {
    const { socket, connected } = useSocket();
    const { friends, incoming, outgoing, blocked = [], loaded } = useAppSelector(state => state.friends);
    const rooms = useAppSelector(state => state.rooms);

    const withStatus = useMemo(() => sortFriends(friends.map(friend => friendStatus(friend, rooms))), [friends, rooms]);
    const onlineCount = withStatus.filter(friend => friend.status !== 'offline').length;

    const addFriend = useCallback((username: string) => socket.emit('add-friend', username.trim()), [socket]);
    const acceptFriend = useCallback((username: string) => socket.emit('accept-friend', username), [socket]);
    const removeFriend = useCallback((username: string) => socket.emit('remove-friend', username), [socket]);
    const refresh = useCallback(() => socket.emit('list-friends'), [socket]);
    /** On the server, and their table chat on this phone too. */
    const unblock = useCallback(
        (username: string) => {
            socket.emit('unblock-player', username);
            unblockPlayer(username);
        },
        [socket],
    );
    // Muted friends' messages don't count here (the list shows them by the name, with the bell-off).
    const unread = unreadCount(friends);

    return { friends: withStatus, incoming, outgoing, blocked, loaded, onlineCount, unread, connected, addFriend, acceptFriend, removeFriend, unblock, refresh };
}

export default useFriends;
