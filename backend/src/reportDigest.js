// Once a day the moderator (PRIVACY_CONTACT) gets one email about the chat reports (reports.js):
// the ones of the last 24 hours with their messages, and how many are still open, as a reminder.
// No reports and none open: no email. Needs the SMTP settings (mail.js).
import { mailConfigured, sendMail } from './mail.js';
import db from './models/index.js';

const { Op } = db.Sequelize;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The hour (server time, 0–23; the container runs on UTC unless TZ is set) of the daily email. */
const DIGEST_HOUR = Number(process.env.REPORTS_DIGEST_HOUR ?? 7);
/** Messages shown per report in the email (all of them: scripts/moderate.mjs report <id>). */
const MESSAGES_SHOWN = 10;
const MODERATE = 'docker compose -f docker-compose.prod.yml exec app node scripts/moderate.mjs';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** One report in the email. */
const describe = report => {
    const messages = JSON.parse(report.messages).slice(-MESSAGES_SHOWN);
    return [
        `#${report.id}  ${report.reporter} reported ${report.reported} (${report.reason}, ${report.context} chat)${report.status === 'open' ? '' : `, ${report.status}`}`,
        report.note ? `   Note: ${report.note}` : null,
        ...(messages.length ? messages.map(message => `   [${message.at}] ${message.from}: ${message.text}`) : ['   (no messages)']),
    ]
        .filter(line => line !== null)
        .join('\n');
};

/**
 * Emails the summary of the 24 hours before `now`. Returns whether an email went out. Never
 * throws (a failed email is logged).
 */
export const sendReportDigest = async (now = new Date()) => {
    const to = process.env.PRIVACY_CONTACT;
    if (!to || !mailConfigured()) return false;
    try {
        const [fresh, open] = await Promise.all([
            db.report.findAll({ where: { createdAt: { [Op.gte]: new Date(now.getTime() - DAY_MS), [Op.lt]: now } }, order: [['id', 'ASC']], raw: true }),
            db.report.count({ where: { status: 'open' } }),
        ]);
        if (fresh.length === 0 && open === 0) return false;
        const text = [
            `${plural(fresh.length, 'new report')} in the last 24 hours; ${open} open in total.`,
            '',
            ...fresh.map(describe),
            '',
            'On the server (cd ~/dutch_pub/deploy):',
            `  ${MODERATE} reports            the open ones`,
            `  ${MODERATE} report <id>        one, with all its messages`,
            `  ${MODERATE} user <username>    a player's warnings and reports`,
            `  then: resolve <id>, warn <username> <reason> "note", suspend <username> <days>, ban <username>`,
        ].join('\n');
        await sendMail({ to, subject: `Holland Pub: ${plural(fresh.length, 'new report')}, ${open} open`, text });
        return true;
    } catch (error) {
        console.log('REPORT DIGEST FAILED', error.message);
        return false;
    }
};

/** Milliseconds from `now` to the next DIGEST_HOUR:00. */
export const untilNextDigest = (now = new Date(), hour = DIGEST_HOUR) => {
    const next = new Date(now);
    next.setHours(hour, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    return next.getTime() - now.getTime();
};

/** Sends the summary every day at DIGEST_HOUR. */
export const scheduleReportDigest = () => {
    const run = async () => {
        await sendReportDigest();
        setTimeout(run, untilNextDigest()).unref();
    };
    setTimeout(run, untilNextDigest()).unref();
};
