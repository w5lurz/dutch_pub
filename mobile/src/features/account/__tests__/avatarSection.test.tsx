import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { User } from '@dutch-pub/shared';

import { api } from '@/lib/api';
import { useAppSelector, type AppStore } from '@/store';
import { renderWithStore } from '@/test/renderWithStore';
import { AvatarSection } from '../AvatarSection';

jest.mock('@/lib/api', () => ({ api: { setAvatar: jest.fn() } }));
// The picker opens in a bottom sheet (it reads the safe area).
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const setAvatarApi = api.setAvatar as jest.Mock;

/** The section for the store's user (re-rendered as the store changes). */
function Connected() {
    const user = useAppSelector(state => state.user);
    return user ? <AvatarSection user={user} /> : null;
}
let currentStore: AppStore;
const show = async (user: User) => {
    currentStore = (await renderWithStore(<Connected />, { preloadedState: { user } })).store;
};

describe('AvatarSection', () => {
    beforeEach(() => setAvatarApi.mockReset());

    it('saves a chosen avatar and shows it at once', async () => {
        setAvatarApi.mockResolvedValue({ ok: true, json: async () => ({ avatar: 'tiger' }) });
        await show({ id: 1, username: 'anna', avatar: null });
        await fireEvent.press(screen.getByRole('button', { name: 'Change avatar' }));
        await fireEvent.press(screen.getByRole('radio', { name: 'Tiger' }));
        expect(currentStore.getState().user?.avatar).toBe('tiger');
        await waitFor(() => expect(setAvatarApi).toHaveBeenCalledWith('tiger'));
        expect(screen.getByLabelText('Your avatar: Tiger avatar')).toBeTruthy();
    });

    it('puts the old one back when saving fails', async () => {
        setAvatarApi.mockResolvedValue({ ok: false, json: async () => ({ message: 'Unknown avatar.' }) });
        await show({ id: 1, username: 'anna', avatar: 'cow' });
        await fireEvent.press(screen.getByRole('button', { name: 'Change avatar' }));
        await fireEvent.press(screen.getByRole('radio', { name: 'Tiger' }));
        await waitFor(() => expect(currentStore.getState().general.toast?.message).toBe('Unknown avatar.'));
        expect(currentStore.getState().user?.avatar).toBe('cow');
    });

    it('shows guests their generated avatar without a picker', async () => {
        await show({ id: 2, username: 'guest', isGuest: true });
        expect(screen.getByText('Your avatar is generated from your name. Logged-in players can choose one.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Change avatar' })).toBeNull();
        expect(screen.getByLabelText(/generated from the name/)).toBeTruthy();
    });
});
