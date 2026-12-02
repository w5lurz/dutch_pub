import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { buildPlayerView, clearTurnClock, mustPickUp, startSwapClock, startTurnClock, timeOutTurn } from '../../src/game.js';
import { games, modifyRooms } from '../../src/rooms.js';

const ROOM_ID = 7;

/** A fake socket.io server that records what is emitted, as [target, event, ...args]. */
const fakeIo = () => {
    const sent = [];
    return { sent, to: target => ({ emit: (...args) => sent.push([target, ...args]) }) };
};

const setUp = ({ turnTimer = 15, phase = 'play' } = {}) => {
    const room = {
        name: 'clock room',
        owner: 'a',
        players: [
            { username: 'a', socketId: 'socket-a' },
            { username: 'b', socketId: 'socket-b' },
            { username: 'c', socketId: 'socket-c' },
        ],
        slots: 3,
        visibility: 'public',
        inGame: true,
        settings: { showCardPowers: true, cardBack: 'red', turnTimer },
    };
    modifyRooms({ [ROOM_ID]: room });
    const cards = () => ({ hand: [], tableFlipped: [], table: [] });
    const game = {
        laidCards: null,
        burntCards: null,
        deck: [],
        phase,
        players: {
            a: { active: true, userCards: cards() },
            b: { active: false, userCards: cards() },
            c: { active: false, userCards: cards() },
        },
    };
    games[ROOM_ID] = game;
    return { room, game };
};

const activeName = game => Object.entries(game.players).find(([, player]) => player.active)?.[0];

describe('turn timer', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
    });

    test('timeOutTurn passes the turn on and returns who was skipped', () => {
        const { game } = setUp();
        assert.equal(timeOutTurn(game), 'a');
        assert.equal(activeName(game), 'b');
        assert.equal(timeOutTurn(game), 'b');
        assert.equal(timeOutTurn(game), 'c');
        assert.equal(activeName(game), 'a', 'wraps around');
    });

    test('skips the turn when the room’s time runs out, then times the next turn', () => {
        const { room, game } = setUp({ turnTimer: 15 });
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, 15000);
        assert.equal(buildPlayerView(room, game, 'b').turnTime, 15000);

        mock.timers.tick(10000);
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, 5000);
        assert.equal(activeName(game), 'a');

        mock.timers.tick(5000);
        assert.equal(activeName(game), 'b');
        assert.deepEqual(io.sent[0], [`game-${ROOM_ID}`, 'turn-timed-out', 'a']);
        const updates = io.sent.filter(([, event]) => event === 'game-updated');
        assert.equal(updates.length, 3, 'every player gets the new view');
        assert.equal(updates[0][2].turnTimeLeft, 15000, 'the next turn has its full time');

        mock.timers.tick(15000);
        assert.equal(activeName(game), 'c');
    });

    test('restarting the clock (a move was made) gives the full time again', () => {
        const { room, game } = setUp({ turnTimer: 30 });
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        mock.timers.tick(20000);
        startTurnClock(io, ROOM_ID, game);
        mock.timers.tick(20000);
        assert.equal(activeName(game), 'a', 'the first clock was cancelled');
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, 10000);
    });

    test('no clock when the timer is off, in the swap phase, or during a missed blind card', () => {
        for (const [options, extra] of [
            [{ turnTimer: 0 }, {}],
            [{ phase: 'swap' }, {}],
            [{}, { blindMiss: { username: 'a', card: { name: '4', value: 4, color: 'clubs' } } }],
        ]) {
            const { room, game } = setUp(options);
            Object.assign(game, extra);
            const io = fakeIo();
            startTurnClock(io, ROOM_ID, game);
            assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, null);
            mock.timers.tick(120000);
            assert.equal(activeName(game), 'a');
            assert.equal(io.sent.length, 0);
        }
    });

    test('a stopped or finished game is never skipped', () => {
        const { game } = setUp();
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        delete games[ROOM_ID];
        mock.timers.tick(15000);
        assert.equal(activeName(game), 'a');
        assert.equal(io.sent.length, 0);
    });

    test('time running out with no card that fits picks up the pile (a table picking up by hand)', () => {
        const { game } = setUp({ turnTimer: 15 });
        const card = (value, color = 'hearts') => ({ name: String(value), value, color });
        game.laidCards = [card(13), card(5, 'clubs')];
        game.players.a.userCards.hand = [card(3)];
        assert.equal(mustPickUp(game, 'a'), true);
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        mock.timers.tick(15000);
        assert.ok(io.sent.some(([, event]) => event === 'cards-drawn'), 'everyone sees the pick-up');
        assert.ok(!io.sent.some(([, event]) => event === 'turn-timed-out'), 'not a skipped turn');
        // During the pause the pile stays on the table, for everyone to see what didn't fit.
        assert.deepEqual(game.pickedUp, { username: 'a', count: 2 });
        assert.equal(game.laidCards.length, 2);
        assert.equal(activeName(game), 'a');
        mock.timers.tick(5000);
        assert.equal(game.pickedUp, null);
        assert.equal(game.laidCards, null);
        assert.deepEqual(game.players.a.userCards.hand.map(c => c.value), [3, 5, 13]);
        assert.equal(activeName(game), 'b');
    });

    test('mustPickUp: only with a pile, cards in hand or face up and none that fits; a face-down card may be tried', () => {
        const { game } = setUp();
        const card = (value, color = 'hearts') => ({ name: String(value), value, color });
        game.players.a.userCards.hand = [card(3)];
        assert.equal(mustPickUp(game, 'a'), false, 'no pile');
        game.laidCards = [card(4)];
        assert.equal(mustPickUp(game, 'a'), true, 'a 3 does not fit a 4');
        game.players.a.userCards.hand = [card(5)];
        assert.equal(mustPickUp(game, 'a'), false, 'a 5 fits');
        game.players.a.userCards.hand = [];
        game.players.a.userCards.table = [card(3), null];
        assert.equal(mustPickUp(game, 'a'), false, 'a face-down card may be tried');
    });

    test('the swap phase is timed too: then whoever is not ready is, and play starts with its clock', () => {
        const { room, game } = setUp({ turnTimer: 15, phase: 'swap' });
        game.players.b.ready = true;
        const io = fakeIo();
        startSwapClock(io, ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, 15000);
        mock.timers.tick(14000);
        assert.equal(game.phase, 'swap');
        mock.timers.tick(1000);
        assert.equal(game.phase, 'play');
        assert.ok(Object.values(game.players).every(player => player.ready));
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, 15000, 'the first turn has its full time');
        assert.ok(io.sent.some(([, event]) => event === 'game-updated'));
    });

    test('no swap clock with the timer off; a swap clock ends when play starts', () => {
        const { room, game } = setUp({ turnTimer: 0, phase: 'swap' });
        const io = fakeIo();
        startSwapClock(io, ROOM_ID, game);
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, null);
        mock.timers.tick(120000);
        assert.equal(game.phase, 'swap');

        const timed = setUp({ turnTimer: 15, phase: 'swap' });
        startSwapClock(io, ROOM_ID, timed.game);
        timed.game.phase = 'play';
        startTurnClock(io, ROOM_ID, timed.game);
        mock.timers.tick(15000);
        assert.ok(!Object.values(timed.game.players).some(player => player.ready), 'the swap clock was replaced');
    });

    test('clearTurnClock stops it', () => {
        const { room, game } = setUp();
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        clearTurnClock(game);
        mock.timers.tick(60000);
        assert.equal(activeName(game), 'a');
        assert.equal(buildPlayerView(room, game, 'a').turnTimeLeft, null);
    });
});
