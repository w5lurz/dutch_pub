// What the moderator decided about a player who broke the chat rules (scripts/moderate.mjs): a
// warning, a suspension for some days (`suspended_until`), or a permanent one (`banned_at`).
//
// - A suspended account can't log in or refresh its session (auth.controller.js) or connect
//   (socketAuth.js); an app that is open is told (`account-suspended`) and disconnected within
//   MODERATION_CHECK_MS, as the moderator works from another process.
// - A warning is shown in the app (`moderation-warning`) when it connects, or within
//   MODERATION_CHECK_MS when it is open, until the user taps "I understand" (`warning-seen`).
import db from './models/index.js';

const { Op } = db.Sequelize;

/** How often the open apps are checked for new warnings and suspensions. Env for tests. */
const MODERATION_CHECK_MS = Number(process.env.MODERATION_CHECK_MS ?? 30 * 1000);

/** The answer to a permanently suspended account. */
export const BANNED = 'This account was suspended for breaking the chat rules.';
/** The answer to an account suspended for a while (the app shows the date in its language). */
export const suspendedUntilMessage = until => `This account is suspended until ${until.toISOString()} for breaking the chat rules.`;

/** Why `user` (a users row with `banned_at`, `suspended_until`) can't log in now, or null. */
export const suspensionOf = (user, now = new Date()) => {
    if (!user) return null;
    if (user.banned_at) return BANNED;
    const until = user.suspended_until ? new Date(user.suspended_until) : null;
    return until && until > now ? suspendedUntilMessage(until) : null;
};

/** A warning as the app gets it. */
const asNotice = warning => ({
    id: warning.id,
    reason: warning.reason,
    note: warning.note ?? null,
    at: new Date(warning.createdAt).toISOString(),
});

/** Sends `socket` the warnings it hasn't been sent yet (each socket gets each one once). */
const sendWarnings = (socket, warnings) => {
    socket.data.warningsSent ??= new Set();
    for (const warning of warnings) {
        if (socket.data.warningsSent.has(warning.id)) continue;
        socket.data.warningsSent.add(warning.id);
        socket.emit('moderation-warning', asNotice(warning));
    }
};

const registeredSockets = io => [...io.of('/').sockets.values()].filter(socket => socket.data.user && !socket.data.user.isGuest);

/** Tells the open apps of suspended accounts and disconnects them; delivers new warnings. */
export const checkOpenApps = async io => {
    const sockets = registeredSockets(io);
    if (sockets.length === 0) return;
    const ids = [...new Set(sockets.map(socket => socket.data.user.id))];
    const [suspended, warnings] = await Promise.all([
        db.user.findAll({
            where: { id: ids, [Op.or]: [{ banned_at: { [Op.ne]: null } }, { suspended_until: { [Op.gt]: new Date() } }] },
            attributes: ['id', 'banned_at', 'suspended_until'],
            raw: true,
        }),
        db.warning.findAll({ where: { user_id: ids, seen_at: null }, order: [['id', 'ASC']], raw: true }),
    ]);
    const reasons = new Map(suspended.map(user => [user.id, suspensionOf(user)]));
    for (const socket of sockets) {
        const reason = reasons.get(socket.data.user.id);
        if (reason) {
            socket.emit('account-suspended', reason);
            socket.disconnect(true);
        } else {
            sendWarnings(socket, warnings.filter(warning => warning.user_id === socket.data.user.id));
        }
    }
};

export const moderation = io => {
    io.on('connection', async socket => {
        const user = socket.data.user;
        if (!user || user.isGuest) return;

        // The user read the warning ("I understand"): it isn't shown again.
        socket.on('warning-seen', async id => {
            if (!Number.isInteger(id)) return;
            await db.warning.update({ seen_at: new Date() }, { where: { id, user_id: user.id, seen_at: null } });
        });

        try {
            sendWarnings(socket, await db.warning.findAll({ where: { user_id: user.id, seen_at: null }, order: [['id', 'ASC']], raw: true }));
        } catch (error) {
            console.error('Warnings could not be sent:', error);
        }
    });

    setInterval(() => checkOpenApps(io).catch(error => console.error('Moderation check failed:', error)), MODERATION_CHECK_MS).unref();
};
