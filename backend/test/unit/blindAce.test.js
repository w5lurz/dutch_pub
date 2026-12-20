import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ROOM_SETTINGS } from '@dutch-pub/shared';

import { applyLay, buildPlayerView, callPlayer, clearTurnClock, performCall, performLay, startTurnClock, validateLayCard } from '../../src/game.js';
import db from '../../src/models/index.js';
import { games, modifyRooms, roomsList } from '../../src/rooms.js';

// An Ace turned up from a face-down card: its player calls someone too (owner's report 2026-12-10:
// answering a call with one passed the turn to the next player at once, with no choice).
const ROOM_ID = 31;
const BOT = '🤖 Lady Luck';
const card = (value, color = 'clubs', extra = {}) => ({ name: String(value), value, color, ...extra });
const ace = (color = 'clubs') => card(14, color, { name: 'Call Next', isMagicCard: true });
const startOver = card(2, 'clubs', { name: 'Start Over', isMagicCard: true });
const socketOf = username => ({ id: `socket-${username}`, data: { user: { id: 1, username, isGuest: false } } });

/** A fake socket.io server that records what is emitted, as [target, event, ...args]. */
const fakeIo = () => {
    const sent = [];
    return { sent, to: target => ({ emit: (...args) => sent.push([target, ...args]) }) };
};

/**
 * Players `names` (seat order; default a, b, c, d); the first is on turn with only face-down cards
 * `table`, the pile `laid` (top first; default: an Ace by "c", who called them).
 */
const setUp = ({ names = ['a', 'b', 'c', 'd'], table = [ace('hearts'), card(5)], laid, called = true, turnTimer = 0, bots = [] } = {}) => {
    const [first] = names;
    modifyRooms({
        [ROOM_ID]: {
            name: 'blind ace',
            owner: names.find(name => !bots.includes(name)),
            players: names.map(username => (bots.includes(username) ? { username, socketId: null, bot: true } : { username, socketId: `socket-${username}` })),
            slots: names.length,
            visibility: 'public',
            socketRoomId: `game-${ROOM_ID}`,
            inGame: true,
            settings: { ...DEFAULT_ROOM_SETTINGS, turnTimer },
        },
    });
    const cards = () => ({ hand: [card(3, 'spades'), card(4, 'spades')], tableFlipped: [], table: [card(8)] });
    const game = {
        laidCards: laid ?? (called ? [ace('spades'), card(7)] : [card(7)]),
        burntCards: null,
        deck: [],
        phase: 'play',
        rules: {},
        direction: 1,
        call: called ? { by: names[2] ?? names[1], target: first } : null,
        players: Object.fromEntries(
            names.map(name => [name, name === first ? { active: true, userCards: { hand: [], tableFlipped: [], table } } : { active: false, userCards: cards() }]),
        ),
    };
    games[ROOM_ID] = game;
    return game;
};

const onTurn = game => Object.keys(game.players).find(name => game.players[name].active);

