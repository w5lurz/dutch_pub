import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { CARD_BACK_IDS, CLOSED_TEST_LOOKS, TABLE_SKIN_IDS } from '@dutch-pub/shared';

import { getMyLooks, setMyLooks } from '../../src/controllers/looks.controller.js';
import { countGames, countProgress, getCardBackSafe, looksFree, parseLooksUpdate } from '../../src/looks.js';
import db from '../../src/models/index.js';
import { applyLooksChange, modifyRooms, roomPlayer, roomsList } from '../../src/rooms.js';

// Most tests check the rules themselves: everything free (the closed test) off.
const progress = (games, friendGames = 0, allFree = false) => ({ games, friendGames, allFree });

/** Sets the server's switches for one test (undefined: not set); `restoreSwitches` puts them back. */
const SWITCHES = ['LOOKS_FREE', 'PAID_LOOKS_FREE'];
const savedSwitches = Object.fromEntries(SWITCHES.map(name => [name, process.env[name]]));
const setSwitches = (values = {}) => {
    for (const name of SWITCHES) {
        if (values[name] === undefined) delete process.env[name];
        else process.env[name] = values[name];
    }
};
const restoreSwitches = () => setSwitches(savedSwitches);

describe('countGames', () => {
    const games = [
        { players: 'anna,bob' },
        { players: 'annabel,bob' }, // not anna's game (LIKE finds it, the exact check drops it)
        { players: 'anna,cecil,dora' },
        { players: 'anna' },
        { players: 'bob,cecil' },
    ];

    test('counts the games the player finished, by exact name', () => {
        assert.deepEqual(countGames(games, 'anna'), { games: 3, friendGames: 0 });
        assert.deepEqual(countGames(games, 'annabel'), { games: 1, friendGames: 0 });
        assert.deepEqual(countGames([], 'anna'), { games: 0, friendGames: 0 });
    });

    test('counts the games with at least one friend at the table', () => {
        assert.deepEqual(countGames(games, 'anna', ['bob']), { games: 3, friendGames: 1 });
        assert.deepEqual(countGames(games, 'anna', ['cecil', 'dora']), { games: 3, friendGames: 1 }, 'two friends in one game: one game');
        assert.deepEqual(countGames(games, 'anna', ['anna']), { games: 3, friendGames: 0 }, 'not with yourself');
    });
});

describe('countProgress: the games that count', () => {
    const game = (date, players = 'anna,bob') => ({ players, game_date: date && new Date(date) });
    const createdAt = new Date('2027-01-10T12:00:00Z');
    const rules = [
        { item: 'table:felt', rule: { games: 10 } },
        { item: 'back:green', rule: { games: 5, released: '2027-02-01' } },
        { item: 'back:charcoal', rule: { season: 'winter', friendGames: 3, released: '2027-02-01' } },
        { item: 'table:pubWood', rule: 'paid' },
        { item: 'table:garden', rule: 'default' },
    ];

    test('only those finished after the account was made (an earlier owner of the name had the others)', () => {
        const games = [
            game('2027-01-09T20:00:00Z'),
            game('2027-01-10T12:00:00Z'), // the second the account was made: the earlier owner's
            game('2027-01-10T12:00:01Z'),
            game('2027-01-11T09:00:00Z', 'anna,cecil'),
        ];
        assert.deepEqual(countProgress(games, 'anna', ['bob'], { createdAt }, rules), {
            games: 2,
            friendGames: 1,
            counts: { 'table:felt': 2, 'back:green': 0, 'back:charcoal': 0 },
        });
    });

    test('a look released later counts from its release day (midnight UTC), each look on its own', () => {
        const games = [
            game('2027-01-20T20:00:00Z'),
            game('2027-01-31T23:59:59Z'),
            // The same moment in another time zone: still before the release.
            game('2027-02-01T00:30:00+01:00'),
            game('2027-02-01T00:00:01Z'),
            game('2027-02-02T20:00:00Z', 'anna,cecil'),
        ];
        assert.deepEqual(countProgress(games, 'anna', ['bob'], { createdAt }, rules), {
            games: 5,
            friendGames: 4,
            counts: { 'table:felt': 5, 'back:green': 2, 'back:charcoal': 1 },
        });
        // An account made after the release counts from its own start.
        const later = { createdAt: new Date('2027-02-02T00:00:00Z') };
        assert.deepEqual(countProgress(games, 'anna', ['bob'], later, rules).counts, { 'table:felt': 1, 'back:green': 1, 'back:charcoal': 0 });
    });

    test('games without a date (from before the server wrote it) count only for accounts from the closed test, never for a later look', () => {
        const games = [game(null), game(undefined), game('2027-02-05T10:00:00Z')];
        assert.deepEqual(countProgress(games, 'anna', [], { createdAt }, rules).counts, { 'table:felt': 1, 'back:green': 1, 'back:charcoal': 0 });
        const tester = countProgress(games, 'anna', [], { createdAt, fromTest: true }, rules);
        assert.equal(tester.games, 3);
        assert.deepEqual(tester.counts, { 'table:felt': 3, 'back:green': 1, 'back:charcoal': 0 });
    });
});

