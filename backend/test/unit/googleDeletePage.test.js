// The account deletion page's "Confirm with Google" (pages.js): Google's button only when Google
// sign-in is set up, with a Content-Security-Policy that lets in Google's script and nothing else;
// the token is checked like every Google sign-in (signed tokens from a local stand-in for Google's
// keys); the account connected to it is shown, then deleted; the browser is asked to remove the
// app's access to the Google account. Against an in-memory users table (no database).
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

import bcrypt from 'bcryptjs';
import express from 'express';

import { googleAccountOf, setGoogleVerifier } from '../../src/googleAuth.js';
import db from '../../src/models/index.js';
import { pages, privacyPolicyHtml } from '../../src/pages.js';
import { googleIdToken, startGoogleCerts, TEST_CLIENT_ID } from '../googleTokens.js';

const setEnv = values => {
    const before = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
    Object.assign(process.env, values);
    return () => Object.entries(before).forEach(([key, value]) => (value === undefined ? delete process.env[key] : (process.env[key] = value)));
};

/** Users in memory; `deleted` lists the ids whose deletion (the transaction over all tables) ran. */
const fakeUsers = () => {
    const rows = [];
    const deleted = [];
    const same = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b);
    // The user a request found last: the one its deletion is about.
    let found = null;
    mock.method(db.user, 'findOne', async ({ where }) => {
        found = rows.find(row => Object.entries(where).every(([key, value]) => same(row[key], value))) ?? null;
        return found;
    });
    // The deletion itself (a transaction over many tables) is the e2e tests' part: here, that it
    // was reached, and for whom.
    mock.method(db.sequelize, 'transaction', async () => {
        deleted.push(found.id);
        rows.splice(rows.indexOf(found), 1);
    });
    mock.method(db.push_token, 'destroy', async () => 0);
    const add = data => {
        const row = { id: rows.length + deleted.length + 1, password: null, google_id: null, banned_at: null, suspended_until: null, ...data };
        rows.push(row);
        return row;
    };
    return { rows, deleted, add };
};

