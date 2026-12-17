import { BOT_SPEEDS, normalizeRoomSettings, containsLink } from '@dutch-pub/shared';

import { modifyRoomMessages, roomMessages } from './chat.js';
import { clearTurnClock, deck as initialDeck, sendUiDataToSocket, shuffleDeck, startSwapClock, watchAwayPlayers } from './game.js';
import { identityError } from './socketAuth.js';
import { isBot, MAX_BOTS, newBot, readyBots } from './bots.js';
import { notifyGameStarted } from './push.js';
import { endStreaks, startStreaks } from './streaks.js';

/** Emits `action-rejected` and returns true when `error` is set. */
const rejected = (socket, error) => {
    if (!error) return false;
    socket.emit('action-rejected', error);
    return true;
};

const ROOM_VISIBILITIES = ['public', 'private'];

/**
 * Room `roomId` (a number or a numeric string from a client), or undefined. Only the list's own
 * entries: a plain `roomsList[roomId]` would also "find" built-in properties like `__proto__`.
 */
export const roomById = roomId =>
    (typeof roomId === 'number' || typeof roomId === 'string') && Object.hasOwn(roomsList, roomId) ? roomsList[roomId] : undefined;

/** Error when `roomId` doesn't exist, or (with `ownerOnly`) the socket's user doesn't own it. */
const roomError = (socket, roomId, { ownerOnly = false } = {}) => {
    const room = roomById(roomId);
    if (!room) return 'This room does not exist.';
    if (ownerOnly && room.owner !== socket.data.user.username) return 'Only the room owner can do that.';
    return null;
};

/** The id of the room `username` plays in (or owns), or undefined. */
const roomIdOf = username =>
    Object.keys(roomsList).find(id => roomsList[id].owner === username || roomsList[id].players.some(player => player.username === username));

export const ROOM_NAME_MAX = 40;

/** A table seats this many players (the owner included). */
export const MIN_SEATS = 2;
export const MAX_SEATS = 8;

/** Checks a `create-room` request (as the app's Create room form): returns the error message, or null. */
export const createRoomError = (socket, { name, owner, slots, visibility } = {}) => {
    const error = identityError(socket, owner);
    if (error) return error;
    if (socket.data.user.isGuest) return 'Guests cannot create rooms. Log in to create one.';
    if (roomIdOf(owner) !== undefined) return 'You are in a room already.';
    if (typeof name !== 'string' || !name.trim() || name.trim().length > ROOM_NAME_MAX) {
        return `Please give the room a name (at most ${ROOM_NAME_MAX} characters).`;
    }
    // Table names are seen by everyone: no links in them either.
    if (containsLink(name)) return 'A room name cannot be a web address.';
    if (!Number.isInteger(slots) || slots < MIN_SEATS || slots > MAX_SEATS) return 'A room has 2 to 8 seats.';
    if (!ROOM_VISIBILITIES.includes(visibility)) return 'A room is public or private.';
    if (Object.keys(roomsList).length >= maxRooms()) return 'The server is full right now. Please try again in a few minutes.';
    return null;
};

/**
 * At most this many rooms at once (env MAX_ROOMS, default 300). Memory is the limit: ~1.2 MB per
 * room with its 4 connections (load test, test/load). Size it to the host's RAM: 512 MB ~150,
 * 1 GB ~300, 2 GB ~800 (CPU still had room at 800).
 */
const maxRooms = () => {
    const max = Number(process.env.MAX_ROOMS);
    return Number.isInteger(max) && max > 0 ? max : 300;
};

/** Checks an `add-bot` request: the owner, before the game, a free seat, at most `MAX_BOTS`. Error or null. */
export const addBotError = (socket, roomId) => {
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return error;
    const room = roomsList[roomId];
    if (room.inGame) return 'The game has started already.';
    if (room.players.length >= room.slots) return 'This room is full.';
    if (room.players.filter(player => player.bot).length >= MAX_BOTS) return 'This room has enough bots.';
    return null;
};

