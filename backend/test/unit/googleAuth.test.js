// "Continue with Google": token checks (with a local stand-in for Google's keys) and the sign-in,
// register and link steps against an in-memory users table (no database).
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import { deleteAccount } from '../../src/account.js';
import { GOOGLE_ACCOUNT, googleAccountOf, sameEmail, setGoogleVerifier } from '../../src/googleAuth.js';
import { loginUser } from '../../src/controllers/auth.controller.js';
import {
    connectGoogle,
    GOOGLE_ACCOUNT_TAKEN,
    googleLink,
    googleRegister,
    googleSignIn,
    GUEST_GOOGLE,
    LINK_REQUIRED,
    OTHER_EMAIL,
    OTHER_GOOGLE_ACCOUNT,
} from '../../src/controllers/google.controller.js';
import { deleteMe, NOT_YOUR_GOOGLE_ACCOUNT, userBoard } from '../../src/controllers/user.controller.js';
import userRoutes from '../../src/routes/user.routes.js';
import db from '../../src/models/index.js';
import { privacyPolicyHtml } from '../../src/pages.js';
import { googleMailFor } from '../../src/passwordReset.js';
import { googleIdToken, startGoogleCerts, TEST_CLIENT_ID } from '../googleTokens.js';

const setEnv = values => {
    const before = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
    Object.assign(process.env, values);
    return () => Object.entries(before).forEach(([key, value]) => (value === undefined ? delete process.env[key] : (process.env[key] = value)));
};

describe('Google ID tokens', () => {
    let certs;
    let restoreEnv;
    before(async () => {
        certs = await startGoogleCerts();
        restoreEnv = setEnv({ GOOGLE_CLIENT_IDS: ` other-client , ${TEST_CLIENT_ID} `, GOOGLE_CERTS_URL: certs.certsUrl });
        setGoogleVerifier(null);
    });
    after(async () => {
        restoreEnv();
        setGoogleVerifier(null);
        await certs.close();
    });
    beforeEach(() => mock.method(console, 'log', () => {}));
    afterEach(() => mock.restoreAll());

    test('a token Google signed for one of our client IDs gives the account id and email', async () => {
        const account = await googleAccountOf(googleIdToken({ sub: '1001', email: 'anna@example.com' }));
        assert.deepEqual(account, { ok: true, sub: '1001', email: 'anna@example.com' });
    });

    test('expired tokens, other audiences and other issuers are refused', async () => {
        const past = Math.floor(Date.now() / 1000) - 7200;
        for (const claims of [{ exp: past, iat: past - 60 }, { aud: 'someone-elses-client' }, { iss: 'https://evil.example' }]) {
            const account = await googleAccountOf(googleIdToken({ sub: '1001', email: 'anna@example.com', ...claims }));
            assert.deepEqual(account, { ok: false, status: 401, message: 'Google sign-in failed. Please try again.' }, JSON.stringify(claims));
        }
    });

    test('a token with a broken signature is refused', async () => {
        const token = googleIdToken({ sub: '1001', email: 'anna@example.com' });
        const [header, , signature] = token.split('.');
        const forged = `${header}.${Buffer.from(JSON.stringify({ sub: '1', email: 'x@example.com', aud: TEST_CLIENT_ID })).toString('base64url')}.${signature}`;
        assert.equal((await googleAccountOf(forged)).status, 401);
    });

    test('an unverified email address is refused (it could be anyone’s)', async () => {
        const account = await googleAccountOf(googleIdToken({ sub: '1001', email: 'anna@example.com', email_verified: false }));
        assert.deepEqual(account, { ok: false, status: 403, message: 'The email address of this Google account is not verified.' });
    });

    test('anything that is not a JWT is refused without asking Google', async () => {
        for (const token of [undefined, '', 'abc', 42, 'a.b', `${'a'.repeat(5000)}.b.c`]) {
            assert.equal((await googleAccountOf(token)).status, 400);
        }
    });
});

