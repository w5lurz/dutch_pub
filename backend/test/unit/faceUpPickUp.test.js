import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ROOM_SETTINGS } from '@dutch-pub/shared';

import { botFaceUpPick } from '../../src/bots.js';
import { buildPlayerView, clearTurnClock, faceUpTaken, game as gameHandlers, performDraw, startTurnClock, watchAwayPlayers } from '../../src/game.js';
import { games, modifyRooms, roomsList } from '../../src/rooms.js';

// The owner's rule (2026-12-12): with an empty hand and no face-up card that fits, the pick-up takes
// the face-up card(s) "you would have played" along: one value of your choice, one or all of it.
const ROOM_ID = 41;
const BOT = '🤖 Count Cardula';
const PAUSE_MS = 5000;
const card = (value, color = 'clubs', extra = {}) => ({ name: String(value), value, color, ...extra });
const queen = color => card(12, color, { name: 'Q' });
const king = card(13, 'diamonds', { name: 'K' });
const startOver = card(2, 'hearts', { name: 'Start Over', isMagicCard: true });
const ace = card(14, 'spades', { name: 'Call Next', isMagicCard: true });

/**
 * A fake socket.io server: records what is emitted (as [target, event, ...args]); `connected` are
 * the names with an open app (everyone else is away); `connect(username)` gives a fake socket of
 * that player with the game's handlers on it. Without `connected` it has no socket list, so no
 * "your turn" notification is ever tried (that would look up push tokens in the database).
 */
const fakeIo = connected => {
    const sent = [];
    let onConnection;
    const sockets = (connected ?? []).map(username => ({ id: `socket-${username}`, connected: true, data: { user: { id: 1, username, isGuest: false } } }));
    const io = {
        sent,
        to: target => ({ emit: (...args) => sent.push([target, ...args]) }),
        ...(connected ? { of: () => ({ sockets: new Map(sockets.map(socket => [socket.id, socket])) }) } : {}),
        on: (event, handler) => {
            if (event === 'connection') onConnection = handler;
        },
    };
    io.connect = username => {
        const handlers = {};
        const socket = {
            id: `socket-${username}`,
            data: { user: { id: 1, username, isGuest: false } },
            emitted: [],
            on: (event, handler) => (handlers[event] = handler),
            emit: (...args) => socket.emitted.push(args),
        };
        gameHandlers(io);
        onConnection(socket);
        socket.send = (event, payload) => handlers[event](payload);
        return socket;
    };
    return io;
};

/**
 * Márk (on turn, seat 1) has no hand cards, face-up cards `faceUp` on 3 face-down cards; the pile
 * is `laid` (top first, default a King). Then Julcsi and Bence.
 */
const setUp = ({ faceUp = [queen('hearts'), queen('spades'), null], laid = [king, card(5)], hand = [], settings = {}, bots = [], first = 'Márk' } = {}) => {
    const names = [first, 'Julcsi', 'Bence'];
    modifyRooms({
        [ROOM_ID]: {
            name: 'face-up pick-up',
            owner: 'Julcsi',
            players: names.map(username => (bots.includes(username) ? { username, socketId: null, bot: true } : { username, socketId: `socket-${username}` })),
            slots: 3,
            visibility: 'public',
            socketRoomId: `game-${ROOM_ID}`,
            inGame: true,
            settings: { ...DEFAULT_ROOM_SETTINGS, turnTimer: 0, ...settings },
        },
    });
    const others = () => ({ hand: [card(3, 'spades'), card(4, 'spades')], tableFlipped: [card(7), card(8), card(11)], table: [card(5), card(6), card(7)] });
    const game = {
        laidCards: laid,
        burntCards: null,
        deck: [],
        phase: 'play',
        rules: {},
        direction: 1,
        players: Object.fromEntries(
            names.map(name => [
                name,
                name === first
                    ? { active: true, userCards: { hand, tableFlipped: faceUp, table: [card(3, 'hearts'), card(4, 'hearts'), card(6, 'hearts')] } }
                    : { active: false, userCards: others() },
            ]),
        ),
    };
    games[ROOM_ID] = game;
    return game;
};

const onTurn = game => Object.keys(game.players).find(name => game.players[name].active);
const names = cards => cards.map(own => `${own.name}${own.color[0]}`).sort();

