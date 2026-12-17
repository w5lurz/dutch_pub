import { getItem, setItem } from './storage';

// The tokens from login / join-as-guest: the access token (a JWT, 2 h) and the refresh token
// that buys new ones (see session.ts). Kept in the device keychain/keystore; the web build keeps
// them in localStorage (storage.ts / storage.web.ts).
const KEY = 'dutch-pub.auth-token';
const REFRESH_KEY = 'dutch-pub.refresh-token';

// In-memory copies, so the API client and socket handshake don't hit the keychain every time.
const cached: Record<string, string | null | undefined> = {};

async function read(key: string): Promise<string | null> {
    if (cached[key] !== undefined) return cached[key];
    const value = await getItem(key);
    // A write made while this read was waiting wins: what was read may be older than it.
    if (cached[key] === undefined) cached[key] = value;
    return cached[key];
}

async function write(key: string, value: string | null): Promise<void> {
    cached[key] = value;
    await setItem(key, value);
}

/** The stored access token as it is (it may be expired: `getValidToken` in session.ts refreshes it). */
export const getToken = () => read(KEY);

export const getRefreshToken = () => read(REFRESH_KEY);

/** Stores a new access token, and the refresh token that came with it (older servers send none). */
export async function setToken(token: string, refreshToken?: string | null): Promise<void> {
    await write(KEY, token);
    await write(REFRESH_KEY, refreshToken ?? null);
}

/** Forgets both tokens (logged out). */
export async function clearToken(): Promise<void> {
    await write(KEY, null);
    await write(REFRESH_KEY, null);
}
