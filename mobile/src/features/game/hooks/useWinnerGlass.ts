import { useEffect, useState } from 'react';

import { measure, type Rect } from '../cards/CardDrag';
import { glassPath } from '../logic/glassPath';
import type { Point } from '../shows/ShotGlass';
import type { TableViews } from './useAvatarViews';

/**
 * The winner's shot glass: from the table's middle to the winner, measured once a winner is known.
 * An opponent's glass goes by their seat, lined up with their avatar, clear of the other seats and
 * of the win banner; yours beside your avatar and name (`glassPath`). The views are the table's
 * (`useAvatarViews`); `glass` is the way to slide (null: none yet).
 */
export function useWinnerGlass(winner: string | null | undefined, username: string | undefined, views: TableViews) {
    const { rootRef, avatarRef, seatRefs, avatarViews, bannerRef } = views;
    const [glass, setGlass] = useState<{ winner: string; from: Point; to: Point } | null>(null);
    useEffect(() => {
        if (!winner) return;
        let cancelled = false;
        const own = winner === username;
        const target = own ? avatarRef.current : (seatRefs.current.get(winner) ?? null);
        const avatar = own ? null : (avatarViews.current.get(winner) ?? null);
        // Every other seat, so the glass doesn't land on a neighbour.
        const others = [...seatRefs.current].filter(([name]) => name !== winner).map(([, view]) => measure(view));
        Promise.all([measure(rootRef.current), measure(target), measure(avatar), measure(bannerRef.current), Promise.all(others)]).then(([root, seat, face, banner, rects]) => {
            const neighbours = rects.filter((rect): rect is Rect => rect !== null);
            if (!cancelled && root && seat) setGlass({ winner, ...glassPath(root, seat, { others: neighbours, avatar: face, banner, beside: own }) });
        });
        return () => {
            cancelled = true;
        };
    }, [winner, username, rootRef, avatarRef, seatRefs, avatarViews, bannerRef]);
    // A glass measured for an earlier winner isn't shown.
    return glass && glass.winner === winner ? glass : null;
}