describe('looksFree', () => {
    afterEach(restoreSwitches);

    test('is on unless switched off', () => {
        setSwitches();
        assert.equal(looksFree(), true);
        for (const on of ['1', 'true', 'on', '']) {
            setSwitches({ LOOKS_FREE: on });
            assert.equal(looksFree(), true, on);
        }
        for (const off of ['0', 'false', 'OFF', ' no ']) {
            setSwitches({ LOOKS_FREE: off });
            assert.equal(looksFree(), false, off);
        }
    });

    test('still reads the old name PAID_LOOKS_FREE; LOOKS_FREE wins when both are set', () => {
        setSwitches({ PAID_LOOKS_FREE: '0' });
        assert.equal(looksFree(), false);
        setSwitches({ PAID_LOOKS_FREE: '1' });
        assert.equal(looksFree(), true);
        setSwitches({ LOOKS_FREE: '1', PAID_LOOKS_FREE: '0' });
        assert.equal(looksFree(), true);
        setSwitches({ LOOKS_FREE: 'off', PAID_LOOKS_FREE: '1' });
        assert.equal(looksFree(), false);
        // A blank LOOKS_FREE= line counts as not set.
        setSwitches({ LOOKS_FREE: ' ', PAID_LOOKS_FREE: 'no' });
        assert.equal(looksFree(), false);
    });
});

