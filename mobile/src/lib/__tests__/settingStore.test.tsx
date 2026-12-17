import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { getDeviceSetting, getDeviceSettingSync, setDeviceSetting } from '../deviceSettings';
import { createSettingStore, onOff, oneOf } from '../settingStore';

jest.mock('../deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    getDeviceSettingSync: jest.fn(() => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

beforeEach(() => jest.clearAllMocks());

describe('createSettingStore', () => {
    it('is the default until loaded, then what this device remembers', async () => {
        const store = createSettingStore('switch', true);
        expect(store.get()).toBe(true);
        jest.mocked(getDeviceSetting).mockResolvedValueOnce('off');
        await store.init();
        expect(getDeviceSetting).toHaveBeenCalledWith('switch');
        expect(store.get()).toBe(false);
    });

    it('falls back to the default when nothing or something unknown is stored', async () => {
        const store = createSettingStore('switch', true);
        await store.init();
        expect(store.get()).toBe(true);
        jest.mocked(getDeviceSetting).mockResolvedValueOnce('maybe');
        await store.init();
        expect(store.get()).toBe(true);
    });

    it('remembers a change on this device, as on / off', () => {
        const store = createSettingStore('switch', true);
        store.set(false);
        expect(store.get()).toBe(false);
        expect(setDeviceSetting).toHaveBeenLastCalledWith('switch', 'off');
        store.set(true);
        expect(setDeviceSetting).toHaveBeenLastCalledWith('switch', 'on');
    });

    it('reads synchronously with initSync (a setting needed before the first frame)', () => {
        const store = createSettingStore('switch', false);
        jest.mocked(getDeviceSettingSync).mockReturnValueOnce('on');
        store.initSync();
        expect(getDeviceSettingSync).toHaveBeenCalledWith('switch');
        expect(store.get()).toBe(true);
    });

    it('keeps the words a setting has always been stored as', async () => {
        const store = createSettingStore('rules', false, onOff('accepted', 'not-accepted'));
        jest.mocked(getDeviceSetting).mockResolvedValueOnce('accepted');
        await store.init();
        expect(store.get()).toBe(true);
        store.set(true);
        expect(setDeviceSetting).toHaveBeenLastCalledWith('rules', 'accepted');
    });

    it('stores one of a set of strings as it is', async () => {
        const isSize = (value: unknown): value is 'small' | 'large' => value === 'small' || value === 'large';
        const store = createSettingStore('size', 'small', oneOf(isSize));
        jest.mocked(getDeviceSetting).mockResolvedValueOnce('huge');
        await store.init();
        expect(store.get()).toBe('small');
        store.set('large');
        expect(setDeviceSetting).toHaveBeenLastCalledWith('size', 'large');
    });

    it('re-renders the components that use it, on a change and when loaded', async () => {
        const store = createSettingStore('switch', true);
        // Under a `useX` name, as the app exports it: React Compiler would cache `store.use()`.
        const useSwitch = store.use;
        function Value() {
            return <Text testID="value">{String(useSwitch())}</Text>;
        }
        await render(<Value />);
        expect(screen.getByTestId('value')).toHaveTextContent('true');

        await act(async () => store.set(false));
        expect(screen.getByTestId('value')).toHaveTextContent('false');

        jest.mocked(getDeviceSetting).mockResolvedValueOnce('on');
        await act(() => store.init());
        expect(screen.getByTestId('value')).toHaveTextContent('true');
    });
});
