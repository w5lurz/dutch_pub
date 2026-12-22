/** At most this many cards left in total (hand, face-up, face-down): close to winning. */
export const DANGER_CARDS = 3;

/** Whether a player with `total` cards left is close to winning (but hasn't won). */
export const isCloseToWinning = (total: number) => total > 0 && total <= DANGER_CARDS;