describe('parseLooksUpdate', () => {
    test('accepts unlocked looks and null (the default)', () => {
        assert.deepEqual(parseLooksUpdate({ tableSkin: 'garden' }, progress(0)), { update: { tableSkin: 'garden' } });
        assert.deepEqual(parseLooksUpdate({ cardBack: 'blue' }, progress(0)), { update: { cardBack: 'blue' } });
        assert.deepEqual(parseLooksUpdate({ tableSkin: 'oilcloth', cardBack: 'hollandPub' }, progress(10)), {
            update: { tableSkin: 'oilcloth', cardBack: 'hollandPub' },
        });
        assert.deepEqual(parseLooksUpdate({ tableSkin: null, cardBack: null }, progress(0)), { update: { tableSkin: null, cardBack: null } });
    });

    test('refuses locked looks (10 finished games)', () => {
        for (const body of [{ tableSkin: 'oilcloth' }, { cardBack: 'hollandPub' }]) {
            assert.deepEqual(parseLooksUpdate(body, progress(9)), { status: 403, error: 'This look is locked.' }, JSON.stringify(body));
        }
        // One locked field refuses the whole update.
        assert.equal(parseLooksUpdate({ tableSkin: 'garden', cardBack: 'hollandPub' }, progress(3)).status, 403);
    });

    test('paid looks need buying; seasonal ones need games with friends', () => {
        const rules = { tableSkin: { garden: 'default', felt: 'paid' }, cardBack: { red: 'default', green: { season: 'winter', friendGames: 3 } } };
        assert.equal(parseLooksUpdate({ tableSkin: 'felt' }, progress(500, 50), rules).status, 403);
        assert.equal(parseLooksUpdate({ cardBack: 'green' }, progress(40, 2), rules).status, 403);
        assert.deepEqual(parseLooksUpdate({ cardBack: 'green' }, progress(3, 3), rules), { update: { cardBack: 'green' } });
        // The real paid looks: games never unlock them.
        for (const tableSkin of ['felt', 'oilclothFlowers', 'pubWood']) assert.equal(parseLooksUpdate({ tableSkin }, progress(500)).status, 403);
        for (const cardBack of ['green', 'charcoal']) assert.equal(parseLooksUpdate({ cardBack }, progress(500)).status, 403);
    });

    test('a look the player owns is accepted whatever its rule; only that look', () => {
        const tester = { ...progress(0), owned: ['table:pubWood', 'back:green'] };
        assert.deepEqual(parseLooksUpdate({ tableSkin: 'pubWood', cardBack: 'green' }, tester), { update: { tableSkin: 'pubWood', cardBack: 'green' } });
        assert.equal(parseLooksUpdate({ tableSkin: 'oilclothFlowers' }, tester).status, 403);
        assert.equal(parseLooksUpdate({ cardBack: 'charcoal' }, tester).status, 403);
    });

    test('while every look is free (the closed test), any look is accepted without games', () => {
        const rules = { tableSkin: { garden: 'default', felt: 'paid' }, cardBack: { red: 'default', green: { season: 'winter', friendGames: 3 } } };
        assert.deepEqual(parseLooksUpdate({ tableSkin: 'felt', cardBack: 'green' }, progress(0, 0, true), rules), { update: { tableSkin: 'felt', cardBack: 'green' } });
        for (const tableSkin of TABLE_SKIN_IDS) assert.deepEqual(parseLooksUpdate({ tableSkin }, progress(0, 0, true)), { update: { tableSkin } });
        for (const cardBack of CARD_BACK_IDS) assert.deepEqual(parseLooksUpdate({ cardBack }, progress(0, 0, true)), { update: { cardBack } });
        // Still only real looks.
        assert.equal(parseLooksUpdate({ tableSkin: 'disco' }, progress(0, 0, true)).status, 400);
    });

    for (const body of [undefined, null, [], {}, { avatar: 'fox' }, { tableSkin: 'red' }, { cardBack: 'felt' }, { cardBack: 'constructor' }, { tableSkin: 3 }, { cardBack: '' }]) {
        test(`rejects ${JSON.stringify(body)}`, () => {
            assert.equal(parseLooksUpdate(body, progress(100)).status, 400);
        });
    }
});

/** A response that records what was sent. */
const fakeRes = () => {
    const res = { statusCode: 0, body: undefined };
    res.status = code => {
        res.statusCode = code;
        return res;
    };
    res.send = body => {
        res.body = body;
        return res;
    };
    return res;
};

const CREATED = new Date('2027-01-10T12:00:00Z');
const AFTER = new Date('2027-01-11T12:00:00Z');

/**
 * The database as the looks endpoints use it: anna (id 1, made on CREATED) with `games` played
 * games since then (a game with her friend bob among them when `withFriend`), `older` ones under her
 * name from before her account and `undated` ones, the looks she owns (`items`), her saved profile,
 * and what was saved.
 */
