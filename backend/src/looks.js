// Looks of registered users (table `user_profiles`): the table skin they see on their own screen
// and the card back everyone sees on their cards. Ids and unlock rules come from packages/shared
// (looks.ts), so the app shows the same locks the server checks. Unlocks are worked out from the
// played games each time (nothing is stored per item yet; purchases will need that).
import { Op } from 'sequelize';
import {
    CARD_BACK_UNLOCKS,
    isCardBackId,
    isTableSkinId,
    isUnlocked,
    TABLE_SKIN_UNLOCKS,
    unlockedLooks,
} from '@dutch-pub/shared';

import db from './models/index.js';

const User = db.user;
const Friendship = db.friendship;
const UserProfile = db.user_profile;
const PlayedGame = db.played_game;

const OFF = ['0', 'false', 'off', 'no'];

/**
 * Whether every look is free for everyone with an account (the closed test): the server setting
 * LOOKS_FREE, on unless set to 0 / false / off / no. Off: the unlock rules count (10 games, paid).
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
 * From played games (`{ players }` rows): how many `username` finished, and how many of them
 * had at least one of `friendNames` at the table. Games with bots are never recorded, so a
 * bot-only table counts for neither.
 */
export const countGames = (games, username, friendNames = []) => {
    const friends = new Set(friendNames);
    let count = 0;
    let withFriends = 0;
    for (const game of games) {
        const players = playersOf(game);
        if (!players.includes(username)) continue;
        count += 1;
        if (players.some(player => player !== username && friends.has(player))) withFriends += 1;
    }
    return { games: count, friendGames: withFriends };
};

/** `{ games, friendGames, allFree }` for registered user `user` (`{ id, username }`). */
export const looksProgressOf = async user => {
    // LIKE finds candidates (also "anna" in "annabel"); countGames checks the exact names.
    const games = await PlayedGame.findAll({ where: { players: { [Op.like]: `%${user.username}%` } }, attributes: ['players'], raw: true });
    // Accepted friends (as friends.js's friendIdsOf; not imported: socketAuth uses this module, friends.js uses socketAuth).
    const rows = await Friendship.findAll({
        where: { accepted: true, [Op.or]: [{ user_id: user.id }, { friend_id: user.id }] },
        attributes: ['user_id', 'friend_id'],
        raw: true,
    });
    const friendIds = rows.map(row => (row.user_id === user.id ? row.friend_id : row.user_id));
    const friends = friendIds.length ? await User.findAll({ where: { id: friendIds }, attributes: ['username'], raw: true }) : [];
    return { ...countGames(games, user.username, friends.map(friend => friend.username)), allFree: looksFree() };
};

/** The saved choices of user `userId` (unknown or no longer valid ids: null). */
export const getChosenLooks = async userId => {
    const profile = await UserProfile.findByPk(userId, { attributes: ['table_skin', 'card_back'], raw: true });
    return {
        tableSkin: isTableSkinId(profile?.table_skin) ? profile.table_skin : null,
        cardBack: isCardBackId(profile?.card_back) ? profile.card_back : null,
    };
};

/** The chosen card back of user `userId` for the room lists; null on any failure (it must not block joining). */
export const getCardBackSafe = async userId => {
    try {
        return (await getChosenLooks(userId)).cardBack;
    } catch (error) {
        console.log('CARD BACK LOOKUP FAILED', error.message);
        return null;
    }
};

/**
 * The `LooksState` the app gets: the choices, the progress and what it unlocks. `paidFree` too
 * (the same as `allFree`): the first apps with looks know only that one. They take what is
 * pickable from `unlocked` (everything while all is free), so they let players pick every look.
 */
export const looksStateOf = (chosen, progress) => ({
    tableSkin: chosen.tableSkin ?? null,
    cardBack: chosen.cardBack ?? null,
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
 * for a player with `progress`. Returns `{ update }` (only the given fields) or `{ status, error }`.
 * `rules`: the unlock rules (tests pass their own, e.g. a paid look before there is one).
 */
export const parseLooksUpdate = (body, progress, rules = { tableSkin: TABLE_SKIN_UNLOCKS, cardBack: CARD_BACK_UNLOCKS }) => {
    if (!body || typeof body !== 'object' || Array.isArray(body) || !('tableSkin' in body || 'cardBack' in body)) {
        return { status: 400, error: 'Please choose a look.' };
    }
    const update = {};
    for (const [key, isId] of [
        ['tableSkin', isTableSkinId],
        ['cardBack', isCardBackId],
    ]) {
        if (!(key in body)) continue;
        const value = body[key];
        if (value === null) {
            update[key] = null;
            continue;
        }
        if (!isId(value)) return { status: 400, error: 'Unknown look.' };
        if (!isUnlocked(rules[key][value], progress)) return { status: 403, error: 'This look is locked.' };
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
