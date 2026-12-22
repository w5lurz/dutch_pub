// "Your turn" push notifications, through Expo's push service (which passes them on to Firebase
// Cloud Messaging / Apple's push service). A player gets one when their turn starts while the
// app is away: in the background (the app says so with `app-state`) or not connected at all.

import { guestsList } from './controllers/auth.controller.js';
import { games, roomsList } from './rooms.js';
import db from './models/index.js';
import { languageOf, text } from './texts.js';

const PushToken = db.push_token;
const User = db.user;

/** Where notifications are sent (env for tests, which point it at a fake server). */
const PUSH_URL = process.env.PUSH_URL ?? 'https://exp.host/--/api/v2/push/send';
/**
 * A turn's notification waits this long, then goes out only if it is still that player's turn
 * and they are still away: no notification for a turn that a burn or a quick reconnect undid.
 */
const PUSH_DELAY_MS = Number(process.env.PUSH_DELAY_MS ?? 2000);
/** Where the delivery receipts of sent notifications are asked for (env for tests). */
const RECEIPTS_URL = process.env.PUSH_RECEIPTS_URL ?? PUSH_URL.replace(/\/send$/, '/getReceipts');
/** How long after sending the receipts are checked (Expo has them within ~15 minutes, most at once). */
const RECEIPT_DELAY_MS = Number(process.env.PUSH_RECEIPT_DELAY_MS ?? 30000);
/** Android notification channel the app creates (`turn`). */
const CHANNEL_ID = 'turn';

/** Guests' push tokens (guest id → tokens), in memory only. */
const guestTokens = new Map();
/** The app language of guests' phones (token → language), in memory only. */
const guestTokenLanguages = new Map();
/** Push tokens kept per player (a few phones); older ones are dropped. */
const MAX_TOKENS_PER_PLAYER = 5;
/** Who was on turn when each game last started a turn (no new notification for the same player again, e.g. after a burn). */
const lastOnTurn = new WeakMap();

/** Whether `token` looks like an Expo push token (`ExponentPushToken[...]`). */
export const isExpoPushToken = token => typeof token === 'string' && token.length <= 255 && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);

/**
 * Stores push token `token` for `auth` (the decoded access token), with the app's language on
 * that phone (its notifications come in it): a phone belongs to one user at a time.
 */
export const registerPushToken = async (auth, token, language) => {
    await forgetPushToken(token);
    if (auth.guest) {
        guestTokens.set(auth.id, new Set([...(guestTokens.get(auth.id) ?? []), token].slice(-MAX_TOKENS_PER_PLAYER)));
        guestTokenLanguages.set(token, languageOf(language));
    } else {
        await PushToken.upsert({ token, user_id: auth.id, language: languageOf(language) });
        const older = await PushToken.findAll({
            where: { user_id: auth.id },
            order: [['updatedAt', 'DESC']],
            offset: MAX_TOKENS_PER_PLAYER,
            attributes: ['token'],
        });
        if (older.length) await PushToken.destroy({ where: { token: older.map(row => row.token) } });
    }
};

/** Forgets push token `token` (logging out, notifications turned off, or the phone dropped the app). */
export const forgetPushToken = async token => {
    guestTokens.forEach(tokens => tokens.delete(token));
    guestTokenLanguages.delete(token);
    await PushToken.destroy({ where: { token } });
};

/** Forgets all push tokens of registered user `userId` (account deleted). */
export const forgetUserPushTokens = userId => PushToken.destroy({ where: { user_id: userId } });

/** The push tokens of player `username` (a registered user or a guest), as `{ token, language }`. */
export const pushTokensOf = async username => {
    const guest = guestsList.find(other => other.username === username);
    if (guest) return [...(guestTokens.get(guest.id) ?? [])].map(token => ({ token, language: guestTokenLanguages.get(token) ?? 'en' }));
    const user = await User.findOne({ where: { username }, attributes: ['id'] });
    if (!user) return [];
    const rows = await PushToken.findAll({ where: { user_id: user.id }, attributes: ['token', 'language'] });
    return rows.map(row => ({ token: row.token, language: languageOf(row.language) }));
};

/** The app's language on registered user `userId`'s phone (the latest one), English when none is known. Never throws. */
export const languageOfUser = async userId => {
    try {
        const row = await PushToken.findOne({ where: { user_id: userId }, order: [['updatedAt', 'DESC']], attributes: ['language'], raw: true });
        return languageOf(row?.language);
    } catch (error) {
        console.log('LANGUAGE LOOKUP FAILED', error.message);
        return languageOf();
    }
};

/** Whether `username` has no socket that is connected with the app in the foreground. */
export const isAway = (io, username) =>
    ![...io.of('/').sockets.values()].some(socket => socket.connected && socket.data.user?.username === username && !socket.data.background);

/** The notification (in `language`) for `username`, whose turn it is in `game` of room `room`. */
export const turnMessage = (room, game, username, language = 'en') => {
    const call = game.call?.target === username ? game.call : null;
    return {
        title: call ? text(language, 'pushCalledYou', { name: call.by }) : text(language, 'pushYourTurn'),
        body: text(language, call ? 'pushLayMagic' : 'pushLayCard', { room: room.name }),
    };
};

const pushHeaders = () => ({
    'Content-Type': 'application/json',
    Accept: 'application/json',
    // Only needed when "enhanced push security" is on for the Expo project.
    ...(process.env.EXPO_ACCESS_TOKEN && { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }),
});

