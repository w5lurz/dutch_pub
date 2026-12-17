// "Continue with Google" (googleAuth.js checks the ID tokens). Three steps, each with `{ idToken }`:
//
// - `POST /google`: the Google account is connected to an account → logged in (as with a password).
//   Not connected, but an account uses its email → 409 GOOGLE_LINK_REQUIRED: nothing is merged
//   silently; the app asks for that account's password once (`/google/link`). Neither → 404
//   GOOGLE_NO_ACCOUNT: the app asks for a username (`/google/register`).
// - `POST /google/register` + `{ username, ageConfirmed }`: a new account without a password.
// - `POST /google/link` + `{ username, password }`: connects the Google account to that account
//   (only one with the same email address) and logs in.
//
// And for a logged-in player: `POST /api/users/me/google` with `{ idToken }` connects any Google
// account to their account (`connectGoogle`: the session proves the account is theirs, so the
// emails need not match).

import { AGE_NOT_CONFIRMED, usernameError } from '@dutch-pub/shared';

import { isReservedUsername } from '../account.js';
import { googleAccountOf, sameEmail } from '../googleAuth.js';
import { suspensionOf } from '../moderation.js';
import db from '../models/index.js';
import { serverError } from '../utils/utils.js';
import { accountOf, findByLogin, passwordMatches, sessionOf, WRONG_LOGIN } from './auth.controller.js';

const User = db.user;

export const LINK_REQUIRED = 'An account already uses this email address. Log in with its password once to connect Google to it.';
export const NO_ACCOUNT = 'No account uses this Google account yet. Choose a username to create one.';
export const OTHER_EMAIL = 'This Google account has another email address than this account.';
export const OTHER_GOOGLE_ACCOUNT = 'This account is connected to another Google account.';
export const GOOGLE_ACCOUNT_TAKEN = 'This Google account is connected to another account.';
export const GUEST_GOOGLE = 'Guests cannot connect a Google account.';
const USERNAME_IN_USE = 'Registration Failed! Username is already in use!';

/** The Google account of the request's `idToken`, or null once the refusal was sent. */
const googleAccount = async (req, res) => {
    const account = await googleAccountOf(req.body?.idToken);
    if (account.ok) return account;
    res.status(account.status).send({ message: account.message });
    return null;
};

/** Logs `user` in, unless their account is suspended. */
const logIn = async (res, user, status = 200) => {
    const suspended = suspensionOf(user);
    if (suspended) return res.status(403).send({ message: suspended });
    return res.status(status).send(await sessionOf(user));
};

/**
 * Answers for a Google account that no account is connected to yet: 409 when an account uses its
 * email (its username comes along, so the app can fill it in: the Google account owns that email
 * address, which could reset the password anyway). Returns false when no account uses it.
 */
const askToLink = async (res, account) => {
    const sameEmailUser = await User.findOne({ where: { email: account.email } });
    if (!sameEmailUser) return false;
    res.status(409).send({ code: 'GOOGLE_LINK_REQUIRED', message: LINK_REQUIRED, email: account.email, username: sameEmailUser.username });
    return true;
};

/** `POST /google` with `{ idToken }`. 200 + `AuthResponse`; 409 link first; 404 no account yet; 401/403/503 (googleAccountOf). */
export const googleSignIn = async (req, res) => {
    try {
        const account = await googleAccount(req, res);
        if (!account) return;
        const user = await User.findOne({ where: { google_id: account.sub } });
        if (user) return logIn(res, user);
        if (await askToLink(res, account)) return;
        return res.status(404).send({ code: 'GOOGLE_NO_ACCOUNT', message: NO_ACCOUNT, email: account.email });
    } catch (error) {
        return serverError(res, error, 'GOOGLE SIGN-IN');
    }
};

/**
 * `POST /google/register` with `{ idToken, username, ageConfirmed }`: a new account with the Google
 * account's email and no password. 201 + `AuthResponse`; 400 username invalid / taken, age not
 * confirmed; 409 an account uses the email (link instead). Already connected (a retry): 200, logged in.
 */
