import { getItem, getItemSync, setItem } from './storage';

// Small, non-secret settings kept on this device (e.g. the game's lamp switch), in the same
// storage as the auth token (storage.ts: SecureStore, localStorage on the web). Failures are
// swallowed: a setting that isn't saved just isn't remembered.
const PREFIX = 'dutch-pub.setting.';

export async function getDeviceSetting(name: string): Promise<string | null> {
    try {
        return await getItem(PREFIX + name);
    } catch {
        return null;
    }
}

export async function setDeviceSetting(name: string, value: string): Promise<void> {
    try {
        await setItem(PREFIX + name, value);
    } catch {
        // Storage unavailable: the setting is kept for this session only.
    }
}

/**
 * The same, read synchronously: for a setting that must be applied before the first frame (the
 * appearance, so the app doesn't start in the wrong colours). SecureStore's sync read blocks the
 * JS thread briefly, so keep it to the few settings that need it.
 */
export function getDeviceSettingSync(name: string): string | null {
    try {
        return getItemSync(PREFIX + name);
    } catch {
        return null;
    }
}
