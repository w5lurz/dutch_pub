import { describe, test } from 'node:test';
import { BANNED, suspensionOf } from '../../src/moderation.js';
import assert from 'node:assert/strict';

import { MESSAGE_MAX_LENGTH, parseMessage } from '../../src/messages.js';
import { REPORT_REASONS, reportError } from '../../src/reports.js';

const socketOf = (username, isGuest = false) => ({ id: `socket-${username}`, data: { user: { id: 1, username, isGuest } } });

describe('chat between friends', () => {
    test('a message has 1 to 500 characters, trimmed', () => {
        assert.deepEqual(parseMessage('  hi  '), { text: 'hi' });
        assert.deepEqual(parseMessage('x'.repeat(MESSAGE_MAX_LENGTH)), { text: 'x'.repeat(MESSAGE_MAX_LENGTH) });
        for (const bad of ['', '   ', 'x'.repeat(MESSAGE_MAX_LENGTH + 1), 7, null, undefined]) {
            assert.deepEqual(parseMessage(bad), { error: `A message has 1 to ${MESSAGE_MAX_LENGTH} characters.` });
        }
    });
});

describe('reports', () => {
    const valid = { username: 'other', context: 'chat', reason: 'harassment' };

    test('a reason from the list, a chat or a table, someone else', () => {
        assert.equal(reportError(socketOf('me'), valid), null);
        assert.equal(reportError(socketOf('me'), { ...valid, context: 'game', note: 'they keep insulting' }), null);
        for (const reason of REPORT_REASONS) assert.equal(reportError(socketOf('me'), { ...valid, reason }), null);
        assert.equal(reportError(socketOf('me'), { ...valid, reason: 'boring' }), 'Invalid request.');
        assert.equal(reportError(socketOf('me'), { ...valid, context: 'email' }), 'Invalid request.');
        assert.equal(reportError(socketOf('me'), { ...valid, username: 'me' }), 'Invalid request.');
        assert.equal(reportError(socketOf('me'), { ...valid, note: 'x'.repeat(501) }), 'Invalid request.');
    });

    test('guests report at a table only (they have no chat with friends)', () => {
        assert.equal(reportError(socketOf('guest', true), { ...valid, context: 'game' }), null);
        assert.equal(reportError(socketOf('guest', true), valid), 'Guests cannot have friends. Log in to add some.');
        assert.equal(reportError({ data: {} }, valid), 'You need to log in or join as a guest first.');
    });
});

describe('suspensions', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    test('for good, for a while, over, none', () => {
        assert.equal(suspensionOf({ banned_at: now, suspended_until: null }, now), BANNED);
        assert.equal(
            suspensionOf({ banned_at: null, suspended_until: new Date('2026-12-05T12:00:00.000Z') }, now),
            'This account is suspended until 2026-12-05T12:00:00.000Z for breaking the chat rules.',
        );
        assert.equal(suspensionOf({ banned_at: null, suspended_until: new Date('2026-11-27T12:00:00.000Z') }, now), null);
        assert.equal(suspensionOf({ banned_at: null, suspended_until: null }, now), null);
    });
});