export const googleRegister = async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const invalid = usernameError(username) ?? (req.body?.ageConfirmed === true ? null : AGE_NOT_CONFIRMED);
    if (invalid) return res.status(400).send({ message: `Registration Failed! ${invalid}` });
    try {
        const account = await googleAccount(req, res);
        if (!account) return;
        const connected = await User.findOne({ where: { google_id: account.sub } });
        if (connected) return logIn(res, connected);
        if (await askToLink(res, account)) return;
        if (isReservedUsername(username) || (await User.findOne({ where: { username }, attributes: ['id'] }))) {
            return res.status(400).send({ message: USERNAME_IN_USE });
        }
        let user;
        try {
            user = await User.create({
                username,
                email: account.email,
                password: null,
                google_id: account.sub,
                // Checked above: "I am at least 16 years old" was ticked.
                age_confirmed_at: new Date(),
            });
        } catch (error) {
            // Someone took the name (or the same request came twice) in the meantime.
            if (error.name !== 'SequelizeUniqueConstraintError') throw error;
            const meanwhile = await User.findOne({ where: { google_id: account.sub } });
            if (meanwhile) return logIn(res, meanwhile);
            if (await askToLink(res, account)) return;
            return res.status(400).send({ message: USERNAME_IN_USE });
        }
        return logIn(res, user, 201);
    } catch (error) {
        return serverError(res, error, 'GOOGLE REGISTER');
    }
};

/**
 * `POST /google/link` with `{ idToken, username, password }`: connects the Google account to the
 * account `username` (or its email) names, after checking its password, then logs in. Only an
 * account with the Google account's email: whoever knows a password can't tie their own Google
 * account to someone else's account. 200 + `AuthResponse`; 401 wrong login; 403 other email /
 * suspended; 409 either side is connected to another one already.
 */
export const googleLink = async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
        return res.status(400).send({ message: 'Please give your username and password.' });
    }
    try {
        const account = await googleAccount(req, res);
        if (!account) return;
        const user = await findByLogin(username.trim());
        if (!(await passwordMatches(user, password))) return res.status(401).send({ message: WRONG_LOGIN });
        const suspended = suspensionOf(user);
        if (suspended) return res.status(403).send({ message: suspended });
        if (!sameEmail(user.email, account.email)) return res.status(403).send({ message: OTHER_EMAIL });
        if (user.google_id && user.google_id !== account.sub) return res.status(409).send({ message: OTHER_GOOGLE_ACCOUNT });
        const connected = await User.findOne({ where: { google_id: account.sub }, attributes: ['id'] });
        if (connected && connected.id !== user.id) return res.status(409).send({ message: GOOGLE_ACCOUNT_TAKEN });
        if (!user.google_id) await user.update({ google_id: account.sub });
        return res.status(200).send(await sessionOf(user));
    } catch (error) {
        return serverError(res, error, 'GOOGLE LINK');
    }
};

/**
 * `POST /api/users/me/google` with `{ idToken }`: connects that Google account to the logged-in
 * player's account, so "Continue with Google" signs in to it from then on. Any Google email: the
 * session proves whose account it is (the account's own email stays as it is). 200 + `accountOf`
 * (also when it is connected to this Google account already: a retry); 403 guest; 409 this account
 * is connected to another Google account, or that Google account to another account;
 * 400/401/403/503 (googleAccountOf).
 */
export const connectGoogle = async (req, res) => {
    // A guest's id is not a users row (it could even be someone else's): never look it up.
    if (req.auth?.guest) return res.status(403).send({ message: GUEST_GOOGLE });
    try {
        const account = await googleAccount(req, res);
        if (!account) return;
        const user = await User.findByPk(req.userId);
        if (!user) return res.status(404).send({ message: 'No user with this username found.' });
        if (user.google_id === account.sub) return res.status(200).send(await accountOf(user));
        if (user.google_id) return res.status(409).send({ message: OTHER_GOOGLE_ACCOUNT });
        const connected = await User.findOne({ where: { google_id: account.sub }, attributes: ['id'] });
        if (connected) return res.status(409).send({ message: GOOGLE_ACCOUNT_TAKEN });
        try {
            await user.update({ google_id: account.sub });
        } catch (error) {
            // Another account got this Google account in the meantime (google_id is unique).
            if (error.name !== 'SequelizeUniqueConstraintError') throw error;
            return res.status(409).send({ message: GOOGLE_ACCOUNT_TAKEN });
        }
        return res.status(200).send(await accountOf(user));
    } catch (error) {
        return serverError(res, error, 'GOOGLE CONNECT');
    }
};