const fakeDb = ({ games = 0, withFriend = false, older = 0, undated = 0, items = [], profile = null } = {}) => {
    const saved = [];
    const rows = (count, game_date) => Array.from({ length: count }, (_, i) => ({ players: `anna,stranger${i}`, game_date }));
    const played = [...rows(games, AFTER), ...rows(older, new Date('2026-12-30T12:00:00Z')), ...rows(undated, null), { players: 'bob,cecil', game_date: AFTER }];
    if (withFriend) played[0].players = 'anna,bob';
    mock.method(db.user, 'findByPk', async id => (id === 1 ? { id: 1, username: 'anna', createdAt: CREATED } : null));
    mock.method(db.played_game, 'findAll', async () => played);
    mock.method(db.user_item, 'findAll', async ({ where }) => (where.user_id === 1 ? items.map(item => ({ item, source: 'closed-test' })) : []));
    mock.method(db.friendship, 'findAll', async () => [{ user_id: 2, friend_id: 1 }]);
    mock.method(db.user, 'findAll', async () => [{ username: 'bob' }]);
    let row = profile;
    mock.method(db.user_profile, 'findByPk', async () => row);
    mock.method(db.user_profile, 'upsert', async values => {
        saved.push(values);
        row = { ...row, ...values };
    });
    return { saved };
};

describe('GET /api/users/me/looks', () => {
    afterEach(() => {
        mock.restoreAll();
        restoreSwitches();
    });

    for (const free of [true, false]) {
        test(`guests get the defaults (looks free: ${free})`, async () => {
            setSwitches({ LOOKS_FREE: free ? '1' : '0' });
            const res = fakeRes();
            await getMyLooks({ auth: { guest: true }, userId: 5 }, res);
            assert.equal(res.statusCode, 200);
            assert.deepEqual(res.body, {
                tableSkin: null,
                cardBack: null,
                games: 0,
                friendGames: 0,
                allFree: free,
                paidFree: free,
                unlocked: { tables: ['garden'], backs: ['red', 'blue'] },
                guest: true,
        });
        });
    }

    test('switched off, a player with 3 games: progress, only the defaults unlocked', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ games: 3, withFriend: true });
        const res = fakeRes();
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.games, 3);
        assert.equal(res.body.friendGames, 1, 'one game with bob');
        assert.deepEqual(res.body.unlocked, { tables: ['garden'], backs: ['red', 'blue'] });
        assert.equal(res.body.allFree, false);
        assert.equal(res.body.paidFree, false);
        assert.equal(res.body.tableSkin, null);
    });

    test('switched off, 10 games unlock the kitchen oilcloth and the Holland Pub back (not the paid looks); saved choices come back (unknown ids as null)', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ games: 10, profile: { table_skin: 'oilcloth', card_back: 'retired-back' } });
        const res = fakeRes();
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.deepEqual(res.body.unlocked, { tables: ['garden', 'oilcloth'], backs: ['red', 'blue', 'hollandPub'] });
        assert.equal(res.body.tableSkin, 'oilcloth');
        assert.equal(res.body.cardBack, null);
    });

    test('switched off, a new player starts from zero, whatever an earlier owner of the name played', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ games: 0, older: 12, undated: 12 });
        const res = fakeRes();
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.equal(res.body.games, 0);
        assert.deepEqual(res.body.counts, { 'table:oilcloth': 0, 'back:hollandPub': 0 });
        assert.deepEqual(res.body.owned, []);
        assert.deepEqual(res.body.unlocked, { tables: ['garden'], backs: ['red', 'blue'] });
    });

    test('switched off, a tester keeps every look of the test and the choice, and the games without a date', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ games: 1, undated: 2, items: [...CLOSED_TEST_LOOKS], profile: { table_skin: 'pubWood', card_back: 'hollandPub' } });
        const res = fakeRes();
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.equal(res.body.allFree, false);
        assert.equal(res.body.games, 3);
        assert.deepEqual(res.body.owned, [...CLOSED_TEST_LOOKS]);
        assert.deepEqual(res.body.unlocked, { tables: [...TABLE_SKIN_IDS], backs: [...CARD_BACK_IDS] });
        assert.equal(res.body.tableSkin, 'pubWood');
        assert.equal(res.body.cardBack, 'hollandPub');
    });

    test('a saved choice that is locked now is the default, without an error', async () => {
        const profile = { table_skin: 'pubWood', card_back: 'green' };
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ games: 2, profile });
        const res = fakeRes();
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.tableSkin, null);
        assert.equal(res.body.cardBack, null);
        mock.restoreAll();
        // Everything free again: the choice is still there.
        setSwitches({ LOOKS_FREE: '1' });
        fakeDb({ games: 2, profile });
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.equal(res.body.tableSkin, 'pubWood');
        assert.equal(res.body.cardBack, 'green');
    });

    for (const env of [{}, { LOOKS_FREE: '1' }, { PAID_LOOKS_FREE: '1' }]) {
        test(`free (${JSON.stringify(env)}): a new player gets every look, also in the fields the first apps read`, async () => {
            setSwitches(env);
            fakeDb({ games: 0 });
            const res = fakeRes();
            await getMyLooks({ auth: {}, userId: 1 }, res);
            assert.equal(res.body.games, 0);
            assert.equal(res.body.allFree, true);
            // The published app picks from `unlocked` and labels the paid looks by `paidFree`.
            assert.equal(res.body.paidFree, true);
            assert.deepEqual(res.body.unlocked, { tables: [...TABLE_SKIN_IDS], backs: [...CARD_BACK_IDS] });
        });
    }
});

