import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { CLOSED_TEST_LOOKS, TABLE_SKIN_UNLOCKS, unlockedLooks, type LooksProgress, type LooksState, type User } from '@dutch-pub/shared';

import { api } from '@/lib/api';
import { renderWithStore } from '@/test/renderWithStore';

import { getLooks, resetLooksForTests } from '../looksState';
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
/** The answer of a server with LOOKS_FREE off that counts per look and knows what the player owns. */
const launched = (progress: Partial<LooksProgress>, chosen: Partial<LooksState> = {}): LooksState => {
    const all: LooksProgress = { games: 0, friendGames: 0, allFree: false, owned: [], counts: {}, ...progress };
    return { tableSkin: null, cardBack: null, ...all, paidFree: false, unlocked: unlockedLooks(all), ...chosen };
};
const PAID_LOOKS = ['Green felt', 'Oilcloth with flowers', 'Old pub table', 'Green lattice', 'Charcoal lattice'];
const GAME_LOOKS = ['Kitchen oilcloth', 'Holland Pub'];
const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

const show = async (user: User) => (await renderWithStore(<LooksStore />, { preloadedState: { user } })).store;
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
        // The defaults are there and chosen; the kitchen oilcloth and the Holland Pub back wait for 10 games.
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
        await fireEvent.press(screen.getByTestId('look-table-oilcloth'));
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
        for (const name of PAID_LOOKS) expect(screen.getByRole('radio', { name }).props.accessibilityHint).toBe('Paid · Free during the test');
        expect(screen.getAllByText('Paid · Free during the test')).toHaveLength(PAID_LOOKS.length);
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
        expect(screen.getAllByText('Paid · Free during the test')).toHaveLength(PAID_LOOKS.length);
    });

    it('a server from before the switch (only paidFree): paid looks free, the others need games', async () => {
        const progress = { games: 3, friendGames: 0, paidFree: true };
        const unlocked = { tables: ['garden', 'felt', 'oilclothFlowers', 'pubWood'], backs: ['red', 'blue', 'green', 'charcoal'] };
        getLooksApi.mockResolvedValue(answer({ tableSkin: null, cardBack: null, ...progress, unlocked }));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 3')).toBeTruthy());
        expect(screen.getByRole('radio', { name: 'Kitchen oilcloth, locked: Play 10 games to unlock · 3/10' })).toBeTruthy();
        expect(screen.queryByText('Free during the test')).toBeNull();
        expect(screen.getByRole('radio', { name: 'Old pub table' }).props.accessibilityHint).toBe('Paid · Free during the test');
    });

    it('a new player: 0/10 on the game looks, the paid ones "Coming soon" and not choosable', async () => {
        getLooksApi.mockResolvedValue(answer(launched({ counts: { 'table:oilcloth': 0, 'back:hollandPub': 0 } })));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 0')).toBeTruthy());
        for (const name of GAME_LOOKS) expect(screen.getByRole('radio', { name: `${name}, locked: Play 10 games to unlock · 0/10` })).toBeTruthy();
        for (const name of PAID_LOOKS) {
            const tile = screen.getByRole('radio', { name: `${name}, locked: Coming soon` });
            expect(tile.props.accessibilityState).toMatchObject({ disabled: true });
            expect(tile.props.accessibilityHint).toBeUndefined();
            await fireEvent.press(tile);
        }
        expect(setLooksApi).not.toHaveBeenCalled();
        expect(screen.queryByText(/Paid|Free during the test/)).toBeNull();
        expect(screen.queryByText('Locked')).toBeNull();
    });

    it('a tester who owns every look: all open, no notes, also the paid ones', async () => {
        getLooksApi.mockResolvedValue(answer(launched({ games: 3, owned: [...CLOSED_TEST_LOOKS], counts: { 'table:oilcloth': 3 } }, { tableSkin: 'pubWood' })));
        await show(anna);
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Old pub table, chosen' })).toBeTruthy());
        for (const name of [...GAME_LOOKS, ...PAID_LOOKS.filter(look => look !== 'Old pub table')]) {
            const tile = screen.getByRole('radio', { name });
            expect(tile.props.accessibilityState).toMatchObject({ disabled: false });
            expect(tile.props.accessibilityHint).toBeUndefined();
        }
        expect(screen.queryByText(/Paid|Free during the test|Coming soon|Locked|to unlock/)).toBeNull();
        await fireEvent.press(screen.getByRole('radio', { name: 'Oilcloth with flowers' }));
        expect(setLooksApi).toHaveBeenCalledWith({ tableSkin: 'oilclothFlowers' });
    });

    it('an owned look has no "free during the test" note while every look is free', async () => {
        const all: LooksProgress = { games: 0, friendGames: 0, allFree: true, owned: ['table:pubWood', 'back:green'] };
        getLooksApi.mockResolvedValue(answer({ tableSkin: null, cardBack: null, ...all, paidFree: true, unlocked: unlockedLooks(all) }));
        await show(anna);
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Old pub table' })).toBeTruthy());
        for (const name of ['Old pub table', 'Green lattice']) expect(screen.getByRole('radio', { name }).props.accessibilityHint).toBeUndefined();
        expect(screen.getByRole('radio', { name: 'Oilcloth with flowers' }).props.accessibilityHint).toBe('Paid · Free during the test');
        expect(screen.getByRole('radio', { name: 'Kitchen oilcloth' }).props.accessibilityHint).toBe('Free during the test');
    });

    it('a look that came out later shows its own count and says since when', async () => {
        const before = TABLE_SKIN_UNLOCKS.felt;
        TABLE_SKIN_UNLOCKS.felt = { games: 10, released: '2027-02-01' };
        try {
            getLooksApi.mockResolvedValue(answer(launched({ games: 40, counts: { 'table:felt': 4, 'table:oilcloth': 40 } })));
            await show(anna);
            await waitFor(() => expect(screen.getByText('Games finished: 40')).toBeTruthy());
            expect(screen.getByRole('radio', { name: 'Green felt, locked: Play 10 games to unlock · 4/10 (since it came out)' })).toBeTruthy();
            expect(screen.getByRole('radio', { name: 'Kitchen oilcloth' })).toBeTruthy();
        } finally {
            TABLE_SKIN_UNLOCKS.felt = before;
        }
    });

    it('an older server with looks not free (no counts, nothing owned): all games count, paid looks are coming soon', async () => {
        getLooksApi.mockResolvedValue(answer(state(12)));
        await show(anna);
        await waitFor(() => expect(screen.getByText('Games finished: 12')).toBeTruthy());
        for (const name of PAID_LOOKS) expect(screen.getByRole('radio', { name: `${name}, locked: Coming soon` })).toBeTruthy();
        expect(screen.getByRole('radio', { name: 'Kitchen oilcloth' })).toBeTruthy();
    });

    it('while the server has not answered, a paid look is only "Locked" (it may be theirs)', async () => {
        getLooksApi.mockRejectedValue(new Error('offline'));
        await show(anna);
        await waitFor(() => expect(getLooks().status).toBe('error'));
        expect(screen.getByRole('radio', { name: 'Old pub table, locked: Locked' }).props.accessibilityHint).toBeUndefined();
        expect(screen.queryByText('Coming soon')).toBeNull();
    });

    it('chooses an unlocked look: shown at once, saved on the account', async () => {
        getLooksApi.mockResolvedValue(answer(state(12)));
        setLooksApi.mockResolvedValue(answer(state(12, { tableSkin: 'oilcloth' })));
        await show(anna);
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Kitchen oilcloth' })).toBeTruthy());
        await fireEvent.press(screen.getByRole('radio', { name: 'Kitchen oilcloth' }));
        expect(setLooksApi).toHaveBeenCalledWith({ tableSkin: 'oilcloth' });
        await waitFor(() => expect(screen.getByRole('radio', { name: 'Kitchen oilcloth, chosen' })).toBeTruthy());
        expect(getLooks().tableSkin).toBe('oilcloth');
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
        expect(screen.getByRole('radio', { name: 'Kitchen oilcloth, locked: Locked' }).props.accessibilityHint).toBeUndefined();
        for (const name of PAID_LOOKS) expect(screen.getByRole('radio', { name: `${name}, locked: Coming soon` })).toBeTruthy();
        await fireEvent.press(screen.getByRole('radio', { name: 'Blue lattice' }));
        expect(setLooksApi).not.toHaveBeenCalled();
    });

    it('guests while every look is free: still locked (no account to keep them), marked free during the test', async () => {
        getLooksApi.mockResolvedValue(answer({ ...state(0, {}, true), unlocked: unlockedLooks(null), guest: true }));
        await show({ id: 9, username: 'vendeg', isGuest: true });
        await waitFor(() => expect(screen.getByTestId('looks-guest')).toBeTruthy());
        const oilcloth = screen.getByRole('radio', { name: 'Kitchen oilcloth, locked: Locked' });
        expect(oilcloth.props.accessibilityHint).toBe('Free during the test');
        expect(oilcloth.props.accessibilityState).toMatchObject({ disabled: true });
        await fireEvent.press(oilcloth);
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
