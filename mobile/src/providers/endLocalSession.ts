import { clearToken } from '@/lib/authToken';
import { forgetPush } from '@/lib/notifications';
import { endSession } from '@/lib/session';
import type { AppDispatch } from '@/store';
import { setUser } from '@/store/userSlice';

type EndLocalSessionOptions = {
    /**
     * Also revoke the refresh token on the server (logging out). Not needed when the server has
     * ended the session already (account deleted, login refused, account suspended).
     */
    revoke?: boolean;
};

/**
 * Drops the session on this device: the app goes on anonymously. Used by logging out, account
 * deletion and a login the server no longer accepts. `reconnect` gets the socket going again,
 * so that the server sees the anonymous player (it identifies the socket at connect time).
 */
export async function endLocalSession(dispatch: AppDispatch, reconnect: () => void, { revoke = false }: EndLocalSessionOptions = {}): Promise<void> {
    // No more notifications to this phone; only then forget the tokens (unregistering needs them).
    await forgetPush();
    if (revoke) await endSession();
    else await clearToken();
    dispatch(setUser(null));
    reconnect();
}
