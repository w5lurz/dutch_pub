// Jest runs as a phone, so `./storage` is the SecureStore one; the web version is imported by its
// file name here.
import { getItem, getItemSync, setItem } from '../storage.web';

describe('web storage', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const useLocalStorage = (value: unknown) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true });

    afterEach(() => {
        if (original) Object.defineProperty(globalThis, 'localStorage', original);
        else delete (globalThis as { localStorage?: unknown }).localStorage;
    });

    it('keeps values in localStorage, and null deletes them', async () => {
        const map = new Map<string, string>();
        useLocalStorage({
            getItem: (key: string) => map.get(key) ?? null,
            setItem: (key: string, value: string) => void map.set(key, value),
            removeItem: (key: string) => void map.delete(key),
        });
        await setItem('k', 'v');
        expect(map.get('k')).toBe('v');
        expect(await getItem('k')).toBe('v');
        expect(getItemSync('k')).toBe('v');
        await setItem('k', null);
        expect(map.has('k')).toBe(false);
        expect(await getItem('k')).toBeNull();
    });

    it('finds nothing and keeps nothing without localStorage (static rendering)', async () => {
        useLocalStorage(undefined);
        await expect(setItem('k', 'v')).resolves.toBeUndefined();
        expect(await getItem('k')).toBeNull();
        expect(getItemSync('k')).toBeNull();
    });

    it('never throws when localStorage refuses (private mode, full)', async () => {
        const refuse = () => {
            throw new Error('denied');
        };
        useLocalStorage({ getItem: refuse, setItem: refuse, removeItem: refuse });
        await expect(setItem('k', 'v')).resolves.toBeUndefined();
        await expect(setItem('k', null)).resolves.toBeUndefined();
        expect(await getItem('k')).toBeNull();
        expect(getItemSync('k')).toBeNull();
    });
});
