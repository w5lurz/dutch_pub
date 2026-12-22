// How many friend requests a player may send, and how often they may search for players to add:
// strangers must not be asked one after the other.
//
// In memory, like rateLimit.js (the server runs as a single instance), and by user id, so
// reconnecting or another phone doesn't start a new count.

import { limiter } from './rateLimit.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** New requests an account may send in any 60 minutes: a new player at a full table (8) can add everyone. */
export const FRIEND_REQUESTS_PER_HOUR = 10;
/** New requests an account may send in any 24 hours. */
export const FRIEND_REQUESTS_PER_DAY = 20;
/** The same for an account younger than `NEW_ACCOUNT_MS`. */
export const FRIEND_REQUESTS_PER_DAY_NEW_ACCOUNT = 10;
export const NEW_ACCOUNT_MS = DAY;

/** User id -> when they sent their requests of the last day, oldest first. */
const sentRequests = new Map();

const sentSince = (userId, since) => (sentRequests.get(userId) ?? []).filter(time => time > since);

/**
 * Counts one new friend request of user `userId` (their account made at `createdAt`). Returns
 * null when they have sent too many, which counts nothing: trying again doesn't make the wait
 * longer. Otherwise a function that takes the count back, for a request that wasn't created after
 * all. Call it right before creating the request: checking and counting are one step, so two
 * requests at once can't both take the last place.
 */
export const takeFriendRequest = (userId, createdAt) => {
    const now = Date.now();
    const lastDay = sentSince(userId, now - DAY);
    const lastHour = lastDay.filter(time => time > now - HOUR);
    // An unknown age counts as new.
    const isNew = !createdAt || now - new Date(createdAt).getTime() < NEW_ACCOUNT_MS;
    const perDay = isNew ? FRIEND_REQUESTS_PER_DAY_NEW_ACCOUNT : FRIEND_REQUESTS_PER_DAY;
    if (lastHour.length >= FRIEND_REQUESTS_PER_HOUR || lastDay.length >= perDay) return null;
    sentRequests.set(userId, [...lastDay, now]);
    return () => {
        const times = sentRequests.get(userId) ?? [];
        const at = times.lastIndexOf(now);
        if (at >= 0) sentRequests.set(userId, times.toSpliced(at, 1));
    };
};

/** Forgets the requests that no longer count, so the map doesn't grow with every player. */
export const forgetOldFriendRequests = () => {
    const since = Date.now() - DAY;
    sentRequests.forEach((_, userId) => {
        const times = sentSince(userId, since);
        if (times.length) sentRequests.set(userId, times);
        else sentRequests.delete(userId);
    });
    return sentRequests.size;
};
setInterval(forgetOldFriendRequests, HOUR).unref();

/**
 * Searches a user may make per minute: the app waits half a second after the last letter, so even
 * somebody pausing after every one can't reach it.
 */
export const SEARCHES_PER_MINUTE = 120;
/** Counts one search of a user (by id); false when they searched too often. */
export const maySearch = limiter({ windowMs: MINUTE, max: SEARCHES_PER_MINUTE });
