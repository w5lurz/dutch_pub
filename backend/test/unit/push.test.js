import { afterEach, before, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';

// Receipts are checked at once here (set before push.js loads, which reads it).
process.env.PUSH_RECEIPT_DELAY_MS = '0';
const { modifyGuestsList } = await import('../../src/controllers/auth.controller.js');
const { default: db } = await import('../../src/models/index.js');
const { notifyGameStarted, registerPushToken, sendPush } = await import('../../src/push.js');
// No database here: guests' tokens live in memory, only forgetting one also asks the table.
db.push_token.destroy = async () => 0;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A socket.io server stand-in: these players have the app open (a connected socket in the foreground). */
const fakeIo = (...open) => ({
    of: () => ({ sockets: new Map(open.map((username, i) => [i, { connected: true, data: { user: { username }, background: false } }])) }),
});

/** Mocks the push service: what was sent (each request's body), and the answer `reply(body, url)` gives. */
const fakePushService = (reply = (body, url) => (url.endsWith('/getReceipts') ? { data: {} } : { data: body.map((_, i) => ({ status: 'ok', id: `ticket-${i}` })) })) => {
    const requests = [];
    mock.method(globalThis, 'fetch', async (url, options) => {
        const body = JSON.parse(options.body);
        requests.push({ url, body });
        return { ok: true, json: async () => reply(body, url) };
    });
    return requests;
};

afterEach(() => mock.restoreAll());

describe('game started notification', () => {
    before(async () => {
        modifyGuestsList([
            { id: 'g1', username: 'away' },
            { id: 'g2', username: 'here' },
            { id: 'g3', username: 'owner' },
        ]);
        await registerPushToken({ guest: true, id: 'g1' }, 'ExponentPushToken[away]', 'hu');
        await registerPushToken({ guest: true, id: 'g2' }, 'ExponentPushToken[here]', 'en');
        await registerPushToken({ guest: true, id: 'g3' }, 'ExponentPushToken[owner]', 'en');
    });

    test('goes to the players whose app is away, not to the owner who started it, the ones with the app open or bots', async () => {
        const requests = fakePushService();
        const room = { name: 'Asztal', players: [{ username: 'owner' }, { username: 'here' }, { username: 'away' }, { username: 'Robi', bot: true }] };
        notifyGameStarted(fakeIo('here'), 7, room, 'owner');
        await sleep(20);
        const sent = requests.filter(request => Array.isArray(request.body)).flatMap(request => request.body);
        assert.deepEqual(
            sent.map(message => message.to),
            ['ExponentPushToken[away]'],
        );
        assert.equal(sent[0].title, 'Elkezdődött a játék', "in the phone's language");
        assert.equal(sent[0].body, 'Asztal: cseréld el a lapjaidat, aztán koppints a Kész gombra.');
        assert.deepEqual(sent[0].data, { roomId: 7 });
    });
});

describe('push delivery errors', () => {
    test('a refused notification and a failed delivery are logged with their reason, never the token', async () => {
        const logged = [];
        mock.method(console, 'log', (...args) => logged.push(args.join(' ')));
        const requests = fakePushService((body, url) =>
            url.endsWith('/getReceipts')
                ? { data: { 'ticket-1': { status: 'error', message: 'Unable to retrieve the FCM server key', details: { error: 'InvalidCredentials' } } } }
                : { data: [{ status: 'error', message: 'Too many', details: { error: 'MessageRateExceeded' } }, { status: 'ok', id: 'ticket-1' }] },
        );
        await sendPush(['ExponentPushToken[one]', 'ExponentPushToken[two]'], { title: 't', body: 'b' });
        await sleep(20);
        assert.ok(logged.some(line => line.includes('PUSH FAILED') && line.includes('MessageRateExceeded')));
        assert.ok(logged.some(line => line.includes('PUSH FAILED') && line.includes('InvalidCredentials')), 'the receipt was checked');
        assert.deepEqual(requests.find(request => request.url.endsWith('/getReceipts'))?.body, { ids: ['ticket-1'] });
        assert.ok(logged.every(line => !line.includes('ExponentPushToken')));
    });
});
