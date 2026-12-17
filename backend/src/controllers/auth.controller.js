import bcrypt from 'bcryptjs';
import { suspensionOf } from '../moderation.js';
import { usernameError } from '@dutch-pub/shared';

import { Op } from 'sequelize';

import {
    hashToken,
    newRefreshToken,
    REFRESH_TTL_SECONDS,
    signGuestRefreshToken,
    signGuestToken,
    signUserToken,
    TOKEN_TTL_SECONDS,
    verifyGuestRefreshToken,
} from '../middleware/authJwt.js';

import { PASSWORD_ROUNDS } from '../account.js';
import { getAvatarSafe } from '../avatars.js';
import { GOOGLE_ACCOUNT } from '../googleAuth.js';
import { forgetPushToken, isExpoPushToken } from '../push.js';
import db from '../models/index.js';
import { serverError } from '../utils/utils.js';
const User = db.user;
const RefreshToken = db.refresh_token;

/** Stores a new refresh token for registered user `userId` (its hash) and returns it. */
const issueRefreshToken = async userId => {
    const refreshToken = newRefreshToken();
    await RefreshToken.create({
        user_id: userId,
        token_hash: hashToken(refreshToken),
        expires_at: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
    });
    return refreshToken;
};

export let guestsList = [];

export const modifyGuestsList = newGuests => {
    guestsList = newGuests;
};

/** `POST /signup`: the body was checked by `checkDuplicateUsernameOrEmail` (rules, duplicates). */
export const signUp = async (req, res) => {
    try {
        await User.create({
            username: req.body.username,
            email: req.body.email,
            password: await bcrypt.hash(req.body.password, PASSWORD_ROUNDS),
            // Checked by checkDuplicateUsernameOrEmail: "I am at least 16 years old" was ticked.
            age_confirmed_at: new Date(),
        });
        res.status(201).send({ message: `User ${req.body.username} registered successfully!` });
    } catch (error) {
        serverError(res, error, 'SIGNUP');
    }
};

/** The answer for an unknown account and a wrong password alike (nobody learns which accounts exist). */
export const WRONG_LOGIN = 'Wrong username, email or password.';
/**
 * Compared against when there is no such account, so that answer takes as long as a wrong
 * password. Made on first use (`PASSWORD_ROUNDS` comes from a module that imports this one).
 */
let noAccountHash;
const noAccount = () => (noAccountHash ??= bcrypt.hash('no account has this password', PASSWORD_ROUNDS));

/** The answer to a permanently suspended account (moderation.js). */
export { BANNED } from '../moderation.js';

/** The account `login` names: a username, or an email address. */
export const findByLogin = async login => {
    // Usernames can't contain "@" (packages/shared validation), so with one it is an email
    // (then a username, for accounts made before that rule).
    return (login.includes('@') && (await User.findOne({ where: { email: login } }))) || (await User.findOne({ where: { username: login } }));
};

/**
 * Whether `password` is `user`'s: false without a user, and for an account made with Google (no
 * password). Takes as long either way. Async: the hashing doesn't hold up the other players' moves.
 */
export const passwordMatches = async (user, password) => {
    const matches = await bcrypt.compare(password, user?.password || (await noAccount()));
    return Boolean(user?.password) && matches;
};

/** What the app gets about registered user `user` (never the password hash or the Google id). */
export const accountOf = async user => ({
    id: user.id,
    username: user.username,
    email: user.email,
    avatar: await getAvatarSafe(user.id),
    // False for an account made with Google: deleting it is confirmed with Google, not a password.
    hasPassword: Boolean(user.password),
    // Only whether one is connected (not which): the Account tab offers to connect one otherwise.
    hasGoogle: Boolean(user.google_id),
});

/**
 * Logs registered user `user` in: `accountOf(user)` with an access token, which the app sends back
 * as `Authorization: Bearer <token>` and in the socket handshake, and a refresh token, which it
 * trades for new ones before the access token expires (`refreshSession`).
 */
export const sessionOf = async user => {
    const token = signUserToken(user);
    // Expired refresh tokens of anyone are dropped now and then (here: on each login).
    await RefreshToken.destroy({ where: { expires_at: { [Op.lt]: new Date() } } });
    const refreshToken = await issueRefreshToken(user.id);
    return { ...(await accountOf(user)), token, refreshToken };
};

/** `POST /login` with `{ username, password }`: `username` may also be the account's email. */
export const loginUser = async (req, res, next) => {
    try {
        const { username, password } = req.body ?? {};
        if (typeof username !== 'string' || typeof password !== 'string') {
            return res.status(400).send({ message: 'Please give your username and password.' });
        }
        const user = await findByLogin(username.trim());
        const passwordIsValid = await passwordMatches(user, password);

        // Said plainly (not "wrong password"): a password reset would not help them either.
        if (user && !user.password) {
            return res.status(401).send({ code: 'GOOGLE_ACCOUNT', message: GOOGLE_ACCOUNT });
        }
        if (!user || !passwordIsValid) {
            return res.status(401).send({ message: WRONG_LOGIN });
        }
        const suspended = suspensionOf(user);
        if (suspended) return res.status(403).send({ message: suspended });

        // Passwords stored with fewer rounds (older accounts) get the current number now.
        if (bcrypt.getRounds(user.password) < PASSWORD_ROUNDS) {
            await user.update({ password: await bcrypt.hash(password, PASSWORD_ROUNDS) });
        }
        return res.status(200).send(await sessionOf(user));
    } catch (error) {
        return serverError(res, error);
    }
};

// Monotonic, so an old guest token can never match a newer guest that reused an id.
let nextGuestId = 1;

