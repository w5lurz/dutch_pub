import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_ROOM_SETTINGS } from '@dutch-pub/shared';

import { modifyRooms, roomsList, validateRoomSettingsUpdate } from '../../src/rooms.js';

/** The default settings with `changes` (so a new setting doesn't break these tests). */
const settings = changes => ({ ...DEFAULT_ROOM_SETTINGS, ...changes });

const ROOM_ID = 1;
// Sockets as set up by socketAuth.js: `data.user` is the authenticated identity.
const ownerSocket = { id: 'socket-a', data: { user: { id: 1, username: 'a', isGuest: false } } };
const otherSocket = { id: 'socket-b', data: { user: { id: 2, username: 'b', isGuest: true } } };
const anonymousSocket = { id: 'socket-anon', data: {} };

const setUpRoom = (extra = {}) =>
    modifyRooms({
        [ROOM_ID]: {
            name: 'test room',
            owner: 'a',
            players: [
                { username: 'a', socketId: ownerSocket.id },
                { username: 'b', socketId: otherSocket.id },
            ],
            slots: 2,
            visibility: 'public',
            settings: settings({ showCardPowers: true, cardBack: 'red', turnTimer: 30 }),
            ...extra,
        },
    });

describe('validateRoomSettingsUpdate', () => {
    beforeEach(() => setUpRoom());

    test('lets the owner change a setting', () => {
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { showCardPowers: false } }), {
            settings: settings({ showCardPowers: false, cardBack: 'red', turnTimer: 30 }),
            visibility: 'public',
            slots: 2,
        });
    });

    test('drops unknown keys and keeps current values for invalid ones', () => {
        setUpRoom({ settings: settings({ showCardPowers: false, cardBack: 'blue', turnTimer: 60 }) });
        assert.deepEqual(
            validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { showCardPowers: 'yes', cardBack: 'green', turnTimer: 45, mirror: true } }),
            { settings: settings({ showCardPowers: false, cardBack: 'blue', turnTimer: 60 }), visibility: 'public', slots: 2 },
        );
    });

    test('lets the owner change the card back colour', () => {
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { cardBack: 'blue' } }), {
            settings: settings({ showCardPowers: true, cardBack: 'blue', turnTimer: 30 }),
            visibility: 'public',
            slots: 2,
        });
    });

    test('rejects an unknown card back colour', () => {
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { cardBack: 'green' } }), {
            settings: settings({ showCardPowers: true, cardBack: 'red', turnTimer: 30 }),
            visibility: 'public',
            slots: 2,
        });
    });

    test('fills defaults for a room without settings', () => {
        setUpRoom({ settings: undefined });
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: {} }), {
            settings: settings({ showCardPowers: true, cardBack: 'red', turnTimer: 30 }),
            visibility: 'public',
            slots: 2,
        });
    });

    test('does not change the room itself', () => {
        validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { showCardPowers: false } });
        assert.deepEqual(roomsList[ROOM_ID].settings, settings({ showCardPowers: true, cardBack: 'red', turnTimer: 30 }));
    });

    test('lets the owner change the turn timer (off, 15, 30, 60 s)', () => {
        for (const turnTimer of [0, 15, 60]) {
            assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { turnTimer } }), {
                settings: settings({ showCardPowers: true, cardBack: 'red', turnTimer }),
                visibility: 'public',
                slots: 2,
            });
        }
    });

    test('lets the owner set the bot speed; an invalid one keeps the current, an older room gets normal', () => {
        for (const botSpeed of ['slow', 'normal', 'fast']) {
            assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { botSpeed } }).settings.botSpeed, botSpeed);
        }
        setUpRoom({ settings: settings({ botSpeed: 'fast' }) });
        for (const botSpeed of ['turbo', 0.6, null]) {
            assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { botSpeed } }).settings.botSpeed, 'fast');
        }
        // Saved before the setting existed (restored from a snapshot).
        setUpRoom({ settings: { showCardPowers: true, cardBack: 'red', turnTimer: 30 } });
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { turnTimer: 15 } }).settings.botSpeed, 'normal');
    });

    test('lets the owner switch the room between public and private', () => {
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, visibility: 'private' }), {
            settings: settings({ showCardPowers: true, cardBack: 'red', turnTimer: 30 }),
            visibility: 'private',
            slots: 2,
        });
        setUpRoom({ visibility: 'private' });
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, visibility: 'public' }).visibility, 'public');
    });

    test('keeps the visibility when it is missing or invalid', () => {
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { turnTimer: 15 } }).visibility, 'public');
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, visibility: 'secret' }).visibility, 'public');
    });

    test('rejects a visibility change by anyone but the owner', () => {
        assert.deepEqual(validateRoomSettingsUpdate(otherSocket, { roomId: ROOM_ID, visibility: 'private' }), {
            error: 'Only the room owner can do that.',
        });
    });

    test('lets the owner change the number of seats before the game: 2-8, not below the players seated', () => {
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, slots: 8 }).slots, 8);
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, slots: 2 }).slots, 2);
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { turnTimer: 15 } }).slots, 2, 'kept when missing');
        for (const slots of [1, 9, 4.5, '5', null]) {
            assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, slots }), { error: 'A room has 2 to 8 seats.' });
        }
        setUpRoom({ slots: 4, players: [{ username: 'a', socketId: ownerSocket.id }, { username: 'b', socketId: otherSocket.id }, { username: '🤖 Lady Luck', socketId: null, bot: true }] });
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, slots: 2 }), { error: 'More players sit at this table already.' });
        assert.equal(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, slots: 3 }).slots, 3);
        assert.deepEqual(validateRoomSettingsUpdate(otherSocket, { roomId: ROOM_ID, slots: 5 }), { error: 'Only the room owner can do that.' });
        setUpRoom({ inGame: true });
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, slots: 5 }), { error: 'Settings cannot be changed after the game has started.' });
    });

    test('rejects anyone but the owner', () => {
        assert.deepEqual(validateRoomSettingsUpdate(otherSocket, { roomId: ROOM_ID, settings: { showCardPowers: false } }), {
            error: 'Only the room owner can do that.',
        });
    });

    test('rejects anonymous sockets', () => {
        assert.deepEqual(validateRoomSettingsUpdate(anonymousSocket, { roomId: ROOM_ID, settings: {} }), {
            error: 'You need to log in or join as a guest first.',
        });
    });

    test('rejects an unknown room or a missing payload', () => {
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: 99, settings: {} }), { error: 'This room does not exist.' });
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, null), { error: 'This room does not exist.' });
    });

    test('rejects changes after the game has started', () => {
        setUpRoom({ inGame: true });
        assert.deepEqual(validateRoomSettingsUpdate(ownerSocket, { roomId: ROOM_ID, settings: { showCardPowers: false } }), {
            error: 'Settings cannot be changed after the game has started.',
        });
    });
});
