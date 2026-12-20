import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { SEARCH_MIN_CHARS } from '@dutch-pub/shared';

import {
    forgetOldFriendRequests,
    FRIEND_REQUESTS_PER_DAY,
    FRIEND_REQUESTS_PER_DAY_NEW_ACCOUNT,
    FRIEND_REQUESTS_PER_HOUR,
    SEARCHES_PER_MINUTE,
} from '../../src/friendLimits.js';
import { addFriend, friends, removeFriend, searchPlayers } from '../../src/friends.js';
import db from '../../src/models/index.js';

const { Op } = db.Sequelize;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TOO_MANY = 'You have sent many friend requests. Please try again later.';

// The counts are kept per user id for the whole run: every test has its own user.
let nextId = 1000;
let me;
/** The friendship rows, and the users besides `me` (`p<id>`: anyone; `p404` doesn't exist). */
let rows;
let accountCreatedAt;
let language;

const between = (row, a, b) => (row.user_id === a && row.friend_id === b) || (row.user_id === b && row.friend_id === a);

/** A small stand-in for the tables `addFriend` and `removeFriend` use. */
const fakeDatabase = () => {
    mock.method(db.user, 'findOne', async ({ where: { username } }) => {
        const id = Number(/^p(\d+)$/.exec(username)?.[1]);
        return id && id !== 404 ? { id, username } : null;
    });
    mock.method(db.user, 'findByPk', async () => ({ createdAt: accountCreatedAt }));
    mock.method(db.user, 'findAll', async () => []);
    mock.method(db.user_block, 'count', async () => 0);
    mock.method(db.user_block, 'findAll', async () => []);
    mock.method(db.friendship, 'findAll', async () => []);
    mock.method(db.friendship, 'findOne', async ({ where }) => {
        const [{ user_id: a, friend_id: b }] = where[Op.or];
        return rows.find(row => between(row, a, b)) ?? null;
    });
    mock.method(db.friendship, 'count', async () => 0);
    mock.method(db.friendship, 'create', async ({ user_id, friend_id }) => {
        if (rows.some(row => row.user_id === user_id && row.friend_id === friend_id)) throw new db.Sequelize.UniqueConstraintError({});
        const row = { user_id, friend_id, accepted: false, update: async change => Object.assign(row, change) };
        rows.push(row);
        return row;
    });
    mock.method(db.friendship, 'destroy', async ({ where }) => {
        const [{ user_id: a, friend_id: b }] = where[Op.or];
        rows = rows.filter(row => !between(row, a, b));
    });
    mock.method(db.push_token, 'findOne', async () => (language ? { language } : null));
};

/** `me` asks `count` players never asked before; resolves with the errors (null: sent). */
let nextPlayer = 1;
const ask = async count => {
    const errors = [];
    for (let i = 0; i < count; i += 1) {
        if (nextPlayer === 404) nextPlayer += 1;
        errors.push((await addFriend(me, `p${nextPlayer++}`)).error ?? null);
    }
    return errors;
};
const sent = count => Array(count).fill(null);

beforeEach(() => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-20T12:00:00Z') });
    nextId += 1;
    nextPlayer = 1;
    me = { id: nextId * 1000, username: 'me' };
    rows = [];
    language = null;
    accountCreatedAt = new Date(Date.now() - 30 * DAY);
    fakeDatabase();
});
afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
});

