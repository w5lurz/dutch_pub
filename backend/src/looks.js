// Looks of registered users (table `user_profiles`): the table skin they see on their own screen
// and the card back everyone sees on their cards. Ids and unlock rules come from packages/shared
// (looks.ts), so the app shows the same locks the server checks. A look is unlocked when its rule
// is met (worked out from the played games each time) or the player owns it (table `user_items`:
// the testers' looks, closedTestLooks.js; later purchases).
import { Op } from 'sequelize';
import {
    backItem,
    CARD_BACK_UNLOCKS,
    isCardBackId,
    isTableSkinId,
    isUnlocked,
    lookRules,
    TABLE_SKIN_UNLOCKS,
    tableItem,
    unlockedLooks,
} from '@dutch-pub/shared';

import db from './models/index.js';

const User = db.user;
const Friendship = db.friendship;
const UserProfile = db.user_profile;
const PlayedGame = db.played_game;
const UserItem = db.user_item;

/** `user_items.source` of the looks the testers keep (closedTestLooks.js). */
export const CLOSED_TEST = 'closed-test';

const OFF = ['0', 'false', 'off', 'no'];

/**
 * Whether every look is free for everyone with an account (the closed test): the server setting
 * LOOKS_FREE, on unless set to 0 / false / off / no. Off: the unlock rules count (10 games, paid),
 * and the accounts of the first start with it off keep the test's looks (closedTestLooks.js).
 * PAID_LOOKS_FREE is its old name, still read when LOOKS_FREE is not set (or blank), so an
 * existing server config keeps working.
 */
export const looksFree = () => {
    const [value = ''] = [process.env.LOOKS_FREE, process.env.PAID_LOOKS_FREE].map(v => String(v ?? '').trim().toLowerCase()).filter(Boolean);
    return !OFF.includes(value);
};

/** The usernames in a played game's `players` (comma-separated). */
const playersOf = game => String(game.players ?? '').split(',').filter(Boolean);

/**
 * When a played game was finished, in ms; null for the games from before the server wrote
 * `game_date` (2026-12-20): those were all played during the closed test.
 */
const finishedAt = game => (game.game_date ? new Date(game.game_date).getTime() : null);

/**
 * From played games (`{ players, game_date }` rows): how many `username` finished, and how many of
 * them had at least one of `friendNames` at the table. Games with bots are never recorded, so a
 * bot-only table counts for neither.
 * Only games finished after `since` (ms) count. A game of that very second doesn't: the database
 * keeps whole seconds, and nobody finishes a game in the second they signed up. Games without a
 * date count only with `undated`.
 */
export const countGames = (games, username, friendNames = [], { since = 0, undated = true } = {}) => {
    const friends = new Set(friendNames);
    let count = 0;
    let withFriends = 0;
    for (const game of games) {
        const players = playersOf(game);
        if (!players.includes(username)) continue;
        const finished = finishedAt(game);
        if (finished === null ? !undated : finished <= since) continue;
        count += 1;
        if (players.some(player => player !== username && friends.has(player))) withFriends += 1;
    }
    return { games: count, friendGames: withFriends };
};

/**
 * `{ games, friendGames, counts }` (`LooksProgress`) of a player whose account was made at
 * `createdAt`. Games from before don't count: a played game stores only names, so they belong to
 * whoever had the name earlier (a guest, a deleted account). `fromTest`: the account is from the
 * closed test, so games without a date may be theirs and count too. A look with a `released` day
 * counts only the games after it. `rules`: tests pass their own.
 */
export const countProgress = (games, username, friendNames, { createdAt, fromTest = false }, rules = lookRules()) => {
    const made = new Date(createdAt).getTime();
    const total = countGames(games, username, friendNames, { since: made, undated: fromTest });
    const counts = {};
    for (const { item, rule } of rules) {
        if (typeof rule === 'string') continue;
        const count = rule.released
            ? countGames(games, username, friendNames, { since: Math.max(made, Date.parse(rule.released)), undated: false })
            : total;
        counts[item] = 'games' in rule ? count.games : count.friendGames;
    }
    return { ...total, counts };
};

/** `LooksProgress` (packages/shared) of registered user `user` (`{ id, username, createdAt }`). */
export const looksProgressOf = async user => {
    const [games, items, rows] = await Promise.all([
        // LIKE finds candidates (also "anna" in "annabel"); countGames checks the exact names.
        PlayedGame.findAll({ where: { players: { [Op.like]: `%${user.username}%` } }, attributes: ['players', 'game_date'], raw: true }),
        UserItem.findAll({ where: { user_id: user.id }, attributes: ['item', 'source'], raw: true }),
        // Accepted friends (as friends.js's friendIdsOf; not imported: socketAuth uses this module, friends.js uses socketAuth).
        Friendship.findAll({
            where: { accepted: true, [Op.or]: [{ user_id: user.id }, { friend_id: user.id }] },
            attributes: ['user_id', 'friend_id'],
            raw: true,
        }),
    ]);
    const friendIds = rows.map(row => (row.user_id === user.id ? row.friend_id : row.user_id));
    const friends = friendIds.length ? await User.findAll({ where: { id: friendIds }, attributes: ['username'], raw: true }) : [];
    const allFree = looksFree();
    return {
        ...countProgress(
            games,
            user.username,
            friends.map(friend => friend.username),
            // While every look is free the test is still on, so the account is from it too.
            { createdAt: user.createdAt, fromTest: allFree || items.some(({ source }) => source === CLOSED_TEST) },
        ),
        allFree,
        owned: items.map(({ item }) => item),
    };
};

