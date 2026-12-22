import { screen } from '@testing-library/react-native';
import { NativeModules } from 'react-native';
import type { User } from '@dutch-pub/shared';

import { googleSignInAvailable } from '@/features/auth/googleAuth';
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
// A build with Google client IDs (EXPO_PUBLIC_*): only the missing native part keeps Google away.
jest.mock('@/lib/config', () => ({ ...jest.requireActual('@/lib/config'), GOOGLE_WEB_CLIENT_ID: 'web-client.apps.googleusercontent.com', GOOGLE_IOS_CLIENT_ID: 'ios-client' }));
// Loading the library without its native module throws, as in Expo Go.
const mockLoaded = jest.fn();
jest.mock('@react-native-google-signin/google-signin', () => {
    mockLoaded();
    throw new Error("TurboModuleRegistry.getEnforcing(...): 'RNGoogleSignin' could not be found. Verify that a module by this name is registered in the native binary.");
});

const anna: NonNullable<User> = { id: 7, username: 'Anna', email: 'anna@example.com', avatar: null, hasPassword: true, hasGoogle: false };

describe('Google sign-in without its native module (Expo Go)', () => {
    afterEach(() => {
        NativeModules.RNGoogleSignin = {};
    });

    it('is not available, and the Account tab shows no Google button (the library is never loaded)', async () => {
        delete NativeModules.RNGoogleSignin;
        expect(googleSignInAvailable()).toBe(false);
        await renderWithStore(<AccountScreen />, { preloadedState: { user: anna } });
        expect(screen.getByText('anna@example.com')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Connect Google account' })).toBeNull();
        // Metro would report a module that throws while loading as a fatal error, try/catch or not.
        expect(mockLoaded).not.toHaveBeenCalled();
    });

    it('is not available when loading the library throws all the same', () => {
        jest.isolateModules(() => {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const fresh = require('@/features/auth/googleAuth') as typeof import('@/features/auth/googleAuth');
            expect(fresh.googleSignInAvailable()).toBe(false);
            expect(mockLoaded).toHaveBeenCalledTimes(1);
            // Not tried again.
            expect(fresh.googleSignInAvailable()).toBe(false);
            expect(mockLoaded).toHaveBeenCalledTimes(1);
        });
    });
});