describe('friend requests per account', () => {
    test('an hour, then the window passes; refused tries do not make the wait longer', async () => {
        assert.deepEqual(await ask(FRIEND_REQUESTS_PER_HOUR), sent(FRIEND_REQUESTS_PER_HOUR));
        assert.deepEqual(await ask(1), [TOO_MANY]);
        // Trying on and on up to the last moment.
        for (let minute = 0; minute < 59; minute += 1) {
            mock.timers.tick(MINUTE);
            assert.deepEqual(await ask(1), [TOO_MANY]);
        }
        mock.timers.tick(MINUTE);
        assert.deepEqual(await ask(1), [null]);
        assert.equal(rows.length, FRIEND_REQUESTS_PER_HOUR + 1, 'nothing was created for the refused ones');
    });

    test('a sliding hour: not twice as many around the end of a window', async () => {
        await ask(1);
        mock.timers.tick(59 * MINUTE);
        await ask(FRIEND_REQUESTS_PER_HOUR - 1);
        mock.timers.tick(MINUTE);
        assert.deepEqual(await ask(2), [null, TOO_MANY]);
    });

    test('a day', async () => {
        await ask(FRIEND_REQUESTS_PER_HOUR);
        mock.timers.tick(2 * HOUR);
        const rest = FRIEND_REQUESTS_PER_DAY - FRIEND_REQUESTS_PER_HOUR;
        assert.deepEqual(await ask(rest), sent(rest));
        mock.timers.tick(2 * HOUR);
        assert.deepEqual(await ask(1), [TOO_MANY]);
        mock.timers.tick(20 * HOUR);
        assert.deepEqual(await ask(1), [null], 'a day after the first ones');
    });

    test('an account younger than a day: fewer a day, until it is a day old', async () => {
        accountCreatedAt = new Date(Date.now() - HOUR);
        assert.deepEqual(await ask(FRIEND_REQUESTS_PER_DAY_NEW_ACCOUNT), sent(FRIEND_REQUESTS_PER_DAY_NEW_ACCOUNT));
        mock.timers.tick(22 * HOUR);
        assert.deepEqual(await ask(1), [TOO_MANY], '23 hours old');
        mock.timers.tick(HOUR);
        assert.deepEqual(await ask(1), [null], 'a day old');
    });

    test('each account has its own count', async () => {
        await ask(FRIEND_REQUESTS_PER_HOUR);
        me = { id: me.id + 1, username: 'other' };
        assert.deepEqual(await ask(1), [null]);
    });

    test("what doesn't count: saying yes, friends already, asked already, unknown names, yourself", async () => {
        const asker = 500;
        rows.push({ user_id: asker, friend_id: me.id, accepted: false, update(change) { Object.assign(this, change); } });
        assert.equal((await addFriend(me, `p${asker}`)).accepted, true);
        await ask(1);
        for (let i = 0; i < 30; i += 1) {
            assert.equal((await addFriend(me, `p${asker}`)).error, 'You are friends already.');
            assert.equal((await addFriend(me, 'p1')).error, 'You have asked them already.');
            assert.equal((await addFriend(me, 'p404')).error, 'No user with this username found.');
            assert.equal((await addFriend(me, `p${me.id}`)).error, 'You cannot add yourself.');
        }
        assert.deepEqual(await ask(FRIEND_REQUESTS_PER_HOUR), [...sent(FRIEND_REQUESTS_PER_HOUR - 1), TOO_MANY]);
    });

    test('saying yes works over the limit too', async () => {
        await ask(FRIEND_REQUESTS_PER_HOUR);
        rows.push({ user_id: 500, friend_id: me.id, accepted: false, update(change) { Object.assign(this, change); } });
        assert.equal((await addFriend(me, 'p500')).accepted, true);
    });

    test('taking a request back and asking again uses up the limit', async () => {
        for (let i = 0; i < FRIEND_REQUESTS_PER_HOUR; i += 1) {
            assert.equal((await addFriend(me, 'p1')).error, undefined);
            await removeFriend(me, 'p1');
        }
        assert.equal((await addFriend(me, 'p1')).error, TOO_MANY);
    });

    test('several at the same moment: only as many as are left', async () => {
        await ask(FRIEND_REQUESTS_PER_HOUR - 1);
        const answers = await Promise.all(['p101', 'p102', 'p103'].map(name => addFriend(me, name)));
        assert.equal(answers.filter(answer => !answer.error).length, 1);
        assert.equal(rows.length, FRIEND_REQUESTS_PER_HOUR);
    });

    test('a double tap counts once, and a failed request not at all', async () => {
        const answers = await Promise.all([addFriend(me, 'p101'), addFriend(me, 'p101')]);
        assert.deepEqual(answers.map(answer => answer.error ?? null).sort(), ['You have asked them already.', null].sort());
        const create = db.friendship.create;
        mock.method(db.friendship, 'create', async () => {
            throw new Error('database gone');
        });
        await assert.rejects(addFriend(me, 'p102'));
        mock.method(db.friendship, 'create', create);
        assert.deepEqual(await ask(FRIEND_REQUESTS_PER_HOUR), [...sent(FRIEND_REQUESTS_PER_HOUR - 1), TOO_MANY]);
    });

    test("the refusal comes in the phone's language, English when it is unknown", async () => {
        await ask(FRIEND_REQUESTS_PER_HOUR);
        language = 'hu';
        assert.deepEqual(await ask(1), ['Sok barátjelölést küldtél. Próbáld újra később.']);
        mock.method(db.push_token, 'findOne', async () => {
            throw new Error('database gone');
        });
        assert.deepEqual(await ask(1), [TOO_MANY]);
    });

    test('old entries are forgotten', async () => {
        mock.timers.tick(10 * DAY);
        forgetOldFriendRequests();
        await ask(1);
        assert.equal(forgetOldFriendRequests(), 1);
        mock.timers.tick(DAY);
        assert.equal(forgetOldFriendRequests(), 0);
    });
});