describe('PUT /api/users/me/looks', () => {
    let anna;
    beforeEach(() => {
        setSwitches({ LOOKS_FREE: '0' });
        anna = { id: 's1', data: { user: { id: 1, username: 'anna', isGuest: false, avatar: null, cardBack: null } } };
        modifyRooms({
            1: { name: 'r1', owner: 'anna', players: [{ username: 'anna', socketId: 's1', avatar: null, cardBack: null }, { username: 'bob', socketId: 's2', avatar: null, cardBack: 'blue' }] },
        });
    });
    afterEach(() => {
        mock.restoreAll();
        restoreSwitches();
    });

    test('guests are refused', async () => {
        const res = fakeRes();
        await setMyLooks({ auth: { guest: true }, userId: 5, body: { tableSkin: 'garden' } }, res);
        assert.equal(res.statusCode, 403);
    });

    test('a locked look is refused and nothing is saved', async () => {
        const { saved } = fakeDb({ games: 9 });
        const res = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { cardBack: 'hollandPub' } }, res);
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.message, 'This look is locked.');
        assert.deepEqual(saved, []);
    });

    test('an unknown look is refused', async () => {
        const { saved } = fakeDb({ games: 50 });
        const res = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { tableSkin: 'disco' } }, res);
        assert.equal(res.statusCode, 400);
        assert.deepEqual(saved, []);
    });

    test('an unlocked look is saved (only the given column) and answered', async () => {
        const { saved } = fakeDb({ games: 12 });
        const res = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { tableSkin: 'oilcloth' } }, res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(saved, [{ user_id: 1, table_skin: 'oilcloth' }]);
        assert.equal(res.body.tableSkin, 'oilcloth');
        assert.equal(res.body.games, 12);
        assert.equal(roomsList[1].players[0].cardBack, null, 'a table skin is for your own screen only');
    });

    test('a paid look: refused for a new player, saved for a tester who owns it', async () => {
        const { saved } = fakeDb({ games: 50 });
        const refused = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { tableSkin: 'pubWood' } }, refused);
        assert.equal(refused.statusCode, 403);
        assert.equal(refused.body.message, 'This look is locked.');
        assert.deepEqual(saved, []);
        mock.restoreAll();

        const tester = fakeDb({ games: 0, items: ['table:pubWood'] });
        const res = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { tableSkin: 'pubWood' } }, res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(tester.saved, [{ user_id: 1, table_skin: 'pubWood' }]);
        assert.equal(res.body.tableSkin, 'pubWood');
    });

    test('a new card back reaches the room at once', async () => {
        fakeDb({ games: 10 });
        const res = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { cardBack: 'hollandPub' } }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.cardBack, 'hollandPub');
        assert.deepEqual(
            roomsList[1].players.map(player => player.cardBack),
            ['hollandPub', 'blue'],
        );
    });

    test('while every look is free, a new player can pick a look that needs 10 games, and a paid one', async () => {
        setSwitches({ LOOKS_FREE: '1' });
        const { saved } = fakeDb({ games: 0 });
        for (const body of [{ cardBack: 'hollandPub' }, { tableSkin: 'pubWood' }]) {
            const res = fakeRes();
            await setMyLooks({ auth: {}, userId: 1, body }, res);
            assert.equal(res.statusCode, 200, JSON.stringify(body));
        }
        assert.deepEqual(saved, [
            { user_id: 1, card_back: 'hollandPub' },
            { user_id: 1, table_skin: 'pubWood' },
        ]);
    });
});

