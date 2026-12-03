// Invitation links: a table's owner shares "Join my table" (Messenger, WhatsApp...) as
// `<PUBLIC_URL>/join/<roomId>?c=<code>`. That page (pages.js) opens the app (dutchpub://join/...),
// the store, or the web version; the app then sends `open-invite-link` { roomId, code }: the code
// is checked and the player goes on the table's `invited` list, as if the owner had invited them
// (so a private table lets them in), and the app shows its invitation sheet.
//
// The code is an HMAC of the room (its id, owner and creation time) with the server's secret: it
// can't be guessed, needs no storage, survives a restart (rooms are restored with those fields),
// and an old link never opens a later table that got the same id.
//
// Events: `get-invite-link` roomId (owner) -> `invite-link` { roomId, url };
//         `open-invite-link` { roomId, code } -> `invite-link-opened` { roomId }.

import { createHmac, timingSafeEqual } from 'node:crypto';

import { secret } from './config/auth.config.js';
import { MAX_INVITED } from './friends.js';
import { broadcastRooms, modifyRooms, roomById, roomsList } from './rooms.js';
import { identityError } from './socketAuth.js';

const rejected = (socket, error) => {
    if (!error) return false;
    socket.emit('action-rejected', error);
    return true;
};

const NO_LONGER_VALID = 'This invitation link is no longer valid.';

/** Room `roomId`'s link code (10 URL-safe characters). */
export const inviteCode = (roomId, room) =>
    createHmac('sha256', secret)
        .update(`invite:${roomId}:${room.owner}:${room.created ?? ''}`)
        .digest('base64url')
        .slice(0, 10);

/** Whether `code` is room `roomId`'s link code (compared in constant time). */
export const isInviteCode = (roomId, room, code) => {
    if (typeof code !== 'string') return false;
    const expected = Buffer.from(inviteCode(roomId, room));
    const given = Buffer.from(code);
    return given.length === expected.length && timingSafeEqual(given, expected);
};

/** The link for room `roomId`, or null without PUBLIC_URL (the address phones reach the server at). */
export const inviteUrl = (roomId, room) => {
    const base = process.env.PUBLIC_URL?.replace(/\/+$/, '');
    return base ? `${base}/join/${encodeURIComponent(roomId)}?c=${inviteCode(roomId, room)}` : null;
};

/** Checks a `get-invite-link` request: the owner, before the game. Error or null. */
export const inviteLinkError = (socket, roomId) => {
    const error = identityError(socket);
    if (error) return error;
    const room = roomById(roomId);
    if (!room) return 'This room does not exist.';
    if (room.owner !== socket.data.user.username) return 'Only the room owner can do that.';
    if (room.inGame) return 'The game has started already.';
    if (!process.env.PUBLIC_URL) return 'Invitation links are not available on this server.';
    return null;
};

/** Checks an `open-invite-link` request (anyone with the link, guests too). Error or null. */
export const openInviteLinkError = (socket, { roomId, code } = {}) => {
    const error = identityError(socket);
    if (error) return error;
    const room = roomById(roomId);
    if (!room || !isInviteCode(roomId, room, code)) return NO_LONGER_VALID;
    if (room.inGame) return 'The game in this room has started already.';
    const username = socket.data.user.username;
    if (room.players.some(player => player.username === username)) return null;
    if (room.players.length >= room.slots) return 'This room is full.';
    const invited = room.invited ?? [];
    if (!invited.includes(username) && invited.length >= MAX_INVITED) return 'This table has invited enough players.';
    return null;
};

export const inviteLinks = io => {
    io.on('connection', socket => {
        socket.on('get-invite-link', roomId => {
            if (rejected(socket, inviteLinkError(socket, roomId))) return;
            socket.emit('invite-link', { roomId: Number(roomId), url: inviteUrl(roomId, roomById(roomId)) });
        });

        socket.on('open-invite-link', payload => {
            const { roomId, code } = payload ?? {};
            if (rejected(socket, openInviteLinkError(socket, { roomId, code }))) return;
            const room = roomById(roomId);
            const username = socket.data.user.username;
            const invited = room.invited ?? [];
            if (!invited.includes(username) && !room.players.some(player => player.username === username)) {
                modifyRooms({ ...roomsList, [roomId]: { ...room, invited: [...invited, username] } });
                broadcastRooms(io);
            }
            socket.emit('invite-link-opened', { roomId: Number(roomId) });
        });
    });
};
