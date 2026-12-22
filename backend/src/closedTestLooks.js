// The end of the closed test: every account that exists then keeps every look released during the
// test (`CLOSED_TEST_LOOKS` in packages/shared, the paid ones too) for good, in `user_items`.
import { CLOSED_TEST_LOOKS } from '@dutch-pub/shared';

import { CLOSED_TEST, looksFree } from './looks.js';
import db from './models/index.js';

/** The row in `one_time_tasks` that says the looks were given out. */
export const GRANT_TASK = 'closed-test-looks';

/** Accounts per INSERT (each adds a row per look). */
const BATCH = 200;

/**
 * Gives the closed test's looks to every account, once: on the first server start with LOOKS_FREE
 * off. Called before the server listens, so nobody can register in between. The looks and the
 * "done" row are written together or not at all: a crash halfway leaves nothing, and the next
 * start does it again. Once the row is there, accounts made later never get them, even if there
 * were no accounts at the time, or LOOKS_FREE goes on and off again. Returns the number of
 * accounts that got them, or null when there was nothing to do. An error must stop the start:
 * going on would let new players register before the testers have their looks.
 */
export const grantClosedTestLooks = async () => {
    if (looksFree()) return null;
    if (await db.one_time_task.findByPk(GRANT_TASK)) return null;
    let accounts;
    try {
        accounts = await db.sequelize.transaction(async transaction => {
            // First, so a second server starting at the same moment waits here, then fails on the same name.
            await db.one_time_task.create({ name: GRANT_TASK }, { transaction });
            const users = await db.user.findAll({ attributes: ['id'], raw: true, transaction });
            for (let i = 0; i < users.length; i += BATCH) {
                const rows = users.slice(i, i + BATCH).flatMap(({ id }) => CLOSED_TEST_LOOKS.map(item => ({ user_id: id, item, source: CLOSED_TEST })));
                // A look somebody already owns stays as it is.
                await db.user_item.bulkCreate(rows, { transaction, ignoreDuplicates: true });
            }
            return users.length;
        });
    } catch (error) {
        // The other server has done it.
        if (error.name === 'SequelizeUniqueConstraintError') return null;
        throw error;
    }
    console.log(`Closed test over: ${accounts} account(s) keep its ${CLOSED_TEST_LOOKS.length} looks for good.`);
    return accounts;
};
