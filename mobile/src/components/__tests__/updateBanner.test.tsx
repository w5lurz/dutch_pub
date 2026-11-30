import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { store } from '@/store';
import { setInGame, setUser } from '@/store/userSlice';

import { UpdateBanner } from '../UpdateBanner';

const mockUpdates = { isUpdatePending: false };
const mockReload = jest.fn(async () => {});
jest.mock('expo-updates', () => ({
    isEnabled: true,
    useUpdates: () => mockUpdates,
    reloadAsync: () => mockReload(),
    checkForUpdateAsync: jest.fn(async () => ({ isAvailable: false })),
    fetchUpdateAsync: jest.fn(async () => ({})),
}));

describe('the "new version" banner', () => {
    const DEV = __DEV__;
    beforeAll(() => {
        // Release builds only: pretend to be one.
        (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
    });
    afterAll(() => {
        (globalThis as unknown as { __DEV__: boolean }).__DEV__ = DEV;
    });

    const show = () =>
        render(
            <Provider store={store}>
                <UpdateBanner />
            </Provider>,
        );

    it('shows when an update is downloaded; Restart applies it', async () => {
        mockUpdates.isUpdatePending = false;
        await show();
        expect(screen.queryByText('A new version is ready')).toBeNull();
        mockUpdates.isUpdatePending = true;
        await show();
        await fireEvent.press(screen.getByText('Restart'));
        expect(mockReload).toHaveBeenCalled();
    });

    it('not during a game', async () => {
        mockUpdates.isUpdatePending = true;
        store.dispatch(setUser({ username: 'me', isGuest: false } as never));
        store.dispatch(setInGame(3));
        await show();
        expect(screen.queryByText('A new version is ready')).toBeNull();
        store.dispatch(setInGame(undefined));
    });
});
