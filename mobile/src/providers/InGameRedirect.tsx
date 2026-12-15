import { useEffect } from 'react';
import { usePathname, useRootNavigationState, useRouter } from 'expo-router';

import { useAppSelector } from '@/store';

/**
 * Sends the user to /game whenever they are in a running game (`user.inGame` set by
 * `game-started` or a `game-state` re-sync) and not already there. Leaving /game when
 * `inGame` clears is the game screen's job.
 */
export function InGameRedirect() {
    const inGame = useAppSelector(state => state.user?.inGame);
    const pathname = usePathname();
    const router = useRouter();
    const navigationReady = !!useRootNavigationState()?.key;

    useEffect(() => {
        // Dev builds may open the preview screens (/dev/...) during a game; back returns to it.
        const devPreview = __DEV__ && pathname.startsWith('/dev/');
        if (navigationReady && inGame !== undefined && pathname !== '/game' && !devPreview) {
            router.replace('/game');
        }
    }, [navigationReady, inGame, pathname, router]);

    return null;
}