// Guests keep their name for as long as their token is valid, even while disconnected
// (e.g. the app is in the background), so nobody else can take it meanwhile. Entries:
// `{ id, username, isGuest: true, expiresAt, socketId? }` (socketId = last connected socket).
const dropExpiredGuests = () => {
    const now = Date.now();
    if (guestsList.some(guest => guest.expiresAt <= now)) {
        guestsList = guestsList.filter(guest => guest.expiresAt > now);
    }
};

/**
 * Guests who logged out (guest id → when their last token runs out). Their name is free at once,
 * and their tokens (signed, so they can't be deleted) no longer count: no refresh, no socket.
 */
const loggedOutGuests = new Map();

/** Whether guest `id` logged out (their tokens are void). */
export const isGuestLoggedOut = id => {
    const now = Date.now();
    loggedOutGuests.forEach((until, guestId) => until <= now && loggedOutGuests.delete(guestId));
    return loggedOutGuests.has(id);
};

/** Whether `username` is free: no registered user has it and no other guest (`guestId`) holds it. */
export const isUsernameAvailable = async (username, guestId) => {
    dropExpiredGuests();
    // Case doesn't make a different name ("Tamás" and "tamás" would look like the same player).
    const lower = username.toLowerCase();
    if (guestsList.some(guest => guest.username.toLowerCase() === lower && guest.id !== guestId)) {
        return false;
    }
    return !(await User.findOne({ where: { username }, attributes: ['id'] }));
};

/**
 * Adds a guest and returns it with a guest token. The guest is bound to a socket when
 * that socket connects with the token (see socketAuth.js).
 */
export const addGuest = async (req, res, next) => {
    try {
        const guestUsername = typeof req.body.username === 'string' ? req.body.username.trim() : '';
        const invalid = usernameError(guestUsername);
        if (invalid) {
            return res.status(400).send({ message: invalid });
        }

        if (!(await isUsernameAvailable(guestUsername))) {
            return res.status(403).send({ message: 'This username is already taken!' });
        }

        const newGuest = { id: nextGuestId++, username: guestUsername, isGuest: true };
        const token = signGuestToken(newGuest);
        guestsList = [...guestsList, { ...newGuest, expiresAt: Date.now() + TOKEN_TTL_SECONDS * 1000 }];
        return res.status(200).send({ ...newGuest, token, refreshToken: signGuestRefreshToken(newGuest) });
    } catch (error) {
        return serverError(res, error);
    }
};

/**
 * `POST /refresh` with `{ refreshToken }`: trades a refresh token for a new access token and a
 * new refresh token (the old one stops working: rotation), so a session lasts as long as the
 * app is used now and then. 200 + `AuthResponse`; 401 when the refresh token is unknown, used,
 * expired or revoked (log in again); 403 when a guest's name was taken meanwhile.
 */
export const refreshSession = async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken !== 'string' || !refreshToken) {
        return res.status(400).send({ message: 'No refresh token provided!' });
    }
    try {
        const guest = verifyGuestRefreshToken(refreshToken);
        if (guest) {
            if (isGuestLoggedOut(guest.id)) {
                return res.status(401).send({ message: 'Your session has expired. Please log in again.' });
            }
            // The name is reserved only while the guest's access token is valid; it may be taken by now.
            if (!(await isUsernameAvailable(guest.username, guest.id))) {
                return res.status(403).send({ message: 'This username is already taken!' });
            }
            const renewed = { id: guest.id, username: guest.username, isGuest: true };
            dropExpiredGuests();
            guestsList = [
                ...guestsList.filter(other => other.id !== guest.id),
                { ...guestsList.find(other => other.id === guest.id), ...renewed, expiresAt: Date.now() + TOKEN_TTL_SECONDS * 1000 },
            ];
            return res.status(200).send({ ...renewed, token: signGuestToken(renewed), refreshToken: signGuestRefreshToken(renewed) });
        }

        const stored = await RefreshToken.findOne({ where: { token_hash: hashToken(refreshToken) } });
        // Deleted first: of two refreshes with the same token, only one gets new tokens.
        const deleted = stored ? await RefreshToken.destroy({ where: { id: stored.id } }) : 0;
        if (!stored || !deleted || stored.expires_at <= new Date()) {
            return res.status(401).send({ message: 'Your session has expired. Please log in again.' });
        }
        const user = await User.findByPk(stored.user_id);
        if (!user) {
            return res.status(401).send({ message: 'Your session has expired. Please log in again.' });
        }
        const suspended = suspensionOf(user);
        if (suspended) return res.status(403).send({ message: suspended });
        return res.status(200).send({ ...(await accountOf(user)), token: signUserToken(user), refreshToken: await issueRefreshToken(user.id) });
    } catch (error) {
        return serverError(res, error);
    }
};

/**
 * `POST /logout` with `{ refreshToken, pushToken? }`: revokes it (and the phone gets no more notifications) (a registered user's), so it can't be used
 * again. Always 204: logging out works even if the token is already gone. A guest's name is
 * freed at once (anyone, also they themselves, can take it again) and their tokens stop counting.
 */
export const logOut = async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    try {
        const guest = typeof refreshToken === 'string' ? verifyGuestRefreshToken(refreshToken) : null;
        if (guest) {
            guestsList = guestsList.filter(other => other.id !== guest.id);
            loggedOutGuests.set(guest.id, guest.exp * 1000);
        } else if (typeof refreshToken === 'string' && refreshToken) {
            await RefreshToken.destroy({ where: { token_hash: hashToken(refreshToken) } });
        }
        if (isExpoPushToken(req.body?.pushToken)) await forgetPushToken(req.body.pushToken);
        return res.status(204).end();
    } catch (error) {
        return serverError(res, error);
    }
};
