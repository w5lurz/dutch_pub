// Friends and room invitations.
//
// Friends are registered users who both said yes (table `friendships`). `add-friend` asks (or
// says yes, when the other one asked already), `accept-friend` says yes, `remove-friend`
// unfriends, declines or takes a request back. After a change both get their list again
// (`friends-listed`), and the other one a toast (`friend-requested` / `friend-accepted`).
// Online = the app is open (a connected socket in the foreground); friends hear when that
// changes (`friend-online`). Which room or game a friend is in, the apps see in the room list.
// Guests have no friends: their names are not kept.
//
// `search-players` suggests players to add (`players-found`, see `searchPlayers`). How many
// requests and searches a player may send: friendLimits.js.
//
// Blocking (`block-player`): no friendship, no requests and no chat messages between the two
// any more (the list's `blocked`), until `unblock-player`. Each friend in the list carries the
// number of their chat messages not read yet (`unread`, messages.js), and whether the user muted
// them (`muted`: `mute-friend` / `unmute-friend`; no notifications for their messages and invitations).
//
// Invitations: a room's owner invites a friend (`invite-to-room`). The friend's name goes on
// the room's `invited` list, which joining a private room checks (`joinRoomError` in rooms.js),
// and the friend gets `room-invited` (a toast), or a notification when the app is away.
// `decline-invite` (the friend) and `withdraw-invite` (the owner) take the name off again.

import { fn, col, Op, UniqueConstraintError } from 'sequelize';
import { isSearchable } from '@dutch-pub/shared';

import { getAvatarsByUsername } from './avatars.js';
import { maySearch, takeFriendRequest } from './friendLimits.js';
import db from './models/index.js';
import { friendRequestMessage, inviteMessage, isAway, languageOfUser, pushToPlayer } from './push.js';
import { broadcastRooms, modifyRooms, roomById, roomsList } from './rooms.js';
import { identityError } from './socketAuth.js';
import { text as serverText } from './texts.js';

const Friendship = db.friendship;
const User = db.user;
const UserBlock = db.user_block;
const UserMute = db.user_mute;

/** Whether user `userId` muted user `otherId` (no notifications from them). */
export const isMuted = async (userId, otherId) => (await UserMute.count({ where: { user_id: userId, muted_id: otherId } })) > 0;
const DirectMessage = db.direct_message;

/** Friends plus requests sent, per user. */
export const MAX_FRIENDS = 100;
/** Names on a room's invitation list. */
export const MAX_INVITED = 12;
/** A friend request between the same two players gives a notification at most this often (asking, taking it back, asking again). */
const REQUEST_PUSH_AGAIN_MS = Number(process.env.REQUEST_PUSH_AGAIN_MS ?? 10 * 60 * 1000);
/** When each pair last got a request notification: `from:to` (user ids) -> time. */
const lastRequestPushes = new Map();

/** The same friend can be invited to the same room again (another notification) after this long. */
const INVITE_AGAIN_MS = Number(process.env.INVITE_AGAIN_MS ?? 30000);

/** Emits `action-rejected` and returns true when `error` is set. */
export const rejected = (socket, error) => {
    if (!error) return false;
    socket.emit('action-rejected', error);
    return true;
};

/** Error unless `socket` is a registered user. */
export const registeredError = socket =>
    identityError(socket) ?? (socket.data.user.isGuest ? 'Guests cannot have friends. Log in to add some.' : null);

/** The connected sockets of registered user `userId`. */
export const socketsOf = (io, userId) =>
    [...io.of('/').sockets.values()].filter(socket => socket.data.user && !socket.data.user.isGuest && socket.data.user.id === userId);

/** Whether registered user `userId` has the app open (a connected socket in the foreground). */
const isOnline = (io, userId) => socketsOf(io, userId).some(socket => socket.connected && !socket.data.background);

/** The friendship rows of `userId`, in both directions. */
const rowsOf = userId => Friendship.findAll({ where: { [Op.or]: [{ user_id: userId }, { friend_id: userId }] }, raw: true });

/** The row between users `a` and `b` (whoever asked), or null. */
const rowBetween = (a, b) =>
    Friendship.findOne({
        where: {
            [Op.or]: [
                { user_id: a, friend_id: b },
                { user_id: b, friend_id: a },
            ],
        },
    });

/** Whether users `a` and `b` are friends (both said yes). */
export const areFriends = async (a, b) => (await rowBetween(a, b))?.accepted === true;

