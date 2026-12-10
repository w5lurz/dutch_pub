// REST client for the backend. Platform-agnostic: only relies on the global `fetch`.

import type { AvatarId } from './avatars';
import type { LooksUpdate } from './looks';

/** Body of a successful `loginUser` / `addGuest` response. */
export type AuthResponse = {
    id: number;
    username: string;
    email?: string;
    isGuest?: boolean;
    /** The chosen avatar (registered users); null = generated from the name. Missing for guests. */
    avatar?: AvatarId | null;
    /** Registered users: false for an account made with Google (no password). Missing from older servers. */
    hasPassword?: boolean;
    /** Registered users: whether a Google account is connected ("Continue with Google" signs in to it). Missing from older servers. */
    hasGoogle?: boolean;
    /** JWT (2 h); send back as `Authorization: Bearer <token>` and in the socket handshake (`auth.token`). */
    token: string;
    /** Trade it for new tokens before `token` expires (`refreshSession`). Missing from older servers. */
    refreshToken?: string;
};

/**
 * The `code` of a "Continue with Google" answer that needs another step: GOOGLE_NO_ACCOUNT (404:
 * choose a username, `googleRegister`), GOOGLE_LINK_REQUIRED (409: an account uses the email; its
 * password once, `googleLink`), GOOGLE_ACCOUNT (401 from `loginUser`: this account has no password).
 */
export type GoogleAuthCode = 'GOOGLE_NO_ACCOUNT' | 'GOOGLE_LINK_REQUIRED' | 'GOOGLE_ACCOUNT';

/** The body of a refused auth request: `message` (English); for Google's next steps also `code`, `email`, `username`. */
export type AuthError = { message?: string; code?: GoogleAuthCode; email?: string; username?: string };

/** How deleting an account is confirmed: its password, or (an account made with Google) a fresh Google ID token. */
export type DeleteConfirmation = { password: string } | { idToken: string };

export type ApiOptions = {
    /** Returns the stored auth token, if any; requests then carry `Authorization: Bearer <token>`. */
    getToken?: () => string | null | undefined | Promise<string | null | undefined>;
    /** The app's version, sent as `X-App-Version` on every request (the server refuses outdated apps). */
    appVersion?: string;
    /** Called when the server answers 426: this app version is too old, it must be updated. */
    onUpdateRequired?: () => void;
};

