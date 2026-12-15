// The web build's storage.ts (Metro picks this file for web): localStorage, as SecureStore has no
// web implementation. Never throws: without localStorage (static rendering) or with a refused one
// (private mode, storage full) a read finds nothing and a write is lost on reload.

export function getItemSync(key: string): string | null {
    try {
        return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

export async function getItem(key: string): Promise<string | null> {
    return getItemSync(key);
}

/** Stores `value` under `key`; null deletes it. */
export async function setItem(key: string, value: string | null): Promise<void> {
    try {
        if (value === null) globalThis.localStorage?.removeItem(key);
        else globalThis.localStorage?.setItem(key, value);
    } catch {
        // Storage unavailable: the value is kept for this session only (by the caller's cache, if any).
    }
}