describe('the account deletion page with Google', () => {
    let certs;
    let server;
    let base;
    let restoreEnv;
    let users;

    before(async () => {
        certs = await startGoogleCerts();
        restoreEnv = setEnv({ GOOGLE_CLIENT_IDS: `${TEST_CLIENT_ID}, other-client`, GOOGLE_CERTS_URL: certs.certsUrl });
        setGoogleVerifier(null);
        const app = express();
        // As app.js: every page starts with "nothing from elsewhere".
        app.use((req, res, next) => {
            res.set({ 'Content-Security-Policy': "default-src 'none'", 'Referrer-Policy': 'no-referrer' });
            next();
        });
        app.use(pages());
        server = await new Promise(resolve => {
            const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
        });
        base = `http://127.0.0.1:${server.address().port}`;
    });
    after(async () => {
        restoreEnv();
        setGoogleVerifier(null);
        await new Promise(resolve => server.close(resolve));
        await certs.close();
    });
    beforeEach(() => {
        mock.method(console, 'log', () => {});
        users = fakeUsers();
    });
    afterEach(() => mock.restoreAll());

    const get = (path, headers = {}) => fetch(`${base}${path}`, { headers });
    const post = (path, fields, headers = {}) =>
        fetch(`${base}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
            body: new URLSearchParams(fields).toString(),
        });
    const page = async res => ({ status: res.status, csp: res.headers.get('content-security-policy'), referrer: res.headers.get('referrer-policy'), html: await res.text() });

    test('the page shows Google’s button (the web client ID) and the password form; the CSP lets in only Google’s sign-in', async () => {
        const { status, csp, referrer, html } = await page(await get('/account/delete'));
        assert.equal(status, 200);
        assert.match(html, new RegExp(`id="google-button"[^>]*data-client-id="${TEST_CLIENT_ID}"`));
        assert.match(html, /<script src="https:\/\/accounts\.google\.com\/gsi\/client\?hl=en" async><\/script>/);
        assert.match(html, /action="\/account\/delete"/, 'the password form stays');
        assert.match(html, /Signed up with Google\?/);

        const nonce = /<script nonce="([^"]+)">/.exec(html)?.[1];
        assert.ok(nonce && nonce.length >= 16);
        assert.equal(
            csp,
            `default-src 'none'; script-src 'nonce-${nonce}' https://accounts.google.com/gsi/client; style-src 'unsafe-inline' https://accounts.google.com/gsi/style; ` +
                "frame-src https://accounts.google.com/gsi/; connect-src https://accounts.google.com/gsi/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        );
        // GIS checks the page's origin (Authorised JavaScript origins) from the Referer.
        assert.equal(referrer, 'strict-origin-when-cross-origin');
        assert.notEqual(/<script nonce="([^"]+)">/.exec(await (await get('/account/delete')).text())[1], nonce, 'a new nonce every time');
    });

    test('a valid token: first the account’s name, then (confirmed) it is deleted and the browser revokes the app’s access', async () => {
        const row = users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g-1001' });
        const idToken = googleIdToken({ sub: 'g-1001', email: 'julcsi@example.com' });

        const ask = await page(await post('/account/delete/google', { idToken, lang: 'en' }));
        assert.equal(ask.status, 200);
        assert.match(ask.html, /Delete the account Julcsi\? This can’t be undone\./);
        assert.match(ask.html, /<input type="hidden" name="confirm" value="yes">/);
        assert.ok(ask.html.includes(`name="idToken" value="${idToken}"`));
        assert.doesNotMatch(ask.html, /<script/, 'no Google script needed to confirm');
        assert.equal(ask.csp, "default-src 'none'", 'the strict policy stays');
        assert.deepEqual(users.deleted, [], 'nothing deleted yet');

        const done = await page(await post('/account/delete/google', { idToken, lang: 'en', confirm: 'yes' }));
        assert.equal(done.status, 200);
        assert.match(done.html, /Your account has been deleted\./);
        assert.deepEqual(users.deleted, [row.id]);
        assert.match(done.html, /id="google-revoke" hidden data-client-id="test-web-client\.apps\.googleusercontent\.com" data-hint="g-1001"/);
        assert.match(done.html, /google\.accounts\.id\.revoke\(slot\.dataset\.hint/);
        assert.match(done.html, /href="https:\/\/myaccount\.google\.com\/connections"/);
        assert.match(done.csp, /script-src 'nonce-[^']+' https:\/\/accounts\.google\.com\/gsi\/client;/);
    });

    test('in the browser’s language', async () => {
        users.add({ username: 'Tamás', email: 'tamas@example.com', google_id: 'g-7' });
        const ask = await page(await post('/account/delete/google', { idToken: googleIdToken({ sub: 'g-7', email: 'tamas@example.com' }) }, { 'Accept-Language': 'hu-HU,hu;q=0.9' }));
        assert.match(ask.html, /Törlöd a\(z\) Tamás fiókot\?/);
        assert.match(ask.html, /<input type="hidden" name="lang" value="hu">/);
        const form = await (await get('/account/delete', { 'Accept-Language': 'zh-CN' })).text();
        assert.match(form, /gsi\/client\?hl=zh-CN"/);
        assert.match(form, /data-locale="zh-CN"/);
    });

    test('a Google account no account is connected to says so; the one with its email is not touched', async () => {
        users.add({ username: 'Anna', email: 'anna@example.com', password: 'hash' });
        const res = await page(await post('/account/delete/google', { idToken: googleIdToken({ sub: 'g-2', email: 'anna@example.com' }), confirm: 'yes' }));
        assert.equal(res.status, 404);
        assert.match(res.html, /No Holland Pub account is connected to this Google account\./);
        assert.deepEqual(users.deleted, []);
    });

    test('bad tokens are refused: another client’s, expired, forged, not a token, an unverified email', async () => {
        users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g-1001' });
        const claims = { sub: 'g-1001', email: 'julcsi@example.com' };
        const past = Math.floor(Date.now() / 1000) - 7200;
        const [header, , signature] = googleIdToken(claims).split('.');
        const forged = `${header}.${Buffer.from(JSON.stringify({ ...claims, aud: TEST_CLIENT_ID })).toString('base64url')}.${signature}`;
        for (const [idToken, status] of [
            [googleIdToken({ ...claims, aud: 'someone-elses-client' }), 401],
            [googleIdToken({ ...claims, exp: past, iat: past - 60 }), 401],
            [forged, 401],
            ['garbage', 400],
            [googleIdToken({ ...claims, email_verified: false }), 403],
        ]) {
            const res = await page(await post('/account/delete/google', { idToken, confirm: 'yes' }));
            assert.equal(res.status, status, idToken);
            assert.match(res.html, status === 403 ? /is not verified/ : /Google could not confirm it/);
        }
        assert.deepEqual(users.deleted, []);
    });

    test('a refused token is not logged with its email or account id', async () => {
        const past = Math.floor(Date.now() / 1000) - 7200;
        await googleAccountOf(googleIdToken({ sub: 'g-secret-id', email: 'secret@example.com', exp: past, iat: past - 60 }));
        const [header, , signature] = googleIdToken({ sub: 'g-secret-id', email: 'secret@example.com' }).split('.');
        await googleAccountOf(`${header}.${Buffer.from(JSON.stringify({ sub: 'g-secret-id' })).toString('base64url')}.${signature}`);
        const logged = console.log.mock.calls.map(call => call.arguments.join(' '));
        assert.equal(logged.length, 2);
        assert.match(logged[0], /^GOOGLE TOKEN REFUSED Token used too late/);
        for (const line of logged) assert.doesNotMatch(line, /secret|g-secret-id|eyJ/);
    });

    test('in a game: not deleted, and the page says why', async () => {
        users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g-1001' });
        const { roomsList } = await import('../../src/rooms.js');
        roomsList['test-room'] = { name: 'Kocsma', inGame: true, players: [{ username: 'Julcsi' }] };
        try {
            const res = await page(await post('/account/delete/google', { idToken: googleIdToken({ sub: 'g-1001', email: 'julcsi@example.com' }), confirm: 'yes' }));
            assert.equal(res.status, 409);
            assert.match(res.html, /You are in a running game/);
            assert.deepEqual(users.deleted, []);
        } finally {
            delete roomsList['test-room'];
        }
    });

    test('the password form: an account made with Google is pointed to Google; a linked one is deleted with its password and revoked too', async () => {
        users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g-1001' });
        const google = await page(await post('/account/delete', { username: 'Julcsi', password: 'anything' }));
        assert.equal(google.status, 401);
        assert.match(google.html, /This account signs in with Google and has no password: confirm with Google instead\./);

        const password = await bcrypt.hash('right-password', 4);
        const linked = users.add({ username: 'Anna', email: 'anna@example.com', password, google_id: 'g-2002' });
        const done = await page(await post('/account/delete', { username: 'Anna', password: 'right-password' }));
        assert.equal(done.status, 200);
        assert.deepEqual(users.deleted, [linked.id]);
        assert.match(done.html, /data-hint="g-2002"/);

        const plain = users.add({ username: 'Bob', email: 'bob@example.com', password });
        const bob = await page(await post('/account/delete', { username: 'Bob', password: 'right-password' }));
        assert.equal(bob.status, 200);
        assert.deepEqual(users.deleted, [linked.id, plain.id]);
        assert.doesNotMatch(bob.html, /<script/, 'no Google for an account without it');
        assert.equal(bob.csp, "default-src 'none'");
    });

    test('without GOOGLE_CLIENT_IDS: no Google on the page, the endpoint is "not available", the password form works as before', async () => {
        const restore = setEnv({ GOOGLE_CLIENT_IDS: '' });
        try {
            const form = await page(await get('/account/delete'));
            assert.equal(form.status, 200);
            assert.doesNotMatch(form.html, /<script|google-button/);
            assert.match(form.html, /Accounts made with Google have no password/);
            assert.match(form.html, /action="\/account\/delete"/);
            assert.equal(form.csp, "default-src 'none'");
            assert.equal(form.referrer, 'no-referrer');

            users.add({ username: 'Julcsi', email: 'julcsi@example.com', google_id: 'g-1001' });
            const res = await page(await post('/account/delete/google', { idToken: googleIdToken({ sub: 'g-1001', email: 'julcsi@example.com' }), confirm: 'yes' }));
            assert.equal(res.status, 503);
            assert.deepEqual(users.deleted, []);
        } finally {
            restore();
        }
    });
});

test('the privacy policy says deleting removes the link to Google and asks Google to remove the app’s access, and where to remove it any time', () => {
    const html = privacyPolicyHtml();
    // Revoking happens in the phone's or browser's Google session, so it can fail: the policy only promises to ask.
    assert.match(html, /the link to your Google account; we also ask Google to remove Holland Pub’s access to your Google account/);
    assert.match(html, /the link to your Google account, and we ask Google to remove Holland Pub’s access to it\./);
    assert.doesNotMatch(html, /we also remove Holland Pub’s access/);
    assert.match(html, /<a href="https:\/\/myaccount\.google\.com\/connections">myaccount\.google\.com\/connections<\/a>/);
    assert.match(html, /Last updated: 10 December 2026/);
});