/** Checks a `remove-bot` request: the owner, before the game, and `username` is a bot of the room. */
export const removeBotError = (socket, { roomId, username } = {}) => {
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return error;
    const room = roomsList[roomId];
    if (room.inGame) return 'The game has started already.';
    if (!isBot(room, username)) return 'You are not in this room.';
    return null;
};

/** Checks a `join-room` request (as the app's Join button): returns the error message, or null. */
export const joinRoomError = (socket, { username, roomId } = {}) => {
    const error = identityError(socket, username) ?? roomError(socket, roomId);
    if (error) return error;
    const room = roomsList[roomId];
    if (roomIdOf(username) !== undefined) return 'You are in a room already.';
    if (room.inGame) return 'The game in this room has started already.';
    if (room.players.length >= room.slots) return 'This room is full.';
    // A guest gets in only with an invitation link (inviteLinks.js): guests have no friends to invite them.
    if (room.visibility !== 'public' && socket.data.user.isGuest && !(room.invited ?? []).includes(username)) return 'Guests cannot join private rooms.';
    // A private room: only the players its owner invited (friends.js).
    if (room.visibility !== 'public' && !(room.invited ?? []).includes(username)) return 'This room is by invitation only.';
    return null;
};

/** Checks a `leave-room` request: returns the error message, or null. */
export const leaveRoomError = (socket, { username, roomId } = {}) => {
    const error = identityError(socket, username) ?? roomError(socket, roomId);
    if (error) return error;
    const room = roomsList[roomId];
    if (!room.players.some(player => player.username === username)) return 'You are not in this room.';
    if (room.owner === username) return 'The owner cannot leave the room; delete it instead.';
    if (room.inGame) return 'You cannot leave a running game.';
    return null;
};

/** Checks a `delete-room` request (owner only, before the game starts): returns the error message, or null. */
export const deleteRoomError = (socket, roomId) => {
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return error;
    if (roomsList[roomId].inGame) return 'The game is running; stop it instead.';
    return null;
};

/** Checks a `start-game` request (owner only, 2+ players, not started yet): returns the error message, or null. */
export const startGameError = (socket, roomId) => {
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return error;
    const room = roomsList[roomId];
    if (room.inGame) return 'The game has started already.';
    if (room.players.length < 2) return 'At least 2 players are needed to start.';
    return null;
};

/**
 * Checks an `update-room-settings` request: the socket's user must own room `roomId` and
 * the game must not have started. Returns `{ error }` or `{ settings, visibility, slots }` (the
 * room's current settings with the valid values of `settings` applied, unknown keys dropped;
 * `visibility` if it is 'public' or 'private', else the room's current one; `slots`, the number of
 * seats, when given: 2-8 and not fewer than the players seated, bots included).
 */
export const validateRoomSettingsUpdate = (socket, payload) => {
    const { roomId, settings, visibility, slots } = payload ?? {};
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return { error };
    const room = roomsList[roomId];
    if (room.inGame) return { error: 'Settings cannot be changed after the game has started.' };
    if (slots !== undefined) {
        if (!Number.isInteger(slots) || slots < MIN_SEATS || slots > MAX_SEATS) return { error: 'A room has 2 to 8 seats.' };
        if (slots < room.players.length) return { error: 'More players sit at this table already.' };
    }
    return {
        settings: normalizeRoomSettings(settings, normalizeRoomSettings(room.settings)),
        visibility: ROOM_VISIBILITIES.includes(visibility) ? visibility : room.visibility,
        slots: slots ?? room.slots,
    };
};

/**
 * Checks a `stop-game` request: the socket's user must own room `roomId` and its game must
 * be running. Returns the error message, or null.
 */
export const stopGameError = (socket, roomId) => {
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return error;
    if (!roomsList[roomId].inGame || !games[roomId]) return 'The game has not started.';
    return null;
};

/**
 * Checks a `set-bot-speed` request `{ roomId, speed }`: the socket's user must own room `roomId`,
 * a bot must sit at it and `speed` must be one of `BOT_SPEEDS`. Unlike the other settings it may
 * change during the game: the bots' pace is no rule, and a practice table starts at once (no
 * time to set it before). Returns the error message, or null.
 */
