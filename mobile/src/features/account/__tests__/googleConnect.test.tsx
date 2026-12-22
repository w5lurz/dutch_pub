import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import type { User } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
import { store } from '@/store';
import { setToast } from '@/store/generalSlice';
import { setUser } from '@/store/userSlice';
import { createMockSocket } from '@/test/mockSocket';
import { renderWithStore } from '@/test/renderWithStore';

import { AccountScreen } from '../AccountScreen';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
// No navigator here: the wins line (loaded on focus) stays away.
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() }, useFocusEffect: () => {} }));
const mockSocket = createMockSocket();
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true, reconnect: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({
    getItemAsync: jest.fn(async () => null),
    setItemAsync: jest.fn(async () => {}),
    deleteItemAsync: jest.fn(async () => {}),
}));
// The build's Google client IDs (EXPO_PUBLIC_*): set per test. (Jest runs as iOS, which needs its own ID too.)
let mockClientId: string | null = null;
// (Getters defined on the copy: an object spread would read them once, when the mock is made.)
jest.mock('@/lib/config', () =>
    Object.defineProperties(
        { ...jest.requireActual('@/lib/config') },
        {
            GOOGLE_WEB_CLIENT_ID: { get: () => mockClientId },
            GOOGLE_IOS_CLIENT_ID: { get: () => mockClientId && 'ios-client' },
        },
    ),
);

const respond = (status: number, body: unknown) => Promise.resolve({ ok: status < 300, status, json: async () => body } as Response);
const signIn = jest.mocked(GoogleSignin.signIn);
const anna: NonNullable<User> = { id: 7, username: 'Anna', email: 'anna@example.com', avatar: null, hasPassword: true, hasGoogle: false };

/** The requests the app sent: path and JSON body. */
const sent = (fetchMock: jest.Mock) =>
    fetchMock.mock.calls.map(([url, init]: [string, RequestInit]) => [String(url).replace(/^.*\/api/, '/api'), JSON.parse(String(init.body ?? 'null'))]);

const renderAccount = (user: User) => {
    store.dispatch(setUser(user));
    return renderWithStore(<AccountScreen />, { store });
};

describe('Account tab: Connect Google account', () => {
    const fetchMock = jest.fn();
    beforeEach(() => {
        mockClientId = 'web-client.apps.googleusercontent.com';
        fetchMock.mockReset();
        globalThis.fetch = fetchMock as unknown as typeof fetch;
        signIn.mockResolvedValue({ type: 'success', data: { idToken: 'google-id-token' } } as never);
        store.dispatch(setToast(null));
    });
    afterEach(async () => {
        await act(async () => {
            await i18n.changeLanguage('en');
        });
    });

    it('is offered to a logged-in player without Google; not to guests, nor without Google in this build or on an older server', async () => {
        const { unmount } = await renderAccount(anna);
        expect(screen.getByRole('button', { name: 'Connect Google account' })).toBeTruthy();
        expect(screen.queryByText('Connected to Google')).toBeNull();
        await unmount();

        for (const user of [{ id: 3, username: 'Guest 3', isGuest: true }, { ...anna, hasGoogle: undefined }]) {
            const other = await renderAccount(user);
            expect(screen.getByText(user.username)).toBeTruthy();
            expect(screen.queryByRole('button', { name: 'Connect Google account' })).toBeNull();
            expect(screen.queryByText('Connected to Google')).toBeNull();
            await other.unmount();
        }

        mockClientId = null;
        await renderAccount(anna);
        expect(screen.getByText('anna@example.com')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Connect Google account' })).toBeNull();
    });

    it('a connected account says so (no button)', async () => {
        await renderAccount({ ...anna, hasGoogle: true });
        expect(screen.getByText('Connected to Google')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Connect Google account' })).toBeNull();
    });

    it('connects the chosen Google account, says so and shows it connected', async () => {
        fetchMock.mockImplementation(() => respond(200, { ...anna, hasGoogle: true }));
        await renderAccount(anna);
        await fireEvent.press(screen.getByRole('button', { name: 'Connect Google account' }));

        expect(await screen.findByText('Connected to Google')).toBeTruthy();
        expect(sent(fetchMock)).toEqual([['/api/users/me/google', { idToken: 'google-id-token' }]]);
        expect(fetchMock.mock.calls[0][1].method).toBe('POST');
        expect(store.getState().user?.hasGoogle).toBe(true);
        // The email stays the account's.
        expect(store.getState().user?.email).toBe('anna@example.com');
        expect(store.getState().general.toast).toMatchObject({ type: 'success', message: 'Your Google account is connected. You can sign in with it now too.' });
        expect(GoogleSignin.signOut).toHaveBeenCalled();
    });

    it('a refusal is shown in the app’s language; the button stays', async () => {
        fetchMock.mockImplementation(() => respond(409, { message: 'This Google account is connected to another account.' }));
        await act(async () => {
            await i18n.changeLanguage('hu');
        });
        await renderAccount(anna);
        await fireEvent.press(screen.getByRole('button', { name: 'Google-fiók összekapcsolása' }));

        await waitFor(() => expect(store.getState().general.toast).toMatchObject({ type: 'error', message: 'Ez a Google-fiók egy másik fiókhoz kapcsolódik.' }));
        expect(store.getState().user?.hasGoogle).toBe(false);
        expect(screen.getByRole('button', { name: 'Google-fiók összekapcsolása' })).toBeTruthy();
    });

    it('closing Google’s account picker does nothing', async () => {
        signIn.mockResolvedValue({ type: 'cancelled', data: null } as never);
        await renderAccount(anna);
        await fireEvent.press(screen.getByRole('button', { name: 'Connect Google account' }));

        expect(fetchMock).not.toHaveBeenCalled();
        expect(store.getState().general.toast).toBeNull();
        expect(screen.getByRole('button', { name: 'Connect Google account' })).toBeTruthy();
    });
});