describe('Google sign-in off', () => {
    test('without GOOGLE_CLIENT_IDS it is "not available"', async () => {
        const restore = setEnv({ GOOGLE_CLIENT_IDS: '' });
        try {
            assert.deepEqual(await googleAccountOf('a.b.c'), { ok: false, status: 503, message: 'Signing in with Google is not available on this server.' });
        } finally {
            restore();
        }
    });

    test('the privacy policy says what Google tells us', () => {
        assert.match(privacyPolicyHtml(), /Signing in with Google<\/strong>.*email address and its account id/);
    });

    test('"forgot password" for an account made with Google mails how to sign in, no link', () => {
        const mail = googleMailFor('Julcsi', 'julcsi@example.com', 'hu');
        assert.match(mail.text, /Folytatás a Google-lal.*julcsi@example\.com/);
        assert.doesNotMatch(mail.html, /href=/);
    });

    test('emails are compared without case or spaces', () => {
        assert.ok(sameEmail('Anna@Example.com ', 'anna@example.com'));
        assert.equal(sameEmail('anna@example.com', 'anne@example.com'), false);
        assert.equal(sameEmail(null, 'anna@example.com'), false);
    });
});

/** A users table in memory: rows with `update`, unique username / email / google_id (case-insensitive, as MySQL). */
const fakeUsers = () => {
    const rows = [];
    const same = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b);
    const matches = (row, where) => Object.entries(where).every(([key, value]) => same(row[key], value));
    const asRow = data => {
        const row = { ...data };
        row.update = async changes => Object.assign(row, changes);
        return row;
    };
    const add = data => {
        for (const key of ['username', 'email', 'google_id']) {
            if (data[key] != null && rows.some(row => same(row[key], data[key]))) throw Object.assign(new Error('duplicate'), { name: 'SequelizeUniqueConstraintError' });
        }
        const row = asRow({ id: rows.length + 1, password: null, google_id: null, banned_at: null, suspended_until: null, ...data });
        rows.push(row);
        return row;
    };
    mock.method(db.user, 'findOne', async ({ where }) => rows.find(row => matches(row, where)) ?? null);
    mock.method(db.user, 'findByPk', async id => rows.find(row => row.id === id) ?? null);
    mock.method(db.user, 'create', async data => add(data));
    mock.method(db.refresh_token, 'destroy', async () => 0);
    mock.method(db.refresh_token, 'create', async () => ({}));
    mock.method(db.user_profile, 'findByPk', async () => null);
    return { rows, add };
};

const fakeRes = () => ({
    statusCode: 200,
    body: undefined,
    status(code) {
        this.statusCode = code;
        return this;
    },
    send(body) {
        this.body = body;
        return this;
    },
    end() {
        return this;
    },
});

/** Calls `handler` with `body` (and `extra` request fields); resolves with the response. */
const call = async (handler, body, extra = {}) => {
    const res = fakeRes();
    await handler({ body, app: { get: () => null }, ...extra }, res);
    return res;
};

// Tokens are "verified" by name here: `<sub>|<email>`.
const token = (sub, email) => `${Buffer.from(sub).toString('base64url')}.${Buffer.from(email).toString('base64url')}.sig`;
const fakeVerifier = async idToken => {
    const [sub, email] = idToken.split('.').slice(0, 2).map(part => Buffer.from(part, 'base64url').toString());
    return { sub, email, email_verified: true };
};