export const botSpeedError = (socket, { roomId, speed } = {}) => {
    const error = identityError(socket) ?? roomError(socket, roomId, { ownerOnly: true });
    if (error) return error;
    if (!roomById(roomId).players.some(player => player.bot)) return 'There are no bots at this table.';
    if (!BOT_SPEEDS.includes(speed)) return 'Unknown bot speed.';
    return null;
};

/**
 * Sets room `roomId`'s bot speed (checked by `botSpeedError`) and tells everyone: the room list
 * for the lobby and, during the game, the room and a `bot-speed-changed` notice to its table
 * (players of a running game get no lobby broadcasts). The bots read the setting whenever they
 * schedule a move (`bots.js`), so the next move uses it; a bot already "thinking" finishes with
 * the delay it started with. Returns false when the speed was that already (nothing sent).
 */
export const applyBotSpeed = (io, roomId, speed) => {
    const room = roomById(roomId);
    const current = normalizeRoomSettings(room.settings);
    if (current.botSpeed === speed) return false;
    const updated = { ...room, settings: { ...current, botSpeed: speed } };
    roomsList = { ...roomsList, [roomId]: updated };
    broadcastRooms(io);
    if (updated.inGame) {
        io?.to(updated.socketRoomId).emit('rooms-listed', { [roomId]: updated });
        io?.to(updated.socketRoomId).emit('bot-speed-changed', speed, updated.owner);
    }
    return true;
};

/** The players of `room` who aren't bots. */
export const humanNames = room => room.players.filter(player => !player.bot).map(player => player.username);

/**
 * Ends the game of room `roomId` without a winner (the owner stopped it): the game, the room
 * and its chat are removed, as after a win, but nothing is recorded for the leaderboard.
 * Returns the room list without the room.
 */
export const stopGame = roomId => {
    if (games[roomId]) clearTurnClock(games[roomId]);
    if (games[roomId] && roomsList[roomId]) endStreaks(humanNames(roomsList[roomId]));
    clearTimeout(ownerGoneTimers.get(String(roomId)));
    ownerGoneTimers.delete(String(roomId));
    delete games[roomId];
    const { [roomId]: _stopped, ...rest } = roomsList;
    roomsList = rest;
    const { [`game-${roomId}`]: _messages, ...restMessages } = roomMessages;
    modifyRoomMessages(restMessages);
    return roomsList;
};

export let games = {};

export let roomsList = {};
/* export let roomsList = {
    1: {
        name: 'First Room',
        owner: 'kiskutya',
        players: [
            { username: 'kiskutya', socketId: 'test1' },
            { username: 'kiscica', socketId: 'test2' },
            { username: 'hehe', socketId: 'test3' },
        ],
        slots: 4,
        visibility: 'private',
        socketRoomId: 'game-1',
    },
    2: {
        name: 'Second Room',
        owner: 'kutyi',
        players: [{ username: 'kutyi', socketId: 'test4' }],
        slots: 4,
        visibility: 'private',
        socketRoomId: 'game-2',
    },
    3: {
        name: 'Kiskutya jatszo',
        owner: 'Tamas',
        players: [
            { username: 'Tamas', socketId: 'test5' },
            { username: 'Julci', socketId: 'test6' },
        ],
        slots: 2,
        visibility: 'private',
        socketRoomId: 'game-3',
    },
}; */

export const modifyRooms = newRooms => {
    roomsList = newRooms;
};

/**
 * A room player entry for `socket`'s user, with their chosen avatar (null: generated on the clients)
 * and card back (null: the room's; looks.js). Only the first apps with looks use `cardBack` (on that
 * player's cards); newer ones draw their own choice on every card and ignore it, apps before looks too.
 */
export const roomPlayer = (socket, username) => ({
    username,
    socketId: socket?.id,
    avatar: socket?.data?.user?.avatar ?? null,
    cardBack: socket?.data?.user?.cardBack ?? null,
});

let ioServer = null;

/** The room list goes out to everyone at most this often (ms); changes in between go out together. */
const ROOMS_BROADCAST_MS = Number(process.env.ROOMS_BROADCAST_MS ?? 1000);
let lastRoomsBroadcast = 0;
let pendingRoomsBroadcast = null; // { event } while a broadcast waits for its turn

