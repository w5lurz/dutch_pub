// Moderation of the chat reports (reports.js), for the Play Store's rules on chat between users:
// look at what was reported, then resolve it, warn the player, or suspend their account for some
// days or for good (moderation.js).
//
//   node scripts/moderate.mjs reports                     open reports (all: `reports all`)
//   node scripts/moderate.mjs report <id>                 one report with its messages
//   node scripts/moderate.mjs user <username>             their account, warnings, suspensions and reports
//   node scripts/moderate.mjs resolve <id>                nothing to do: mark it handled
//   node scripts/moderate.mjs warn <username> <reason> [note]
//                                                         a warning in their app; reason: harassment,
//                                                         hate, sexual, spam or other; the note is
//                                                         shown to them (optional, in quotes)
//   node scripts/moderate.mjs suspend <username> <days>   no logging in for <days> days
//   node scripts/moderate.mjs ban <username>              suspended for good
//   node scripts/moderate.mjs unban <username>            ends a suspension (either kind)
//
// warn, suspend and ban resolve the player's open reports. An open app gets a warning, or is
// logged out, within 30 seconds; otherwise at its next start. Guests can't be warned or
// suspended (they have no account, and they can't write in the chats either).
//
// A fair order (the rules page promises it): a first, milder case (rudeness, spam) gets a warning;
// again after a warning, a suspension of 7 days; again after that, ban. Threats, hate speech,
// sexual content or anything involving minors: ban at once (and, for minors or real threats,
// report it to the police).
//
// On the server: cd ~/dutch_pub/deploy && docker compose -f docker-compose.prod.yml exec app node scripts/moderate.mjs reports
import { REPORT_REASONS } from '@dutch-pub/shared';
import db from '../src/models/index.js';

const [command, argument, ...rest] = process.argv.slice(2);
const DAY_MS = 24 * 60 * 60 * 1000;
const date = value => new Date(value).toISOString().slice(0, 16).replace('T', ' ');
const show = report =>
    console.log(`#${report.id}  ${date(report.createdAt)}  ${report.status.padEnd(8)} ${report.reporter} -> ${report.reported}  (${report.reason}, ${report.context})`);

/** "active", "suspended until …" or "suspended for good", with the number of warnings. */
const standing = async user => {
    const warnings = await db.warning.count({ where: { user_id: user.id } });
    const until = user.suspended_until && new Date(user.suspended_until) > new Date() ? user.suspended_until : null;
    const state = user.banned_at ? `suspended for good since ${date(user.banned_at)}` : until ? `suspended until ${date(until)}` : 'active';
    return `${state}, ${warnings} warning${warnings === 1 ? '' : 's'}`;
};

const resolveOpenReports = username => db.report.update({ status: 'resolved' }, { where: { reported: username, status: 'open' } });

const usage = () => {
    console.log(
        'Usage: node scripts/moderate.mjs reports [all] | report <id> | user <username> | resolve <id> | warn <username> <reason> [note] | suspend <username> <days> | ban <username> | unban <username>',
    );
    process.exitCode = 1;
};

try {
    const account = ['user', 'warn', 'suspend', 'ban', 'unban'].includes(command) && argument ? await db.user.findOne({ where: { username: argument } }) : null;
    if (['user', 'warn', 'suspend', 'ban', 'unban'].includes(command) && argument && !account) {
        console.log(`No account called ${argument}.`);
    } else if (command === 'reports') {
        const rows = await db.report.findAll({ where: argument === 'all' ? {} : { status: 'open' }, order: [['id', 'ASC']], raw: true });
        if (rows.length === 0) console.log(argument === 'all' ? 'No reports.' : 'No open reports.');
        rows.forEach(show);
    } else if (command === 'report' && argument) {
        const report = await db.report.findByPk(Number(argument), { raw: true });
        if (!report) {
            console.log(`No report #${argument}.`);
        } else {
            show(report);
            if (report.note) console.log(`Note: ${report.note}`);
            console.log('');
            for (const message of JSON.parse(report.messages)) console.log(`[${message.at}] ${message.from}: ${message.text}`);
            const user = await db.user.findOne({ where: { username: report.reported } });
            const reports = await db.report.count({ where: { reported: report.reported } });
            console.log(`\n${report.reported}: ${user ? await standing(user) : 'no account (a guest, or deleted)'}, reported ${reports} time${reports === 1 ? '' : 's'}`);
        }
    } else if (command === 'user' && account) {
        console.log(`${account.username}: ${await standing(account)}`);
        const warnings = await db.warning.findAll({ where: { user_id: account.id }, order: [['id', 'ASC']], raw: true });
        for (const warning of warnings) {
            console.log(`  warned ${date(warning.createdAt)} (${warning.reason})${warning.note ? `: ${warning.note}` : ''}${warning.seen_at ? '' : '  [not read yet]'}`);
        }
        const reports = await db.report.findAll({ where: { reported: account.username }, order: [['id', 'ASC']], raw: true });
        if (reports.length === 0) console.log('  never reported');
        reports.forEach(report => show(report));
    } else if (command === 'resolve' && argument) {
        const [count] = await db.report.update({ status: 'resolved' }, { where: { id: Number(argument) } });
        console.log(count ? `Report #${argument} resolved.` : `No report #${argument}.`);
    } else if (command === 'warn' && account && REPORT_REASONS.includes(rest[0])) {
        const note = rest.slice(1).join(' ').trim().slice(0, 500) || null;
        await db.warning.create({ user_id: account.id, reason: rest[0], note });
        await resolveOpenReports(account.username);
        console.log(`${account.username} is warned (${await standing(account)}); they see it in the app. Their open reports are resolved.`);
    } else if (command === 'warn') {
        console.log(`Give a reason: ${REPORT_REASONS.join(', ')}.`);
        process.exitCode = 1;
    } else if (command === 'suspend' && account && Number(rest[0]) > 0) {
        const until = new Date(Date.now() + Number(rest[0]) * DAY_MS);
        await account.update({ suspended_until: until });
        // No new access tokens; an open app is logged out by the server (moderation.js).
        await db.refresh_token.destroy({ where: { user_id: account.id } });
        await resolveOpenReports(account.username);
        console.log(`${account.username} is suspended until ${date(until)} UTC. Their open reports are resolved.`);
    } else if (command === 'suspend') {
        console.log('Give the number of days, e.g. suspend <username> 7.');
        process.exitCode = 1;
    } else if (command === 'ban' && account) {
        await account.update({ banned_at: new Date() });
        await db.refresh_token.destroy({ where: { user_id: account.id } });
        await resolveOpenReports(account.username);
        console.log(`${account.username} is suspended for good. Their open reports are resolved.`);
    } else if (command === 'unban' && account) {
        await account.update({ banned_at: null, suspended_until: null });
        console.log(`${account.username} can log in again.`);
    } else {
        usage();
    }
} finally {
    await db.sequelize.close();
}
