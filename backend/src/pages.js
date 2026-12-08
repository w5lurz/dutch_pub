// Web pages the stores ask for: the privacy policy (`/privacy`) and a way to delete an account
// without the app (`/account/delete`, required by Google Play). Plain HTML, no scripts.
// The deletion page follows the browser's language (texts.js); the privacy policy is English.
// The contact address comes from the environment (PRIVACY_CONTACT), so it is not in the code.

import express, { Router } from 'express';

import { deleteAccount } from './account.js';
import { GOOGLE_ACCOUNT } from './googleAuth.js';
import { isInviteCode } from './inviteLinks.js';
import db from './models/index.js';
import { limiter } from './rateLimit.js';
import { roomById } from './rooms.js';
import { languageOfRequest, text } from './texts.js';

const User = db.user;

// Deleting asks for the password: limited like logging in (per account, and per address).
const deleteTries = limiter({ windowMs: 15 * 60 * 1000, max: 10 });
const deleteTriesPerAddress = limiter({ windowMs: 15 * 60 * 1000, max: 50 });

const POLICY_DATE = '8 December 2026';
const RULES_DATE = '28 November 2026';

export const escapeHtml = text =>
    String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export const page = (title, body, language = 'en') => `<!doctype html>
<html lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; --bg: #f9fafb; --fg: #111827; --muted: #4b5563; --card: #fff; --line: #e5e7eb; --accent: #b45309; --danger: #dc2626; }
  @media (prefers-color-scheme: dark) { :root { --bg: #111827; --fg: #f3f4f6; --muted: #9ca3af; --card: #1f2937; --line: #374151; --accent: #f59e0b; --danger: #f87171; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 1.75rem; margin: 0 0 4px; }
  h2 { font-size: 1.15rem; margin: 28px 0 8px; }
  p, li { color: var(--fg); }
  .muted { color: var(--muted); }
  a { color: var(--accent); }
  ul { padding-left: 1.25rem; }
  form { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; display: grid; gap: 12px; max-width: 420px; }
  label { display: grid; gap: 4px; font-weight: 600; }
  input { font: inherit; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
  .actions { display: grid; gap: 10px; max-width: 420px; margin: 20px 0; }
  .action { display: block; text-align: center; font-weight: 600; padding: 12px; border-radius: 8px; text-decoration: none; border: 1px solid var(--line); background: var(--card); color: var(--fg); }
  .action.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  button { font: inherit; font-weight: 600; padding: 10px 12px; border: 0; border-radius: 8px; background: var(--danger); color: #fff; cursor: pointer; }
  .note { padding: 12px 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); }
</style>
</head>
<body><main>${body}</main></body>
</html>`;

const contact = () => {
    const email = process.env.PRIVACY_CONTACT;
    return email ? `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>` : 'the contact address on the app’s store page';
};

