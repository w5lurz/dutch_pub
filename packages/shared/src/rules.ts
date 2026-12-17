import { SPECIAL_CARDS } from './cards';
import type { Cards, Game, RoomSettings, TCard, UserCards } from './types';

// Special cards (`SPECIAL_CARDS` in cards.ts):
//   2  "Start Over" (magic) - the next card can be anything >= 2
//   0  "Mirror"     (magic) - the next card is compared to the first non-Mirror card below it
//   9  "You lose"   (tease, shown as "Gotcha": not magic) - the next card must be between 3 and 7
//   10 "Clear all"  (magic) - burns the pile (handled on the server)
//   14 "Call Next"  (magic) - only magic cards can follow

const isStartOver = (card: TCard) => !!card.isMagicCard && card.value === SPECIAL_CARDS.startOver.value;
/** The 8, "Mirror": worth the first non-Mirror card below it (see `canLayCard`). */
export const isMirror = (card: TCard) => !!card.isMagicCard && card.value === SPECIAL_CARDS.mirror.value;

/** "Call Next" (Ace): whoever lays it picks the player who must lay a magic card next. */
export const isCallNext = (card: TCard) => !!card.isMagicCard && card.value === SPECIAL_CARDS.callNext.value;

/** A 6: reverses the turn order when the room's "6 reverses" rule is on. */
export const isReverse = (card: TCard) => !card.isMagicCard && !card.isTeaseCard && card.value === 6;

/** The room rules that change which cards fit (defaults: the base game). */
export type CardRules = Partial<Pick<RoomSettings, 'nineOnMagic'>>;

/**
 * Whether `card` may be laid on the current pile, from the client's point of view.
 *
 * `laidCards` is ordered top card first. A `number` card is the index of a face-down
 * table card: it is played blind, so it is always allowed here and the server decides.
 * `rules`: the room's house rules (`nineOnMagic` off: a 9 never goes on a magic card).
 */
export function canLayCard(card: TCard | number, laidCards: Cards | null, rules: CardRules = {}): boolean {
    if (typeof card === 'number') {
        return true;
    }
    if (!laidCards || laidCards.length === 0) {
        return true;
    }

    const top = laidCards[0];

    // House rule "9 on a magic card" off: a 9 (Gotcha) never goes on a magic card.
    if (rules.nineOnMagic === false && card.isTeaseCard && top.isMagicCard) {
        return false;
    }

    // Regular top card or "Start Over": anything of equal or higher value.
    if ((!top.isMagicCard && !top.isTeaseCard) || isStartOver(top)) {
        if (top.value <= card.value) {
            return true;
        }
    }
    // Magic cards can be laid on anything except a tease card.
    if (!top.isTeaseCard && card.isMagicCard) {
        return true;
    }
    // "Mirror": mirrors the first non-Mirror card below it, however many Mirrors are
    // stacked on top of each other. Anything goes if there are only Mirrors.
    // Only the mirrored card's *value* is compared (a Mirror can't go on a 9, so a tease card is
    // never mirrored); on a "Call Next" that still means only magic cards follow.
    if (isMirror(top)) {
        const mirrored = laidCards.find(laidCard => !isMirror(laidCard));
        if (!mirrored || mirrored.value <= card.value) {
            return true;
        }
    }
    // Tease card: only 3-7.
    if (top.isTeaseCard && card.value >= 3 && card.value <= 7) {
        return true;
    }
    return false;
}

/**
 * Whether the player has at least one card they can lay. When this is false on the
 * player's turn they must pick up the pile (`draw-cards`).
 *
 * Cards are played from the hand first, then the face-up table cards, then the
 * face-down table cards (which are always playable, blind).
 */
export function hasAnyPlayableCard(userCards: UserCards, laidCards: Cards | null, rules: CardRules = {}): boolean {
    const { hand, tableFlipped, table } = userCards;
    if (hand.length === 0 && tableFlipped.length === 0 && table > 0) {
        return true;
    }
    const cardsToCheck = hand.length > 0 ? hand : tableFlipped;
    return cardsToCheck.some(card => canLayCard(card, laidCards, rules));
}

// Taking face-up cards along with the pile (owner's rule, 2026-12-12): a player whose hand is empty
// and none of whose face-up cards fits the pile picks up the pile AND one or more face-up cards of
// one value: the card they "would have played". They choose the value, and with several cards of
// that value, how many (1..all). The server checks the choice (`checkFaceUpPick`) and takes
// `defaultFaceUpPick` when none was made (an older app, the turn timer, an absent player).

/**
 * How much a card is worth keeping: magic cards most (they fit nearly anything), then by value.
 * A face-up 2 that can't go on a 9 is still worth more later than a face-up Queen.
 */
export const cardStrength = (card: TCard) => (card.isMagicCard ? 100 : 0) + card.value;

/**
 * Whether a pick-up now also takes face-up cards: the hand is empty, face-up cards are left, a
 * pile lies on the table and none of the face-up cards fits it.
 */
export function takesFaceUp(userCards: UserCards, laidCards: Cards | null, rules: CardRules = {}): boolean {
    const { hand, tableFlipped } = userCards;
    if (hand.length !== 0 || tableFlipped.length === 0 || !laidCards?.length) return false;
    return !tableFlipped.some(card => canLayCard(card, laidCards, rules));
}

/** The face-up cards by value, the weakest value first (`cardStrength`); each group in its own order. */
export function faceUpGroups(tableFlipped: Cards): Cards[] {
    const groups = new Map<number, TCard[]>();
    for (const card of tableFlipped) groups.set(card.value, [...(groups.get(card.value) ?? []), card]);
    return [...groups.values()].sort((a, b) => cardStrength(a[0]) - cardStrength(b[0]));
}

/**
 * What a player takes when they didn't choose (the owner's choice, also for bots): one card of the weakest value. Only one, the least
 * the rule asks for, as nobody chose more; the weakest, as a low card left face up is the likeliest
 * to block them again. Empty when there are no face-up cards.
 */
export function defaultFaceUpPick(tableFlipped: Cards): Cards {
    const weakest = faceUpGroups(tableFlipped)[0];
    return weakest ? [weakest[0]] : [];
}

/**
 * Checks a chosen set of face-up cards (untrusted input): one or more cards, all of one value,
 * each one of `tableFlipped` (two identical cards need two copies, possible with two decks).
 * Returns `tableFlipped`'s own copies, or null when the choice isn't valid.
 */
export function checkFaceUpPick(tableFlipped: Cards, chosen: unknown): Cards | null {
    if (!Array.isArray(chosen) || chosen.length === 0 || chosen.length > tableFlipped.length) return null;
    const pool = [...tableFlipped];
    const own: TCard[] = [];
    for (const wanted of chosen as unknown[]) {
        if (typeof wanted !== 'object' || wanted === null) return null;
        const { value, color } = wanted as Partial<TCard>;
        const i = pool.findIndex(card => card.value === value && card.color === color);
        if (i < 0) return null;
        own.push(pool.splice(i, 1)[0]);
    }
    return own.every(card => card.value === own[0].value) ? own : null;
}

/**
 * Whether the table takes moves now at all: not in the swap phase, not while a missed blind card
 * is shown (`blindMiss`), nor in the pause after a pick-up (`pickedUp`). The server refuses moves
 * then, so the app neither sends them nor offers a pick-up or a choice that would be refused.
 * Whose turn it is, and an Ace's call still being chosen (`callPick`), are up to the caller.
 */
export function canAct(game: Pick<Game, 'phase' | 'blindMiss' | 'pickedUp'>): boolean {
    return game.phase !== 'swap' && !game.blindMiss && !game.pickedUp;
}
