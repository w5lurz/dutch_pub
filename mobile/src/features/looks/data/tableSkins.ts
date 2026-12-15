import type { ImageSourcePropType, TextStyle } from 'react-native';
import { DEFAULT_TABLE_SKIN, isTableSkinId, TABLE_SKIN_IDS, type TableSkinId } from '@dutch-pub/shared';

export type TableMode = 'day' | 'night';

/**
 * Colours of the game table, which has its own look independent of the app's colour scheme:
 * per table skin, by day and at night (lit by the lamp, see `TableLighting`).
 */
export type TableTheme = {
    mode: TableMode;
    /** Class that sets the CSS colour palette for everything on the table (global.css). */
    paletteClass: 'light-palette' | 'night-palette';
    /** Overlay colour that fades cards you cannot play (an overlay, not opacity: see PlayingCard). */
    fadeColor: string;
    /** How strongly `fadeColor` covers a card: dimmed (cannot be laid now) or faded (not playable yet). */
    fadeAlpha: { dimmed: number; faded: number };
    /**
     * Extra style for labels lying on the table (names, pile titles, "No cards"): a pill behind the
     * text, so a label reads wherever it lies (grass, a busy pattern, the dark).
     */
    labelStyle: TextStyle;
    /**
     * The players' name colours: whoever is on turn, everyone else. A style, not a text class
     * switched with the turn: in the browser a seat's name sometimes kept the green after the
     * turn had passed on.
     */
    nameColors: { active: string; other: string };
    /** The soft shadow under every card (`boxShadow`), so cards lie on the table instead of floating flat. */
    cardShadow: string;
};

const PILL = { paddingHorizontal: 6, borderRadius: 8, overflow: 'hidden' } as const;

/** The light table by day: dark text (the light palette). */
const DAY: TableTheme = {
    mode: 'day',
    paletteClass: 'light-palette',
    fadeColor: '#f9fafb', // card-face
    fadeAlpha: { dimmed: 0.6, faded: 0.3 },
    // Hardly visible on the white table, a light pill where a name lies on the grass.
    labelStyle: { backgroundColor: 'rgba(255, 255, 255, 0.78)', ...PILL },
    // gray-900 and green-800 of the light palette.
    nameColors: { active: 'rgb(22, 101, 52)', other: 'rgb(17, 24, 39)' },
    cardShadow: '0px 1px 3px rgba(0, 0, 0, 0.3)',
};

/** Any table at night: light text (the dark palette) on a dark pill, so it reads on the lit table too. */
const NIGHT: TableTheme = {
    mode: 'night',
    paletteClass: 'night-palette',
    // A softer fade than by day: dark on a dark table reads much heavier than white on white.
    fadeColor: '#1e293b',
    fadeAlpha: { dimmed: 0.38, faded: 0.22 },
    labelStyle: { backgroundColor: 'rgba(3, 7, 18, 0.55)', ...PILL },
    // gray-900 and green-800 of the night palette (global.css).
    nameColors: { active: 'rgb(187, 247, 208)', other: 'rgb(243, 244, 246)' },
    // The lamp hangs at the top edge: shadows fall further downward, away from it, and darker.
    cardShadow: '0px 3px 5px rgba(0, 0, 0, 0.45)',
};

/**
 * A dark table by day: the night's light text and dark pill (the owner's rule: dark tables get
 * light text), with the day's fade and shadows (the cards themselves are in daylight).
 */
const DARK_TABLE_DAY: TableTheme = {
    ...NIGHT,
    mode: 'day',
    fadeColor: DAY.fadeColor,
    fadeAlpha: DAY.fadeAlpha,
    cardShadow: '0px 1px 4px rgba(0, 0, 0, 0.45)',
};

/** What a table skin draws besides its picture (the lamp, its light and the moth are on every table). */
export type TableDecor = {
    /** Bees, butterflies and the frisbee by day (outdoors only). */
    visitors: boolean;
    /** Empty cans after several games in a row. */
    cans: boolean;
    /** The ashtray at night. */
    ashtray: boolean;
};

export type TableSkin = {
    id: TableSkinId;
    /** i18n key of its name. */
    nameKey: `looks.tables.${TableSkinId}`;
    /**
     * The picture, one per layout. `stretch`: fitted to the screen exactly (a table with an edge
     * and the floor around it, like the garden photo: the table always fills the screen the same
     * way, so the seats land on it; it gets a little out of shape); `cover`: an even pattern scaled
     * to fill the screen, the overflow cut off (round details stay round). Every skin is a table
     * now (`stretch`); `cover` is kept for an even pattern.
     */
    background: { wide: ImageSourcePropType; portrait: ImageSourcePropType; fit: 'stretch' | 'cover' };
    modes: Record<TableMode, TableTheme>;
    decor: TableDecor;
    /**
     * The darkest and lightest colours of the picture where labels may lie, the floor around the
     * table included (a seat's name can lie on it): the contrast test checks every label against
     * each, and the store shows the first one (the floor at the picture's edge) until it loads.
     */
    tones: readonly string[];
};