export const privacyPolicyHtml = () => {
    const owner = escapeHtml(process.env.PRIVACY_OWNER || 'the developer of Holland Pub');
    return page(
        'Holland Pub privacy policy',
        `<h1>Holland Pub privacy policy</h1>
<p class="muted">Last updated: ${POLICY_DATE}</p>
<p>Holland Pub (in Hungarian: Holland Kocsma) is a card game for playing with friends. This policy explains what the app and its server keep about you, why, and for how long. Holland Pub is run by ${owner} (“we”). Questions: ${contact()}.</p>

<h2>What we keep</h2>
<ul>
<li><strong>Your account</strong> (if you register): username, email address, your password (stored only as a one-way hash, never in plain text) and the avatar you picked. Your email address is used only to send you a link to set a new password, when you ask for one.</li>
<li><strong>Signing in with Google</strong> (if you choose “Continue with Google”): Google tells us your Google account’s email address and its account id (a number that identifies it). We keep both with your account (an account made this way has no password), so you can sign in with Google again. We don’t keep your name or profile picture from Google, and we get nothing else from your Google account. Deleting your account removes them.</li>
<li><strong>Guest name</strong> (if you play as a guest): the name you chose, kept only in the server’s memory while your guest session lasts (at most 7 days).</li>
<li><strong>Played games</strong>: for each finished game, the winner, the usernames of the players and the date. This makes up the leaderboard that every player can see.</li>
<li><strong>Friends</strong> (if you register): whom you asked to be friends, who asked you, and who said yes. Your friends see whether you have the app open right now. Removing a friend deletes the entry.</li>
<li><strong>Tables, games and table chat</strong>: while a table exists, the server keeps its players, the cards and the chat messages, and saves them to its database every second so a game survives a server restart. They are deleted when the game ends or the table is closed, and at the latest after 24 hours.</li>
<li><strong>Chat messages with friends</strong> (if you register): the messages you and a friend write to each other, so both of you can read them on any phone. They are deleted after 30 days, and at once when either of you deletes their account.</li>
<li><strong>Blocked players</strong>: the players you blocked, until you unblock them.</li>
<li><strong>Reports</strong>: when a player is reported for breaking the <a href="/rules">chat rules</a>, we keep the report (who reported whom, why, an optional note) and the latest messages of that chat, to check it. Reports are kept for up to a year, also after an account is deleted, then deleted.</li>
<li><strong>Warnings and suspensions</strong>: if you are warned or suspended for breaking the chat rules, we keep when and why (the reason, and the moderator's note to you), and whether you have read the warning. They are kept while your account exists, and deleted with it.</li>
<li><strong>Sign-in tokens</strong>: so you stay logged in, the server keeps a hashed token for each phone you are logged in on, for up to 30 days. Logging out deletes it.</li>
<li><strong>Password reset links</strong>: when you ask for a new password, we email you a link that works once, for an hour. The server keeps only a hash of it, deleted once it is used or replaced.</li>
<li><strong>Notification token</strong> (if you allow notifications): an address the push service gives your phone, used only to tell you when it is your turn, a friend invites you to a table or writes to you (the notification shows the beginning of the message). Logging out, turning notifications off or deleting your account removes it.</li>
<li><strong>Crash reports</strong> (only in app versions where crash reporting is turned on): when the app crashes, a report with the error, the app version, the phone model and operating system is sent to Sentry. It does not contain your cards, your chat or your password.</li>
<li><strong>Connection data</strong>: like any server, ours and its hosting provider see your IP address while you are connected and may keep it in short-lived technical logs.</li>
</ul>
<p>Settings such as sounds and notifications on / off are stored on your phone only.</p>

<h2>What we don’t do</h2>
<p>No ads, no tracking across apps or websites, no analytics, and we never sell or rent your data.</p>

<h2>Who else sees it</h2>
<ul>
<li><strong>Other players</strong> see your username, avatar, your moves and your chat messages at the tables you join, and your wins on the leaderboard. Your friends also see whether you are online and the messages you write to them, and the players in the table list see whom a table's owner invited. Your email address is never shown to anyone.</li>
<li><strong>Service providers</strong> that run parts of the app for us: our server hosting provider; Expo (650 Industries), Google Firebase Cloud Messaging and Apple Push Notification service, which deliver notifications; Google, when you sign in with it (Google’s own privacy policy applies to your Google account); our email provider, which delivers password reset emails (and reports, to us); Sentry, for crash reports when turned on. They may only use the data to provide their service to us.</li>
</ul>

<h2>Why we use it</h2>
<p>To run the game you asked to play (your account, tables, games, friends, chat, notifications), to keep the chat safe by checking reports and warning or suspending players who break the <a href="/rules">chat rules</a>, and to find and fix crashes (our legitimate interest in an app that works and is safe to use).</p>

<h2>Deleting your account</h2>
<p>In the app: <strong>Account</strong> tab → <strong>Delete account</strong>. Without the app: <a href="/account/delete">the account deletion page</a>. We then delete your account, avatar, friends, blocked players, chat messages, sign-in and notification tokens (and the link to your Google account, if you signed in with Google) right away. In past played games your name is replaced with “[deleted]”, so the other players keep their results, and you no longer appear on the leaderboard.</p>

<h2>Your rights</h2>
<p>You can ask us for a copy of your data, to correct it, to delete it, or object to how we use it: write to ${contact()}. If you are in the EU, you can also complain to your data protection authority (in Hungary: NAIH, <a href="https://naih.hu">naih.hu</a>).</p>

<h2>Children</h2>
<p>Holland Pub is not meant for children. Accounts are for people aged 16 or over: whoever registers confirms it (and we keep when they did). Without an account (as a guest) you can play, but not chat. We do not knowingly keep data of anyone under 16; if you think a child has given us data, contact us and we will delete it.</p>

<h2>Changes</h2>
<p>If this policy changes, the new version will be on this page with a new date.</p>`,
    );
};

