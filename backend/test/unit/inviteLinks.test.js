import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { MAX_INVITED } from '../../src/friends.js';
import { inviteCode, inviteLinkError, inviteUrl, isInviteCode, openInviteLinkError } from '../../src/inviteLinks.js';
import { joinPageHtml, webUrl } from '../../src/pages.js';
import { modifyRooms } from '../../src/rooms.js';

const socketOf = (username, isGuest = false) => ({ id: `socket-${username}`, data: { user: { id: 1, username, isGuest } } });
const owner = socketOf('owner');
const guest = socketOf('visitor', true);

const room = (extra = {}) => ({
    name: 'Friday',
    owner: 'owner',
    players: [{ username: 'owner' }],
    slots: 3,
    visibility: 'private',
    invited: [],
    created: 1764000000000,
    ...extra,
});

describe('invitation links', () => {
    const saved = { PUBLIC_URL: process.env.PUBLIC_URL, WEB_URL: process.env.WEB_URL, CORS_ORIGIN: process.env.CORS_ORIGIN };
    beforeEach(() => {
        process.env.PUBLIC_URL = 'https://server.example/';
        modifyRooms({ 1: room() });
    });
    afterEach(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    test('the code belongs to one table: its id, owner and creation time', () => {
        const code = inviteCode(1, room());
        assert.match(code, /^[A-Za-z0-9_-]{10}$/);
        assert.equal(isInviteCode(1, room(), code), true);
        assert.equal(isInviteCode('1', room(), code), true);
        assert.equal(isInviteCode(2, room(), code), false);
        assert.equal(isInviteCode(1, room({ owner: 'other' }), code), false);
        // A later table that got the same id.
        assert.equal(isInviteCode(1, room({ created: 1764000000001 }), code), false);
        assert.equal(isInviteCode(1, room(), code.slice(0, 9)), false);
        assert.equal(isInviteCode(1, room(), undefined), false);
    });

    test('the link points at the server, without a double slash', () => {
        assert.equal(inviteUrl(1, room()), `https://server.example/join/1?c=${inviteCode(1, room())}`);
        delete process.env.PUBLIC_URL;
        assert.equal(inviteUrl(1, room()), null);
    });

    test('only the owner gets the link, before the game, with PUBLIC_URL', () => {
        assert.equal(inviteLinkError(owner, 1), null);
        assert.equal(inviteLinkError(guest, 1), 'Only the room owner can do that.');
        assert.equal(inviteLinkError(owner, 9), 'This room does not exist.');
        modifyRooms({ 1: room({ inGame: true }) });
        assert.equal(inviteLinkError(owner, 1), 'The game has started already.');
        modifyRooms({ 1: room() });
        delete process.env.PUBLIC_URL;
        assert.equal(inviteLinkError(owner, 1), 'Invitation links are not available on this server.');
        assert.equal(inviteLinkError({ data: {} }, 1), 'You need to log in or join as a guest first.');
    });

    test('opening it: anyone with the right code (guests too), while there is a free seat', () => {
        const code = inviteCode(1, room());
        assert.equal(openInviteLinkError(guest, { roomId: 1, code }), null);
        assert.equal(openInviteLinkError(guest, { roomId: 1, code: 'wrongcode0' }), 'This invitation link is no longer valid.');
        assert.equal(openInviteLinkError(guest, { roomId: 2, code }), 'This invitation link is no longer valid.');
        assert.equal(openInviteLinkError(guest), 'This invitation link is no longer valid.');
        assert.equal(openInviteLinkError({ data: {} }, { roomId: 1, code }), 'You need to log in or join as a guest first.');
        // The owner opening their own link: nothing to do.
        assert.equal(openInviteLinkError(owner, { roomId: 1, code }), null);
        modifyRooms({ 1: room({ slots: 1 }) });
        assert.equal(openInviteLinkError(guest, { roomId: 1, code }), 'This room is full.');
        modifyRooms({ 1: room({ inGame: true }) });
        assert.equal(openInviteLinkError(guest, { roomId: 1, code }), 'The game in this room has started already.');
    });

    test(`at most ${MAX_INVITED} invited (one already on the list opens it again)`, () => {
        const invited = Array.from({ length: MAX_INVITED }, (_, i) => `friend${i}`);
        modifyRooms({ 1: room({ invited }) });
        const code = inviteCode(1, room());
        assert.equal(openInviteLinkError(guest, { roomId: 1, code }), 'This table has invited enough players.');
        assert.equal(openInviteLinkError(socketOf('friend0'), { roomId: 1, code }), null);
    });

    test('the page: who invites to which table, the ways in, escaped', () => {
        process.env.CORS_ORIGIN = 'http://localhost:8081, https://play.example/';
        delete process.env.WEB_URL;
        assert.equal(webUrl(), 'https://play.example');
        const android = joinPageHtml('en', { roomId: '1', code: 'abc', room: room({ owner: '<b>', name: 'Fri"day' }), android: true });
        assert.match(android, /&lt;b&gt; invites you to play Holland Pub at the table “Fri&quot;day”/);
        assert.match(android, /href="intent:\/\/join\/1\?c=abc#Intent;scheme=dutchpub;package=hu\.dutchpub\.app;S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com/);
        assert.match(android, /href="https:\/\/play\.example\/join\/1\?c=abc">Play in the browser/);
        // No app link off Android (no iPhone app yet): the browser is the main way.
        const iphone = joinPageHtml('hu', { roomId: '1', code: 'abc', room: room(), android: false });
        assert.doesNotMatch(iphone, /intent:/);
        assert.match(iphone, /class="action primary" href="https:\/\/play\.example\/join\/1\?c=abc">Játék a böngészőben/);
        const gone = joinPageHtml('en', { roomId: '1', code: 'abc', room: null, android: true });
        assert.match(gone, /Ask for a new link/);
        assert.doesNotMatch(gone, /intent:/);
    });
});