/**
 * Sends the room list as `event` (`rooms-listed`, `joined-room`, ...: the app treats them alike)
 * to everyone except the players of running games, who get their own room with every game update.
 * At most once per ROOMS_BROADCAST_MS: a change within that time is sent at its end, together
 * with any others, as the latest list under the latest event name. With many rooms the list is
 * large and changes several times a second (see test/load).
 */
export const broadcastRooms = (io, event = 'rooms-listed') => {
    if (!io) return;
    if (pendingRoomsBroadcast) {
        pendingRoomsBroadcast.event = event;
        return;
    }
    const send = name => {
        pendingRoomsBroadcast = null;
        lastRoomsBroadcast = Date.now();
        const playing = Object.values(roomsList)
            .filter(room => room.inGame)
            .map(room => room.socketRoomId);
        (playing.length ? io.except(playing) : io).emit(name, roomsList);
    };
    const wait = lastRoomsBroadcast + ROOMS_BROADCAST_MS - Date.now();
    if (wait <= 0) return send(event);
    pendingRoomsBroadcast = { event };
    setTimeout(() => send(pendingRoomsBroadcast.event), wait);
};

/**
 * After user `userId` saved a new avatar (REST): updates their entry in every room and the
 * cached identity of their sockets, then broadcasts the room list so the change shows at
 * once (also on the game screen, which takes avatars from the room). Returns whether a
 * room changed.
 */
export const applyAvatarChange = (userId, username, avatar, io = ioServer) => applyPlayerChange(userId, username, { avatar }, io);

/**
 * After user `userId` chose a new card back (REST, looks.controller.js): as `applyAvatarChange`, so
 * everyone at their table sees their cards with it at once (during a game too).
 */
export const applyLooksChange = (userId, username, cardBack, io = ioServer) => applyPlayerChange(userId, username, { cardBack }, io);

/** Sets `fields` on the user's sockets and room entries and sends the rooms that changed. */
const applyPlayerChange = (userId, username, fields, io) => {
    io?.of('/').sockets.forEach(socket => {
        const user = socket.data.user;
        if (user && !user.isGuest && user.id === userId) {
            socket.data.user = { ...user, ...fields };
        }
    });
    let changed = false;
    roomsList = Object.fromEntries(
        Object.entries(roomsList).map(([roomId, room]) => {
            if (!room.players.some(player => player.username === username)) return [roomId, room];
            changed = true;
            const players = room.players.map(player => (player.username === username ? { ...player, ...fields } : player));
            return [roomId, { ...room, players }];
        }),
    );
    if (changed) {
        broadcastRooms(io);
        // The players of a running game get no broadcasts: their own room, as with game updates.
        Object.entries(roomsList).forEach(([roomId, room]) => {
            if (room.inGame && room.players.some(player => player.username === username)) {
                io?.to(room.socketRoomId).emit('rooms-listed', { [roomId]: room });
            }
        });
    }
    return changed;
};

/**
 * Points the user's seat in their room at this socket and re-joins the room's socket.io
 * room. Runs on every connection of an identified socket (new or recovered), so a player
 * who reconnects, e.g. after the app was in the background, can keep playing and receives
 * updates again. If the same user connects twice, the latest connection wins.
 */
const rebindPlayer = socket => {
    const user = socket.data.user;
    if (!user) return;
    Object.values(roomsList).forEach(room => {
        const player = room.players.find(roomPlayer => roomPlayer.username === user.username);
        if (player) {
            player.socketId = socket.id;
            socket.join(room.socketRoomId);
            socket.data.username = user.username;
            socket.data.roomId = room.socketRoomId;
        }
    });
};

/** One deck deals 9 cards each to at most this many players (52 cards: 5 players leave 7 in the deck). */
const ONE_DECK_MAX_PLAYERS = 5;

/**
 * Decks for a game: the room's choice, or auto (2 with 4 or more players, else 1). One deck can't
 * deal to 6 or more, so they always get 2, whatever the room chose.
 */