/** The ids of `userId`'s friends. */
export const friendIdsOf = async userId =>
    (await rowsOf(userId)).filter(row => row.accepted).map(row => (row.user_id === userId ? row.friend_id : row.user_id));

/** Whether either of users `a` and `b` blocked the other. */
export const isBlockedBetween = async (a, b) =>
    (await UserBlock.count({
        where: {
            [Op.or]: [
                { user_id: a, blocked_id: b },
                { user_id: b, blocked_id: a },
            ],
        },
    })) > 0;

/** The registered user called `username` (`{ id, username }`), or null. */
export const userNamed = async username => {
    if (typeof username !== 'string' || !username.trim() || username.length > 64) return null;
    return User.findOne({ where: { username: username.trim() }, attributes: ['id', 'username'], raw: true });
};

/**
 * User `userId`'s friends (`{ username, avatar, online, unread }`), the requests they got
 * (`incoming`) and sent (`outgoing`), and the players they blocked (`blocked`; these three
 * `{ username, avatar }`), each by name.
 */
export const friendsListOf = async (io, userId) => {
    const rows = await rowsOf(userId);
    const otherId = row => (row.user_id === userId ? row.friend_id : row.user_id);
    const blockedIds = (await UserBlock.findAll({ where: { user_id: userId }, attributes: ['blocked_id'], raw: true })).map(row => row.blocked_id);
    const ids = [...rows.map(otherId), ...blockedIds];
    const users = ids.length ? await User.findAll({ where: { id: ids }, attributes: ['id', 'username'], raw: true }) : [];
    const unreadRows = await DirectMessage.findAll({
        where: { to_id: userId, read_at: null },
        attributes: ['from_id', [fn('COUNT', col('id')), 'count']],
        group: ['from_id'],
        raw: true,
    });
    const unread = Object.fromEntries(unreadRows.map(row => [row.from_id, Number(row.count)]));
    const mutedIds = new Set((await UserMute.findAll({ where: { user_id: userId }, attributes: ['muted_id'], raw: true })).map(row => row.muted_id));
    const names = Object.fromEntries(users.map(user => [user.id, user.username]));
    const avatars = await getAvatarsByUsername(users.map(user => user.username));
    const entry = id => ({ username: names[id], avatar: avatars[names[id]] ?? null });
    const byName = (a, b) => a.username.localeCompare(b.username);
    // A deleted user's rows go with the account; any left over are skipped.
    const known = rows.filter(row => names[otherId(row)]);
    return {
        friends: known
            .filter(row => row.accepted)
            .map(row => ({
                ...entry(otherId(row)),
                online: isOnline(io, otherId(row)),
                unread: unread[otherId(row)] ?? 0,
                muted: mutedIds.has(otherId(row)),
            }))
            .sort(byName),
        incoming: known
            .filter(row => !row.accepted && row.friend_id === userId)
            .map(row => entry(row.user_id))
            .sort(byName),
        outgoing: known
            .filter(row => !row.accepted && row.user_id === userId)
            .map(row => entry(row.friend_id))
            .sort(byName),
        blocked: blockedIds
            .filter(id => names[id])
            .map(entry)
            .sort(byName),
    };
};

/** Sends user `userId`'s sockets their list (`friends-listed`). */
export const sendList = async (io, userId) => {
    const sockets = socketsOf(io, userId);
    if (sockets.length === 0) return;
    const list = await friendsListOf(io, userId);
    sockets.forEach(socket => socket.emit('friends-listed', list));
};

/**
 * `me` asks `username` to be friends, or says yes when they asked first. Returns
 * `{ error }` or `{ other, accepted }` (`other`: `{ id, username }`). Only a new request counts
 * towards the limit (friendLimits.js); taking it back doesn't give it back.
 */
