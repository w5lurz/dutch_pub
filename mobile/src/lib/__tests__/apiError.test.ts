import { i18n } from '@/i18n';

import { apiErrorMessage, bodyMessage, responseMessage } from '../apiError';

// Responses as the API client's mocks make them elsewhere: only what the helper reads.
const answer = (status: number, json: () => Promise<unknown>) => ({ ok: status < 300, status, json }) as Response;
const respond = (status: number, body: unknown) => answer(status, async () => body);

describe('apiErrorMessage', () => {
    afterEach(() => i18n.changeLanguage('en'));

    it("shows the server's message", async () => {
        expect(await apiErrorMessage(respond(400, { message: 'An unknown text from a newer server.' }), 'Fallback')).toBe(
            'An unknown text from a newer server.',
        );
    });

    it("translates a server text the app knows into the app's language", async () => {
        await i18n.changeLanguage('de');
        const message = await apiErrorMessage(respond(400, { message: 'Unknown avatar.' }), 'Fallback');
        expect(message).toBe(i18n.t('server.unknownAvatar'));
        expect(message).not.toBe('Unknown avatar.');
    });

    it('falls back when the answer has no message, or no JSON body', async () => {
        expect(await apiErrorMessage(respond(500, {}), 'Fallback')).toBe('Fallback');
        expect(await apiErrorMessage(respond(500, null), 'Fallback')).toBe('Fallback');
        expect(await apiErrorMessage(respond(500, { message: 42 }), 'Fallback')).toBe('Fallback');
        expect(await apiErrorMessage(answer(502, () => Promise.reject(new SyntaxError('Unexpected token <'))), 'Fallback')).toBe('Fallback');
    });

    it('says the server is out of reach when the call threw (no answer)', async () => {
        expect(await apiErrorMessage(new TypeError('Network request failed'), 'Fallback')).toBe(i18n.t('errors.noServer'));
        expect(await apiErrorMessage(undefined, 'Fallback')).toBe(i18n.t('errors.noServer'));
    });

    it("says it in the app's current language", async () => {
        await i18n.changeLanguage('hu');
        expect(await apiErrorMessage(new Error('offline'), 'Fallback')).toBe(i18n.t('errors.noServer'));
        expect(i18n.t('errors.noServer')).not.toBe('Cannot reach the server.');
    });
});

describe('responseMessage / bodyMessage', () => {
    it('reads the message of a successful answer too', async () => {
        expect(await responseMessage(respond(200, { message: 'Sent.' }), 'Fallback')).toBe('Sent.');
        expect(await responseMessage(respond(200, {}), 'Fallback')).toBe('Fallback');
    });

    it('reads a body that was parsed already', () => {
        expect(bodyMessage({ message: 'Unknown avatar.' }, 'Fallback')).toBe(i18n.t('server.unknownAvatar'));
        expect(bodyMessage({}, 'Fallback')).toBe('Fallback');
        expect(bodyMessage(null, 'Fallback')).toBe('Fallback');
    });
});