export const deckCount = (settings, playerCount) =>
    playerCount > ONE_DECK_MAX_PLAYERS ? 2 : settings.decks || (playerCount > 3 ? 2 : 1);

/** How long a running game waits for its disconnected owner before it is stopped (env for tests). */
const OWNER_GONE_MS = Number(process.env.OWNER_GONE_MS ?? 120000);

/** Room id -> the timer that stops its game unless the owner comes back. */
const ownerGoneTimers = new Map();

/** Whether any socket of `username` is connected. */
const isConnected = (io, username) => [...io.of('/').sockets.values()].some(socket => socket.data.user?.username === username);

/**
 * Takes everyone out of socket.io room `gameId` (and forgets it on their sockets), e.g. after
 * its room was deleted or its game ended.
 */
export const emptySocketRoom = (io, gameId) => {
    io.of('/').sockets.forEach(socket => {
        if (socket.data.roomId === gameId) socket.data.roomId = '';
    });
    io.in(gameId).socketsLeave(gameId);
};

/**
 * Stops the game of room `roomId` (`stopGame`) and tells everyone: its players get
 * `game-stopped` (`reason` 'owner-left' when the owner was gone too long), everyone the room list.
 */
const broadcastStop = (io, roomId, reason) => {
    const owner = roomsList[roomId].owner;
    const gameId = `game-${roomId}`;
    const rooms = stopGame(roomId);
    io.to(gameId).emit('game-stopped', owner, rooms, reason);
    emptySocketRoom(io, gameId);
    broadcastRooms(io);
};

/**
 * A socket of `username` disconnected. If none of theirs is left and they own a running game,
 * the game is stopped for everyone unless they come back within `OWNER_GONE_MS` (`ownerBack`):
 * nobody else could stop it.
 */
const ownerGone = (io, username) => {
    if (isConnected(io, username)) return;
    Object.entries(roomsList).forEach(([roomId, room]) => {
        if (room.owner !== username || !room.inGame || !games[roomId]) return;
        clearTimeout(ownerGoneTimers.get(roomId));
        ownerGoneTimers.set(
            roomId,
            setTimeout(() => {
                ownerGoneTimers.delete(roomId);
                if (roomsList[roomId]?.inGame && games[roomId] && !isConnected(io, username)) broadcastStop(io, roomId, 'owner-left');
            }, OWNER_GONE_MS),
        );
    });
};

/**
 * After a restart (games restored from the database) nobody is connected yet: every running
 * game waits for its owner, as after a disconnect.
 */
export const watchOwnersAfterRestart = io => {
    new Set(Object.values(roomsList).filter(room => room.inGame).map(room => room.owner)).forEach(owner => ownerGone(io, owner));
};

/** The owner is connected again: their games keep running. */
const ownerBack = username => {
    Object.entries(roomsList).forEach(([roomId, room]) => {
        if (room.owner !== username || !ownerGoneTimers.has(roomId)) return;
        clearTimeout(ownerGoneTimers.get(roomId));
        ownerGoneTimers.delete(roomId);
    });
};

