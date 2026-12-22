import { Redirect, useLocalSearchParams } from 'expo-router';
import { CLOSED_TEST_LOOKS, unlockedLooks, type LooksProgress, type LooksState } from '@dutch-pub/shared';

import { LooksStore, type LooksViewer } from '@/features/looks';
import { Screen } from '@/components/ui';

/**
 * Dev-only preview of the looks store without a server (screenshots): `games=3` finished games
 * (default 3), `viewer=account|guest|unsupported|unknown` (default account), `free=0`: the
 * server's LOOKS_FREE off (on by default, as on the server: every look free, the closed test),
 * `tester=1`: the player owns the closed test's looks.
 */
export function DevLooksScreen() {
    const params = useLocalSearchParams<{ games?: string; viewer?: string; free?: string; tester?: string }>();
    if (!__DEV__) return <Redirect href="/" />;
    const viewer = (['account', 'guest', 'unsupported', 'unknown'].includes(String(params.viewer)) ? params.viewer : 'account') as LooksViewer;
    const progress: LooksProgress = {
        games: Number(params.games ?? 3) || 0,
        friendGames: 0,
        allFree: params.free !== '0',
        owned: params.tester === '1' ? [...CLOSED_TEST_LOOKS] : [],
    };
    const state: LooksState = {
        tableSkin: null,
        cardBack: null,
        ...progress,
        paidFree: progress.allFree,
        unlocked: unlockedLooks(viewer === 'account' ? progress : null),
    };
    return (
        <Screen scroll background="gray" contentClassName="pb-12">
            <LooksStore preview={{ viewer, state: viewer === 'unknown' ? null : state }} />
        </Screen>
    );
}
