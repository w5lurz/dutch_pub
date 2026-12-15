import { useCallback } from 'react';
import type { AuthError, AuthResponse, DeleteConfirmation } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { api } from '@/lib/api';
import { apiErrorMessage, bodyMessage, type Result } from '@/lib/apiError';
import { clearToken, getToken, setToken } from '@/lib/authToken';
import { forgetPush } from '@/lib/notifications';
import { endSession } from '@/lib/session';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch } from '@/store';
import { setSessionRestored } from '@/store/generalSlice';
import { setHasGoogle, setUser } from '@/store/userSlice';

/**
 * A "Continue with Google" step: logged in (`username`), or the next step the server asks for (`next`:
 * a username for a new account; the password of the account that uses the Google account's email), or why not.
 */
export type GoogleResult =
    // `next?: undefined` so that callers can tell the failures apart by `next`.
    | (Result<{ username: string }> & { next?: undefined })
    | { ok: false; next: 'register'; email: string }
    | { ok: false; next: 'link'; email: string; username: string };

/**
 * Login / registration / guest / logout / restore for the mobile app (token based, see PLAN.md Step 3).
 * Each change reconnects the socket so the server sees the new identity.
 */
export function useSession() {
    const dispatch = useAppDispatch();
    const { reconnect } = useSocket();

    const startSession = useCallback(
        async (auth: AuthResponse) => {
            await setToken(auth.token, auth.refreshToken);
            dispatch(
                setUser({
                    id: auth.id,
                    username: auth.username,
                    email: auth.email,
                    isGuest: auth.isGuest,
                    avatar: auth.avatar ?? null,
                    hasPassword: auth.hasPassword,
                    hasGoogle: auth.hasGoogle,
                }),
            );
            reconnect();
        },
        [dispatch, reconnect],
    );

    const logIn = useCallback(
        async (username: string, password: string): Promise<Result> => {
            try {
                const res = await api.loginUser(username, password);
                if (!res.ok) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.loginFailed')) };
                await startSession((await res.json()) as AuthResponse);
                return { ok: true };
            } catch (err) {
                return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.loginFailed')) };
            }
        },
        [startSession],
    );

    /** Creates a registered user (`ageConfirmed`: "I am at least 16"). No session is started: the user logs in afterwards, as before. */
    const register = useCallback(async (username: string, email: string, password: string, ageConfirmed: boolean): Promise<Result> => {
        try {
            const res = await api.registration(username, email, password, ageConfirmed);
            if (res.status !== 201) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.registrationFailed')) };
            return { ok: true };
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.registrationFailed')) };
        }
    }, []);

    /** Logs in with the answer of a Google step (`api.googleSignIn` / `googleRegister` / `googleLink`), or says what comes next. */
    const googleAnswer = useCallback(
        async (request: Promise<Response>): Promise<GoogleResult> => {
            try {
                const res = await request;
                if (res.ok) {
                    const auth = (await res.json()) as AuthResponse;
                    await startSession(auth);
                    return { ok: true, username: auth.username };
                }
                const body = ((await res.json().catch(() => null)) ?? {}) as AuthError;
                if (body.code === 'GOOGLE_NO_ACCOUNT') return { ok: false, next: 'register', email: body.email ?? '' };
                if (body.code === 'GOOGLE_LINK_REQUIRED') return { ok: false, next: 'link', email: body.email ?? '', username: body.username ?? '' };
                return { ok: false, message: bodyMessage(body, i18n.t('google.failed')) };
            } catch (err) {
                return { ok: false, message: await apiErrorMessage(err, i18n.t('google.failed')) };
            }
        },
        [startSession],
    );

    /** "Continue with Google" with the ID token Google gave the app. */
    const googleSignIn = useCallback((idToken: string) => googleAnswer(api.googleSignIn(idToken)), [googleAnswer]);

    /** A new account for the Google account (`ageConfirmed`: "I am at least 16"); logged in at once. */
    const googleRegister = useCallback(
        (idToken: string, username: string, ageConfirmed: boolean) => googleAnswer(api.googleRegister(idToken, username, ageConfirmed)),
        [googleAnswer],
    );

    /** Connects the Google account to the account with its email (that account's password, once), then logs in. */
    const googleLink = useCallback(
        (idToken: string, username: string, password: string) => googleAnswer(api.googleLink(idToken, username, password)),
        [googleAnswer],
    );

    /**
     * Connects the Google account of `idToken` to the logged-in account (the Account tab; any Google
     * email): "Continue with Google" signs in to it from then on.
     */
    const connectGoogle = useCallback(
        async (idToken: string): Promise<Result> => {
            try {
                const res = await api.connectGoogle(idToken);
                if (!res.ok) return { ok: false, message: await apiErrorMessage(res, i18n.t('google.failed')) };
            } catch (err) {
                return { ok: false, message: await apiErrorMessage(err, i18n.t('google.failed')) };
            }
            dispatch(setHasGoogle(true));
            return { ok: true };
        },
        [dispatch],
    );

    const joinAsGuest = useCallback(
        async (username: string): Promise<Result> => {
            try {
                const res = await api.addGuest(username);
                if (!res.ok) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.guestFailed')) };
                await startSession((await res.json()) as AuthResponse);
                return { ok: true };
            } catch (err) {
                return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.guestFailed')) };
            }
        },
        [startSession],
    );

    const logOut = useCallback(async () => {
        // No more notifications to this phone; revokes the refresh token on the server and forgets both tokens.
        await forgetPush();
        await endSession();
        dispatch(setUser(null));
        reconnect();
    }, [dispatch, reconnect]);

    /**
     * On app start: if a token is stored, load the user it belongs to (refreshing an expired token
     * first; or drop it). Then says it is done (`sessionRestored`), whatever the outcome: a tapped
     * notification waits for that before it opens its screen.
     */
    const restoreSession = useCallback(async () => {
        try {
            if (!(await getToken())) return;
            const res = await api.getUser();
            if (res.ok) {
                dispatch(setUser(await res.json()));
            } else if (res.status === 401 || res.status === 403 || res.status === 404) {
                await clearToken();
            }
        } catch {
            // Offline: keep the token and try again next start.
        } finally {
            dispatch(setSessionRestored());
        }
    }, [dispatch]);

    /**
     * Deletes the logged-in user's account (confirmed with its password, or a fresh Google ID token
     * for an account made with Google); the app goes on anonymously. Refused while they are in a
     * room (the server says why).
     */
    const deleteAccount = useCallback(
        async (confirmation: DeleteConfirmation): Promise<Result> => {
            try {
                const res = await api.deleteAccount(confirmation);
                if (res.status !== 204) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.deleteFailed')) };
            } catch (err) {
                return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.deleteFailed')) };
            }
            await forgetPush();
            await clearToken();
            dispatch(setUser(null));
            reconnect();
            return { ok: true };
        },
        [dispatch, reconnect],
    );

    return { logIn, register, joinAsGuest, googleSignIn, googleRegister, googleLink, connectGoogle, logOut, deleteAccount, restoreSession };
}