export const rooms = io => {
    ioServer = io;
    io.on('connection', socket => {
        rebindPlayer(socket);
        if (socket.data.user) ownerBack(socket.data.user.username);
        socket.on('disconnect', () => {
            if (socket.data.user) ownerGone(io, socket.data.user.username);
        });

        socket.on('list-rooms', () => {
            socket.emit('rooms-listed', roomsList);
        });

        socket.on('create-room', payload => {
            const { name, owner, slots, visibility, settings } = payload ?? {};
            if (rejected(socket, createRoomError(socket, { name, owner, slots, visibility }))) return;
            createRoom(socket, { name, owner, slots, visibility, settings });
            broadcastRooms(io);
        });

        socket.on('update-room-settings', payload => {
            const { error, settings, visibility, slots } = validateRoomSettingsUpdate(socket, payload);
            if (rejected(socket, error)) return;
            const { roomId } = payload;
            roomsList = { ...roomsList, [roomId]: { ...roomsList[roomId], settings, visibility, slots } };
            broadcastRooms(io);
        });

        socket.on('delete-room', roomId => {
            if (rejected(socket, deleteRoomError(socket, roomId))) return;
            const { [roomId]: _deleted, ...rest } = roomsList;
            roomsList = rest;
            // Nobody is in it any more: its socket.io room and its chat go too.
            emptySocketRoom(io, `game-${roomId}`);
            const { [`game-${roomId}`]: _messages, ...restMessages } = roomMessages;
            modifyRoomMessages(restMessages);
            broadcastRooms(io, 'room-deleted');
        });

        socket.on('join-room', payload => {
            const { username, roomId } = payload ?? {};
            if (rejected(socket, joinRoomError(socket, { username, roomId }))) return;
            roomsList = {
                ...roomsList,
                [roomId]: { ...roomsList[roomId], players: [...roomsList[roomId].players, roomPlayer(socket, username)] },
            };

            socket.data.username = username;
            socket.data.roomId = `game-${roomId}`;
            socket.join(`game-${roomId}`);
            broadcastRooms(io, 'joined-room');
        });

        // The owner fills a free seat with a bot (practice: such games are not recorded), or removes one.
        socket.on('add-bot', roomId => {
            if (rejected(socket, addBotError(socket, roomId))) return;
            const room = roomsList[roomId];
            roomsList = { ...roomsList, [roomId]: { ...room, players: [...room.players, newBot(room)] } };
            broadcastRooms(io, 'joined-room');
        });

        socket.on('remove-bot', payload => {
            if (rejected(socket, removeBotError(socket, payload ?? {}))) return;
            const { roomId, username } = payload;
            const room = roomsList[roomId];
            roomsList = { ...roomsList, [roomId]: { ...room, players: room.players.filter(player => player.username !== username) } };
            broadcastRooms(io, 'left-room');
        });

        socket.on('leave-room', payload => {
            const { username, roomId } = payload ?? {};
            if (rejected(socket, leaveRoomError(socket, { username, roomId }))) return;
            roomsList = {
                ...roomsList,
                [roomId]: {
                    ...roomsList[roomId],
                    players: roomsList[roomId].players.filter(player => player.username !== username),
                },
            };

            socket.data.roomId = '';
            socket.leave(`game-${roomId}`);
            broadcastRooms(io, 'left-room');
        });

        // The owner ends the running game for everyone (nobody wins); the players go back to the lobby.
        socket.on('stop-game', roomId => {
            if (rejected(socket, stopGameError(socket, roomId))) return;
            broadcastStop(io, roomId);
        });

        // The owner changes how fast the bots move, also during the game (practice tables start at once).
        socket.on('set-bot-speed', payload => {
            if (rejected(socket, botSpeedError(socket, payload ?? {}))) return;
            applyBotSpeed(io, payload.roomId, payload.speed);
        });

        socket.on('start-game', roomId => {
            if (rejected(socket, startGameError(socket, roomId))) return;
            startGame(io, roomId, socket.data.user?.username);
        });

        // One tap: a private practice table with bots, started at once (guests too: bot games are
        // never recorded). `{ name, bots }`: the table's name (the app's, in its language), 1-3 bots.
        socket.on('start-practice', payload => {
            const { name, bots } = payload ?? {};
            if (rejected(socket, practiceError(socket, { name, bots }))) return;
            const owner = socket.data.user.username;
            const roomId = createRoom(socket, { name, owner, slots: bots + 1, visibility: 'private', settings: {} });
            for (let i = 0; i < bots; i++) {
                const room = roomsList[roomId];
                roomsList = { ...roomsList, [roomId]: { ...room, players: [...room.players, newBot(room)] } };
            }
            broadcastRooms(io);
            startGame(io, roomId, owner);
        });
    });
};