export function createApi(baseUrl: string, { getToken, appVersion, onUpdateRequired }: ApiOptions = {}) {
    const plainHeaders: Record<string, string> = { 'Content-Type': 'application/json', ...(appVersion && { 'X-App-Version': appVersion }) };
    const headers = async (): Promise<Record<string, string>> => {
        const token = getToken ? await getToken() : null;
        return { ...plainHeaders, ...(token && { Authorization: `Bearer ${token}` }) };
    };

    /** Every request goes through here: a 426 (outdated app) is reported before the caller sees it. */
    const request = async (path: string, init: RequestInit) => {
        const response = await fetch(`${baseUrl}${path}`, init);
        if (response.status === 426) onUpdateRequired?.();
        return response;
    };

    const get = async (path: string) => request(path, { method: 'GET', headers: await headers() });
    const send = async (method: 'POST' | 'PUT' | 'DELETE', path: string, body: unknown) =>
        request(path, { method, headers: await headers(), body: JSON.stringify(body) });
    const post = (path: string, body: unknown) => send('POST', path, body);

    /** 201 on success; 400 + `{ message }` for a duplicate username / email. */
    /** `ageConfirmed`: the user ticked "I am at least MIN_AGE years old" (required). */
    const registration = (username: string, email: string, password: string, ageConfirmed: boolean) =>
        post('/api/auth/signup', { username, email, password, ageConfirmed });

    /** 200 + `AuthResponse`; 404 unknown user, 401 wrong password. */
    const loginUser = (username: string, password: string) => post('/api/auth/login', { username, password });

    /** The user the stored token belongs to (registered or guest). */
    const getUser = () => get('/api/users/user');

    /** 200 + `AuthResponse` (guest token); 403 name taken, 400 empty name. */
    const addGuest = (username: string) => post('/api/auth/add-guest', { username });

    /**
     * "Continue with Google" with a Google ID token. 200 + `AuthResponse`; 404 GOOGLE_NO_ACCOUNT (+ `email`);
     * 409 GOOGLE_LINK_REQUIRED (+ `email`, `username`); 401 invalid token; 403 suspended / email not
     * verified; 503 not set up on the server (`AuthError`).
     */
    const googleSignIn = (idToken: string) => post('/api/auth/google', { idToken });

    /** A new account for the Google account. 201 + `AuthResponse`; 400 username / age; 409 GOOGLE_LINK_REQUIRED. */
    const googleRegister = (idToken: string, username: string, ageConfirmed: boolean) =>
        post('/api/auth/google/register', { idToken, username, ageConfirmed });

    /** Connects the Google account to the account with its email, after that account's password. 200 + `AuthResponse`; 401; 403; 409. */
    const googleLink = (idToken: string, username: string, password: string) => post('/api/auth/google/link', { idToken, username, password });

    /**
     * Connects the Google account to the logged-in account (any Google email). 200 + the account
     * (`AuthResponse` without the tokens, `hasGoogle: true`); 403 guest; 409 either side is connected
     * to another one already; 400/401 invalid token; 503 not set up on the server (`{ message }`).
     */
    const connectGoogle = (idToken: string) => post('/api/users/me/google', { idToken });

    // Sent without the access token: it may be expired, and getting one may be what calls these.
    const sendAnonymous = (method: 'POST' | 'DELETE', path: string, body: unknown) =>
        request(path, { method, headers: plainHeaders, body: JSON.stringify(body) });
    const postAnonymous = (path: string, body: unknown) => sendAnonymous('POST', path, body);

    /**
     * Trades a refresh token for new tokens (the old refresh token stops working). 200 + `AuthResponse`;
     * 401 expired / used / revoked (log in again); 403 a guest's name was taken meanwhile.
     */
    const refreshSession = (refreshToken: string) => postAnonymous('/api/auth/refresh', { refreshToken });

    /** Revokes a refresh token (logging out). Always 204. */
    const logOut = (refreshToken: string) => postAnonymous('/api/auth/logout', { refreshToken });

    /**
     * "Forgot password?": emails a link to set a new password, if an account uses `email` (the email
     * and the page in `language`, the app's). 200 + `{ message }` either way; 400 not an email; 429
     * too many; 503 not set up on the server.
     */
    const requestPasswordReset = (email: string, language?: string) => postAnonymous('/api/auth/forgot-password', { email, language });

    /** Deletes the logged-in user's account. 204; 401 wrong password / other Google account; 403 guest; 409 in a room (`{ message }`). */
    const deleteAccount = (confirmation: DeleteConfirmation) => send('DELETE', '/api/users/me', confirmation);

    /** "Your turn" notifications go to this phone (an Expo push token), in `language` (the app's). 204; 400 not a push token. */
    const setPushToken = (token: string, language?: string) => send('PUT', '/api/users/me/push-token', { token, language });

    /** No more notifications to this phone. Always 204. */
    const deletePushToken = (token: string) => sendAnonymous('DELETE', '/api/users/me/push-token', { token });

    const getLeaderBoard = () => get('/api/games/leaderboard');

    /**
     * Saves the logged-in user's avatar (`null` = back to the generated one).
     * 200 + `{ avatar }`; 400 unknown id, 403 guest / no token, 401 invalid token.
     */
    const setAvatar = (avatar: AvatarId | null) => send('PUT', '/api/auth/me/avatar', { avatar });

    /**
     * The logged-in player's looks: 200 + `LooksState` (guests: the defaults); 404 from an older
     * server (no looks there: the app keeps the defaults and hides what is locked).
     */
    const getLooks = () => get('/api/users/me/looks');

    /**
     * Chooses a table skin and / or card back (null: back to the default). 200 + `LooksState`;
     * 400 unknown id, 403 locked look / guest, 404 older server.
     */
    const setLooks = (update: LooksUpdate) => send('PUT', '/api/users/me/looks', update);

    return {
        registration,
        loginUser,
        getUser,
        addGuest,
        googleSignIn,
        googleRegister,
        googleLink,
        connectGoogle,
        refreshSession,
        logOut,
        requestPasswordReset,
        deleteAccount,
        setPushToken,
        deletePushToken,
        getLeaderBoard,
        setAvatar,
        getLooks,
        setLooks,
    };
}

export type Api = ReturnType<typeof createApi>;