/** The saved choices of user `userId`, locked or not (`usableLooks`); unknown ids: null. */
export const getSavedLooks = async userId => {
    const profile = await UserProfile.findByPk(userId, { attributes: ['table_skin', 'card_back'], raw: true });
    return {
        tableSkin: isTableSkinId(profile?.table_skin) ? profile.table_skin : null,
        cardBack: isCardBackId(profile?.card_back) ? profile.card_back : null,
    };
};

/**
 * Of the saved choices, the ones `progress` unlocks; null (the default) for a locked one, e.g.
 * picked while every look was free by an account that doesn't keep them. The saved choice stays in
 * the database: it is back once the look is unlocked.
 */
export const usableLooks = ({ tableSkin, cardBack }, progress) => ({
    tableSkin: tableSkin && isUnlocked(tableItem(tableSkin), TABLE_SKIN_UNLOCKS[tableSkin], progress) ? tableSkin : null,
    cardBack: cardBack && isUnlocked(backItem(cardBack), CARD_BACK_UNLOCKS[cardBack], progress) ? cardBack : null,
});

/**
 * The chosen card back of user `user` (`{ id, username, createdAt }`) for the room lists (null: none,
 * or locked); null on any failure (it must not block joining).
 */
export const getCardBackSafe = async user => {
    try {
        const saved = await getSavedLooks(user.id);
        // On every connection: the games are only counted for a back that needs them.
        if (!saved.cardBack || CARD_BACK_UNLOCKS[saved.cardBack] === 'default' || looksFree()) return saved.cardBack;
        return usableLooks(saved, await looksProgressOf(user)).cardBack;
    } catch (error) {
        console.log('CARD BACK LOOKUP FAILED', error.message);
        return null;
    }
};

/**
 * The `LooksState` the app gets: the choices it may use, the progress and what it unlocks. `paidFree` too
 * (the same as `allFree`): the first apps with looks know only that one. They take what is
 * pickable from `unlocked` (everything while all is free), so they let players pick every look.
 */
export const looksStateOf = (saved, progress) => ({
    ...usableLooks(saved, progress),
    ...progress,
    paidFree: progress.allFree,
    unlocked: unlockedLooks(progress),
});

/**
 * What a guest gets: the defaults only (a guest has no account to save a look on), and whether
 * looks are free, so the store can say so.
 */
export const guestLooksState = () => ({ ...looksStateOf({}, { games: 0, friendGames: 0, allFree: looksFree() }), unlocked: unlockedLooks(null), guest: true });

/**
 * Checks the body of `PUT /api/users/me/looks` (`{ tableSkin?, cardBack? }`, null = the default)
 * for a player with `progress` (what they own is in it). Returns `{ update }` (only the given fields) or `{ status, error }`.
 * `rules`: the unlock rules (tests pass their own, e.g. a paid look before there is one).
 */
export const parseLooksUpdate = (body, progress, rules = { tableSkin: TABLE_SKIN_UNLOCKS, cardBack: CARD_BACK_UNLOCKS }) => {
    if (!body || typeof body !== 'object' || Array.isArray(body) || !('tableSkin' in body || 'cardBack' in body)) {
        return { status: 400, error: 'Please choose a look.' };
    }
    const update = {};
    for (const [key, isId, itemOf] of [
        ['tableSkin', isTableSkinId, tableItem],
        ['cardBack', isCardBackId, backItem],
    ]) {
        if (!(key in body)) continue;
        const value = body[key];
        if (value === null) {
            update[key] = null;
            continue;
        }
        if (!isId(value)) return { status: 400, error: 'Unknown look.' };
        if (!isUnlocked(itemOf(value), rules[key][value], progress)) return { status: 403, error: 'This look is locked.' };
        update[key] = value;
    }
    return { update };
};

/** Saves the given choices (`{ tableSkin?, cardBack? }`); the other columns keep their values. */
export const saveLooks = async (userId, update) => {
    const values = { user_id: userId };
    if ('tableSkin' in update) values.table_skin = update.tableSkin;
    if ('cardBack' in update) values.card_back = update.cardBack;
    await UserProfile.upsert(values);
};
