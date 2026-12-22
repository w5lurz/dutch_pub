import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { router } from 'expo-router';

import { store } from '@/store';
import { setUser } from '@/store/userSlice';
import { createMockSocket } from '@/test/mockSocket';
import { renderWithStore } from '@/test/renderWithStore';

import { LoginScreen } from '../LoginScreen';
import { RegistrationScreen } from '../RegistrationScreen';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
    router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), dismissAll: jest.fn(), canDismiss: () => true, canGoBack: () => true, replace: jest.fn() },
}));
// Not inside a navigator here: no header to measure.
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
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
const session = (username: string, hasPassword: boolean) => ({ id: 7, username, email: 'julcsi@example.com', avatar: null, hasPassword, token: 'access', refreshToken: 'refresh' });
const signIn = jest.mocked(GoogleSignin.signIn);

/** The JSON bodies the app sent, by path. */
const sent = (fetchMock: jest.Mock) =>
    fetchMock.mock.calls.map(([url, init]: [string, RequestInit]) => [String(url).replace(/^.*\/api/, '/api'), JSON.parse(String(init.body ?? 'null'))]);

const renderScreen = (Screen: () => React.JSX.Element) => renderWithStore(<Screen />, { store });

describe('Continue with Google', () => {
    const fetchMock = jest.fn();
    beforeEach(() => {
        mockClientId = 'web-client.apps.googleusercontent.com';
        fetchMock.mockReset();
        globalThis.fetch = fetchMock as unknown as typeof fetch;
        signIn.mockResolvedValue({ type: 'success', data: { idToken: 'google-id-token' } } as never);
        store.dispatch(setUser(null));
        jest.mocked(router.dismissAll).mockClear();
    });

    it('is not offered when the build has no Google client ID', async () => {
        mockClientId = null;
        await renderScreen(LoginScreen);
        expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
        expect(screen.queryByText('Continue with Google')).toBeNull();
        expect(screen.queryByText('or')).toBeNull();
    });

    it('is offered on the registration screen too, above the form', async () => {
        await renderScreen(RegistrationScreen);
        expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
        expect(screen.getByText('or')).toBeTruthy();
    });

    it('a connected Google account logs in at once', async () => {
        fetchMock.mockImplementation(() => respond(200, session('Julcsi', false)));
        await renderScreen(LoginScreen);
        await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
        await waitFor(() => expect(store.getState().user?.username).toBe('Julcsi'));
        expect(sent(fetchMock)).toEqual([['/api/auth/google', { idToken: 'google-id-token' }]]);
        expect(store.getState().user?.hasPassword).toBe(false);
        expect(router.dismissAll).toHaveBeenCalled();
        // The Google session on the phone is dropped: next time the account picker shows again.
        expect(GoogleSignin.signOut).toHaveBeenCalled();
    });

    it('closing the account picker does nothing', async () => {
        signIn.mockResolvedValue({ type: 'cancelled', data: null } as never);
        await renderScreen(LoginScreen);
        await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('a new Google account chooses a username (and confirms the age), then it is logged in', async () => {
        fetchMock
            .mockImplementationOnce(() => respond(404, { code: 'GOOGLE_NO_ACCOUNT', message: 'No account uses this Google account yet. Choose a username to create one.', email: 'julcsi@example.com' }))
            .mockImplementationOnce(() => respond(201, session('Julcsi', false)));
        await renderScreen(LoginScreen);
        await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
        expect(await screen.findByText(/No account uses julcsi@example\.com yet/)).toBeTruthy();

        await fireEvent.changeText(screen.getByLabelText('Your preferred username'), 'Julcsi');
        expect(screen.getByRole('button', { name: 'Create account' }).props.accessibilityState?.disabled).toBe(true);
        await fireEvent.press(screen.getByRole('checkbox', { name: 'I am at least 16 years old' }));
        await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

        await waitFor(() => expect(store.getState().user?.username).toBe('Julcsi'));
        expect(sent(fetchMock)).toEqual([
            ['/api/auth/google', { idToken: 'google-id-token' }],
            ['/api/auth/google/register', { idToken: 'google-id-token', username: 'Julcsi', ageConfirmed: true }],
        ]);
    });

    it('an account with the same email asks for its password once, then connects and logs in', async () => {
        fetchMock
            .mockImplementationOnce(() =>
                respond(409, {
                    code: 'GOOGLE_LINK_REQUIRED',
                    message: 'An account already uses this email address. Log in with its password once to connect Google to it.',
                    email: 'tamas@example.com',
                    username: 'Tamás',
                }),
            )
            .mockImplementationOnce(() => respond(401, { message: 'Wrong username, email or password.' }))
            .mockImplementationOnce(() => respond(200, session('Tamás', true)));
        await renderScreen(LoginScreen);
        await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
        expect(await screen.findByText(/An account already uses tamas@example\.com/)).toBeTruthy();

        // The username comes filled in.
        const logins = screen.getAllByLabelText('Username or email');
        expect(logins[logins.length - 1].props.value).toBe('Tamás');
        const passwords = screen.getAllByLabelText('Password');
        await fireEvent.changeText(passwords[passwords.length - 1], 'wrong');
        await fireEvent.press(screen.getByRole('button', { name: 'Connect and log in' }));
        await waitFor(() => expect(store.getState().general.toast?.message).toBe('Wrong username, email or password.'));
        expect(store.getState().user).toBeNull();

        await fireEvent.changeText(passwords[passwords.length - 1], 'right-password');
        await fireEvent.press(screen.getByRole('button', { name: 'Connect and log in' }));
        await waitFor(() => expect(store.getState().user?.username).toBe('Tamás'));
        expect(sent(fetchMock).at(-1)).toEqual(['/api/auth/google/link', { idToken: 'google-id-token', username: 'Tamás', password: 'right-password' }]);
    });

    it('a password login of an account made with Google says to use Google', async () => {
        fetchMock.mockImplementation(() => respond(401, { code: 'GOOGLE_ACCOUNT', message: 'This account signs in with Google.' }));
        await renderScreen(LoginScreen);
        const logins = screen.getAllByLabelText('Username or email');
        await fireEvent.changeText(logins[0], 'Julcsi');
        await fireEvent.changeText(screen.getAllByLabelText('Password')[0], 'whatever');
        await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
        await waitFor(() => expect(store.getState().general.toast?.message).toBe('This account signs in with Google: tap “Continue with Google”.'));
    });
});
