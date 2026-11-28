// Moderation of the chat reports (reports.js), for the Play Store's rules on chat between users:
// look at what was reported, mark it handled, suspend (or restore) an account.
//
//   node scripts/moderate.mjs reports            open reports (all: `reports all`)
//   node scripts/moderate.mjs report <id>        one report with its messages
//   node scripts/moderate.mjs resolve <id>       mark it handled
//   node scripts/moderate.mjs ban <username>     suspend: no logging in, logged out at once
//   node scripts/moderate.mjs unban <username>
//
// On the server: cd ~/dutch_pub/deploy && docker compose -f docker-compose.prod.yml exec app node scripts/moderate.mjs reports
// A suspended player's app is logged out at its next connection (at the latest when its
// 2-hour access token runs out). Guests can't be suspended (they have no account).
import db from '../src/models/index.js';

const [command, argument] = process.argv.slice(2);
const show = report =>
    console.log(`#${report.id}  ${new Date(report.createdAt).toISOString().slice(0, 16)}  ${report.status.padEnd(8)} ${report.reporter} -> ${report.reported}  (${report.reason}, ${report.context})`);

const usage = () => {
    console.log('Usage: node scripts/moderate.mjs reports [all] | report <id> | resolve <id> | ban <username> | unban <username>');
    process.exitCode = 1;
};

try {
    if (command === 'reports') {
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
            const user = await db.user.findOne({ where: { username: report.reported }, attributes: ['banned_at'], raw: true });
            console.log(`\n${report.reported}: ${user ? (user.banned_at ? `suspended since ${new Date(user.banned_at).toISOString()}` : 'active account') : 'no account (a guest, or deleted)'}`);
        }
    } else if (command === 'resolve' && argument) {
        const [count] = await db.report.update({ status: 'resolved' }, { where: { id: Number(argument) } });
        console.log(count ? `Report #${argument} resolved.` : `No report #${argument}.`);
    } else if ((command === 'ban' || command === 'unban') && argument) {
        const user = await db.user.findOne({ where: { username: argument } });
        if (!user) {
            console.log(`No account called ${argument}.`);
        } else if (command === 'ban') {
            await user.update({ banned_at: new Date() });
            // No new access tokens: logged out at the next refresh or connection.
            await db.refresh_token.destroy({ where: { user_id: user.id } });
            await db.report.update({ status: 'resolved' }, { where: { reported: user.username, status: 'open' } });
            console.log(`${user.username} is suspended (their open reports are resolved).`);
        } else {
            await user.update({ banned_at: null });
            console.log(`${user.username} can log in again.`);
        }
    } else {
        usage();
    }
} finally {
    await db.sequelize.close();
}