/** A connected socket of user `user` with the handlers of `friends`; `send` runs one. */
const connect = user => {
    const handlers = {};
    const answers = [];
    const socket = {
        connected: true,
        data: { user },
        on: (event, handler) => (handlers[event] = handler),
        emit: (event, payload) => answers.push([event, payload]),
    };
    let onConnection;
    friends({ on: (_, handler) => (onConnection = handler), of: () => ({ sockets: new Map([['s', socket]]) }) });
    onConnection(socket);
    return { answers, send: (event, ...args) => handlers[event](...args) };
};

describe('searching players', () => {
    const anna = { id: 1, username: 'Anna' };

    test(`nobody under ${SEARCH_MIN_CHARS} characters, without asking the database`, async () => {
        const find = mock.method(db.user, 'findAll', async () => [anna]);
        // Two emoji are four UTF-16 units, but two characters.
        for (const short of ['', '   ', 'a', 'an', ' an ', '😀😀', undefined, null, 7, {}]) assert.deepEqual(await searchPlayers(me.id, short), []);
        assert.equal(find.mock.callCount(), 0);
    });

    test('3 characters are enough', async () => {
        mock.method(db.user_profile, 'findAll', async () => []);
        for (const text of ['ann', ' ann ', '王小明', '😀😀😀']) {
            mock.method(db.user, 'findAll', async ({ where }) => (where.id?.[Op.notIn].includes(anna.id) ? [] : [anna]));
            assert.deepEqual((await searchPlayers(me.id, text)).map(player => player.username), ['Anna'], text);
        }
    });

    test('older apps asking with an empty text get an empty answer, never an error', async () => {
        const { send, answers } = connect({ ...me, isGuest: false });
        for (let i = 0; i < SEARCHES_PER_MINUTE + 5; i += 1) await send('search-players', '');
        assert.deepEqual(answers.at(-1), ['players-found', { query: '', players: [] }]);
        // Nor do they use up the searches.
        await send('search-players', 'ann');
        assert.deepEqual(answers.at(-1), ['players-found', { query: 'ann', players: [] }]);
    });

    test('too many searches: a quiet empty answer, also after reconnecting, until the minute is over', async () => {
        const first = connect({ ...me, isGuest: false });
        // The fastest the app can ask: every half second.
        for (let i = 0; i < SEARCHES_PER_MINUTE; i += 1) {
            await first.send('search-players', 'ann');
            assert.equal(first.answers.at(-1)[1].limited, undefined);
            if (i < SEARCHES_PER_MINUTE - 1) mock.timers.tick(500);
        }
        const again = connect({ ...me, isGuest: false });
        await again.send('search-players', 'ann');
        assert.deepEqual(again.answers, [['players-found', { query: 'ann', players: [], limited: true }]]);
        mock.timers.tick(500);
        await again.send('search-players', 'ann');
        assert.deepEqual(again.answers.at(-1), ['players-found', { query: 'ann', players: [] }]);
    });

    test('the limit on requests reaches the app as a refusal', async () => {
        await ask(FRIEND_REQUESTS_PER_HOUR);
        const { send, answers } = connect({ ...me, isGuest: false });
        await send('add-friend', 'p300');
        assert.deepEqual(answers, [['action-rejected', TOO_MANY]]);
    });
});
