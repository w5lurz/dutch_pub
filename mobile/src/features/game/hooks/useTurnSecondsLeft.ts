import { useEffect, useState } from 'react';
import type { Game } from '@dutch-pub/shared';

/**
 * Whole seconds left of the current turn (rounded up), counting down on this device; null
 * while no turn is timed (room timer off, swap phase, missed blind card, older server).
 * The server sends the ms left with each view of `game`, so a new view restarts the count
 * (no clock offset between the phone and the server is involved).
 */
export function useTurnSecondsLeft(game: Pick<Game, 'turnTimeLeft'>): number | null {
    const timeLeft = game.turnTimeLeft;
    // The ms left as last counted, for this view (keyed by the view itself: two views in a row
    // can carry the same ms left, e.g. two fresh turns).
    const [count, setCount] = useState<{ view: object; left: number } | null>(null);
    useEffect(() => {
        if (timeLeft == null) return;
        const start = Date.now();
        const update = () => {
            const left = Math.max(0, timeLeft - (Date.now() - start));
            setCount({ view: game, left });
            if (left === 0) clearInterval(timer);
        };
        const timer = setInterval(update, 250);
        return () => clearInterval(timer);
    }, [game, timeLeft]);
    if (timeLeft == null) return null;
    const left = count?.view === game ? count.left : timeLeft;
    return Math.ceil(left / 1000);
}