describe('Continue with Google', () => {
    let users;
    let restoreEnv;
    before(() => {
        restoreEnv = setEnv({ GOOGLE_CLIENT_IDS: TEST_CLIENT_ID });
        setGoogleVerifier(fakeVerifier);
    });
    after(() => {
        restoreEnv();
        setGoogleVerifier(null);
    });
    beforeEach(() => {
        mock.method(console, 'log', () => {});
        users = fakeUsers();
    });
    afterEach(() => mock.restoreAll());

    test('a new Google account: 404 with its email, so the app asks for a username', async () => {
        const res = await call(googleSignIn, { idToken: token('g1', 'new@example.com') });
        assert.equal(res.statusCode, 404);
        assert.equal(res.body.code, 'GOOGLE_NO_ACCOUNT');
        assert.equal(res.body.email, 'new@example.com');
    });

    test('registering makes an account without a password, connected to the Google account, and logs in', async () => {
        const res = await call(googleRegister, { idToken: token('g1', 'new@example.com'), username: ' Julcsi ', ageConfirmed: true });
        assert.equal(res.statusCode, 201);
        assert.equal(res.body.username, 'Julcsi');
        assert.equal(res.body.email, 'new@example.com');
        assert.equal(res.body.hasPassword, false);
        assert.equal(typeof res.body.token, 'string');
        assert.equal(res.body.google_id, undefined, 'the Google id stays on the server');
        const [row] = users.rows;
        assert.equal(row.password, null);
        assert.equal(row.google_id, 'g1');
        assert.ok(row.age_confirmed_at instanceof Date);

        const again = await call(googleSignIn, { idToken: token('g1', 'new@example.com') });
        assert.equal(again.statusCode, 200);
        assert.equal(again.body.username, 'Julcsi');
        assert.equal(typeof again.body.refreshToken, 'string');
    });

    test('registering needs a valid, free username and "I am at least 16"', async () => {
        users.add({ username: 'Tamás', email: 'tamas@example.com', password: 'hash' });
        const idToken = token('g1', 'new@example.com');
        assert.match((await call(googleRegister, { idToken, username: 'x', ageConfirmed: true })).body.message, /^Registration Failed! A username has/);
        assert.equal((await call(googleRegister, { idToken, username: 'Julcsi' })).body.message, 'Registration Failed! Please confirm that you are at least 16 years old.');
        const taken = await call(googleRegister, { idToken, username: 'tamás', ageConfirmed: true });
        assert.equal(taken.statusCode, 400);
        assert.equal(taken.body.message, 'Registration Failed! Username is already in use!');
        assert.equal((await call(googleRegister, { idToken, username: '[deleted]', ageConfirmed: true })).statusCode, 400);
        assert.equal(users.rows.length, 1);
    });

    test('registering twice (a retry) just logs in', async () => {
        const body = { idToken: token('g1', 'new@example.com'), username: 'Julcsi', ageConfirmed: true };
        assert.equal((await call(googleRegister, body)).statusCode, 201);
        const again = await call(googleRegister, { ...body, username: 'Other' });
        assert.equal(again.statusCode, 200);
        assert.equal(again.body.username, 'Julcsi');
        assert.equal(users.rows.length, 1);
    });

    test('an account with the same email is not taken over: 409, and registering refuses too', async () => {
        users.add({ username: 'Anna', email: 'Anna@Example.com', password: 'hash' });
        const signIn = await call(googleSignIn, { idToken: token('g1', 'anna@example.com') });
        assert.equal(signIn.statusCode, 409);
        assert.deepEqual(signIn.body, { code: 'GOOGLE_LINK_REQUIRED', message: LINK_REQUIRED, email: 'anna@example.com', username: 'Anna' });
        const register = await call(googleRegister, { idToken: token('g1', 'anna@example.com'), username: 'Anna2', ageConfirmed: true });
        assert.equal(register.statusCode, 409);
        assert.equal(users.rows.length, 1);
        assert.equal(users.rows[0].google_id, null);
    });

    test('linking: the right password connects the Google account, then it signs in alone', async () => {
        // A real bcrypt hash: linking checks the password like logging in.
        const bcrypt = (await import('bcryptjs')).default;
        users.add({ username: 'Anna', email: 'anna@example.com', password: await bcrypt.hash('right-password', 4) });
        const idToken = token('g1', 'anna@example.com');

        const wrong = await call(googleLink, { idToken, username: 'Anna', password: 'wrong' });
        assert.equal(wrong.statusCode, 401);
        assert.equal(wrong.body.message, 'Wrong username, email or password.');
        assert.equal(users.rows[0].google_id, null);

        const linked = await call(googleLink, { idToken, username: 'anna@example.com', password: 'right-password' });
        assert.equal(linked.statusCode, 200);
        assert.equal(linked.body.username, 'Anna');
        assert.equal(linked.body.hasPassword, true);
        assert.equal(users.rows[0].google_id, 'g1');

        const signIn = await call(googleSignIn, { idToken });
        assert.equal(signIn.statusCode, 200);
        assert.equal(signIn.body.username, 'Anna');
    });

    test('linking refuses an account with another email, or one connected to another Google account', async () => {
        const bcrypt = (await import('bcryptjs')).default;
        const password = await bcrypt.hash('pw-123456', 4);
        users.add({ username: 'Bob', email: 'bob@example.com', password });
        users.add({ username: 'Cecil', email: 'cecil@example.com', password, google_id: 'g-other' });
        const other = await call(googleLink, { idToken: token('g1', 'anna@example.com'), username: 'Bob', password: 'pw-123456' });
        assert.equal(other.statusCode, 403);
        assert.equal(other.body.message, OTHER_EMAIL);
        const taken = await call(googleLink, { idToken: token('g2', 'cecil@example.com'), username: 'Cecil', password: 'pw-123456' });
        assert.equal(taken.statusCode, 409);
        assert.equal(users.rows[0].google_id, null);
        assert.equal(users.rows[1].google_id, 'g-other');
    });

    test('a suspended account is refused as with a password', async () => {
        users.add({ username: 'Dan', email: 'dan@example.com', google_id: 'g1', banned_at: new Date() });
        const res = await call(googleSignIn, { idToken: token('g1', 'dan@example.com') });
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.message, 'This account was suspended for breaking the chat rules.');
    });

    test('a password login of an account made with Google says so', async () => {
        users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g1' });
        const res = await call(loginUser, { username: 'Julcsi', password: 'anything' });
        assert.equal(res.statusCode, 401);
        assert.deepEqual(res.body, { code: 'GOOGLE_ACCOUNT', message: GOOGLE_ACCOUNT });
    });

    test('deleting an account made with Google: a password never works, its own Google account does', async () => {
        const row = users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g1' });
        assert.deepEqual(await deleteAccount(row, 'anything', null), { status: 401, message: GOOGLE_ACCOUNT });

        const auth = { userId: row.id, auth: { id: row.id } };
        const otherGoogle = await call(deleteMe, { idToken: token('g2', 'julcsi@example.com') }, auth);
        assert.equal(otherGoogle.statusCode, 401);
        assert.equal(otherGoogle.body.message, NOT_YOUR_GOOGLE_ACCOUNT);
        const noGoogle = await call(deleteMe, { idToken: 'garbage' }, auth);
        assert.equal(noGoogle.statusCode, 400);

        // The deletion itself (a transaction over many tables) is the e2e tests' part: here it is
        // enough that it was reached, with the Google confirmation.
        const deleted = [];
        mock.method(db.sequelize, 'transaction', async () => deleted.push(row.id));
        mock.method(db.push_token, 'destroy', async () => 0);
        const res = await call(deleteMe, { idToken: token('g1', 'julcsi@example.com') }, auth);
        assert.equal(res.statusCode, 204);
        assert.deepEqual(deleted, [row.id]);
    });
});

