import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cards, Game, PickedUp } from '@dutch-pub/shared';

/** Picking up more than this many cards at once calls the librarian. */
export const BIG_PICK_UP = 6;

/**
 * A big pick-up in the server's `game.pickedUp` (who, and the pile's exact size): more than
 * `BIG_PICK_UP` cards. Once worked out on the phone from how much a hand grew between two views,
 * which went wrong when a view in between was empty (a reconnect): a whole hand of 22 cards
 * counted as picked up (tester, 2026-11-29). A blind card that didn't fit is in `pickedUp` too.
 */
export function bigPickUp(pickedUp: PickedUp | null | undefined): { name: string; count: number; faceUp?: Cards } | null {
    return pickedUp && pickedUp.count > BIG_PICK_UP ? { name: pickedUp.username, count: pickedUp.count, ...(pickedUp.faceUp ? { faceUp: pickedUp.faceUp } : {}) } : null;
}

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
