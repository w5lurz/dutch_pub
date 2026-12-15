import type { CourtColor } from './art/courts.generated';

/** Card art colours. Fixed (no dark mode): card faces stay light, like real cards. */
export const CARD_COLORS = {
    face: '#ffffff',
    /** Bottom of the face's paper gradient (a faint warm grey). */
    paperShade: '#efede6',
    edge: '#b8bcc4',
    red: '#d4122b',
    black: '#141414',
    /** Court figure colours (the Goodall & Son palette of the RevK deck, red / black as above). */
    blue: '#3d4fd1',
    gold: '#f8c43c',
    white: '#ffffff',
} as const;

export const courtColor = (color: CourtColor) => CARD_COLORS[color];

/**
 * The lattice card backs' colours (the looks registry, components/looks/cardBacks.ts, names them).
 * The backs are pictures drawn in these by scripts/generate-looks.mjs: rerun it after a change.
 */
export const BACK_COLORS = {
    red: { field: '#a3162a', line: '#f3c7cd' },
    blue: { field: '#1f3f8f', line: '#c9d6f5' },
    // Bottle green and charcoal (first looks release, unlocked after 10 games).
    green: { field: '#1d5a3a', line: '#cfe9d8' },
    charcoal: { field: '#2c3037', line: '#d6dae1' },
} as const;

export type CardBackColor = keyof typeof BACK_COLORS;

/** Ink of the special-card stamp. */
export const STAMP_INK = '#1d3a9e';

/**
 * Height / width of a playing card (the web uses w-20 h-28). Here, with the art, rather than with
 * the table's card sizes (game/cardSize re-exports it): the looks previews need it too, and
 * looks importing from the game would pull the table in.
 */
export const CARD_ASPECT = 1.4;

/** The art's viewBox: a 240 x 336 card centred on 0,0 (`CARD_ASPECT`; literal, as 240 * 1.4 isn't exactly 336 in floats). */
export const CARD_VIEWBOX = '-120 -168 240 336';
