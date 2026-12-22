import { act } from '@testing-library/react-native';
import { unlockedLooks } from '@dutch-pub/shared';

import { api } from '@/lib/api';
import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';
import { setUser } from '@/store/userSlice';
import { renderWithStore } from '@/test/renderWithStore';

import { loadLooks } from '../hooks/useLooks';
import { getLooks, initLooks, resetLooksForTests } from '../looksState';
import { LooksSync } from '../LooksSync';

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
        getLooksApi.mockResolvedValue(answer({ tableSkin: 'oilcloth', cardBack: 'hollandPub', ...progress, unlocked: unlockedLooks(progress) }));
        await loadLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'oilcloth', cardBack: 'hollandPub', status: 'ready' });
        expect(setSetting).toHaveBeenCalledWith('table-skin', 'oilcloth');
        expect(setSetting).toHaveBeenCalledWith('card-back', 'hollandPub');

        getLooksApi.mockRejectedValue(new Error('offline'));
        await loadLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'oilcloth', cardBack: 'hollandPub', status: 'error' });
    });

    it('a choice that is locked now becomes the default, here and on the next start', async () => {
        getSetting.mockImplementation(async (name: string) => ({ 'table-skin': 'pubWood', 'card-back': 'green' })[name] ?? null);
        await initLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'pubWood', cardBack: 'green' });
        // An older server still sends the saved choice; a newer one sends null.
        const locked = { ...progress, games: 2 };
        for (const chosen of [{ tableSkin: 'pubWood', cardBack: 'green' }, { tableSkin: null, cardBack: null }]) {
            setSetting.mockClear();
            getLooksApi.mockResolvedValue(answer({ ...chosen, ...locked, unlocked: unlockedLooks(locked) }));
            await loadLooks();
            expect(getLooks()).toMatchObject({ tableSkin: 'garden', cardBack: null, status: 'ready' });
            expect(setSetting).toHaveBeenCalledWith('table-skin', 'garden');
            expect(setSetting).toHaveBeenCalledWith('card-back', '');
        }
    });

    it('an older server (404): the defaults', async () => {
        getSetting.mockImplementation(async (name: string) => (name === 'table-skin' ? 'felt' : null));
        await initLooks();
        getLooksApi.mockResolvedValue(answer({}, 404));
        await loadLooks();
        expect(getLooks()).toMatchObject({ tableSkin: 'garden', cardBack: null, status: 'unsupported' });
    });

    it('loads on sign-in and forgets on sign-out (not before the session is restored)', async () => {
        getSetting.mockImplementation(async (name: string) => (name === 'table-skin' ? 'felt' : null));
        await initLooks();
        getLooksApi.mockResolvedValue(answer({ tableSkin: 'oilcloth', cardBack: null, ...progress, unlocked: unlockedLooks(progress) }));
        const { store } = await renderWithStore(<LooksSync />);
        // Nobody signed in yet (the session is still loading): the remembered table stays.
        expect(getLooks().tableSkin).toBe('felt');
        expect(getLooksApi).not.toHaveBeenCalled();

        await act(async () => {
            store.dispatch(setUser({ id: 1, username: 'anna' }));
        });
        expect(getLooksApi).toHaveBeenCalledTimes(1);
        expect(getLooks().tableSkin).toBe('oilcloth');

        await act(async () => {
            store.dispatch(setUser(null));
        });
        expect(getLooks()).toMatchObject({ tableSkin: 'garden', cardBack: null, state: null });
    });
});
