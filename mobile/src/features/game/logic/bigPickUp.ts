import type { Cards, PickedUp } from '@dutch-pub/shared';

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
