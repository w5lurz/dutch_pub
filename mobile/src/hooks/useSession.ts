import { useCallback } from 'react';
import type { AuthResponse } from '@dutch-pub/shared';

import i18n, { serverMessage } from '@/i18n';
import { api } from '@/lib/api';
import { clearToken, getToken, setToken } from '@/lib/authToken';
import { forgetPush } from '@/lib/notifications';
import { endSession } from '@/lib/session';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch } from '@/store';
import { setUser } from '@/store/userSlice';

type Result = { ok: true } | { ok: false; message: string };

const errorMessage = async (res: Response, fallback: string) => {
    try {
        return serverMessage(((await res.json()) as { message?: string }).message) ?? fallback;
    } catch {
        return fallback;
    }
};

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
            dispatch(setUser({ id: auth.id, username: auth.username, email: auth.email, isGuest: auth.isGuest, avatar: auth.avatar ?? null }));
            reconnect();
        },
        [dispatch, reconnect],
    );

    const logIn = useCallback(
        async (username: string, password: string): Promise<Result> => {
            try {
                const res = await api.loginUser(username, password);
                if (!res.ok) return { ok: false, message: await errorMessage(res, i18n.t('errors.loginFailed')) };
                await startSession((await res.json()) as AuthResponse);
                return { ok: true };
            } catch {
                return { ok: false, message: i18n.t('errors.noServer') };
            }
        },
        [startSession],
    );

    /** Creates a registered user (`ageConfirmed`: "I am at least 16"). No session is started: the user logs in afterwards, as before. */
    const register = useCallback(async (username: string, email: string, password: string, ageConfirmed: boolean): Promise<Result> => {
        try {
            const res = await api.registration(username, email, password, ageConfirmed);
            if (res.status !== 201) return { ok: false, message: await errorMessage(res, i18n.t('errors.registrationFailed')) };
            return { ok: true };
        } catch {
            return { ok: false, message: i18n.t('errors.noServer') };
        }
    }, []);

    const joinAsGuest = useCallback(
        async (username: string): Promise<Result> => {
            try {
                const res = await api.addGuest(username);
                if (!res.ok) return { ok: false, message: await errorMessage(res, i18n.t('errors.guestFailed')) };
                await startSession((await res.json()) as AuthResponse);
                return { ok: true };
            } catch {
                return { ok: false, message: i18n.t('errors.noServer') };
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

    /** On app start: if a token is stored, load the user it belongs to (refreshing an expired token first; or drop it). */
    const restoreSession = useCallback(async () => {
        if (!(await getToken())) return;
        try {
            const res = await api.getUser();
            if (res.ok) {
                dispatch(setUser(await res.json()));
            } else if (res.status === 401 || res.status === 403 || res.status === 404) {
                await clearToken();
            }
        } catch {
            // Offline: keep the token and try again next start.
        }
    }, [dispatch]);

    /**
     * Deletes the logged-in user's account (after checking `password`); the app goes on
     * anonymously. Refused while they are in a room (the server says why).
     */
    const deleteAccount = useCallback(
        async (password: string): Promise<Result> => {
            try {
                const res = await api.deleteAccount(password);
                if (res.status !== 204) return { ok: false, message: await errorMessage(res, i18n.t('errors.deleteFailed')) };
            } catch {
                return { ok: false, message: i18n.t('errors.noServer') };
            }
            await forgetPush();
            await clearToken();
            dispatch(setUser(null));
            reconnect();
            return { ok: true };
        },
        [dispatch, reconnect],
    );

    return { logIn, register, joinAsGuest, logOut, deleteAccount, restoreSession };
}
