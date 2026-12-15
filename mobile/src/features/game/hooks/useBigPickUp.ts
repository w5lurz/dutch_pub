import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cards, Game } from '@dutch-pub/shared';

import { bigPickUp } from '../logic/bigPickUp';

/** `faceUp`: the face-up cards taken along (shown under the count). */
export type BigPickUp = { name: string; count: number; faceUp?: Cards; key: number };

/**
 * The latest big pick-up in the running game (see `bigPickUp`), until `hide` is called: once per
 * pick-up (the server's pause after it). The first view seen (opening the screen during that
 * pause) never counts.
 */
export function useBigPickUp(game: Game): [BigPickUp | null, () => void] {
    const [shown, setShown] = useState<BigPickUp | null>(null);
    const found = bigPickUp(game.pickedUp);
    const name = found?.name ?? null;
    const count = found?.count ?? 0;
    // The face-up cards taken along, as a stable dependency (a new view brings a new array).
    const faceUpKey = found?.faceUp?.length ? JSON.stringify(found.faceUp) : '';
    const first = useRef(true);
    useEffect(() => {
        const wasFirst = first.current;
        first.current = false;
        if (name === null || wasFirst) return;
        setShown({ name, count, ...(faceUpKey ? { faceUp: JSON.parse(faceUpKey) as Cards } : {}), key: Date.now() });
    }, [name, count, faceUpKey]);
    const hide = useCallback(() => setShown(null), []);
    return [shown, hide];
}
