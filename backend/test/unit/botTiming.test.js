import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_ROOM_SETTINGS } from '@dutch-pub/shared';

import { BOT_SPEED_FACTORS, moveThinkTime, readyBots, speedOf } from '../../src/bots.js';
import { applyLay, clearTurnClock, finishPickUpPause, startTurnClock, timeOutTurn } from '../../src/game.js';
import { games, modifyRooms } from '../../src/rooms.js';

// These tests run with the default think times: 1.3-2.3 s, Math.random() pinned to 0 = 1.3 s.
const card = (value, color = 'hearts') => ({ name: String(value), value, color });
const ROOM_ID = 11;
const BOT = '🤖 Lady Luck';

/** A fake socket.io server that records what is emitted. */
const fakeIo = () => {
    const sent = [];
    return { sent, to: target => ({ emit: (...args) => sent.push([target, ...args]) }) };
};

const roomWith = (settings = {}) => ({
    name: 'practice',
    owner: 'anna',
    players: [
        { username: 'anna', socketId: 'socket-anna' },
        { username: BOT, socketId: null, bot: true },
    ],
    slots: 2,
    visibility: 'private',
    inGame: true,
    settings: { ...DEFAULT_ROOM_SETTINGS, turnTimer: 0, ...settings },
});

const gameWith = ({ hand = [card(8)], tableFlipped = [card(9)], table = [card(3)], ...extra } = {}) => ({
    laidCards: null,
    burntCards: null,
    deck: [],
    phase: 'play',
    rules: { nineOnMagic: true, sixReverses: false },
    direction: 1,
    call: null,
    players: {
        anna: { active: true, userCards: { hand: [card(4)], tableFlipped: [card(5)], table: [card(6)] } },
        [BOT]: { active: false, userCards: { hand, tableFlipped, table } },
    },
    ...extra,
});

describe('bot speed', () => {
    beforeEach(() => mock.method(Math, 'random', () => 0));
    afterEach(() => mock.restoreAll());

    test('slow x1.6, normal x1, fast x0.6 on every move', () => {
        assert.deepEqual({ ...BOT_SPEED_FACTORS }, { slow: 1.6, normal: 1, fast: 0.6 });
        const game = gameWith();
        game.players[BOT].active = true;
        assert.equal(moveThinkTime(roomWith(), game, BOT), 1300);
        assert.equal(moveThinkTime(roomWith({ botSpeed: 'slow' }), game, BOT), 1300 * 1.6);
        assert.equal(moveThinkTime(roomWith({ botSpeed: 'fast' }), game, BOT), 1300 * 0.6);
    });

    test('the endgame factors stay, times the speed', () => {
        const faceUp = gameWith({ hand: [] });
        const blind = gameWith({ hand: [], tableFlipped: [null] });
        assert.equal(moveThinkTime(roomWith(), faceUp, BOT), 1300 * 1.5);
        assert.equal(moveThinkTime(roomWith(), blind, BOT), 1300 * 1.7);
        assert.equal(moveThinkTime(roomWith({ botSpeed: 'fast' }), blind, BOT), 1300 * 1.7 * 0.6);
    });

    test('a room from before the setting (or with a bad value) is normal', () => {
        assert.equal(speedOf({ settings: { showCardPowers: true, cardBack: 'red', turnTimer: 30 } }), 1);
        assert.equal(speedOf({ settings: { botSpeed: 'turbo' } }), 1);
        assert.equal(speedOf(undefined), 1);
        assert.equal(speedOf({ settings: { botSpeed: 'slow' } }), 1.6);
    });
});

describe('a longer pause after a burn or a pick-up', () => {
    beforeEach(() => mock.method(Math, 'random', () => 0));
    afterEach(() => mock.restoreAll());

    test('applyLay marks a burn, a pile again clears it, a skipped turn too', () => {
        const game = gameWith();
        game.laidCards = [card(7)];
        applyLay(game, 'anna', [card(10)]);
        assert.equal(game.pileGone, 'burnt');
        assert.equal(game.players.anna.active, true, 'the same player goes again');
        applyLay(game, 'anna', [card(4)]);
        assert.equal(game.pileGone, null);

        game.pileGone = 'picked-up';
        timeOutTurn(game);
        assert.equal(game.pileGone, null);
    });

    test('four of a kind burns too', () => {
        const game = gameWith();
        game.laidCards = [card(4, 'clubs'), card(4, 'spades'), card(4, 'diamonds')];
        applyLay(game, 'anna', [card(4)]);
        assert.equal(game.pileGone, 'burnt');
    });

    test('0.9 x the shortest think time (~1.2 s) more, times the speed', () => {
        const game = gameWith({ pileGone: 'burnt' });
        assert.equal(moveThinkTime(roomWith(), game, BOT), 1300 + 1170);
        game.pileGone = 'picked-up';
        assert.equal(moveThinkTime(roomWith({ botSpeed: 'slow' }), game, BOT), (1300 + 1170) * 1.6);
    });
});

describe('bot timing at a table', () => {
    beforeEach(() => {
        mock.method(Math, 'random', () => 0);
        mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    });
    afterEach(() => {
        if (games[ROOM_ID]) clearTurnClock(games[ROOM_ID]);
        delete games[ROOM_ID];
        mock.timers.reset();
        mock.restoreAll();
    });

    const setUp = (settings, extra) => {
        modifyRooms({ [ROOM_ID]: roomWith(settings) });
        const game = gameWith(extra);
        games[ROOM_ID] = game;
        return game;
    };

    test('after a pick-up the bot waits ~1.2 s longer before its move', () => {
        const game = setUp({}, { laidCards: [card(13)], pickedUp: { username: 'anna', count: 1 } });
        finishPickUpPause(fakeIo(), ROOM_ID, game);
        assert.equal(game.players[BOT].active, true);
        assert.equal(game.pileGone, 'picked-up');
        mock.timers.tick(2400);
        assert.equal(game.laidCards, null, 'still thinking after the usual 1.3 s');
        mock.timers.tick(100);
        assert.deepEqual(game.laidCards, [card(8)], 'moved at 2.47 s');
        assert.equal(game.pileGone, null);
    });

    test('an ordinary turn: the usual time; fast bots sooner', () => {
        const game = setUp({ botSpeed: 'fast' }, { laidCards: [card(5)] });
        game.players.anna.active = false;
        game.players[BOT].active = true;
        startTurnClock(fakeIo(), ROOM_ID, game);
        mock.timers.tick(770);
        assert.deepEqual(game.laidCards, [card(5)]);
        mock.timers.tick(10);
        assert.deepEqual(game.laidCards, [card(8), card(5)], 'moved at 0.78 s');
    });

    test('slow bots get ready later in the swap phase', () => {
        const game = setUp({ botSpeed: 'slow' }, { phase: 'swap' });
        readyBots(fakeIo(), ROOM_ID, game);
        mock.timers.tick(2000);
        assert.equal(!!game.players[BOT].ready, false);
        mock.timers.tick(80);
        assert.equal(game.players[BOT].ready, true, 'ready at 2.08 s');
    });
});
