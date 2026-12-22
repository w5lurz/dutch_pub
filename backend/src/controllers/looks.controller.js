import { getSavedLooks, guestLooksState, looksProgressOf, looksStateOf, parseLooksUpdate, saveLooks } from '../looks.js';
import db from '../models/index.js';
import { applyLooksChange } from '../rooms.js';
import { serverError } from '../utils/utils.js';

const User = db.user;

/**
 * `GET /api/users/me/looks`: the player's looks (`LooksState`, packages/shared looks.ts): chosen
 * table skin and card back, finished games, games with friends, the looks they own, what is
 * unlocked, and whether every look is free. Guests get the defaults (they have no account to keep looks on).
 */
export const getMyLooks = async (req, res) => {
    if (req.auth?.guest) return res.status(200).send(guestLooksState());
    try {
        const user = await User.findByPk(req.userId, { attributes: ['id', 'username', 'createdAt'], raw: true });
        if (!user) return res.status(404).send({ message: 'No user with this username found.' });
        const [saved, progress] = await Promise.all([getSavedLooks(user.id), looksProgressOf(user)]);
        return res.status(200).send(looksStateOf(saved, progress));
    } catch (err) {
        return serverError(res, err);
    }
};

/**
 * `PUT /api/users/me/looks` with `{ tableSkin?, cardBack? }` (null: back to the default): saves
 * the choice if the look exists and is unlocked for this player; answers the new `LooksState`.
 * A new card back shows on the player's cards at once (room lists, `applyLooksChange`).
 */
export const setMyLooks = async (req, res) => {
    if (req.auth?.guest) {
        return res.status(403).send({ message: 'Guests cannot choose looks. Log in to collect them.' });
    }
    try {
        const user = await User.findByPk(req.userId, { attributes: ['id', 'username', 'createdAt'], raw: true });
        if (!user) return res.status(404).send({ message: 'No user with this username found.' });
        const progress = await looksProgressOf(user);
        const { update, status, error } = parseLooksUpdate(req.body, progress);
        if (error) return res.status(status).send({ message: error });
        await saveLooks(user.id, update);
        if ('cardBack' in update) applyLooksChange(user.id, user.username, update.cardBack);
        return res.status(200).send(looksStateOf(await getSavedLooks(user.id), progress));
    } catch (err) {
        return serverError(res, err);
    }
};