describe('getCardBackSafe (the card back a connecting player brings to the rooms)', () => {
    const anna = { id: 1, username: 'anna', createdAt: CREATED };
    afterEach(() => {
        mock.restoreAll();
        restoreSwitches();
    });

    test('a locked back is left out; an owned, earned or default one stays', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        for (const [setup, expected] of [
            [{ games: 2, profile: { card_back: 'hollandPub' } }, null],
            [{ games: 10, profile: { card_back: 'hollandPub' } }, 'hollandPub'],
            // Paid: games never unlock it.
            [{ games: 500, profile: { card_back: 'green' } }, null],
            [{ items: ['back:green'], profile: { card_back: 'green' } }, 'green'],
            [{ profile: { card_back: 'blue' } }, 'blue'],
            [{ profile: null }, null],
        ]) {
            fakeDb(setup);
            assert.equal(await getCardBackSafe(anna), expected, JSON.stringify(setup));
            mock.restoreAll();
        }
        setSwitches({ LOOKS_FREE: '1' });
        fakeDb({ profile: { card_back: 'green' } });
        assert.equal(await getCardBackSafe(anna), 'green');
    });

    test('a failing database never blocks connecting', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ profile: { card_back: 'green' } });
        mock.method(db.user_item, 'findAll', async () => Promise.reject(new Error('down')));
        mock.method(console, 'log', () => {});
        assert.equal(await getCardBackSafe(anna), null);
    });
});

describe('card backs in the room player data', () => {
    test("roomPlayer carries the user's card back (null for guests and no choice)", () => {
        assert.deepEqual(roomPlayer({ id: 's1', data: { user: { avatar: 'fox', cardBack: 'green' } } }, 'anna'), {
            username: 'anna',
            socketId: 's1',
            avatar: 'fox',
            cardBack: 'green',
        });
        assert.equal(roomPlayer({ id: 's2', data: { user: { isGuest: true } } }, 'g').cardBack, null);
    });

    test("applyLooksChange updates the user's entries and sockets, not a guest's", () => {
        const alice = { id: 's1', data: { user: { id: 7, username: 'alice', isGuest: false, cardBack: null } } };
        const guest = { id: 's2', data: { user: { id: 7, username: 'g', isGuest: true, cardBack: null } } };
        const emitted = [];
        const io = {
            of: () => ({ sockets: new Map([alice, guest].map(socket => [socket.id, socket])) }),
            emit: (...args) => emitted.push(args),
            except: () => io,
            to: () => ({ emit: (...args) => emitted.push(args) }),
        };
        modifyRooms({
            1: { name: 'r1', owner: 'alice', players: [{ username: 'alice', socketId: 's1', cardBack: null }, { username: 'g', socketId: 's2', cardBack: null }] },
            2: { name: 'r2', owner: 'bob', players: [{ username: 'bob', socketId: 's3', cardBack: 'blue' }] },
        });
        assert.equal(applyLooksChange(7, 'alice', 'hollandPub', io), true);
        assert.deepEqual(roomsList[1].players.map(player => player.cardBack), ['hollandPub', null]);
        assert.equal(roomsList[2].players[0].cardBack, 'blue');
        assert.equal(alice.data.user.cardBack, 'hollandPub');
        assert.equal(guest.data.user.cardBack, null);
        assert.ok(emitted.length > 0, 'the rooms were sent');
    });
});
