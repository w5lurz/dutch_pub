// Chat between two friends (outside the game). Registered users only, and only between friends:
// unfriending or blocking ends it (friends.js). Messages are stored (table `direct_messages`) for
// MESSAGE_DAYS days, then deleted, and with either account at once. A message reaches all of
// both users' connected apps (`dm-received`); a recipient whose app is away gets a notification.
// Players can report (reports.js) and block (friends.js) each other: the Play Store's rules for
// chat between users. The apps ask for the chat rules to be accepted before the first message.
//
// Events: `dm-send` { to, text }, `dm-history` { with, before? } -> `dm-history`
// { with, messages, more, before }, `dm-read` with -> `dm-read` { with } to the user's apps.

import { chatPreview, containsLink, NO_LINKS } from '@dutch-pub/shared';
import { Op } from 'sequelize';

import db from './models/index.js';
import { areFriends, isMuted, registeredError, rejected, socketsOf, userNamed } from './friends.js';
import { isAway, pushToPlayer } from './push.js';

const DirectMessage = db.direct_message;
const Report = db.report;

/** Longest message (as the app's input). */
export const MESSAGE_MAX_LENGTH = 500;
/** Messages older than this many days are deleted. */
export const MESSAGE_DAYS = 30;
/** Reports older than this many days are deleted (reports.js keeps them for the moderator). */
export const REPORT_DAYS = 365;
/** Messages per `dm-history` page. */
const PAGE = 50;
/** One message per this many ms per user at most (env for tests). */
const GAP_MS = Number(process.env.DM_GAP_MS ?? 700);
/** When each user last sent a message. */
const lastSent = new Map();
/** A notification shows at most this much of the message. */
const PUSH_TEXT = 120;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The text of a `dm-send` (trimmed), or an error: `{ text }` / `{ error }`. */
export const parseMessage = text => {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean || clean.length > MESSAGE_MAX_LENGTH) return { error: `A message has 1 to ${MESSAGE_MAX_LENGTH} characters.` };
    // No links (spam, scams): the chat rules forbid them.
    if (containsLink(clean)) return { error: NO_LINKS };
    return { text: clean };
};

/** A stored message as the apps get it: `{ id, from, to, text, at }` (names by user id in `names`). */
const toMessage = (row, names) => ({ id: row.id, from: names[row.from_id], to: names[row.to_id], text: row.text, at: new Date(row.createdAt).toISOString() });

/** Rows between users `a` and `b`. */
const between = (a, b) => ({
    [Op.or]: [
        { from_id: a, to_id: b },
        { from_id: b, to_id: a },
    ],
});

/** The latest `limit` messages between users `a` and `b` (oldest first), for a report. */
export const latestBetween = async (a, b, limit) => {
    const rows = await DirectMessage.findAll({ where: between(a.id, b.id), order: [['id', 'DESC']], limit, raw: true });
    const names = { [a.id]: a.username, [b.id]: b.username };
    return rows.reverse().map(row => ({ from: names[row.from_id], text: row.text, at: new Date(row.createdAt).toISOString() }));
};

/** Deletes messages older than MESSAGE_DAYS and reports older than REPORT_DAYS. */
export const deleteOldMessages = async (now = Date.now()) => {
    await DirectMessage.destroy({ where: { createdAt: { [Op.lt]: new Date(now - MESSAGE_DAYS * DAY_MS) } } });
    await Report.destroy({ where: { createdAt: { [Op.lt]: new Date(now - REPORT_DAYS * DAY_MS) } } });
};

export const messages = io => {
    // Old messages go every hour (and once at the start).
    const clean = () => deleteOldMessages().catch(error => console.log('MESSAGE CLEANUP FAILED', error.message));
    clean();
    setInterval(clean, 60 * 60 * 1000).unref();

    io.on('connection', socket => {
        socket.on('dm-send', async payload => {
            const { to, text } = payload ?? {};
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const parsed = parseMessage(text);
            if (rejected(socket, parsed.error)) return;
            if (Date.now() - (lastSent.get(me.id) ?? 0) < GAP_MS) return rejected(socket, 'Wait a moment before the next message.');
            const other = await userNamed(to);
            // Blocking ends the friendship, so this also refuses blocked players.
            if (!other || !(await areFriends(me.id, other.id))) return rejected(socket, 'You can only write to your friends.');
            lastSent.set(me.id, Date.now());
            const row = await DirectMessage.create({ from_id: me.id, to_id: other.id, text: parsed.text });
            const message = toMessage(row.get({ plain: true }), { [me.id]: me.username, [other.id]: other.username });
            [...socketsOf(io, me.id), ...socketsOf(io, other.id)].forEach(each => each.emit('dm-received', message));
            // No notification when they muted the sender (the message still arrives).
            if (isAway(io, other.username) && !(await isMuted(other.id, me.id))) {
                // A sticker shows as its emoji.
                const preview = chatPreview(parsed.text);
                const body = preview.length > PUSH_TEXT ? `${preview.slice(0, PUSH_TEXT - 1)}…` : preview;
                await pushToPlayer(other.username, () => ({ title: me.username, body }), { chatWith: me.username });
            }
        });

        socket.on('dm-history', async payload => {
            const { with: username, before } = payload ?? {};
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const other = await userNamed(username);
            if (!other) return rejected(socket, 'No user with this username found.');
            const where = { ...between(me.id, other.id), ...(Number.isInteger(before) && { id: { [Op.lt]: before } }) };
            const rows = await DirectMessage.findAll({ where, order: [['id', 'DESC']], limit: PAGE + 1, raw: true });
            const names = { [me.id]: me.username, [other.id]: other.username };
            socket.emit('dm-history', {
                with: other.username,
                messages: rows.slice(0, PAGE).reverse().map(row => toMessage(row, names)),
                more: rows.length > PAGE,
                before: Number.isInteger(before) ? before : null,
            });
        });

        // The chat with `username` is open: their messages are read (on all of the user's apps).
        socket.on('dm-read', async username => {
            if (rejected(socket, registeredError(socket))) return;
            const me = socket.data.user;
            const other = await userNamed(username);
            if (!other) return;
            await DirectMessage.update({ read_at: new Date() }, { where: { from_id: other.id, to_id: me.id, read_at: null } });
            socketsOf(io, me.id).forEach(each => each.emit('dm-read', { with: other.username }));
        });
    });
};
