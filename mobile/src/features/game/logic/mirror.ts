import { i18n } from '@/i18n';
import { cardName } from '@/i18n/cards';
import { cardRank, isMirror, type Cards, type TCard } from '@dutch-pub/shared';

/**
 * How many 8s ("Mirror") lie on top of the laid pile in a row (`cards` top card first).
 * Four of a kind on top burn the pile (backend `applyLay`), so in a game this is 0 to 3, also
 * with two decks; nothing here depends on that.
 */
export function mirrorRun(cards: Cards | null | undefined): number {
    let run = 0;
    while (cards && run < cards.length && isMirror(cards[run])) run++;
    return run;
}

/**
 * The card the 8s on top mirror: the first card below them (as `canLayCard` compares), or null
 * when the pile is only 8s (then anything goes) or no 8 is on top.
 */
export function mirroredCard(cards: Cards | null | undefined): TCard | null {
    const run = mirrorRun(cards);
    return run > 0 ? (cards?.[run] ?? null) : null;
}

/**
 * The laid pile for screen readers when 8s are on top (they can't drag them aside): how many,
 * and what they are worth, e.g. "8 (Mirror) on top, worth 7". Undefined without an 8 on top.
 */
export function mirrorLabel(cards: Cards | null | undefined): string | undefined {
    const count = mirrorRun(cards);
    if (!cards || count === 0) return undefined;
    const name = cardName(cards[0]);
    const mirrored = mirroredCard(cards);
    // The rank as printed (7, Q, A): a Mirror's worth is a card value, not the mirrored card's power.
    return mirrored
        ? i18n.t('game.pile.mirrorWorth', { count, name, rank: cardRank(mirrored) })
        : i18n.t('game.pile.mirrorAlone', { count, name });
}