/**
 * A notification the push service refused (a ticket) or couldn't deliver (a receipt): logged with
 * its reason (e.g. InvalidCredentials: the Expo project has no FCM key for Android), never the
 * token. DeviceNotRegistered (the app was uninstalled, or notifications were turned off): forgotten.
 */
const handlePushError = async (result, token) => {
    const error = result?.details?.error;
    if (error === 'DeviceNotRegistered') {
        if (token) await forgetPushToken(token);
        return;
    }
    console.log('PUSH FAILED', error ?? 'unknown', result?.message ?? '');
};

/** Asks the push service, a while after sending, what became of the notifications `ids`; logs the failures. */
const checkReceipts = (ids, tokenOf) => {
    if (ids.length === 0 || RECEIPT_DELAY_MS < 0) return;
    setTimeout(async () => {
        try {
            const res = await fetch(RECEIPTS_URL, {
                method: 'POST',
                headers: pushHeaders(),
                body: JSON.stringify({ ids }),
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) return;
            const receipts = (await res.json())?.data ?? {};
            await Promise.all(Object.entries(receipts).map(([id, receipt]) => (receipt?.status === 'error' ? handlePushError(receipt, tokenOf.get(id)) : null)));
        } catch (error) {
            console.log('PUSH RECEIPTS FAILED', error.message);
        }
    }, RECEIPT_DELAY_MS).unref?.();
};

/**
 * Sends `message` (`{ title, body }`) to `tokens`. Refused ones are logged (and tokens the push
 * service says are gone forgotten), at once and from the delivery receipts later. Never throws.
 */
export const sendPush = async (tokens, message, data = {}) => {
    if (tokens.length === 0) return;
    try {
        const res = await fetch(PUSH_URL, {
            method: 'POST',
            headers: pushHeaders(),
            body: JSON.stringify(tokens.map(to => ({ to, ...message, data, sound: 'default', priority: 'high', channelId: CHANNEL_ID }))),
            signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) {
            console.log('PUSH FAILED', res.status, await res.text().catch(() => ''));
            return;
        }
        const tickets = (await res.json())?.data ?? [];
        await Promise.all(tickets.map((ticket, i) => (ticket?.status === 'error' ? handlePushError(ticket, tokens[i]) : null)));
        // Accepted ones may still fail on the way (FCM / Apple): their receipts say so.
        const tokenOf = new Map(tickets.map((ticket, i) => [ticket?.id, tokens[i]]).filter(([id]) => id));
        checkReceipts([...tokenOf.keys()], tokenOf);
    } catch (error) {
        console.log('PUSH FAILED', error.message);
    }
};

/**
 * Sends player `username`'s phones the notification `messageFor(language)` gives: one request
 * per language, so each phone gets it in its app's language. Never throws.
 */
export const pushToPlayer = async (username, messageFor, data = {}) => {
    try {
        const byLanguage = new Map();
        for (const { token, language } of await pushTokensOf(username)) byLanguage.set(language, [...(byLanguage.get(language) ?? []), token]);
        await Promise.all([...byLanguage].map(([language, tokens]) => sendPush(tokens, messageFor(language), data)));
    } catch (error) {
        console.log('PUSH FAILED', error.message);
    }
};

/** The notification (in `language`) for a player whom `from` invited to room `room`. */
/** A friend request from `from` (in `language`). */
export const friendRequestMessage = (from, language = 'en') => ({
    title: text(language, 'pushFriendRequestTitle', { name: from }),
    body: text(language, 'pushFriendRequestBody'),
});

export const inviteMessage = (from, room, language = 'en') => ({
    title: text(language, 'pushInviteTitle', { name: from }),
    body: text(language, 'pushInviteBody', { room: room.name }),
});

const onTurn = game => Object.entries(game.players).find(([, player]) => player.active)?.[0];

/**
 * A turn starts in game `game` of room `roomId` (called by `startTurnClock`). If it is a new
 * player's turn and they are away, they get a notification a moment later
 * (`PUSH_DELAY_MS`), if it is still their turn then and they are still away.
 */
export const notifyTurn = (io, roomId, game) => {
    // Unit tests run the game with a fake socket.io server.
    if (typeof io?.of !== 'function') return;
    const username = onTurn(game);
    if (!username || game.phase === 'swap' || game.blindMiss || game.pickedUp || lastOnTurn.get(game) === username) return;
    lastOnTurn.set(game, username);
    setTimeout(async () => {
        const room = roomsList[roomId];
        if (!room || games[roomId] !== game || onTurn(game) !== username || game.blindMiss || game.pickedUp || !isAway(io, username)) return;
        await pushToPlayer(username, language => turnMessage(room, game, username, language), { roomId: Number(roomId) });
    }, PUSH_DELAY_MS).unref?.();
};

/**
 * The owner `startedBy` started the game at room `room` (`roomId`): every other human player whose
 * app is away gets a notification, as the swap phase waits for them.
 */
export const notifyGameStarted = (io, roomId, room, startedBy) => {
    // Unit tests run the game with a fake socket.io server.
    if (typeof io?.of !== 'function') return;
    room.players
        .filter(player => !player.bot && player.username !== startedBy && isAway(io, player.username))
        .forEach(player =>
            pushToPlayer(
                player.username,
                language => ({ title: text(language, 'pushGameStartedTitle'), body: text(language, 'pushGameStartedBody', { room: room.name }) }),
                { roomId: Number(roomId) },
            ),
        );
};

/** Sockets tell the server when the app goes to the background and comes back (`app-state`). */
export const push = io => {
    io.on('connection', socket => {
        socket.data.background = false;
        socket.on('app-state', state => {
            socket.data.background = state === 'background';
        });
    });
};
