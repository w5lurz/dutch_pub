import { configureStore } from '@reduxjs/toolkit';
import { act, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { unlockedLooks } from '@dutch-pub/shared';

import { loadLooks } from '@/hooks/useLooks';
import { api } from '@/lib/api';
import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';
import { getLooks, initLooks, resetLooksForTests } from '@/lib/looks';
import { LooksSync } from '@/providers/LooksSync';
import userReducer, { setUser } from '@/store/userSlice';

jest.mock('@/lib/api', () => ({ api: { getLooks: jest.fn(), setLooks: jest.fn() } }));
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));
const getLooksApi = api.getLooks as jest.Mock;
const getSetting = getDeviceSetting as jest.Mock;
const setSetting = setDeviceSetting as jest.Mock;

const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const progress = { games: 10, friendGames: 0, allFree: false, paidFree: false };

describe('the looks on this device', () => {
    beforeEach(() => {
        resetLooksForTests();
        getLooksApi.mockReset();
        setSetting.mockClear();
        getSetting.mockReset().mockResolvedValue(null);
    });

    it('starts with the last known choice (unknown ids: the defaults)', async () => {
        getSetting.mockImplementation(async (name: string) => ({ 'table-skin': 'oilcloth', 'card-back': 'charcoal' })[name] ?? null);
        await initLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'oilcloth', cardBack: 'charcoal' });

        resetLooksForTests();
        getSetting.mockImplementation(async () => 'from-a-newer-app');
        await initLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'garden', cardBack: null });
    });

    it("takes the account's choice and remembers it; offline the last one stays", async () => {
        getLooksApi.mockResolvedValue(answer({ tableSkin: 'felt', cardBack: 'green', ...progress, unlocked: unlockedLooks(progress) }));
        await loadLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'felt', cardBack: 'green', status: 'ready' });
        expect(setSetting).toHaveBeenCalledWith('table-skin', 'felt');
        expect(setSetting).toHaveBeenCalledWith('card-back', 'green');

        getLooksApi.mockRejectedValue(new Error('offline'));
        await loadLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'felt', cardBack: 'green', status: 'error' });
    });

    it('an older server (404): the defaults', async () => {
        getSetting.mockImplementation(async (name: string) => (name === 'table-skin' ? 'felt' : null));
        await initLooks();
        getLooksApi.mockResolvedValue(answer({}, 404));
        await loadLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'garden', cardBack: null, status: 'unsupported' });
    });

    it('loads on sign-in and forgets on sign-out (not before the session is restored)', async () => {
        getSetting.mockImplementation(async (name: string) => (name === 'table-skin' ? 'oilcloth' : null));
        await initLooks();
        const store = configureStore({ reducer: { user: userReducer } });
        getLooksApi.mockResolvedValue(answer({ tableSkin: 'felt', cardBack: null, ...progress, unlocked: unlockedLooks(progress) }));
        await render(
            <Provider store={store}>
                <LooksSync />
            </Provider>,
        );
        // Nobody signed in yet (the session is still loading): the remembered table stays.
        expect(getLooks().tableSkin).toBe('oilcloth');
        expect(getLooksApi).not.toHaveBeenCalled();

        await act(async () => {
            store.dispatch(setUser({ id: 1, username: 'anna' }));
        });
        expect(getLooksApi).toHaveBeenCalledTimes(1);
        expect(getLooks().tableSkin).toBe('felt');

        await act(async () => {
            store.dispatch(setUser(null));
        });
        expect(getLooks()).toMatchObject({ tableSkin: 'garden', cardBack: null, state: null });
    });
});
