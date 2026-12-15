import * as SecureStore from 'expo-secure-store';

// Small strings kept on this device: the login tokens (authToken.ts) and the device settings
// (deviceSettings.ts). Android / iOS keep them in the keychain / keystore (SecureStore). The web
// build gets storage.web.ts instead (Metro picks the `.web` file), as SecureStore has no web
// implementation. Errors are passed on here: each caller decides what a failed read or write means.

export async function getItem(key: string): Promise<string | null> {
    return (await SecureStore.getItemAsync(key)) ?? null;
}

/**
 * The same, read synchronously: for a value needed before the first frame. SecureStore's sync
 * read blocks the JS thread briefly, so keep it to the few values that need it.
 */
export function getItemSync(key: string): string | null {
    return SecureStore.getItem(key) ?? null;
}

/** Stores `value` under `key`; null deletes it. */
export async function setItem(key: string, value: string | null): Promise<void> {
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
}