export const addFriend = async (me, username) => {
    const other = await userNamed(username);
    if (!other) return { error: 'No user with this username found.' };
    if (other.id === me.id) return { error: 'You cannot add yourself.' };
    if (await isBlockedBetween(me.id, other.id)) return { error: 'You cannot add this player.' };
    const row = await rowBetween(me.id, other.id);
    if (row?.accepted) return { error: 'You are friends already.' };
    if (row && row.user_id === me.id) return { error: 'You have asked them already.' };
    if (row) {
        await row.update({ accepted: true });
        return { other, accepted: true };
    }
    const count = await Friendship.count({ where: { [Op.or]: [{ user_id: me.id }, { friend_id: me.id, accepted: true }] } });
    if (count >= MAX_FRIENDS) return { error: `You can have at most ${MAX_FRIENDS} friends.` };
    const account = await User.findByPk(me.id, { attributes: ['createdAt'], raw: true });
    const giveBack = takeFriendRequest(me.id, account?.createdAt);
    // In the phone's language: apps from before this limit show the server's words as they come.
    if (!giveBack) return { error: serverText(await languageOfUser(me.id), 'tooManyFriendRequests') };
    try {
        await Friendship.create({ user_id: me.id, friend_id: other.id });
    } catch (error) {
        giveBack();
        // The same request twice at once (a double tap).
        if (error instanceof UniqueConstraintError) return { error: 'You have asked them already.' };
        throw error;
    }
    return { other, accepted: false };
};

/** Most players `search-players` returns. */
export const SEARCH_LIMIT = 5;

/**
 * Players user `userId` could ask to be friends (the Add friend field's suggestions), at most
 * `SEARCH_LIMIT`, `{ username, avatar }`: names containing `query` (those starting with it first),
 * alphabetical; nobody for a text shorter than `SEARCH_MIN_CHARS`, so players can't be listed
 * without knowing a name. Never the user, their friends or requests (either way), players blocked
 * (either way) or banned accounts. Guests aren't in the table at all.
 */
export const searchPlayers = async (userId, query) => {
    const text = typeof query === 'string' ? query.trim().slice(0, 64) : '';
    if (!isSearchable(text)) return [];
    const blocks = await UserBlock.findAll({ where: { [Op.or]: [{ user_id: userId }, { blocked_id: userId }] }, attributes: ['user_id', 'blocked_id'], raw: true });
    const excluded = new Set([userId, ...(await rowsOf(userId)).flatMap(row => [row.user_id, row.friend_id]), ...blocks.flatMap(row => [row.user_id, row.blocked_id])]);
    // LIKE's wildcards in the name are plain characters (MySQL's escape character is the backslash).
    const like = text.replace(/[\\%_]/g, character => `\\${character}`);
    const find = (pattern, notIds) =>
        User.findAll({
            where: { id: { [Op.notIn]: notIds }, banned_at: null, username: { [Op.like]: pattern } },
            attributes: ['id', 'username'],
            order: [['username', 'ASC']],
            limit: SEARCH_LIMIT,
            raw: true,
        });
    const first = await find(`${like}%`, [...excluded]);
    const rest = first.length < SEARCH_LIMIT ? await find(`%${like}%`, [...excluded, ...first.map(user => user.id)]) : [];
    const users = [...first, ...rest].slice(0, SEARCH_LIMIT);
    const avatars = await getAvatarsByUsername(users.map(user => user.username));
    return users.map(user => ({ username: user.username, avatar: avatars[user.username] ?? null }));
};

/** `me` says yes to `username`'s request. Returns `{ error }` or `{ other }`. */
export const acceptFriend = async (me, username) => {
    const other = await userNamed(username);
    const row = other && (await Friendship.findOne({ where: { user_id: other.id, friend_id: me.id } }));
    if (!row) return { error: 'There is no request from them.' };
    if (!row.accepted) await row.update({ accepted: true });
    return { other };
};

/** `me` and `username` are no longer friends (or the request between them is gone). Returns `{ other }` or `{ error }`. */
export const removeFriend = async (me, username) => {
    const other = await userNamed(username);
    if (!other) return { error: 'No user with this username found.' };
    await Friendship.destroy({
        where: {
            [Op.or]: [
                { user_id: me.id, friend_id: other.id },
                { user_id: other.id, friend_id: me.id },
            ],
        },
    });
    return { other };
};

/**
 * `me` blocks `username`: they are no longer friends (any request goes too), and neither can
 * ask again or write to the other. Returns `{ other }` or `{ error }`.
 */
export const blockPlayer = async (me, username) => {
    const other = await userNamed(username);
    if (!other || other.id === me.id) return { error: 'No user with this username found.' };
    await UserBlock.findOrCreate({ where: { user_id: me.id, blocked_id: other.id } });
    await Friendship.destroy({
        where: {
            [Op.or]: [
                { user_id: me.id, friend_id: other.id },
                { user_id: other.id, friend_id: me.id },
            ],
        },
    });
    return { other };
};

