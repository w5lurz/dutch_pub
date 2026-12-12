import { Redirect, useLocalSearchParams } from 'expo-router';
import { unlockedLooks, type LooksState } from '@dutch-pub/shared';

import { LooksStore, type LooksViewer } from '@/components/looks';
import { Screen } from '@/components/ui';

/**
 * Dev-only preview of the looks store without a server (screenshots): `games=3` finished games
 * (default 3), `viewer=account|guest|unsupported|unknown` (default account), `free=0`: the
 * server's LOOKS_FREE off (on by default, as on the server: every look free, the closed test).
 */
export default function LooksPreview() {
    const params = useLocalSearchParams<{ games?: string; viewer?: string; free?: string }>();
    if (!__DEV__) return <Redirect href="/" />;
    const viewer = (['account', 'guest', 'unsupported', 'unknown'].includes(String(params.viewer)) ? params.viewer : 'account') as LooksViewer;
    const progress = { games: Number(params.games ?? 3) || 0, friendGames: 0, allFree: params.free !== '0' };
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
