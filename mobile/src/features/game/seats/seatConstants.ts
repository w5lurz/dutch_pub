import type { CardSize } from '../hooks/useCardSize';

/**
 * How far a `SeatAvatar` badge reaches below the avatar (dp): low enough that it covers only the
 * bottom of the face. It hangs into `BADGE_ROOM`, so it doesn't cover the name or the cards under
 * the avatar.
 */
export const BADGE_DROP = 8;

/**
 * Room kept under every avatar for its badge (dp), on turn or not, so a seat never changes size
 * when the countdown comes and goes. The gap under an avatar left room for a drop of 4; this
 * makes room for the rest of `BADGE_DROP`: keep the two in step.
 */
export const BADGE_ROOM = 4;

/**
 * How far the "Called" tag reaches above the seat's avatar row (dp): it covers only the top of the
 * face (the countdown covers the bottom). A top seat in portrait sits this far below the safe area
 * (the top row's padding), so the tag stays clear of the status bar; sideways with 5+ players the
 * top seats keep this much room too (`GameTable`).
 */
export const CALLED_RISE = 4;

/** An away player's avatar, name and cards: faded. */
export const AWAY_OPACITY = 0.4;

/** Cards of a seat, by where it is (`small`: every seat at a table of 5+). */
export const SEAT_SIZES: Record<'top' | 'side' | 'sidePortrait' | 'small', { stacks: CardSize; fit: number }> = {
    top: { stacks: 'xs', fit: 10 },
    side: { stacks: 'xs', fit: 8 },
    sidePortrait: { stacks: 'xxs', fit: 8 },
    small: { stacks: 'xxs', fit: 8 },
};
