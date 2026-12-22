import { useSyncExternalStore } from 'react';

import { getDeviceSetting, getDeviceSettingSync, setDeviceSetting } from './deviceSettings';

// One setting kept on this device (deviceSettings.ts), held in memory for the app run and read
// in React with `use` (re-renders when it changes). The stored text and the value in memory are
// converted by a codec, so a renamed or damaged stored value falls back to the default.

export type SettingCodec<T> = {
    /** The value for a stored text; undefined: none stored, or not a valid one (the default then). */
    parse: (saved: string | null) => T | undefined;
    serialize: (value: T) => string;
};

export type SettingStore<T> = {
    /** On app start: loads the value remembered on this device. */
    init: () => Promise<void>;
    /** The same, read synchronously, for a setting needed before the first frame (see getDeviceSettingSync). */
    initSync: () => void;
    /** The value now (outside React). */
    get: () => T;
    /** Changes the value (remembered on this device). */
    set: (value: T) => void;
    /**
     * The value, as a hook (re-renders when it changes). Export it under a `useX` name and call
     * that: React Compiler knows hooks only by name, and would cache a `store.use()` call.
     */
    use: () => T;
};

/** A boolean stored as one of two words: `on` / `off` unless the setting has always used others. */
export const onOff = (onWord = 'on', offWord = 'off'): SettingCodec<boolean> => ({
    parse: saved => (saved === onWord ? true : saved === offWord ? false : undefined),
    serialize: value => (value ? onWord : offWord),
});

/** A setting stored as it is, one of a known set of strings (`isValid`). */
export const oneOf = <T extends string>(isValid: (value: unknown) => value is T): SettingCodec<T> => ({
    parse: saved => (isValid(saved) ? saved : undefined),
    serialize: value => value,
});

/** An on/off setting stored as `on` / `off`. */
export function createSettingStore(name: string, fallback: boolean): SettingStore<boolean>;
export function createSettingStore<T>(name: string, fallback: T, codec: SettingCodec<T>): SettingStore<T>;
export function createSettingStore<T>(name: string, fallback: T, codec?: SettingCodec<T>): SettingStore<T> {
    const { parse, serialize } = codec ?? (onOff() as unknown as SettingCodec<T>);
    let value = fallback;
    const listeners = new Set<() => void>();
    const changed = () => listeners.forEach(listener => listener());

    const load = (saved: string | null) => {
        const parsed = parse(saved);
        value = parsed === undefined ? fallback : parsed;
        changed();
    };

    const subscribe = (listener: () => void) => {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    };
    const get = () => value;

    return {
        init: async () => load(await getDeviceSetting(name)),
        initSync: () => load(getDeviceSettingSync(name)),
        get,
        set: next => {
            value = next;
            void setDeviceSetting(name, serialize(next));
            changed();
        },
        use: function useSetting() {
            return useSyncExternalStore(subscribe, get);
        },
    };
}