/** The chat rules (the app asks to accept them before the first message; the Play Store requires them). */
export const rulesHtml = () =>
    page(
        'Holland Pub chat rules',
        `<h1>Holland Pub chat rules</h1>
<p class="muted">Last updated: ${RULES_DATE}</p>
<p>Holland Pub (Holland Kocsma) has two chats: the chat of a table during a game, and the chat between friends. Only players with an account (aged 16 or over) can write in them (guests can read the table chat); everyone who writes agrees to these rules.</p>

<h2>Not allowed</h2>
<ul>
<li>Insults, threats, bullying or harassment of anyone.</li>
<li>Hate speech: attacking people for their origin, religion, gender, sexual orientation, disability or similar.</li>
<li>Sexual content, and anything sexual involving minors (we report this to the authorities).</li>
<li>Violence, or encouraging self-harm or illegal acts.</li>
<li>Spam, advertising or scams. Links, web and email addresses can't be sent at all.</li>
<li>Sharing personal data – addresses, phone numbers, passwords, photos – of yourself or anyone else.</li>
<li>Pretending to be someone else, including us.</li>
</ul>

<h2>What you can do</h2>
<ul>
<li><strong>Block</strong> a player: in the chat between friends (⋯ → Block) they are no longer your friend and can't write to you or add you again; at a table (tap their message) you no longer see their messages on your phone.</li>
<li><strong>Report</strong> a player: in either chat (⋯ → Report, or tap their message at a table). The report includes the latest messages of that chat.</li>
</ul>

<h2>What we do</h2>
<p>We look at every report, usually within a day. What happens to a player who broke these rules depends on how serious it was and whether it happened before: a <strong>warning</strong> in the app, a <strong>suspension for some days</strong>, or a <strong>permanent suspension</strong>. A suspended player can't log in. Threats, hate speech, sexual content and anything involving minors lead to a permanent suspension at once, and may be passed on to the authorities. Questions or appeals: ${contact()}.</p>
<p>How long messages and reports are kept: see the <a href="/privacy">privacy policy</a>.</p>`,
    );

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=hu.dutchpub.app';

/** The web version's address: WEB_URL, or the first https origin in CORS_ORIGIN (the web version's). */
export const webUrl = () => {
    const configured = process.env.WEB_URL ?? (process.env.CORS_ORIGIN ?? '').split(',').map(origin => origin.trim()).find(origin => origin.startsWith('https://'));
    return configured ? configured.replace(/\/+$/, '') : null;
};

/**
 * The page an invitation link opens (inviteLinks.js): who invites you to which table, and the ways in.
 * On Android "Open in the app" is an intent link: the app if it is installed, the Play Store if not.
 * Elsewhere (iPhone, computer) the web version, which takes the same path.
 */