describe('picking up with face-up cards that do not fit', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
    });

    test('both Queens chosen: everyone sees them go along, then they are in the hand with the pile', () => {
        const game = setUp();
        const io = fakeIo();
        const socket = io.connect('Márk');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk', faceUp: [queen('spades'), queen('hearts')] });
        assert.deepEqual(socket.emitted, [], 'not rejected');
        // The pause: the pile and the Queens still on the table, everyone told what goes along.
        assert.equal(game.pickedUp.count, 2, 'the pile');
        assert.deepEqual(names(game.pickedUp.faceUp), ['Qh', 'Qs']);
        assert.deepEqual(buildPlayerView(roomsList[ROOM_ID], game, 'Julcsi').pickedUp, game.pickedUp);
        assert.equal(buildPlayerView(roomsList[ROOM_ID], game, 'Julcsi').opponents['Márk'].tableFlipped.length, 2);
        mock.timers.tick(PAUSE_MS);
        const own = game.players['Márk'].userCards;
        assert.deepEqual(names(own.hand), ['5c', 'Kd', 'Qh', 'Qs']);
        assert.deepEqual(own.tableFlipped, [null, null, null], 'their spots empty, the face-down cards stay');
        assert.equal(own.table.length, 3);
        assert.equal(game.laidCards, null);
        assert.equal(onTurn(game), 'Julcsi');
        const seen = buildPlayerView(roomsList[ROOM_ID], game, 'Julcsi').opponents['Márk'];
        assert.equal(seen.hand, 4, 'the others see the bigger hand');
        assert.deepEqual(seen.tableFlipped, []);
    });

    test('one of the two Queens: the other stays face up', () => {
        const game = setUp();
        const socket = fakeIo().connect('Márk');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk', faceUp: [queen('spades')] });
        mock.timers.tick(PAUSE_MS);
        const own = game.players['Márk'].userCards;
        assert.deepEqual(names(own.hand), ['5c', 'Kd', 'Qs']);
        assert.deepEqual(own.tableFlipped, [queen('hearts'), null, null], 'the Queen of hearts keeps its spot');
    });

    test('different values: the chosen one goes along', () => {
        // A 9 on the pile: only 3-7 follow (a 2 neither).
        const nine = card(9, 'hearts', { name: 'You lose', isTeaseCard: true });
        const game = setUp({ faceUp: [card(11, 'hearts', { name: 'J' }), startOver, queen('hearts')], laid: [nine] });
        const socket = fakeIo().connect('Márk');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk', faceUp: [queen('hearts')] });
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.hand), ['Qh', 'You loseh']);
        assert.deepEqual(names(game.players['Márk'].userCards.tableFlipped.filter(Boolean)), ['Jh', 'Start Overh']);
    });

    test('an older app sends no choice: one card of the weakest value', () => {
        // A 9 on the pile: only 3-7 follow, not even the Ace.
        const game = setUp({ faceUp: [ace, queen('hearts'), queen('spades')], laid: [card(9, 'hearts', { name: 'You lose', isTeaseCard: true })] });
        const socket = fakeIo().connect('Márk');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk' });
        assert.deepEqual(names(game.pickedUp.faceUp), ['Qh'], 'a Queen, not the Ace (a magic card is worth more)');
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.tableFlipped.filter(Boolean)), ['Call Nexts', 'Qs']);
    });

    test('a single face-up card goes along without a choice', () => {
        const game = setUp({ faceUp: [null, queen('hearts'), null] });
        const socket = fakeIo().connect('Márk');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk' });
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.hand), ['5c', 'Kd', 'Qh']);
        assert.deepEqual(game.players['Márk'].userCards.tableFlipped, [null, null, null]);
    });

    test('choices that are not valid are refused, and nothing happens', () => {
        const game = setUp({ faceUp: [queen('hearts'), queen('spades'), card(4)] });
        const socket = fakeIo().connect('Márk');
        for (const faceUp of [[], [queen('clubs')], [queen('hearts'), card(4)], [king], [queen('hearts'), queen('hearts')], 'Q', [null], { 0: queen('hearts') }]) {
            socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk', faceUp });
            assert.deepEqual(socket.emitted.pop(), ['action-rejected', 'Take one or more face-up cards of one value.'], JSON.stringify(faceUp));
            assert.equal(game.pickedUp ?? null, null);
            assert.equal(onTurn(game), 'Márk');
        }
    });

    test('with hand cards no face-up card goes along (a choice sent anyway is refused)', () => {
        const game = setUp({ hand: [card(3)] });
        const socket = fakeIo().connect('Márk');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk', faceUp: [queen('hearts')] });
        assert.deepEqual(socket.emitted.pop(), ['action-rejected', 'No face-up card goes with the pile now.']);
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Márk' });
        assert.equal(game.pickedUp.faceUp, undefined);
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.hand), ['3c', '5c', 'Kd']);
        assert.equal(game.players['Márk'].userCards.tableFlipped.filter(Boolean).length, 2);
    });

    test('a face-up card that fits: none goes along (picking up anyway, as before)', () => {
        setUp({ faceUp: [queen('hearts'), king, null] });
        assert.deepEqual(faceUpTaken(games[ROOM_ID], 'Márk'), { cards: [] });
        assert.ok(faceUpTaken(games[ROOM_ID], 'Márk', [queen('hearts')]).error);
    });

    test('only the player on turn may pick up', () => {
        const game = setUp();
        const socket = fakeIo().connect('Julcsi');
        socket.send('draw-cards', { roomId: ROOM_ID, username: 'Julcsi', faceUp: [queen('hearts')] });
        assert.deepEqual(socket.emitted.pop(), ['action-rejected', 'It is not your turn.']);
        assert.equal(game.pickedUp ?? null, null);
    });

    test('time running out picks up with the default', () => {
        const game = setUp({ faceUp: [queen('hearts'), queen('spades'), card(11, 'hearts', { name: 'J' })], settings: { turnTimer: 15 } });
        const io = fakeIo();
        startTurnClock(io, ROOM_ID, game);
        mock.timers.tick(15000);
        assert.deepEqual(names(game.pickedUp.faceUp), ['Jh'], 'one card of the weakest value');
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.hand), ['5c', 'Jh', 'Kd']);
        assert.equal(onTurn(game), 'Julcsi');
    });

    test('an absent player skipped by the table picks up with the default', () => {
        const game = setUp({ settings: { awayPlayers: 'skip' } });
        // Márk's app is gone; the others are here.
        const io = fakeIo(['Julcsi', 'Bence']);
        watchAwayPlayers(io, ROOM_ID, game);
        mock.timers.tick(0);
        assert.deepEqual(names(game.pickedUp.faceUp), ['Qh']);
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.hand), ['5c', 'Kd', 'Qh']);
        assert.equal(onTurn(game), 'Julcsi');
    });

    test('the timer and the default never take a card that is not there', () => {
        const game = setUp({ faceUp: [null, null, null], laid: [king] });
        performDraw(fakeIo(), ROOM_ID, 'Márk');
        assert.equal(game.pickedUp.faceUp, undefined);
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players['Márk'].userCards.hand), ['Kd']);
    });

    test('the view tells the app that this server takes face-up cards along', () => {
        const game = setUp();
        assert.equal(buildPlayerView(roomsList[ROOM_ID], game, 'Márk').faceUpPickUp, true);
    });
});

