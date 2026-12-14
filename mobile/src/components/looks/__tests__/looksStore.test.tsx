import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { unlockedLooks, type LooksState, type User } from '@dutch-pub/shared';

import { api } from '@/lib/api';
import { getLooks, resetLooksForTests } from '@/lib/looks';
import generalReducer from '@/store/generalSlice';
import userReducer, { setUser } from '@/store/userSlice';

import { LooksStore } from '../LooksStore';

jest.mock('@/lib/api', () => ({ api: { getLooks: jest.fn(), setLooks: jest.fn() } }));
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));
// The store loads its numbers when focused: here, once on mount.
jest.mock('expo-router', () => ({
    router: { push: jest.fn() },
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));
const getLooksApi = api.getLooks as jest.Mock;
const setLooksApi = api.setLooks as jest.Mock;

/** The server's answer for a player with `games`; `free`: its LOOKS_FREE (every look free, the closed test). */
const state = (games: number, chosen: Partial<LooksState> = {}, free = false): LooksState => {
    const progress = { games, friendGames: 0, allFree: free };
    return { tableSkin: null, cardBack: null, ...progress, paidFree: free, unlocked: unlockedLooks(progress), ...chosen };
};
const GAME_LOOKS = ['Green felt', 'Kitchen oilcloth', 'Green lattice', 'Charcoal lattice', 'Holland Pub'];
const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

const makeStore = (user: User) => {
    const store = configureStore({ reducer: { user: userReducer, general: generalReducer } });
    store.dispatch(setUser(user));
    return store;
};
const show = async (user: User) => {
    const store = makeStore(user);
    await render(
        <Provider store={store}>
            <LooksStore />
        </Provider>,
    );
    return store;
};
const anna: User = { id: 1, username: 'anna' };

describe('LooksStore', () => {
    beforeEach(() => {
        resetLooksForTests();
        getLooksApi.mockReset();
        setLooksApi.mockReset();
    });

    it('shows the locked looks with the progress toward them', async () => {
        getLooksApi.mockResolvedValue(answer(state(3)));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 3')).toBeTruthy());
        // The defaults are there and chosen; the first release waits for 10 games.
        expect(screen.getByRole('radio', { name: 'Garden table, chosen' })).toBeTruthy();
        expect(screen.getByRole('radio', { name: 'Same as the table, chosen' })).toBeTruthy();
        expect(screen.getByRole('radio', { name: 'Blue lattice' })).toBeTruthy();
        for (const name of GAME_LOOKS) {
            const tile = screen.getByRole('radio', { name: `${name}, locked: Play 10 games to unlock · 3/10` });
            expect(tile.props.accessibilityState).toMatchObject({ disabled: true, checked: false });
            expect(tile.props.accessibilityHint).toBeUndefined();
        }
        expect(screen.queryByText('Free during the test')).toBeNull();
        // A tap on a locked look does nothing.
        await fireEvent.press(screen.getByTestId('look-table-felt'));
        expect(setLooksApi).not.toHaveBeenCalled();
    });

    it('while every look is free (the closed test): all open, marked free during the test', async () => {
        getLooksApi.mockResolvedValue(answer(state(3, {}, true)));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 3')).toBeTruthy());
        expect(screen.queryByText(/to unlock/)).toBeNull();
        // The looks that need games: open, "Free during the test".
        for (const name of GAME_LOOKS) {
            const tile = screen.getByRole('radio', { name });
            expect(tile.props.accessibilityState).toMatchObject({ disabled: false, checked: false });
            expect(tile.props.accessibilityHint).toBe('Free during the test');
        }
        expect(screen.getAllByText('Free during the test')).toHaveLength(GAME_LOOKS.length);
        // The paid ones: open, "Paid · Free during the test".
        const tile = screen.getByTestId('look-table-oilclothFlowers');
        expect(tile.props.accessibilityLabel).toBe('Oilcloth with flowers');
        expect(tile.props.accessibilityHint).toBe('Paid · Free during the test');
        const pub = screen.getByTestId('look-table-pubWood');
        expect(pub.props.accessibilityLabel).toBe('Old pub table');
        expect(pub.props.accessibilityHint).toBe('Paid · Free during the test');
        expect(screen.getAllByText('Paid · Free during the test')).toHaveLength(2);
        // Nothing on the defaults.
        expect(screen.getByRole('radio', { name: 'Blue lattice' }).props.accessibilityHint).toBeUndefined();
        await fireEvent.press(tile);
        expect(setLooksApi).toHaveBeenCalledWith({ tableSkin: 'oilclothFlowers' });
        await fireEvent.press(screen.getByRole('radio', { name: 'Holland Pub' }));
        expect(setLooksApi).toHaveBeenCalledWith({ cardBack: 'hollandPub' });
    });

    it('the backs: seen on every card by you only; the table tiles show the chosen one', async () => {
        const HIDDEN = { includeHiddenElements: true };
        const tableBacks = () =>
            within(screen.getByTestId('look-table-garden'))
                .getAllByTestId(/^card-back-/, HIDDEN)
                .map(art => art.props.testID);
        getLooksApi.mockResolvedValue(answer(state(3, {}, true)));
        setLooksApi.mockResolvedValue(answer(state(3, { cardBack: 'charcoal' }, true)));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 3')).toBeTruthy());
        expect(screen.getByText('You see every card at the table with your back, the deck too. The others see their own choice.')).toBeTruthy();
        // None chosen: a red and a blue, the room colours either may be.
        expect(tableBacks()).toEqual(['card-back-red', 'card-back-blue']);
        await fireEvent.press(screen.getByRole('radio', { name: 'Charcoal lattice' }));
        await waitFor(() => expect(tableBacks()).toEqual(['card-back-charcoal', 'card-back-charcoal']));
    });

    it('while every look is free, looks earned with games are not marked free', async () => {
        getLooksApi.mockResolvedValue(answer(state(12, {}, true)));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 12')).toBeTruthy());
        for (const name of GAME_LOOKS) expect(screen.getByRole('radio', { name }).props.accessibilityHint).toBeUndefined();
        expect(screen.queryByText('Free during the test')).toBeNull();
        expect(screen.getAllByText('Paid · Free during the test')).toHaveLength(2);
    });

    it('a server from before the switch (only paidFree): paid looks free, the others need games', async () => {
        const progress = { games: 3, friendGames: 0, paidFree: true };
        const unlocked = { tables: ['garden', 'oilclothFlowers', 'pubWood'], backs: ['red', 'blue'] };
        getLooksApi.mockResolvedValue(answer({ tableSkin: null, cardBack: null, ...progress, unlocked }));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 3')).toBeTruthy());
        expect(screen.getByRole('radio', { name: 'Green felt, locked: Play 10 games to unlock · 3/10' })).toBeTruthy();
        expect(screen.queryByText('Free during the test')).toBeNull();
        expect(screen.getByRole('radio', { name: 'Old pub table' }).props.accessibilityHint).toBe('Paid · Free during the test');
    });

    it('a paid look is locked when looks are not free', async () => {
        getLooksApi.mockResolvedValue(answer(state(12)));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 12')).toBeTruthy());
        expect(screen.getByRole('radio', { name: 'Oilcloth with flowers, locked: Locked' }).props.accessibilityHint).toBe('Paid');
        expect(screen.getByRole('radio', { name: 'Old pub table, locked: Locked' }).props.accessibilityHint).toBe('Paid');
        expect(screen.getByRole('radio', { name: 'Kitchen oilcloth' })).toBeTruthy();
    });

    it('chooses an unlocked look: shown at once, saved on the account', async () => {
        getLooksApi.mockResolvedValue(answer(state(12)));
        setLooksApi.mockResolvedValue(answer(state(12, { tableSkin: 'felt' })));
        await show(anna);
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Green felt' })).toBeTruthy());
        await fireEvent.press(screen.getByRole('radio', { name: 'Green felt' }));
        expect(setLooksApi).toHaveBeenCalledWith({ tableSkin: 'felt' });
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Green felt, chosen' })).toBeTruthy());
        expect(getLooks().tableSkin).toBe('felt');
    });

    it('puts the old choice back when the server refuses', async () => {
        getLooksApi.mockResolvedValue(answer(state(10)));
        setLooksApi.mockResolvedValue(answer({ message: 'This look is locked.' }, 403));
        const store = await show(anna);
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Holland Pub' })).toBeTruthy());
        await fireEvent.press(screen.getByRole('radio', { name: 'Holland Pub' }));
        await waitFor(() => expect(store.getState().general.toast?.message).toBe('This look is locked.'));
        expect(getLooks().cardBack).toBeNull();
        expect(screen.getByRole('radio', { name: 'Same as the table, chosen' })).toBeTruthy();
    });

    it('tells guests to log in, and lets them choose nothing', async () => {
        getLooksApi.mockResolvedValue(answer({ ...state(0), unlocked: unlockedLooks(null), guest: true }));
        await show({ id: 9, username: 'vendeg', isGuest: true });
        await waitFor(() => expect(screen.getByTestId('looks-guest')).toBeTruthy());
        expect(screen.getByText('Log in to collect looks: new ones unlock as you play.')).toBeTruthy();
        expect(screen.getByRole('radio', { name: 'Green felt, locked: Locked' }).props.accessibilityHint).toBeUndefined();
        await fireEvent.press(screen.getByRole('radio', { name: 'Blue lattice' }));
        expect(setLooksApi).not.toHaveBeenCalled();
    });

    it('guests while every look is free: still locked (no account to keep them), marked free during the test', async () => {
        getLooksApi.mockResolvedValue(answer({ ...state(0, {}, true), unlocked: unlockedLooks(null), guest: true }));
        await show({ id: 9, username: 'vendeg', isGuest: true });
        await waitFor(() => expect(screen.getByTestId('looks-guest')).toBeTruthy());
        const felt = screen.getByRole('radio', { name: 'Green felt, locked: Locked' });
        expect(felt.props.accessibilityHint).toBe('Free during the test');
        expect(felt.props.accessibilityState).toMatchObject({ disabled: true });
        await fireEvent.press(felt);
        expect(setLooksApi).not.toHaveBeenCalled();
    });

    it('an older server: only the defaults, nothing about unlocking', async () => {
        getLooksApi.mockResolvedValue(answer({}, 404));
        await show(anna);
        await waitFor(() => expect(screen.getByTestId('looks-unsupported')).toBeTruthy());
        expect(screen.queryByTestId('look-table-felt')).toBeNull();
        expect(screen.queryByTestId('look-back-hollandPub')).toBeNull();
        expect(screen.getByTestId('look-table-garden')).toBeTruthy();
        expect(screen.queryByText(/to unlock/)).toBeNull();
        await act(async () => {});
    });
});
