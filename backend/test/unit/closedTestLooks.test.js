import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { CLOSED_TEST_LOOKS } from '@dutch-pub/shared';

import { deleteAccount } from '../../src/account.js';
import { GRANT_TASK, grantClosedTestLooks } from '../../src/closedTestLooks.js';
import { CLOSED_TEST } from '../../src/looks.js';
import db from '../../src/models/index.js';

const savedSwitches = { LOOKS_FREE: process.env.LOOKS_FREE, PAID_LOOKS_FREE: process.env.PAID_LOOKS_FREE };
const setLooksFree = value => {
    delete process.env.PAID_LOOKS_FREE;
    if (value === undefined) delete process.env.LOOKS_FREE;
    else process.env.LOOKS_FREE = value;
};

/**
 * The tables the grant uses, in memory: users (`ids`), `items` and done `tasks`. A transaction that
 * throws puts everything back, as the real database does. `crashAt`: the n-th INSERT of looks fails.
 */
const fakeTables = (ids = []) => {
    const tables = { users: ids.map(id => ({ id })), items: [], tasks: [], crashAt: 0 };
    let inserts = 0;
    let open = null;
    const inTransaction = options => assert.equal(options?.transaction, open, 'in the transaction');
    mock.method(db.sequelize, 'transaction', async job => {
        const before = { items: [...tables.items], tasks: [...tables.tasks] };
        open = {};
        try {
            return await job(open);
        } catch (error) {
            Object.assign(tables, before);
            throw error;
        } finally {
            open = null;
        }
    });
    mock.method(db.one_time_task, 'findByPk', async name => (tables.tasks.includes(name) ? { name } : null));
    mock.method(db.one_time_task, 'create', async ({ name }, options) => {
        inTransaction(options);
        if (tables.tasks.includes(name)) throw Object.assign(new Error('Validation error'), { name: 'SequelizeUniqueConstraintError' });
        tables.tasks.push(name);
    });
    mock.method(db.user, 'findAll', async options => {
        inTransaction(options);
        return tables.users;
    });
    mock.method(db.user_item, 'bulkCreate', async (rows, options) => {
        inTransaction(options);
        assert.equal(options.ignoreDuplicates, true);
        inserts += 1;
        if (inserts === tables.crashAt) throw new Error('connection lost');
        for (const row of rows) {
            if (!tables.items.some(other => other.user_id === row.user_id && other.item === row.item)) tables.items.push(row);
        }
    });
    tables.ownedBy = id => tables.items.filter(row => row.user_id === id).map(row => row.item);
    return tables;
};

describe('the end of the closed test: grantClosedTestLooks', () => {
    beforeEach(() => mock.method(console, 'log', () => {}));
    afterEach(() => {
        mock.restoreAll();
        setLooksFree(savedSwitches.LOOKS_FREE);
        if (savedSwitches.PAID_LOOKS_FREE !== undefined) process.env.PAID_LOOKS_FREE = savedSwitches.PAID_LOOKS_FREE;
    });

    test('nothing happens while every look is free', async () => {
        const tables = fakeTables([1, 2]);
        for (const on of [undefined, '1']) {
            setLooksFree(on);
            assert.equal(await grantClosedTestLooks(), null);
        }
        assert.deepEqual([tables.items, tables.tasks], [[], []]);
    });

    test('the first start with LOOKS_FREE off gives every account every look of the test, and logs only how many', async () => {
        const tables = fakeTables([1, 2, 7]);
        setLooksFree('0');
        assert.equal(await grantClosedTestLooks(), 3);
        for (const id of [1, 2, 7]) assert.deepEqual(tables.ownedBy(id), [...CLOSED_TEST_LOOKS]);
        assert.ok(tables.items.every(row => row.source === CLOSED_TEST));
        assert.deepEqual(tables.tasks, [GRANT_TASK]);
        assert.deepEqual(
            console.log.mock.calls.map(call => call.arguments.join(' ')),
            ['Closed test over: 3 account(s) keep its 10 looks for good.'],
        );
    });

    test('only once: accounts made later get nothing, also after LOOKS_FREE went on and off again', async () => {
        const tables = fakeTables([1]);
        setLooksFree('0');
        await grantClosedTestLooks();
        tables.users.push({ id: 2 });
        assert.equal(await grantClosedTestLooks(), null);
        setLooksFree('1');
        assert.equal(await grantClosedTestLooks(), null);
        tables.users.push({ id: 3 });
        setLooksFree('0');
        assert.equal(await grantClosedTestLooks(), null);
        assert.deepEqual([tables.ownedBy(2), tables.ownedBy(3)], [[], []]);
        assert.equal(tables.items.length, CLOSED_TEST_LOOKS.length);
    });

    test('a database without accounts counts as done too', async () => {
        const tables = fakeTables([]);
        setLooksFree('0');
        assert.equal(await grantClosedTestLooks(), 0);
        assert.deepEqual(tables.tasks, [GRANT_TASK]);
        tables.users.push({ id: 1 });
        assert.equal(await grantClosedTestLooks(), null);
        assert.deepEqual(tables.items, []);
    });

    test('a crash halfway leaves nothing behind and stops the start; the next start does it all', async () => {
        const ids = Array.from({ length: 450 }, (_, i) => i + 1);
        const tables = fakeTables(ids);
        tables.crashAt = 2;
        setLooksFree('0');
        await assert.rejects(grantClosedTestLooks(), /connection lost/);
        assert.deepEqual([tables.items, tables.tasks], [[], []]);
        assert.equal(await grantClosedTestLooks(), 450);
        assert.equal(tables.items.length, 450 * CLOSED_TEST_LOOKS.length);
    });

    test('a second server starting at the same moment leaves it to the first', async () => {
        const tables = fakeTables([1]);
        setLooksFree('0');
        // Both saw no row; the other one wrote it first.
        tables.tasks.push(GRANT_TASK);
        db.one_time_task.findByPk.mock.mockImplementation(async () => null);
        assert.equal(await grantClosedTestLooks(), null);
        assert.deepEqual(tables.items, []);
    });
});

describe('deleting an account', () => {
    afterEach(() => mock.restoreAll());

    test("deletes its looks too, in the same transaction as the account", async () => {
        const transaction = {};
        const destroyed = [];
        mock.method(db.sequelize, 'transaction', async job => job(transaction));
        mock.method(db.played_game, 'findAll', async () => []);
        for (const name of ['refresh_token', 'password_reset', 'user_profile', 'user_item', 'friendship', 'user_block', 'direct_message', 'warning', 'user_mute', 'user', 'push_token']) {
            mock.method(db[name], 'destroy', async options => destroyed.push({ name, ...options }));
        }
        const { status } = await deleteAccount({ id: 42, username: 'anna' }, undefined, null, { confirmedByGoogle: true });
        assert.equal(status, 204);
        assert.deepEqual(destroyed.filter(({ name }) => name === 'user_item'), [{ name: 'user_item', where: { user_id: 42 }, transaction }]);
        assert.ok(destroyed.some(({ name }) => name === 'user'));
    });
});
