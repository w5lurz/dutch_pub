import { useEffect, useRef } from 'react';

import { useAppSelector } from '@/store';

import { loadLooks } from './hooks/useLooks';
import { resetLooks } from './looksState';

/**
 * Keeps the player's looks (looksState.ts) in step with who is signed in: loaded from the server
 * when someone signs in (or the session is restored), back to the defaults when they sign out.
 * Until the server answers, the table shows the choice remembered on this device. Mount once.
 */
export function LooksSync() {
    const who = useAppSelector(state => (state.user ? `${state.user.isGuest ? 'guest' : 'user'}:${state.user.id}` : null));
    // Undefined until the first render: no user at start is not a sign-out (the session is still loading).
    const previous = useRef<string | null | undefined>(undefined);

    useEffect(() => {
        const before = previous.current;
        previous.current = who;
        if (who) void loadLooks();
        else if (before) resetLooks();
    }, [who]);

    return null;
}