/** Puts a new room into the list, with `socket`'s user seated as its owner; returns its id. */
const createRoom = (socket, { name, owner, slots, visibility, settings }) => {
    const newKey = Object.keys(roomsList).length === 0 ? 1 : +Object.keys(roomsList)[Object.keys(roomsList).length - 1] + 1;
    const socketRoomId = `game-${newKey}`;
    roomsList = {
        ...roomsList,
        [newKey]: {
            name: name.trim(),
            owner,
            players: [roomPlayer(socket, owner)],
            slots,
            socketRoomId,
            visibility,
            settings: normalizeRoomSettings(settings),
            // Who the owner invited (friends.js): only they can join while the room is private.
            invited: [],
            // Signs its invitation links (inviteLinks.js): an old link never opens a later room with this id.
            created: Date.now(),
        },
    };
    // The room's players share a socket.io room (chat, game updates).
    socket.data.username = owner;
    socket.data.roomId = socketRoomId;
    socket.join(socketRoomId);
    return newKey;
};

/** Bots at a practice table (the player plays against 1 to 3). */
export const MAX_PRACTICE_BOTS = 3;

/** Checks a `start-practice` request: returns the error message, or null. Guests may practise. */
export const practiceError = (socket, { name, bots } = {}) => {
    const error = identityError(socket);
    if (error) return error;
    if (roomIdOf(socket.data.user.username) !== undefined) return 'You are in a room already.';
    if (typeof name !== 'string' || !name.trim() || name.trim().length > ROOM_NAME_MAX) {
        return `Please give the room a name (at most ${ROOM_NAME_MAX} characters).`;
    }
    if (containsLink(name)) return 'A room name cannot be a web address.';
    if (!Number.isInteger(bots) || bots < 1 || bots > MAX_PRACTICE_BOTS) return 'A practice table has 1 to 3 bots.';
    if (Object.keys(roomsList).length >= maxRooms()) return 'The server is full right now. Please try again in a few minutes.';
    return null;
};

/** Deals a new game at room `roomId` and tells its players (`startedBy`: who started it, no notification for them). */
const startGame = (io, roomId, startedBy) => {
    // Set room's inGame to true
    const newRoom = { ...roomsList[roomId], inGame: true };
    roomsList = {
        ...roomsList,
        [roomId]: newRoom,
    };

    // Create new deck and shuffle it, init new game
    // The room's rules are fixed once the game starts (settings can't change after the start).
    const settings = normalizeRoomSettings(newRoom.settings);
    let deck = shuffleDeck(initialDeck);
    if (deckCount(settings, newRoom.players.length) === 2) {
        deck = [...deck, ...shuffleDeck(initialDeck)];
    }
    const newGame = {
        players: {},
        rules: { nineOnMagic: settings.nineOnMagic, sixReverses: settings.sixReverses },
        direction: 1,
        call: null,
    };
    // Populate Backend-side data of a game
    const rand = newRoom.players[Math.floor(Math.random() * newRoom.players.length)];
    newRoom.players.forEach(player => {
        newGame.players[player.username] = {};
        newGame.players[player.username].userCards = {
            table: [deck.shift(), deck.shift(), deck.shift()],
            tableFlipped: [deck.shift(), deck.shift(), deck.shift()],
            hand: [deck.shift(), deck.shift(), deck.shift()],
        };
        // Random user to start
        newGame.players[player.username].active = rand.username === player.username;
    });
    newGame.deck = deck;
    // Games in a row at this table (the most of any player here): empty cans on the table.
    newGame.streak = startStreaks(humanNames(newRoom));
    // First everyone may swap hand cards with their face-up cards, until all are ready.
    newGame.phase = 'swap';
    games[roomId] = newGame;

    // Send new game data to sockets
    sendUiDataToSocket(io, newRoom, newGame, 'game-started', roomId);
    // Players whose app is away: a notification, as the swap phase waits for them.
    notifyGameStarted(io, roomId, newRoom, startedBy);
    // Bots swap their cards and get ready by themselves.
    readyBots(io, roomId, newGame);
    // A player whose app is away already: ready in a moment, if the table skips absent players.
    watchAwayPlayers(io, roomId, newGame);
    // With a turn timer, the swap phase is timed too: then whoever isn't ready is, and play starts.
    startSwapClock(io, roomId, newGame);
};

// const currentRoomSockets = io.of('/').adapter.rooms[roomId];
// console.log(newRoom, newRoom.players, newGame);