/** `me` unblocks `username` (they may become friends again, if both want). */
export const unblockPlayer = async (me, username) => {
    const other = await userNamed(username);
    if (other) await UserBlock.destroy({ where: { user_id: me.id, blocked_id: other.id } });
    return { other };
};

/** Room id + username -> when they were last invited to it (no notification flood). */
const lastInvites = new Map();

/** Checks an `invite-to-room` request before the friendship check. Error or null. */
export const inviteError = (socket, { roomId, username } = {}) => {
    const error = registeredError(socket);
    if (error) return error;
    const room = roomById(roomId);
    if (!room) return 'This room does not exist.';
    if (room.owner !== socket.data.user.username) return 'Only the room owner can do that.';
    if (room.inGame) return 'The game has started already.';
    if (typeof username !== 'string' || !username) return 'Invalid request.';
    if (room.players.some(player => player.username === username)) return 'They are in this room already.';
    if (room.players.length >= room.slots) return 'This room is full.';
    const invited = room.invited ?? [];
    if (!invited.includes(username) && invited.length >= MAX_INVITED) return 'You have invited enough players.';
    if (Date.now() - (lastInvites.get(`${roomId}:${username}`) ?? 0) < INVITE_AGAIN_MS) return 'You invited them just now.';
    return null;
};

/** Room `roomId` with `invited` changed by `change` (a list -> a new list), then the room list goes out. */
const updateInvited = (io, roomId, change) => {
    const room = roomById(roomId);
    if (!room) return;
    modifyRooms({ ...roomsList, [roomId]: { ...room, invited: change(room.invited ?? []) } });
    broadcastRooms(io);
};

/** Registered users who are online now (to tell their friends only when that changes). */
const onlineNow = new Set();

/** User `user` may have come online or gone: their friends hear it when it changed. */
const presenceChanged = async (io, user) => {
    if (!user || user.isGuest) return;
    const online = isOnline(io, user.id);
    if (online === onlineNow.has(user.id)) return;
    if (online) onlineNow.add(user.id);
    else onlineNow.delete(user.id);
    const notice = { username: user.username, online };
    for (const friendId of await friendIdsOf(user.id)) socketsOf(io, friendId).forEach(socket => socket.emit('friend-online', notice));
};

