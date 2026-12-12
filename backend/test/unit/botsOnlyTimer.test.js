import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { buildPlayerView, clearTurnClock, startSwapClock, startTurnClock, timerAppliesTo, watchAwayPlayers } from '../../src/game.js';
import { games, modifyRooms } from '../../src/rooms.js';

// Someone alone with bots (a practice table) has no time limit: only the bots are timed.
const ROOM_ID = 23;
const BOT_1 = '🤖 Lady Luck';
const BOT_2 = '🤖 Queen Bee';

/** A fake socket.io server that records what is emitted, as [target, event, ...args]. */
const fakeIo = () => {
    const sent = [];
    return { sent, to: target => ({ emit: (...args) => sent.push([target, ...args]) }) };
};

/**
 * A running game of `players` (names; a 🤖 name is a bot), `onTurn` on turn. The bots think for
 * a long while here, so no bot moves during a test.
 */
const setUp = ({ players = ['anna', BOT_1, BOT_2], onTurn = 'anna', turnTimer = 15, phase = 'play', settings = {} } = {}) => {
    const room = {
        name: 'practice',
        owner: 'anna',
        players: players.map(username => ({ username, socketId: username.startsWith('🤖') ? null : `socket-${username}`, bot: username.startsWith('🤖') || undefined })),
        slots: players.length,
        visibility: 'private',
        inGame: true,
        settings: { showCardPowers: true, cardBack: 'red', turnTimer, botSpeed: 'slow', ...settings },
    };
    modifyRooms({ [ROOM_ID]: room });
    const game = {
        laidCards: null,
        burntCards: null,
        deck: [],
        phase,
        players: Object.fromEntries(players.map(username => [username, { active: username === onTurn, userCards: { hand: [], tableFlipped: [], table: [] } }])),
    };
    games[ROOM_ID] = game;
    return { room, game };
};

const activeName = game => Object.entries(game.players).find(([, player]) => player.active)?.[0];

describe('time limits with only bots at the table', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
    });

    test('timerAppliesTo: never for someone alone with bots, always for a bot, for everyone when two people play', () => {
        const alone = setUp();
        assert.equal(timerAppliesTo(alone.room, alone.game, 'anna'), false);
        assert.equal(timerAppliesTo(alone.room, alone.game, BOT_1), true);
        const two = setUp({ players: ['anna', 'bob', BOT_1] });
        assert.equal(timerAppliesTo(two.room, two.game, 'anna'), true);
        assert.equal(timerAppliesTo(two.room, two.game, 'bob'), true);
        assert.equal(timerAppliesTo(two.room, two.game, BOT_1), true);
        const noBots = setUp({ players: ['anna', 'bob'] });
        assert.equal(timerAppliesTo(noBots.room, noBots.game, 'anna'), true);
    });

    test('the person’s turn has no clock: no countdown, never skipped', () => {
        const { room, game } = setUp({ turnTimer: 15 });
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, null);
        assert.equal(buildPlayerView(room, game, 'anna').turnTime, null);
        mock.timers.tick(10 * 60 * 1000);
        assert.equal(activeName(game), 'anna');
        assert.ok(!io.sent.some(([, event]) => event === 'turn-timed-out'));
    });

    test('a bot’s turn is still timed', () => {
        const { room, game } = setUp({ turnTimer: 15, onTurn: BOT_1 });
        startTurnClock(fakeIo(), ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, 15000);
        assert.equal(buildPlayerView(room, game, 'anna').turnTime, 15000);
    });

    test('a face-down Ace’s choice has no clock either (also with the timer off)', () => {
        for (const turnTimer of [0, 15]) {
            const { room, game } = setUp({ turnTimer });
            game.callPick = 'anna';
            const io = fakeIo();
            startTurnClock(io, ROOM_ID, game);
            assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, null);
            mock.timers.tick(10 * 60 * 1000);
            assert.equal(game.callPick, 'anna', 'still theirs to choose');
            assert.equal(activeName(game), 'anna');
        }
    });

    test('the swap phase has no clock: it waits for the person (the bots get ready by themselves)', () => {
        const { room, game } = setUp({ turnTimer: 15, phase: 'swap' });
        game.players[BOT_1].ready = true;
        game.players[BOT_2].ready = true;
        const io = fakeIo();
        startSwapClock(io, ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, null);
        mock.timers.tick(10 * 60 * 1000);
        assert.equal(game.phase, 'swap');
        assert.ok(!game.players.anna.ready);
    });

    test('with two people (and bots) everything is timed as before', () => {
        const { room, game } = setUp({ players: ['anna', 'bob', BOT_1], turnTimer: 15 });
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, 15000);
        mock.timers.tick(15000);
        assert.deepEqual(io.sent[0], [`game-${ROOM_ID}`, 'turn-timed-out', 'anna']);
        assert.equal(activeName(game), 'bob');

        const swap = setUp({ players: ['anna', 'bob', BOT_1], turnTimer: 15, phase: 'swap' });
        startSwapClock(fakeIo(), ROOM_ID, swap.game);
        assert.equal(buildPlayerView(swap.room, swap.game, 'anna').turnTimeLeft, 15000);

        const ace = setUp({ players: ['anna', 'bob', BOT_1], turnTimer: 0 });
        ace.game.callPick = 'anna';
        startTurnClock(fakeIo(), ROOM_ID, ace.game);
        assert.equal(buildPlayerView(ace.room, ace.game, 'anna').turnTimeLeft, 30000, 'the Ace’s choice keeps its own clock');
    });

    test('asked each time a clock starts: with a second person seated, the timer is back', () => {
        const { room, game } = setUp({ turnTimer: 15 });
        startTurnClock(fakeIo(), ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, null);
        // (A running game's players are fixed; this stands for a room where a second person sat down.)
        room.players[2] = { username: BOT_2, socketId: 'socket-x' };
        startTurnClock(fakeIo(), ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'anna').turnTimeLeft, 15000);
    });

    test('a table skipping absent players does not skip someone alone with bots, but still does with two people', () => {
        // Only bob's app is connected (so the skip stops at him).
        const bob = { connected: true, data: { user: { username: 'bob' } } };
        const io = { ...fakeIo(), of: () => ({ sockets: new Map([['socket-bob', bob]]) }) };
        const alone = setUp({ turnTimer: 0, settings: { awayPlayers: 'skip' } });
        watchAwayPlayers(io, ROOM_ID, alone.game);
        mock.timers.tick(60000);
        assert.equal(activeName(alone.game), 'anna');
        assert.ok(!io.sent.some(([, event]) => event === 'turn-skipped-away'));

        const two = setUp({ players: ['anna', 'bob', BOT_1], turnTimer: 0, settings: { awayPlayers: 'skip' } });
        watchAwayPlayers(io, ROOM_ID, two.game);
        mock.timers.tick(0);
        assert.ok(io.sent.some(([, event, name]) => event === 'turn-skipped-away' && name === 'anna'));
        assert.notEqual(activeName(two.game), 'anna');
    });
});
