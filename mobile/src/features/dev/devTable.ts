import { deckCard, isCardBackId, isTableSkinId, SPECIAL_CARDS, type CardBackId, type Cards, type Game, type TableSkinId } from '@dutch-pub/shared';

import type { TableSkin } from '@/features/looks';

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
    /** A card back id: the room's back (every card, for a player without a back of their own). */
    back?: string;
    /** The back chosen in the Looks store (every card on the table); `none`: none chosen (the room's). */
    myBack?: string;
    /**
     * Your hand is empty and none of your face-up cards fits a King: `same` two Queens face up (only
     * how many to take), `mixed` a 5 and two Queens (which, then how many). `seen`: Julcsi's pick-up
     * banner with two Queens taken along, as everyone sees it.
     */
    faceUpPick?: string;
    /**
     * 8s ("Mirror") on top of the laid pile, to drag aside: `1` to `3` of them on a 7, `only` two 8s
     * with nothing under them (`withMirror`).
     */
    mirror?: string;
    /** Cards left in the deck (`0`: the deck is gone). */
    deck?: string;
    /** Burnt cards (`0`: none; 20: the heap's most backs). */
    burnt?: string;
    /** The opponents' hand sizes in seat order, comma-separated (e.g. `3,23`: a fan long enough to show "×23"). */
    hands?: string;
    /** Who won: `you`, or an opponent by index (`0`, `1`…). The win banner and the shot glass; the winner holds no cards. */
    win?: string;
};

/** A count from a URL parameter: a whole number from 0, else undefined. */
const countParam = (value?: string) => (value !== undefined && /^\d+$/.test(value) ? Number(value) : undefined);

/** The mock game with `?deck=` and `?burnt=` (see `PreviewParams`); unchanged without them. */
export function withPileCounts(game: Game, { deck, burnt }: Pick<PreviewParams, 'deck' | 'burnt'>): Game {
    const deckCount = countParam(deck);
    const burntCount = countParam(burnt);
    return {
        ...game,
        ...(deckCount !== undefined ? { deck: deckCount } : {}),
        ...(burntCount !== undefined ? { burntCards: burntCount ? Array.from({ length: burntCount }, (_, i) => deckCard(3 + (i % 10), 'clubs')) : null } : {}),
    };
}

/** The table skin for `?skin=`, or undefined (the player's own). */
export function previewSkin(skin?: string): TableSkinId | undefined {
    return isTableSkinId(skin) ? skin : undefined;
}

/**
 * A table picture to try instead of the skin's own for `?bg=`, e.g. a new version from
 * scripts/generate-looks.mjs served by a local static server: `<bg>.jpg` for the wide layout,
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
 * The chosen back for `?myBack=`: a back id, `none` (null: none chosen, so the room's), or
 * undefined (missing or unknown: the player's own from the Looks store).
 */
export function previewChosenBack(myBack?: string): CardBackId | null | undefined {
    if (myBack === 'none') return null;
    return isCardBackId(myBack) ? myBack : undefined;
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

/** The mock game with `?names=`, `?hands=`, `?empty=` and `?call=` applied (unknown values change nothing). */
export function withPreviewParams(game: Game, { call, empty, hands, names: naming }: PreviewParams): Game {
    const entries = Object.entries(game.opponents).map(([name, o], i) => [naming === 'bots' ? (BOT_NAMES[i] ?? name) : name, o] as const);
    const names = entries.map(([name]) => name);
    const emptyHands = new Set((empty ?? '').split(',').filter(Boolean).map(Number));
    const handSizes = (hands ?? '').split(',').map(size => (size.trim() === '' ? NaN : Number(size)));
    const handOf = (hand: number, i: number) => (emptyHands.has(i) ? 0 : Number.isInteger(handSizes[i]) && handSizes[i] >= 0 ? handSizes[i] : hand);
    let opponents = Object.fromEntries(entries.map(([name, o], i) => [name, { ...o, hand: handOf(o.hand, i) }]));
    if ((call !== 'you' && call !== 'other') || names.length === 0) return { ...game, opponents };

    // Called: the target is on turn, nobody else. You are called by the first opponent; the first
    // opponent by the third (a third player to watch it), or by you at a smaller table.
    const target = call === 'you' ? 'test' : names[0];
    const by = call === 'you' ? names[0] : (names[2] ?? 'test');
    opponents = Object.fromEntries(Object.entries(opponents).map(([name, o]) => [name, { ...o, active: name === target }]));
    return { ...game, active: target === 'test', opponents, call: { by, target } };
}

/** Who won for `?win=` (`you`: `test`, a number: that opponent); null for nobody or an unknown value. */
export function previewWinner(game: Game, win?: string): string | null {
    if (win === 'you') return 'test';
    if (!win || !/^\d+$/.test(win)) return null;
    return Object.keys(game.opponents)[Number(win)] ?? null;
}

/** The mock game for `?win=`: the winner holds no cards, as when they won, and nobody is on turn. Unchanged without one. */
export function withWinner(game: Game, win?: string): Game {
    const winner = previewWinner(game, win);
    if (!winner) return game;
    const opponents = Object.fromEntries(
        Object.entries(game.opponents).map(([name, o]) => [name, name === winner ? { ...o, hand: 0, table: 0, tableFlipped: [], active: false } : { ...o, active: false }]),
    );
    const userCards = winner === 'test' ? { hand: [], table: 0, tableFlipped: [] } : game.userCards;
    return { ...game, active: false, opponents, userCards };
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

const mirrorCard = (color: string) => deckCard(SPECIAL_CARDS.mirror.value, color);
const MIRROR_SUITS = ['hearts', 'spades', 'diamonds'];

/** The mock game with `?mirror=` (see `PreviewParams`): the laid pile replaced; unchanged without it. */
export function withMirror(game: Game, mirror?: string): Game {
    if (mirror === 'only') return { ...game, laidCards: MIRROR_SUITS.slice(0, 2).map(mirrorCard) };
    const count = Number(mirror);
    if (!Number.isInteger(count) || count < 1 || count > 3) return game;
    const under: Cards = [{ name: '7', value: 7, color: 'clubs' }, { name: '5', value: 5, color: 'hearts' }, { name: '4', value: 4, color: 'clubs' }];
    return { ...game, laidCards: [...MIRROR_SUITS.slice(0, count).map(mirrorCard), ...under] };
}
