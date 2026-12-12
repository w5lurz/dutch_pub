import { isCardBackId, isTableSkinId, type CardBackId, type Cards, type Game, type TableSkinId } from '@dutch-pub/shared';
import type { TableSkin } from '@/components/looks/tableSkins';

/**
 * URL parameters of the dev table preview (/dev/table) that set up a situation for screenshots,
 * applied to its mock game. Kept apart from the screen so they can be tested.
 */
export type PreviewParams = {
    /** `you`: an opponent's Ace called you (your turn); `other`: the first opponent was called (their turn). */
    call?: string;
    /** Opponents (by index, comma-separated, e.g. `0,1`) who hold no cards in their hand. */
    empty?: string;
    /** `night` / `day`: the table's lamp fixed; anything else: the lamp switch (the phone's dark mode). */
    lamp?: string;
    /** `bots`: the opponents have the bots' long names (the seats get as wide as they do in a real game). */
    names?: string;
    /** A table skin id (looks): the table shown instead of the player's own. */
    skin?: string;
    /** Another table picture to try with the skin (a URL without `.jpg`, see `previewBackground`). */
    bg?: string;
    /** A card back id: the room's back (deck, piles, everyone without their own). */
    back?: string;
    /** The opponents' own card backs, by seat order (comma-separated ids; empty or unknown: the room's). */
    backs?: string;
    /** Your own card back (your face-down table cards). */
    myBack?: string;
    /**
     * Your hand is empty and none of your face-up cards fits a King: `same` two Queens face up (only
     * how many to take), `mixed` a 5 and two Queens (which, then how many). `seen`: Julcsi's pick-up
     * banner with two Queens taken along, as everyone sees it.
     */
    faceUpPick?: string;
};

/** The table skin for `?skin=`, or undefined (the player's own). */
export function previewSkin(skin?: string): TableSkinId | undefined {
    return isTableSkinId(skin) ? skin : undefined;
}

/**
 * A table picture to try instead of the skin's own for `?bg=`, e.g. the shaped-table previews
 * (assets/images/looks/preview/) served by a local static server: `<bg>.jpg` for the wide layout,
 * `<bg>-portrait.jpg` for portrait, stretched to the screen like the garden photo. Loaded by URL,
 * so pictures that are only being tried never end up in the app's bundle. Undefined without it.
 */
export function previewBackground(bg?: string): TableSkin['background'] | undefined {
    if (!bg || !/^https?:\/\//.test(bg)) return undefined;
    return { wide: { uri: `${bg}.jpg` }, portrait: { uri: `${bg}-portrait.jpg` }, fit: 'stretch' };
}

/** The room's back for `?back=` (unknown: red, the default). */
export function previewRoomBack(back?: string): CardBackId {
    return isCardBackId(back) ? back : 'red';
}

/**
 * Each player's own back for `?backs=` (opponents, in `names`' order) and `?myBack=` (`you`): only
 * known ids; the others keep the room's.
 */
export function previewPlayerBacks(names: readonly string[], you: string, { backs, myBack }: Pick<PreviewParams, 'backs' | 'myBack'>): Record<string, CardBackId> {
    const byName: Record<string, CardBackId> = {};
    (backs ?? '').split(',').forEach((id, i) => {
        if (names[i] && isCardBackId(id)) byName[names[i]] = id;
    });
    if (isCardBackId(myBack)) byName[you] = myBack;
    return byName;
}

/** The server's bot names (backend `BOT_NAMES`), the longest names a table usually sees: the longest first. */
export const BOT_NAMES = [
    '🤖 Captain Shuffle',
    '🤖 Wild Card Willy',
    '🤖 Professor Pip',
    '🤖 Count Cardula',
    '🤖 Sir Bluffalot',
    '🤖 Dizzy Dealer',
    '🤖 Lady Luck',
];

/** The fixed table mode for `?lamp=`, or undefined to follow the lamp switch. */
export function previewLamp(lamp?: string): 'day' | 'night' | undefined {
    return lamp === 'night' || lamp === 'day' ? lamp : undefined;
}

/** The mock game with `?names=`, `?empty=` and `?call=` applied (unknown values change nothing). */
export function withPreviewParams(game: Game, { call, empty, names: naming }: PreviewParams): Game {
    const entries = Object.entries(game.opponents).map(([name, o], i) => [naming === 'bots' ? (BOT_NAMES[i] ?? name) : name, o] as const);
    const names = entries.map(([name]) => name);
    const emptyHands = new Set((empty ?? '').split(',').filter(Boolean).map(Number));
    let opponents = Object.fromEntries(entries.map(([name, o], i) => [name, emptyHands.has(i) ? { ...o, hand: 0 } : o]));
    if ((call !== 'you' && call !== 'other') || names.length === 0) return { ...game, opponents };

    // Called: the target is on turn, nobody else. You are called by the first opponent; the first
    // opponent by the third (a third player to watch it), or by you at a smaller table.
    const target = call === 'you' ? 'test' : names[0];
    const by = call === 'you' ? names[0] : (names[2] ?? 'test');
    opponents = Object.fromEntries(Object.entries(opponents).map(([name, o]) => [name, { ...o, active: name === target }]));
    return { ...game, active: target === 'test', opponents, call: { by, target } };
}

const king = { name: 'K', value: 13, color: 'diamonds' };
const queens: Cards = [
    { name: 'Q', value: 12, color: 'hearts' },
    { name: 'Q', value: 12, color: 'spades' },
];

/** The mock game set up for `?faceUpPick=` (see `PreviewParams`); unchanged without it. */
export function withFaceUpPick(game: Game, faceUpPick?: string): Game {
    if (faceUpPick === 'seen') return { ...game, faceUpPickUp: true, laidCards: [king], pickedUp: { username: 'Julcsi', count: 1, faceUp: queens } };
    if (faceUpPick !== 'same' && faceUpPick !== 'mixed') return game;
    const faceUp = faceUpPick === 'same' ? queens : [{ name: '5', value: 5, color: 'clubs' }, ...queens];
    const opponents = Object.fromEntries(Object.entries(game.opponents).map(([name, o]) => [name, { ...o, active: false }]));
    return { ...game, faceUpPickUp: true, active: true, opponents, deck: 0, laidCards: [king, { name: '7', value: 7, color: 'hearts' }], userCards: { ...game.userCards, hand: [], tableFlipped: faceUp } };
}
