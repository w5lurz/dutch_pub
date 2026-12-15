import { useEffect, useRef, useState } from 'react';

import { measure, type ViewRef } from '../cards/CardDrag';
import { glassPath } from '../logic/glassPath';
import type { Point } from '../shows/ShotGlass';

/**
 * The winner's shot glass: from the table's middle to beside the winner's seat (or your avatar
 * and name), measured once a winner is known. The table's root view, your avatar and the seats
 * register their views in the returned refs; `glass` is the way to slide (null: none yet).
 */
export function useWinnerGlass(winner: string | null | undefined, username: string | undefined) {
    const rootRef = useRef<ViewRef | null>(null);
    const avatarRef = useRef<ViewRef | null>(null);
    const seatRefs = useRef(new Map<string, ViewRef>());
    const [glass, setGlass] = useState<{ winner: string; from: Point; to: Point } | null>(null);
    useEffect(() => {
        if (!winner) return;
        let cancelled = false;
        const target = winner === username ? avatarRef.current : (seatRefs.current.get(winner) ?? null);
        Promise.all([measure(rootRef.current), measure(target)]).then(([root, seat]) => {
            if (!cancelled && root && seat) setGlass({ winner, ...glassPath(root, seat) });
        });
        return () => {
            cancelled = true;
        };
    }, [winner, username]);
    // A glass measured for an earlier winner isn't shown.
    return { rootRef, avatarRef, seatRefs, glass: glass && glass.winner === winner ? glass : null };
}
