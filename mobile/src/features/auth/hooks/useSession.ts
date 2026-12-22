import type { AuthError, AuthResponse, DeleteConfirmation } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
import { api } from '@/lib/api';
import { apiErrorMessage, bodyMessage, type Result } from '@/lib/apiError';
import { clearToken, getToken, setToken } from '@/lib/authToken';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, type AppDispatch } from '@/store';
import { setSessionRestored } from '@/store/generalSlice';
import { setHasGoogle, setUser } from '@/store/userSlice';
import { endLocalSession } from '@/providers/endLocalSession';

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
 * What a refused Google step says comes next, or why it failed.
 * Outside the hook: React Compiler can't compile `??` inside a `try` and would skip all of useSession.
 */
async function googleRefusal(res: Response): Promise<GoogleResult> {
    const body = ((await res.json().catch(() => null)) ?? {}) as AuthError;
    if (body.code === 'GOOGLE_NO_ACCOUNT') return { ok: false, next: 'register', email: body.email ?? '' };
    if (body.code === 'GOOGLE_LINK_REQUIRED') return { ok: false, next: 'link', email: body.email ?? '', username: body.username ?? '' };
    return { ok: false, message: bodyMessage(body, i18n.t('google.failed')) };
}

/**
 * On app start: if a token is stored, load the user it belongs to (refreshing an expired token
 * first; or drop it). Then says it is done (`sessionRestored`), whatever the outcome: a tapped
 * notification waits for that before it opens its screen.
 * Outside the hook: React Compiler can't compile a `try … finally` and would skip all of useSession.
 */
async function restoreStoredSession(dispatch: AppDispatch) {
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
}

/**
 * Login / registration / guest / logout / restore for the mobile app (token based, see PLAN.md Step 3).
 * Each change reconnects the socket so the server sees the new identity.
 */
export function useSession() {
    const dispatch = useAppDispatch();
    const { reconnect } = useSocket();

    const startSession = async (auth: AuthResponse) => {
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
    };

    const logIn = async (username: string, password: string): Promise<Result> => {
        try {
            const res = await api.loginUser(username, password);
            if (!res.ok) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.loginFailed')) };
            await startSession((await res.json()) as AuthResponse);
            return { ok: true };
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.loginFailed')) };
        }
    };

    /** Creates a registered user (`ageConfirmed`: "I am at least 16"). No session is started: the user logs in afterwards, as before. */
    const register = async (username: string, email: string, password: string, ageConfirmed: boolean): Promise<Result> => {
        try {
            const res = await api.registration(username, email, password, ageConfirmed);
            if (res.status !== 201) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.registrationFailed')) };
            return { ok: true };
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.registrationFailed')) };
        }
    };

    /** Logs in with the answer of a Google step (`api.googleSignIn` / `googleRegister` / `googleLink`), or says what comes next. */
    const googleAnswer = async (request: Promise<Response>): Promise<GoogleResult> => {
        try {
            const res = await request;
            if (res.ok) {
                const auth = (await res.json()) as AuthResponse;
                await startSession(auth);
                return { ok: true, username: auth.username };
            }
            return await googleRefusal(res);
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('google.failed')) };
        }
    };

    /** "Continue with Google" with the ID token Google gave the app. */
    const googleSignIn = (idToken: string) => googleAnswer(api.googleSignIn(idToken));

    /** A new account for the Google account (`ageConfirmed`: "I am at least 16"); logged in at once. */
    const googleRegister = (idToken: string, username: string, ageConfirmed: boolean) => googleAnswer(api.googleRegister(idToken, username, ageConfirmed));

    /** Connects the Google account to the account with its email (that account's password, once), then logs in. */
    const googleLink = (idToken: string, username: string, password: string) => googleAnswer(api.googleLink(idToken, username, password));

    /**
     * Connects the Google account of `idToken` to the logged-in account (the Account tab; any Google
     * email): "Continue with Google" signs in to it from then on.
     */
    const connectGoogle = async (idToken: string): Promise<Result> => {
        try {
            const res = await api.connectGoogle(idToken);
            if (!res.ok) return { ok: false, message: await apiErrorMessage(res, i18n.t('google.failed')) };
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('google.failed')) };
        }
        dispatch(setHasGoogle(true));
        return { ok: true };
    };

    const joinAsGuest = async (username: string): Promise<Result> => {
        try {
            const res = await api.addGuest(username);
            if (!res.ok) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.guestFailed')) };
            await startSession((await res.json()) as AuthResponse);
            return { ok: true };
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.guestFailed')) };
        }
    };

    // Revokes the refresh token on the server too: it would still work there otherwise.
    const logOut = () => endLocalSession(dispatch, reconnect, { revoke: true });

    /** On app start (`restoreStoredSession`). */
    const restoreSession = () => restoreStoredSession(dispatch);

    /**
     * Deletes the logged-in user's account (confirmed with its password, or a fresh Google ID token
     * for an account made with Google); the app goes on anonymously. Refused while they are in a
     * room (the server says why).
     */
    const deleteAccount = async (confirmation: DeleteConfirmation): Promise<Result> => {
        try {
            const res = await api.deleteAccount(confirmation);
            if (res.status !== 204) return { ok: false, message: await apiErrorMessage(res, i18n.t('errors.deleteFailed')) };
        } catch (err) {
            return { ok: false, message: await apiErrorMessage(err, i18n.t('errors.deleteFailed')) };
        }
        await endLocalSession(dispatch, reconnect);
        return { ok: true };
    };

    return { logIn, register, joinAsGuest, googleSignIn, googleRegister, googleLink, connectGoogle, logOut, deleteAccount, restoreSession };
}