describe('an Ace turned up from a face-down card', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
    });

    test('answering a call: the turn waits for its player to call someone, then goes to them', async () => {
        const game = setUp();
        const io = fakeIo();
        await performLay(io, ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        assert.equal(game.laidCards[0].value, 14, 'the Ace is on the pile');
        assert.equal(onTurn(game), 'a', 'not passed on to the next player at once');
        assert.equal(game.callPick, 'a');
        assert.equal(game.call, null, 'the call they answered is over');
        const view = buildPlayerView(roomsList[ROOM_ID], game, 'a');
        assert.equal(view.callPick, 'a');
        assert.equal(view.active, true);
        assert.equal(buildPlayerView(roomsList[ROOM_ID], game, 'b').callPick, 'a', 'everyone sees who is choosing');

        performCall(io, ROOM_ID, 'a', 'd');
        assert.equal(onTurn(game), 'd');
        assert.deepEqual(game.call, { by: 'a', target: 'd' });
        assert.equal(game.callPick, null);
        assert.ok(io.sent.some(([, event, sentView]) => event === 'game-updated' && sentView.call?.target === 'd'), 'everyone sees the call');
        // The called player must answer with a magic card, as after any Ace.
        assert.equal(validateLayCard(socketOf('d'), { card: card(3, 'spades'), roomId: ROOM_ID, username: 'd' }).error, 'You cannot lay that card.');
        game.players.d.userCards.hand.push(startOver);
        assert.ok(validateLayCard(socketOf('d'), { card: startOver, roomId: ROOM_ID, username: 'd' }).card);
    });

    test('not called: the same choice', async () => {
        const game = setUp({ called: false });
        await performLay(fakeIo(), ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        assert.equal(onTurn(game), 'a');
        assert.equal(game.callPick, 'a');
        assert.equal(callPlayer(game, 'a', 'c'), null);
        assert.equal(onTurn(game), 'c');
        assert.deepEqual(game.call, { by: 'a', target: 'c' });
    });

    test('no choice, yourself, an unknown player or a built-in name: the next player', () => {
        for (const call of [undefined, 'a', 'zed', '__proto__', { evil: true }]) {
            const game = setUp();
            applyLay(game, 'a', [ace('hearts')], 0, { fromTable: true });
            assert.equal(callPlayer(game, 'a', call), null);
            assert.equal(onTurn(game), 'b', `call: ${call}`);
            assert.deepEqual(game.call, { by: 'a', target: 'b' });
        }
    });

    test('while choosing nobody moves, and only its player chooses', async () => {
        const game = setUp();
        await performLay(fakeIo(), ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        assert.equal(validateLayCard(socketOf('a'), { card: 0, roomId: ROOM_ID, username: 'a' }).error, 'First choose whom the Ace calls.');
        assert.equal(callPlayer(game, 'b', 'c'), 'It is not your turn.');
        assert.equal(game.callPick, 'a');
        assert.equal(onTurn(game), 'a');
        // Once chosen it is over: no second choice.
        assert.equal(callPlayer(game, 'a', 'c'), null);
        assert.equal(callPlayer(game, 'a', 'd'), 'It is not your turn.');
        assert.equal(onTurn(game), 'c');
    });

    test('with one other player it calls them at once', async () => {
        const game = setUp({ names: ['a', 'b'] });
        await performLay(fakeIo(), ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        assert.equal(onTurn(game), 'b');
        assert.deepEqual(game.call, { by: 'a', target: 'b' });
        assert.equal(game.callPick ?? null, null);
    });

    test('the last card wins instead: no choice', () => {
        const game = setUp({ table: [ace('hearts')] });
        game.players.a.userCards.table = [null];
        applyLay(game, 'a', [ace('hearts')], 0, { fromTable: true });
        assert.equal(game.callPick ?? null, null);
    });

    test('the won game is recorded with the time it ended (looks count games by it)', async () => {
        const create = mock.method(db.played_game, 'create', async () => {});
        mock.timers.setTime(Date.parse('2027-01-10T20:15:30Z'));
        setUp({ names: ['a', 'b'], table: [ace('hearts')] });
        // The end of a game also goes to everyone, and empties its socket room.
        const io = { ...fakeIo(), emit: () => {}, of: () => ({ adapter: { rooms: new Map() }, sockets: new Map() }), in: () => ({ socketsLeave: () => {} }) };
        await performLay(io, ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        create.mock.restore();
        assert.deepEqual(create.mock.calls[0].arguments, [{ winner: 'a', players: 'a,b', game_date: new Date('2027-01-10T20:15:30Z') }]);
    });

    test('four Aces burn the pile: the same player again, no call', async () => {
        const game = setUp({ laid: [ace('spades'), ace('diamonds'), ace('clubs')] });
        await performLay(fakeIo(), ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        assert.equal(game.laidCards, null);
        assert.equal(onTurn(game), 'a');
        assert.equal(game.call, null);
        assert.equal(game.callPick ?? null, null);
    });

    test('time running out while choosing calls the next player', async () => {
        const game = setUp({ turnTimer: 15 });
        const io = fakeIo();
        await performLay(io, ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        assert.equal(buildPlayerView(roomsList[ROOM_ID], game, 'a').turnTimeLeft, 15000, 'a full turn to choose');
        mock.timers.tick(15000);
        assert.equal(onTurn(game), 'b');
        assert.deepEqual(game.call, { by: 'a', target: 'b' });
        assert.ok(!io.sent.some(([, event]) => event === 'turn-timed-out'), 'the Ace was laid: not a skipped turn');
        assert.equal(buildPlayerView(roomsList[ROOM_ID], game, 'b').turnTimeLeft, 15000, 'the called player has a full turn');
    });

    test('a table without a turn timer still waits only 30 s for the choice (an older app cannot make it)', async () => {
        const game = setUp({ turnTimer: 0 });
        await performLay(fakeIo(), ROOM_ID, 'a', { card: 0 }, { cardIndex: 0 });
        mock.timers.tick(29000);
        assert.equal(onTurn(game), 'a');
        mock.timers.tick(1000);
        assert.equal(onTurn(game), 'b');
        assert.deepEqual(game.call, { by: 'a', target: 'b' });
        assert.equal(buildPlayerView(roomsList[ROOM_ID], game, 'b').turnTimeLeft, null, 'then no clock again');
    });

    test('a bot calls too: the opponent closest to winning', () => {
        const game = setUp({ names: [BOT, 'b', 'c', 'd'], bots: [BOT] });
        game.players.c.userCards.table = [];
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        mock.timers.tick(10000);
        assert.equal(game.laidCards[0].value, 14, 'it played the face-down Ace');
        assert.equal(game.callPick, BOT, 'then it thinks a moment');
        mock.timers.tick(10000);
        assert.equal(onTurn(game), 'c');
        assert.deepEqual(game.call, { by: BOT, target: 'c' });
    });
});

describe('a face-up Ace answering a call', () => {
    test('calls the chosen player straight away, as from the hand', () => {
        const game = setUp();
        game.players.a.userCards.tableFlipped = [ace('hearts'), card(9)];
        const validation = validateLayCard(socketOf('a'), { card: ace('hearts'), roomId: ROOM_ID, username: 'a' });
        assert.ok(validation.card);
        applyLay(game, 'a', [validation.card], 0, { call: 'd' });
        assert.equal(onTurn(game), 'd');
        assert.deepEqual(game.call, { by: 'a', target: 'd' });
        assert.equal(game.callPick ?? null, null);
        delete games[ROOM_ID];
    });
});
