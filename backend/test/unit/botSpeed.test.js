import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_ROOM_SETTINGS } from '@dutch-pub/shared';

import { clearTurnClock, startTurnClock } from '../../src/game.js';
import { applyBotSpeed, botSpeedError, games, modifyRooms, roomsList } from '../../src/rooms.js';

// `set-bot-speed`: the owner changes the bots' pace, also during the game.
const ROOM_ID = 21;
const BOT = '🤖 Count Cardula';
const card = (value, color = 'hearts') => ({ name: String(value), value, color });
// Sockets as set up by socketAuth.js: `data.user` is the authenticated identity.
const ownerSocket = { id: 'socket-anna', data: { user: { id: 1, username: 'anna', isGuest: true } } };
const otherSocket = { id: 'socket-ben', data: { user: { id: 2, username: 'ben', isGuest: false } } };
const anonymousSocket = { id: 'socket-anon', data: {} };

/** A fake socket.io server that records what is emitted, and to whom ('all': the lobby broadcast). */
const fakeIo = () => {
    const sent = [];
    const target = to => ({ emit: (event, ...args) => sent.push({ to, event, args }) });
    return { sent, emit: (event, ...args) => sent.push({ to: 'all', event, args }), except: () => target('all'), to: target };
};

const room = ({ bots = 1, inGame = true, botSpeed = 'normal' } = {}) => ({
    name: 'practice',
    owner: 'anna',
    players: [
        { username: 'anna', socketId: ownerSocket.id },
        { username: 'ben', socketId: otherSocket.id },
        ...Array.from({ length: bots }, (_, i) => ({ username: i === 0 ? BOT : `🤖 Bot ${i}`, socketId: null, bot: true })),
    ],
    slots: 2 + bots,
    visibility: 'private',
    socketRoomId: `game-${ROOM_ID}`,
    inGame,
    settings: { ...DEFAULT_ROOM_SETTINGS, turnTimer: 0, botSpeed },
});

describe('botSpeedError', () => {
    beforeEach(() => modifyRooms({ [ROOM_ID]: room() }));

    test('lets the owner change it during the game, and before it', () => {
        assert.equal(botSpeedError(ownerSocket, { roomId: ROOM_ID, speed: 'fast' }), null);
        modifyRooms({ [ROOM_ID]: room({ inGame: false }) });
        assert.equal(botSpeedError(ownerSocket, { roomId: ROOM_ID, speed: 'slow' }), null);
    });

    test('rejects the other players and anonymous sockets', () => {
        assert.equal(botSpeedError(otherSocket, { roomId: ROOM_ID, speed: 'fast' }), 'Only the room owner can do that.');
        assert.match(botSpeedError(anonymousSocket, { roomId: ROOM_ID, speed: 'fast' }), /log in/i);
    });

    test('rejects unknown rooms and tables without bots', () => {
        assert.equal(botSpeedError(ownerSocket, { roomId: 99, speed: 'fast' }), 'This room does not exist.');
        assert.equal(botSpeedError(ownerSocket, { roomId: '__proto__', speed: 'fast' }), 'This room does not exist.');
        modifyRooms({ [ROOM_ID]: room({ bots: 0 }) });
        assert.equal(botSpeedError(ownerSocket, { roomId: ROOM_ID, speed: 'fast' }), 'There are no bots at this table.');
    });

    test('rejects anything but slow, normal or fast', () => {
        for (const speed of ['turbo', 1.6, null, undefined, 'FAST', ['fast']]) {
            assert.equal(botSpeedError(ownerSocket, { roomId: ROOM_ID, speed }), 'Unknown bot speed.', String(speed));
        }
        assert.equal(botSpeedError(ownerSocket, {}), 'This room does not exist.');
    });
});