describe('a bot that cannot play its face-up cards', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
    });

    test('takes one card of its weakest value (as the default), keeps the strong ones face up', () => {
        // An Ace on the pile: only magic cards follow, and none of these is one.
        const game = setUp({ first: BOT, bots: [BOT], faceUp: [queen('hearts'), card(4), card(4, 'hearts')], laid: [ace] });
        assert.deepEqual(names(botFaceUpPick(game, BOT)), ['4c']);
        startTurnClock(fakeIo(), ROOM_ID, game);
        mock.timers.tick(10000);
        assert.ok(game.pickedUp, 'it picked up');
        assert.deepEqual(names(game.pickedUp.faceUp), ['4c']);
        mock.timers.tick(PAUSE_MS);
        assert.deepEqual(names(game.players[BOT].userCards.hand), ['4c', 'Call Nexts']);
        assert.deepEqual(names(game.players[BOT].userCards.tableFlipped.filter(Boolean)), ['4h', 'Qh']);
    });

    test('a magic card face up stays there when a plain one can go', () => {
        const nine = card(9, 'hearts', { name: 'You lose', isTeaseCard: true });
        const game = setUp({ first: BOT, bots: [BOT], faceUp: [startOver, queen('hearts'), card(11, 'hearts', { name: 'J' })], laid: [nine] });
        assert.deepEqual(names(botFaceUpPick(game, BOT)), ['Jh']);
    });

    test('nothing along when it still has hand cards', () => {
        const game = setUp({ first: BOT, bots: [BOT], hand: [card(3)] });
        assert.equal(botFaceUpPick(game, BOT), undefined);
    });
});
