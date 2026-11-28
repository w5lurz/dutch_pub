// Reporting a player for breaking the chat rules, from the chat between friends ('chat') or a
// table's chat ('game'; guests can report there too). The report keeps the latest messages of
// that chat, for the moderator, who gets a daily email about them (reportDigest.js, to
// PRIVACY_CONTACT) and handles them with scripts/moderate.mjs (look, resolve, warn, suspend).
// Kept REPORT_DAYS.

import { roomMessages } from './chat.js';
import { latestBetween } from './messages.js';
import db from './models/index.js';
import { registeredError, rejected, userNamed } from './friends.js';
import { roomsList } from './rooms.js';
import { identityError } from './socketAuth.js';

const Report = db.report;

export const REPORT_REASONS = ['harassment', 'hate', 'sexual', 'spam', 'other'];
const CONTEXTS = ['chat', 'game'];
/** Messages kept with a report. */
const SNAPSHOT = 30;
/** Reports one player can send per hour. */
const REPORTS_PER_HOUR = 10;
/** Reporter name -> times of their reports in the last hour. */
const recent = new Map();

/** Checks a `report-player` request (before the database): error or null. */
export const reportError = (socket, { username, context, reason, note } = {}) => {
    const error = identityError(socket);
    if (error) return error;
    if (typeof username !== 'string' || !username || username === socket.data.user.username) return 'Invalid request.';
    if (!CONTEXTS.includes(context) || !REPORT_REASONS.includes(reason)) return 'Invalid request.';
    if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > 500)) return 'Invalid request.';
    if (context === 'chat') return registeredError(socket);
    return null;
};

/** Whether `reporter` may send another report now (and counts it). */
const allowed = (reporter, now = Date.now()) => {
    const times = (recent.get(reporter) ?? []).filter(time => now - time < 60 * 60 * 1000);
    if (times.length >= REPORTS_PER_HOUR) {
        recent.set(reporter, times);
        return false;
    }
    recent.set(reporter, [...times, now]);
    return true;
};

/** The latest messages of the reporter's table chat (`{ from, text, at }`). */
const tableMessages = reporter => {
    const room = Object.values(roomsList).find(other => other.players.some(player => player.username === reporter));
    return (room ? (roomMessages[room.socketRoomId] ?? []) : []).slice(-SNAPSHOT).map(message => ({ from: message.senderName, text: message.message, at: message.time }));
};

export const reports = io => {
    io.on('connection', socket => {
        socket.on('report-player', async payload => {
            const { username, context, reason, note } = payload ?? {};
            if (rejected(socket, reportError(socket, { username, context, reason, note }))) return;
            const reporter = socket.data.user.username;
            if (!allowed(reporter)) return rejected(socket, 'Too many reports. Please try again later.');
            let messages = [];
            if (context === 'chat') {
                const other = await userNamed(username);
                if (other) messages = await latestBetween(socket.data.user, other, SNAPSHOT);
            } else {
                messages = tableMessages(reporter);
            }
            await Report.create({
                reporter,
                reported: username,
                context,
                reason,
                note: typeof note === 'string' && note.trim() ? note.trim() : null,
                messages: JSON.stringify(messages),
            });
            socket.emit('report-received', { username });
        });
    });
};