describe('applyBotSpeed', () => {
    let run = 0;
    beforeEach(() => {
        // Each test further in the future, so the lobby broadcast's throttle (1 s) is long past.
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 10 ** 9 * ++run });
        modifyRooms({ [ROOM_ID]: room() });
    });
    afterEach(() => mock.timers.reset());

    test('during the game: saved, the table gets its room and a notice, the lobby the list', () => {
        const io = fakeIo();
        assert.equal(applyBotSpeed(io, ROOM_ID, 'fast'), true);
        assert.equal(roomsList[ROOM_ID].settings.botSpeed, 'fast');
        assert.equal(roomsList[ROOM_ID].settings.turnTimer, 0, 'the other settings stay');
        const table = io.sent.filter(sent => sent.to === `game-${ROOM_ID}`);
        assert.deepEqual(table.map(sent => sent.event), ['rooms-listed', 'bot-speed-changed']);
        assert.equal(table[0].args[0][ROOM_ID].settings.botSpeed, 'fast');
        assert.deepEqual(table[1].args, ['fast', roomsList[ROOM_ID].owner]);
        assert.ok(io.sent.some(sent => sent.to === 'all' && sent.event === 'rooms-listed'));
    });

    test('before the game: only the lobby list (no table notice)', () => {
        modifyRooms({ [ROOM_ID]: room({ inGame: false }) });
        const io = fakeIo();
        assert.equal(applyBotSpeed(io, ROOM_ID, 'slow'), true);
        assert.equal(roomsList[ROOM_ID].settings.botSpeed, 'slow');
        assert.deepEqual(io.sent.map(sent => [sent.to, sent.event]), [['all', 'rooms-listed']]);
    });

    test('the same speed again changes and sends nothing', () => {
        const io = fakeIo();
        assert.equal(applyBotSpeed(io, ROOM_ID, 'normal'), false);
        assert.equal(io.sent.length, 0);
    });

    test('a room from before the setting existed gets it', () => {
        const { settings: _settings, ...old } = room();
        modifyRooms({ [ROOM_ID]: old });
        assert.equal(applyBotSpeed(fakeIo(), ROOM_ID, 'fast'), true);
        assert.deepEqual(roomsList[ROOM_ID].settings, { ...DEFAULT_ROOM_SETTINGS, botSpeed: 'fast' });
    });
});

describe('a bot at a table whose speed changes', () => {
    // The default think times (1.3-2.3 s) with Math.random() pinned to 0: 1.3 s a move at normal speed.
    beforeEach(() => {
        mock.method(Math, 'random', () => 0);
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 10 ** 12 });
        // Only anna and the bot at this table.
        const table = room();
        modifyRooms({ [ROOM_ID]: { ...table, players: table.players.filter(player => player.username !== 'ben') } });
        games[ROOM_ID] = {
            laidCards: [card(5)],
            burntCards: null,
            deck: [],
            phase: 'play',
            rules: { nineOnMagic: true, sixReverses: false },
            direction: 1,
            call: null,
            players: {
                anna: { active: false, userCards: { hand: [card(4)], tableFlipped: [card(5)], table: [card(6)] } },
                [BOT]: { active: true, userCards: { hand: [card(8), card(9)], tableFlipped: [card(11)], table: [card(3)] } },
            },
        };
    });
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
        mock.restoreAll();
    });

    test('a bot already thinking keeps its delay; its next move uses the new speed', () => {
        const io = fakeIo();
        const game = games[ROOM_ID];
        startTurnClock(io, ROOM_ID, game);
        applyBotSpeed(io, ROOM_ID, 'fast');
        mock.timers.tick(1290);
        assert.deepEqual(game.laidCards, [card(5)], 'still thinking: it started at normal speed (1.3 s)');
        mock.timers.tick(10);
        assert.deepEqual(game.laidCards, [card(8), card(5)], 'moved at 1.3 s');

        // The bot's next turn (as after anna's move): fast now, 0.78 s.
        game.players.anna.active = false;
        game.players[BOT].active = true;
        startTurnClock(io, ROOM_ID, game);
        mock.timers.tick(770);
        assert.deepEqual(game.laidCards, [card(8), card(5)]);
        mock.timers.tick(10);
        assert.deepEqual(game.laidCards, [card(9), card(8), card(5)], 'moved at 0.78 s');
    });
});
