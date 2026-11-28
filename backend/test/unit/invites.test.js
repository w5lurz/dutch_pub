import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { inviteError, MAX_INVITED, registeredError } from '../../src/friends.js';
import { modifyRooms } from '../../src/rooms.js';

// Sockets as set up by socketAuth.js: `data.user` is the authenticated identity.
const socketOf = (username, isGuest = false) => ({ id: `socket-${username}`, data: { user: { id: 1, username, isGuest } } });
const owner = socketOf('owner');
const player = socketOf('player');
const guest = socketOf('guest', true);

const room = (extra = {}) => ({
    name: 'room',
    owner: 'owner',
    players: [{ username: 'owner' }, { username: 'player' }],
    slots: 3,
    visibility: 'private',
    invited: [],
    ...extra,
});

describe('friends and invitations (what the server checks before the database)', () => {
    beforeEach(() => modifyRooms({ 1: room() }));

    test('guests have no friends', () => {
        assert.equal(registeredError(guest), 'Guests cannot have friends. Log in to add some.');
        assert.equal(registeredError({ data: {} }), 'You need to log in or join as a guest first.');
        assert.equal(registeredError(owner), null);
    });

    test('the owner invites someone who is not in the room yet', () => {
        assert.equal(inviteError(owner, { roomId: 1, username: 'friend' }), null);
        // Public rooms too: the invitation is a notification there.
        modifyRooms({ 1: room({ visibility: 'public' }) });
        assert.equal(inviteError(owner, { roomId: 1, username: 'friend' }), null);
    });

    test('only the owner, a registered user', () => {
        assert.equal(inviteError(player, { roomId: 1, username: 'friend' }), 'Only the room owner can do that.');
        assert.equal(inviteError(guest, { roomId: 1, username: 'friend' }), 'Guests cannot have friends. Log in to add some.');
    });

    test('not into a running game, a full room, or someone already in it', () => {
        assert.equal(inviteError(owner, { roomId: 1, username: 'player' }), 'They are in this room already.');
        modifyRooms({ 1: room({ slots: 2 }) });
        assert.equal(inviteError(owner, { roomId: 1, username: 'friend' }), 'This room is full.');
        modifyRooms({ 1: room({ inGame: true }) });
        assert.equal(inviteError(owner, { roomId: 1, username: 'friend' }), 'The game has started already.');
    });

    test('an unknown room or no name', () => {
        assert.equal(inviteError(owner, { roomId: 9, username: 'friend' }), 'This room does not exist.');
        assert.equal(inviteError(owner, { roomId: 1 }), 'Invalid request.');
        assert.equal(inviteError(owner, { roomId: 1, username: 7 }), 'Invalid request.');
    });

    test(`at most ${MAX_INVITED} names on the list (one already on it can be invited again)`, () => {
        const invited = Array.from({ length: MAX_INVITED }, (_, i) => `friend${i}`);
        modifyRooms({ 1: room({ invited }) });
        assert.equal(inviteError(owner, { roomId: 1, username: 'another' }), 'You have invited enough players.');
        assert.equal(inviteError(owner, { roomId: 1, username: 'friend0' }), null);
    });
});