export const friends = io => {
    io.on('connection', socket => {
        // A failed lookup must not break the connection: the list simply stays as it was.
        const quietly = promise => promise.catch(error => console.log('FRIENDS FAILED', error.message));
        quietly(presenceChanged(io, socket.data.user));
        socket.on('disconnect', () => quietly(presenceChanged(io, socket.data.user)));
        // After push.js has set `socket.data.background`.
        socket.on('app-state', () => quietly(presenceChanged(io, socket.data.user)));

        socket.on('list-friends', async () => {
            if (rejected(socket, registeredError(socket))) return;
            socket.emit('friends-listed', await friendsListOf(io, socket.data.user.id));
        });

        // The Add friend field's suggestions (the app asks at most every half second while typing).
        // Too many searches: an empty answer marked `limited`, not an error over the typing.
        socket.on('search-players', async query => {
            if (rejected(socket, registeredError(socket))) return;
            const text = typeof query === 'string' ? query : '';
            // Too short a text isn't looked up (older apps send an empty one), so it doesn't count either.
            if (isSearchable(text) && !maySearch(socket.data.user.id)) {
                socket.emit('players-found', { query: text, players: [], limited: true });
                return;
            }
            socket.emit('players-found', { query: text, players: await searchPlayers(socket.data.user.id, text) });
        });

        socket.on('add-friend', async username => {
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const { error, other, accepted } = await addFriend(me, username);
            if (rejected(socket, error)) return;
            await Promise.all([sendList(io, me.id), sendList(io, other.id)]);
            socketsOf(io, other.id).forEach(other => other.emit(accepted ? 'friend-accepted' : 'friend-requested', { username: me.username }));
            // A new request while their app is away: a notification (tapping it opens the Friends sheet).
            if (!accepted && isAway(io, other.username)) {
                const key = `${me.id}:${other.id}`;
                const now = Date.now();
                lastRequestPushes.forEach((time, pair) => now - time >= REQUEST_PUSH_AGAIN_MS && lastRequestPushes.delete(pair));
                if (!lastRequestPushes.has(key)) {
                    lastRequestPushes.set(key, now);
                    await pushToPlayer(other.username, language => friendRequestMessage(me.username, language), { friendRequest: me.username });
                }
            }
        });

        socket.on('accept-friend', async username => {
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const { error, other } = await acceptFriend(me, username);
            if (rejected(socket, error)) return;
            await Promise.all([sendList(io, me.id), sendList(io, other.id)]);
            socketsOf(io, other.id).forEach(other => other.emit('friend-accepted', { username: me.username }));
        });

        socket.on('remove-friend', async username => {
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const { error, other } = await removeFriend(me, username);
            if (rejected(socket, error)) return;
            await Promise.all([sendList(io, me.id), sendList(io, other.id)]);
        });

        socket.on('block-player', async username => {
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const { error, other } = await blockPlayer(me, username);
            if (rejected(socket, error)) return;
            // Off each other's invitation lists too.
            Object.entries(roomsList).forEach(([roomId, room]) => {
                const name = room.owner === me.username ? other.username : room.owner === other.username ? me.username : null;
                if (name && (room.invited ?? []).includes(name)) updateInvited(io, roomId, invited => invited.filter(invitedName => invitedName !== name));
            });
            await Promise.all([sendList(io, me.id), sendList(io, other.id)]);
        });

        socket.on('unblock-player', async username => {
            if (rejected(socket, registeredError(socket))) return;
            await unblockPlayer(socket.data.user, username);
            await sendList(io, socket.data.user.id);
        });

        // Notifications from a friend off (or on again); the list comes back with `muted`.
        for (const [event, muted] of [
            ['mute-friend', true],
            ['unmute-friend', false],
        ]) {
            socket.on(event, async username => {
                if (rejected(socket, registeredError(socket))) return;
                const me = socket.data.user;
                const other = await userNamed(username);
                if (!other || !(await areFriends(me.id, other.id))) return rejected(socket, 'No user with this username found.');
                if (muted) await UserMute.findOrCreate({ where: { user_id: me.id, muted_id: other.id } });
                else await UserMute.destroy({ where: { user_id: me.id, muted_id: other.id } });
                await sendList(io, me.id);
            });
        }

        socket.on('invite-to-room', async payload => {
            const { roomId, username } = payload ?? {};
            if (rejected(socket, inviteError(socket, { roomId, username }))) return;
            const friend = await userNamed(username);
            if (!friend || !(await areFriends(socket.data.user.id, friend.id))) return rejected(socket, 'You can only invite your friends.');
            // The room may have changed meanwhile.
            if (rejected(socket, inviteError(socket, { roomId, username: friend.username }))) return;
            const now = Date.now();
            lastInvites.forEach((time, key) => now - time >= INVITE_AGAIN_MS && lastInvites.delete(key));
            lastInvites.set(`${roomId}:${friend.username}`, now);
            updateInvited(io, roomId, invited => (invited.includes(friend.username) ? invited : [...invited, friend.username]));

            const room = roomById(roomId);
            const invite = { roomId: Number(roomId), name: room.name, from: room.owner };
            socketsOf(io, friend.id).forEach(other => other.emit('room-invited', invite));
            if (isAway(io, friend.username) && !(await isMuted(friend.id, socket.data.user.id))) {
                await pushToPlayer(friend.username, language => inviteMessage(room.owner, room, language), { roomId: Number(roomId) });
            }
        });

        socket.on('decline-invite', roomId => {
            const error = identityError(socket) ?? (roomById(roomId) ? null : 'This room does not exist.');
            if (rejected(socket, error)) return;
            const me = socket.data.user.username;
            const room = roomById(roomId);
            if (!(room.invited ?? []).includes(me)) return;
            updateInvited(io, roomId, invited => invited.filter(name => name !== me));
            io.of('/').sockets.forEach(other => {
                if (other.data.user?.username === room.owner) other.emit('invite-declined', { roomId: Number(roomId), username: me });
            });
        });

        socket.on('withdraw-invite', payload => {
            const { roomId, username } = payload ?? {};
            const room = roomById(roomId);
            const error = identityError(socket) ?? (!room ? 'This room does not exist.' : room.owner !== socket.data.user.username ? 'Only the room owner can do that.' : null);
            if (rejected(socket, error)) return;
            lastInvites.delete(`${roomId}:${username}`);
            updateInvited(io, roomId, invited => invited.filter(name => name !== username));
        });
    });
};
