import { deleteAccount } from '../account.js';
import { googleAccountOf } from '../googleAuth.js';
import { forgetPushToken, isExpoPushToken, registerPushToken } from '../push.js';
import db from '../models/index.js';
import { serverError } from '../utils/utils.js';
import { accountOf } from './auth.controller.js';
const User = db.user;

// Public fields only: never expose password hashes or emails.
export const allAccess = async (req, res) => {
    const users = await User.findAll({ attributes: ['id', 'username'] });

    res.status(200).send(users);
};

/** The current user, from the verified bearer token. */
export const userBoard = async (req, res) => {
    if (req.auth?.guest) {
        return res.status(200).send({ id: req.auth.id, username: req.auth.username, isGuest: true });
    }

    const user = await User.findByPk(req.userId);

    if (!user) {
        return res.status(404).send({ message: 'No user with this username found.' });
    }

    return res.status(200).send(await accountOf(user));
};

/** The answer when the Google account that confirms a deletion is not the one connected to the account. */
export const NOT_YOUR_GOOGLE_ACCOUNT = 'Confirm with the Google account you sign in with.';

/**
 * `DELETE /api/users/me` with `{ password }`, or `{ idToken }` (a fresh Google ID token of the
 * Google account connected to it: accounts made with Google have no password): deletes the
 * logged-in user's account (`deleteAccount`). 204; 401 wrong password / other Google account;
 * 403 guest; 409 in a room.
 */
export const deleteMe = async (req, res) => {
    if (req.auth?.guest) {
        return res.status(403).send({ message: 'Guests have no account to delete.' });
    }
    try {
        const user = await User.findByPk(req.userId);
        if (!user) return res.status(204).end();
        let confirmedByGoogle = false;
        if (req.body?.idToken !== undefined) {
            const account = await googleAccountOf(req.body.idToken);
            if (!account.ok) return res.status(account.status).send({ message: account.message });
            if (!user.google_id || user.google_id !== account.sub) return res.status(401).send({ message: NOT_YOUR_GOOGLE_ACCOUNT });
            confirmedByGoogle = true;
        }
        const { status, message } = await deleteAccount(user, req.body?.password, req.app.get('io'), { confirmedByGoogle });
        return status === 204 ? res.status(204).end() : res.status(status).send({ message });
    } catch (error) {
        return serverError(res, error);
    }
};

/**
 * `PUT /api/users/me/push-token` with `{ token, language? }` (an Expo push token and the app's
 * language): "your turn" notifications go to this phone, in that language. 204; 400 not a push token.
 */
export const setPushToken = async (req, res) => {
    const token = req.body?.token;
    if (!isExpoPushToken(token)) {
        return res.status(400).send({ message: 'Not a push token.' });
    }
    try {
        await registerPushToken(req.auth, token, req.body?.language);
        return res.status(204).end();
    } catch (error) {
        return serverError(res, error);
    }
};

/** `DELETE /api/users/me/push-token` with `{ token }`: no more notifications to this phone. Always 204 (no access token needed). */
export const deletePushToken = async (req, res) => {
    try {
        if (isExpoPushToken(req.body?.token)) await forgetPushToken(req.body.token);
        return res.status(204).end();
    } catch (error) {
        return serverError(res, error);
    }
};
