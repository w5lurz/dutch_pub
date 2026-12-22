// The web version's revoke (GoogleSignInButton.web.tsx), with a stand-in for Google Identity
// Services on `globalThis.google`: after a deletion it asks Google to drop the app's access, by the
// Google account id in the confirming token (else the email), and only where GIS is on the page.
import { render } from '@testing-library/react-native';

import { GoogleSignInButton, revokeGoogleAccess } from '../GoogleSignInButton.web';

jest.mock('@/lib/config', () => ({ ...jest.requireActual('@/lib/config'), GOOGLE_WEB_CLIENT_ID: 'web-client.apps.googleusercontent.com' }));
jest.mock('@/lib/theme', () => ({ useTheme: () => ({ accent: '#b45309', dark: false }) }));

const gis = {
    initialize: jest.fn(),
    renderButton: jest.fn(),
    revoke: jest.fn((hint: string, done: (response: { successful: boolean }) => void) => done({ successful: true })),
};

/** An (unsigned: only read as a hint) ID token of Google account `sub`. */
const tokenOf = (sub: string) =>
    `header.${btoa(JSON.stringify({ sub, email: 'julcsi@example.com' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.signature`;

// In this order: the module remembers whether Google's script is on the page (the button of the
// second test loads it).
describe('revoking on the web', () => {
    beforeAll(() => {
        (globalThis as { google?: unknown }).google = { accounts: { id: gis } };
    });
    beforeEach(() => jest.clearAllMocks());
    afterAll(() => {
        delete (globalThis as { google?: unknown }).google;
    });

    it("isn't done where Google's script was never used (an account that never signed in with Google)", async () => {
        await revokeGoogleAccess({ email: 'anna@example.com' });
        expect(gis.revoke).not.toHaveBeenCalled();
    });

    it('after confirming with Google: by the Google account id in the token; else by the email', async () => {
        await render(<GoogleSignInButton onIdToken={jest.fn()} />);
        expect(gis.renderButton).toHaveBeenCalled();

        await revokeGoogleAccess({ idToken: tokenOf('g-1001'), email: 'julcsi@example.com' });
        expect(gis.revoke).toHaveBeenLastCalledWith('g-1001', expect.any(Function));

        await revokeGoogleAccess({ idToken: 'not-a-token', email: 'anna@example.com' });
        expect(gis.revoke).toHaveBeenLastCalledWith('anna@example.com', expect.any(Function));
    });

    it("gives up when Google doesn't answer (the deletion is reported all the same)", async () => {
        jest.useFakeTimers();
        try {
            gis.revoke.mockImplementationOnce(() => {});
            const revoked = revokeGoogleAccess({ idToken: tokenOf('g-1001') });
            await jest.advanceTimersByTimeAsync(5000);
            await expect(revoked).resolves.toBeUndefined();
            expect(gis.revoke).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });
});