/** Both oilcloths: a checked pattern needs a stronger pill than the plain white table. */
const OILCLOTH_MODES: Record<TableMode, TableTheme> = {
    day: { ...DAY, labelStyle: { ...DAY.labelStyle, backgroundColor: 'rgba(255, 255, 255, 0.88)' } },
    night: { ...NIGHT, labelStyle: { ...NIGHT.labelStyle, backgroundColor: 'rgba(3, 7, 18, 0.66)' } },
};

export const TABLE_SKINS: Record<TableSkinId, TableSkin> = {
    // A white plastic garden table on grass (a photo).
    garden: {
        id: 'garden',
        nameKey: 'looks.tables.garden',
        background: {
            wide: require('../../../../assets/images/table.jpg'),
            // The same photo turned by 90 degrees.
            portrait: require('../../../../assets/images/table-portrait.jpg'),
            fit: 'stretch',
        },
        modes: { day: DAY, night: NIGHT },
        decor: { visitors: true, cans: true, ashtray: true },
        // Dark grass, light grass, the white table.
        tones: ['#2e4b1f', '#7fa65c', '#f4f4f2'],
    },
    // A poker table, shaped like a folding poker top (a rectangle with big rounded corners): green
    // baize inside a padded black rail, on a wine-red card-room carpet (scripts/generate-looks.mjs).
    felt: {
        id: 'felt',
        nameKey: 'looks.tables.felt',
        background: {
            wide: require('../../../../assets/images/looks/table-felt.jpg'),
            portrait: require('../../../../assets/images/looks/table-felt-portrait.jpg'),
            fit: 'stretch',
        },
        modes: { day: DARK_TABLE_DAY, night: NIGHT },
        // Indoors: no bees or frisbees.
        decor: { visitors: false, cans: true, ashtray: true },
        // Sampled from its JPGs: the carpet (darkest, lightest), the rail (darkest, its lit ridge),
        // the shaded felt by the rail, the lightest felt.
        tones: ['#1e0a0c', '#381e21', '#161413', '#4e4442', '#163d24', '#2f7a4c'],
    },
    // Pale red-and-white gingham oilcloth on a kitchen table in the garden table's shape, plain so
    // the cards stand out, on a Delft-style tiled kitchen floor (scripts/generate-looks.mjs).
    oilcloth: {
        id: 'oilcloth',
        nameKey: 'looks.tables.oilcloth',
        background: {
            wide: require('../../../../assets/images/looks/table-oilcloth.jpg'),
            portrait: require('../../../../assets/images/looks/table-oilcloth-portrait.jpg'),
            fit: 'stretch',
        },
        modes: OILCLOTH_MODES,
        decor: { visitors: false, cans: true, ashtray: true },
        // The Delft tiles (darkest, lightest; sampled from its JPGs), the darker (double red)
        // squares, the light red bands, the white squares (gloss and grain included: the shaded
        // corner's darkest, the lit corner's lightest).
        tones: ['#454954', '#9c968a', '#c98682', '#eec2bf', '#fff9f2'],
    },
    // The same oilcloth and Delft floor with small white flowers on every other darker square
    // (scripts/generate-looks.mjs).
    oilclothFlowers: {
        id: 'oilclothFlowers',
        nameKey: 'looks.tables.oilclothFlowers',
        background: {
            wide: require('../../../../assets/images/looks/table-oilcloth-flowers.jpg'),
            portrait: require('../../../../assets/images/looks/table-oilcloth-flowers-portrait.jpg'),
            fit: 'stretch',
        },
        modes: OILCLOTH_MODES,
        decor: { visitors: false, cans: true, ashtray: true },
        // Sampled from its JPGs: the Delft tiles (darkest, lightest), the darker squares, the
        // light bands, the white squares and petals (lightest), and the flowers' small yellow centres.
        tones: ['#454954', '#9c968a', '#c98682', '#eec2bf', '#fffdf4', '#bca196'],
    },
    // An old pub's table: a square-cornered top of worn brown planks with soft grain, knots and
    // glass rings, on dark flagstones (scripts/generate-looks.mjs).
    pubWood: {
        id: 'pubWood',
        nameKey: 'looks.tables.pubWood',
        background: {
            wide: require('../../../../assets/images/looks/table-pubwood.jpg'),
            portrait: require('../../../../assets/images/looks/table-pubwood-portrait.jpg'),
            fit: 'stretch',
        },
        // Dark wood: light text on dark pills by day too, like the felt.
        modes: { day: DARK_TABLE_DAY, night: NIGHT },
        // Indoors: no bees or frisbees; the cans and the ashtray belong in a pub.
        decor: { visitors: false, cans: true, ashtray: true },
        // Sampled from its JPGs: the flagstones (darkest, lightest), the seams and knots (darkest),
        // a typical board, the lightest grain.
        tones: ['#0c0a06', '#47413b', '#29160b', '#61432d', '#76533b'],
    },
};

/** The skin for `id`; an unknown id (a newer app's, a removed one) or none: the default (garden). */
export function tableSkinFor(id: unknown): TableSkin {
    return TABLE_SKINS[isTableSkinId(id) ? id : DEFAULT_TABLE_SKIN];
}

/** Every skin, in the registry's order (the store's order). */
export const TABLE_SKIN_LIST: readonly TableSkin[] = TABLE_SKIN_IDS.map(id => TABLE_SKINS[id]);
