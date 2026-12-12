import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { CARD_BACK_IDS, TABLE_SKIN_IDS } from '@dutch-pub/shared';

import { getMyLooks, setMyLooks } from '../../src/controllers/looks.controller.js';
import { countGames, looksFree, parseLooksUpdate } from '../../src/looks.js';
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
        assert.deepEqual(parseLooksUpdate({ tableSkin: 'felt', cardBack: 'hollandPub' }, progress(10)), {
            update: { tableSkin: 'felt', cardBack: 'hollandPub' },
        });
        assert.deepEqual(parseLooksUpdate({ tableSkin: null, cardBack: null }, progress(0)), { update: { tableSkin: null, cardBack: null } });
    });

    test('refuses locked looks (10 finished games)', () => {
        for (const body of [{ tableSkin: 'felt' }, { tableSkin: 'oilcloth' }, { cardBack: 'green' }, { cardBack: 'charcoal' }, { cardBack: 'hollandPub' }]) {
            assert.deepEqual(parseLooksUpdate(body, progress(9)), { status: 403, error: 'This look is locked.' }, JSON.stringify(body));
        }
        // One locked field refuses the whole update.
        assert.equal(parseLooksUpdate({ tableSkin: 'garden', cardBack: 'green' }, progress(3)).status, 403);
    });

    test('paid looks need buying; seasonal ones need games with friends', () => {
        const rules = { tableSkin: { garden: 'default', felt: 'paid' }, cardBack: { red: 'default', green: { season: 'winter', friendGames: 3 } } };
        assert.equal(parseLooksUpdate({ tableSkin: 'felt' }, progress(500, 50), rules).status, 403);
        assert.equal(parseLooksUpdate({ cardBack: 'green' }, progress(40, 2), rules).status, 403);
        assert.deepEqual(parseLooksUpdate({ cardBack: 'green' }, progress(3, 3), rules), { update: { cardBack: 'green' } });
        // The real paid looks (added after the first release).
        for (const tableSkin of ['oilclothFlowers', 'pubWood']) assert.equal(parseLooksUpdate({ tableSkin }, progress(500)).status, 403);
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

/**
 * The database as the looks endpoints use it: anna (id 1) with `games` played games (a game with
 * her friend bob among them when `withFriend`), her saved profile, and what was saved.
 */
const fakeDb = ({ games = 0, withFriend = false, profile = null } = {}) => {
    const saved = [];
    const played = [
        ...Array.from({ length: games }, (_, i) => ({ players: withFriend && i === 0 ? 'anna,bob' : `anna,stranger${i}` })),
        { players: 'bob,cecil' },
    ];
    mock.method(db.user, 'findByPk', async id => (id === 1 ? { id: 1, username: 'anna' } : null));
    mock.method(db.played_game, 'findAll', async () => played);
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

    test('switched off, 10 games unlock the first release (not the paid looks); saved choices come back (unknown ids as null)', async () => {
        setSwitches({ LOOKS_FREE: '0' });
        fakeDb({ games: 10, profile: { table_skin: 'felt', card_back: 'retired-back' } });
        const res = fakeRes();
        await getMyLooks({ auth: {}, userId: 1 }, res);
        assert.deepEqual(res.body.unlocked, { tables: ['garden', 'felt', 'oilcloth'], backs: [...CARD_BACK_IDS] });
        assert.equal(res.body.tableSkin, 'felt');
        assert.equal(res.body.cardBack, null);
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

    test('a new card back reaches the room at once', async () => {
        fakeDb({ games: 10 });
        const res = fakeRes();
        await setMyLooks({ auth: {}, userId: 1, body: { cardBack: 'charcoal' } }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.cardBack, 'charcoal');
        assert.deepEqual(
            roomsList[1].players.map(player => player.cardBack),
            ['charcoal', 'blue'],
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
