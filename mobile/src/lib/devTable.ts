import type { Game } from '@dutch-pub/shared';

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
};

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