describe('Connecting Google on the Account tab (POST /api/users/me/google)', () => {
    let users;
    let restoreEnv;
    before(() => {
        restoreEnv = setEnv({ GOOGLE_CLIENT_IDS: TEST_CLIENT_ID });
        setGoogleVerifier(fakeVerifier);
    });
    after(() => {
        restoreEnv();
        setGoogleVerifier(null);
    });
    beforeEach(() => {
        mock.method(console, 'log', () => {});
        users = fakeUsers();
    });
    afterEach(() => {
        mock.restoreAll();
        setGoogleVerifier(fakeVerifier);
    });

    /** The request of logged-in user `row` (what verifyToken leaves on it). */
    const loggedIn = row => ({ userId: row.id, auth: { id: row.id, username: row.username } });

    test('the route needs a login', () => {
        const layer = userRoutes.stack.find(entry => entry.route?.path === '/me/google');
        assert.ok(layer?.route.methods.post);
        assert.ok(layer.route.stack.some(entry => entry.name === 'verifyToken'));
    });

    test('any Google account (another email too) gets connected; the email stays; then it signs in with Google', async () => {
        const row = users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash' });
        assert.equal((await call(userBoard, {}, loggedIn(row))).body.hasGoogle, false);

        const idToken = token('g1', 'anna.other@gmail.com');
        const res = await call(connectGoogle, { idToken }, loggedIn(row));
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.username, 'Anna');
        assert.equal(res.body.email, 'anna@example.com');
        assert.equal(res.body.hasGoogle, true);
        assert.equal(res.body.hasPassword, true);
        assert.equal(res.body.google_id, undefined, 'the Google id stays on the server');
        assert.equal(row.google_id, 'g1');
        assert.equal(row.email, 'anna@example.com');
        assert.equal((await call(userBoard, {}, loggedIn(row))).body.hasGoogle, true);

        // A retry (the same Google account): fine.
        assert.equal((await call(connectGoogle, { idToken }, loggedIn(row))).statusCode, 200);

        const signIn = await call(googleSignIn, { idToken });
        assert.equal(signIn.statusCode, 200);
        assert.equal(signIn.body.username, 'Anna');
    });

    test('a Google account connected to another account is refused', async () => {
        users.add({ username: 'Bob', email: 'bob@example.com', password: 'hash', google_id: 'g1' });
        const row = users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash' });
        const res = await call(connectGoogle, { idToken: token('g1', 'bob@example.com') }, loggedIn(row));
        assert.equal(res.statusCode, 409);
        assert.equal(res.body.message, GOOGLE_ACCOUNT_TAKEN);
        assert.equal(row.google_id, null);
    });

    test('an account connected to another Google account is refused', async () => {
        const row = users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash', google_id: 'g-other' });
        const res = await call(connectGoogle, { idToken: token('g1', 'anna@example.com') }, loggedIn(row));
        assert.equal(res.statusCode, 409);
        assert.equal(res.body.message, OTHER_GOOGLE_ACCOUNT);
        assert.equal(row.google_id, 'g-other');
    });

    test('a bad token is refused, and the refusal is logged without the token’s email or account id', async () => {
        const row = users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash' });
        assert.equal((await call(connectGoogle, { idToken: 'garbage' }, loggedIn(row))).statusCode, 400);
        assert.equal((await call(connectGoogle, {}, loggedIn(row))).statusCode, 400);

        setGoogleVerifier(async () => {
            throw new Error('Token used too late, 1 > 0: {"sub":"g-secret","email":"secret@example.com"}');
        });
        const res = await call(connectGoogle, { idToken: token('g1', 'anna@example.com') }, loggedIn(row));
        assert.equal(res.statusCode, 401);
        assert.equal(res.body.message, 'Google sign-in failed. Please try again.');
        assert.equal(row.google_id, null);
        const logged = console.log.mock.calls.map(c => c.arguments.join(' ')).join('\n');
        assert.match(logged, /GOOGLE TOKEN REFUSED Token used too late/);
        assert.doesNotMatch(logged, /g-secret|secret@example\.com/);
    });

    test('without GOOGLE_CLIENT_IDS it is "not available"', async () => {
        const row = users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash' });
        const restore = setEnv({ GOOGLE_CLIENT_IDS: '' });
        try {
            const res = await call(connectGoogle, { idToken: token('g1', 'anna@example.com') }, loggedIn(row));
            assert.equal(res.statusCode, 503);
            assert.equal(res.body.message, 'Signing in with Google is not available on this server.');
            assert.equal(row.google_id, null);
        } finally {
            restore();
        }
    });

    test('guests have no account to connect it to (their id is never looked up)', async () => {
        const row = users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash' });
        const res = await call(connectGoogle, { idToken: token('g1', 'anna@example.com') }, { userId: row.id, auth: { id: row.id, username: 'Guest', guest: true } });
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.message, GUEST_GOOGLE);
        assert.equal(row.google_id, null);
    });

    test('the privacy policy says Google can be connected on the Account tab', () => {
        assert.match(privacyPolicyHtml(), /Account<\/strong> tab → <strong>Connect Google account/);
    });
});