export const joinPageHtml = (language, { roomId, code, room, android }) => {
    const t = (key, params) => escapeHtml(text(language, key, params));
    const path = `join/${encodeURIComponent(roomId)}?c=${encodeURIComponent(code)}`;
    const web = webUrl();
    const webLink = web ? `${web}/${path}` : null;
    const intent = `intent://${path}#Intent;scheme=dutchpub;package=hu.dutchpub.app;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;
    const actions = room
        ? [
              android ? `<a class="action primary" href="${escapeHtml(intent)}">${t('joinOpenApp')}</a>` : '',
              webLink ? `<a class="action${android ? '' : ' primary'}" href="${escapeHtml(webLink)}">${t('joinWeb')}</a>` : '',
              `<a class="action" href="${PLAY_STORE_URL}">${t('joinGetApp')}</a>`,
          ]
              .filter(Boolean)
              .join('\n')
        : '';
    return page(
        text(language, 'joinTitle'),
        `<h1>${t('joinTitle')}</h1>
${
    room
        ? `<p>${t('joinText', { owner: room.owner, room: room.name })}</p>
<div class="actions">
${actions}
</div>
<p class="muted">${t('joinHint')}</p>`
        : `<p class="note" role="status">${t('joinGone')}</p>
<div class="actions"><a class="action" href="${PLAY_STORE_URL}">${t('joinGetApp')}</a></div>`
}`,
        language,
    );
};

const deletePageHtml = (language, message, done = false) => {
    const t = key => escapeHtml(text(language, key));
    return page(
        text(language, 'deleteTitle'),
        `<h1>${t('deleteTitle')}</h1>
${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}
${
    done
        ? ''
        : `<p>${t('deleteText')}</p>
<p class="muted">${t('deleteHint')}</p>
<p class="muted">${t('deleteGoogle')}</p>
<form method="post" action="/account/delete">
<input type="hidden" name="lang" value="${escapeHtml(language)}">
<label>${t('username')} <input name="username" autocomplete="username" required></label>
<label>${t('password')} <input name="password" type="password" autocomplete="current-password" required></label>
<button type="submit">${t('deleteButton')}</button>
</form>`
}
<p><a href="/privacy">${t('privacy')}</a></p>`,
        language,
    );
};

/** `deleteAccount`'s refusal (English, for the app) in `language`. */
const refusal = (result, language) => {
    if (result.message === GOOGLE_ACCOUNT) return text(language, 'deleteGoogle');
    if (result.status === 401) return text(language, 'wrongLogin');
    const room = /^Leave the room "(.+)" first/.exec(result.message ?? '')?.[1];
    return room ? text(language, 'deleteLeaveRoom', { room }) : text(language, 'deleteInGame');
};

export const pages = () => {
    const router = Router();

    router.get('/privacy', (req, res) => res.type('html').send(privacyPolicyHtml()));
    router.get('/rules', (req, res) => res.type('html').send(rulesHtml()));

    // An invitation link (inviteLinks.js). A table that is gone, started or full shows "ask for a new link".
    router.get('/join/:roomId', (req, res) => {
        const { roomId } = req.params;
        const code = typeof req.query.c === 'string' ? req.query.c : '';
        const found = roomById(roomId);
        const room = found && !found.inGame && found.players.length < found.slots && isInviteCode(roomId, found, code) ? found : null;
        const android = /Android/i.test(req.get('user-agent') ?? '');
        res.set('Cache-Control', 'no-store');
        res.status(room ? 200 : 404).type('html').send(joinPageHtml(languageOfRequest(req), { roomId, code, room, android }));
    });

    router.get('/account/delete', (req, res) => res.type('html').send(deletePageHtml(languageOfRequest(req))));

    router.post('/account/delete', express.urlencoded({ extended: false, limit: '4kb' }), async (req, res) => {
        const language = languageOfRequest(req);
        const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
        if (!deleteTries(username.toLowerCase()) || !deleteTriesPerAddress(String(req.ip))) {
            return res.status(429).type('html').send(deletePageHtml(language, text(language, 'tooMany')));
        }
        try {
            const user = username ? await User.findOne({ where: { username } }) : null;
            const result = user ? await deleteAccount(user, req.body.password, req.app.get('io')) : { status: 401 };
            if (result.status === 204) {
                return res.type('html').send(deletePageHtml(language, text(language, 'deleted'), true));
            }
            return res.status(result.status).type('html').send(deletePageHtml(language, refusal(result, language)));
        } catch (error) {
            console.log('ACCOUNT DELETE FAILED', error.message);
            return res.status(500).type('html').send(deletePageHtml(language, text(language, 'somethingWrong')));
        }
    });

    return router;
};
