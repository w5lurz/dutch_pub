import type { TCard } from './types';

/** The rank printed on a French-suited card. */
export type CardRank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';

export type CardSuit = 'hearts' | 'diamonds' | 'clubs' | 'spades';

export const CARD_SUITS: readonly CardSuit[] = ['hearts', 'diamonds', 'clubs', 'spades'];

/**
 * The rank on the card's face. Mostly the `value`, except where the game gives a physical
 * card a different value: the 8 is "Mirror" (value 0) and the Ace is "Call Next" (14).
 */
export function cardRank(card: Pick<TCard, 'value'>): CardRank {
    switch (card.value) {
        case 0:
            return '8';
        case 11:
            return 'J';
        case 12:
            return 'Q';
        case 13:
            return 'K';
        case 14:
            return 'A';
        default:
            if (card.value >= 2 && card.value <= 10) return String(card.value) as CardRank;
            throw new Error(`Unknown card value ${card.value}`);
    }
}

/** Hearts and diamonds are red; clubs and spades black. */
export function isRedSuit(suit: string): boolean {
    return suit === 'hearts' || suit === 'diamonds';
}

/** Special cards (magic or tease) carry a rule; their `name` says which ("Clear all", ...). */
export function isSpecialCard(card: Pick<TCard, 'isMagicCard' | 'isTeaseCard'>): boolean {
    return !!card.isMagicCard || !!card.isTeaseCard;
}

/** Which rule a special card carries. The apps name it in the player's language by this id. */
export type SpecialCardId = 'startOver' | 'mirror' | 'gotcha' | 'clearAll' | 'callNext';

/**
 * The special cards' identity, the one list of them (what they do: `canLayCard` in rules.ts):
 * the value, the English `name` the server sends, and whether it is a magic card or the tease card.
 * The 9 stays "You lose" on the wire (installed apps and the server know it by that name), though
 * players see it as "Gotcha".
 */
export const SPECIAL_CARDS: Readonly<Record<SpecialCardId, { value: number; name: string; kind: 'magic' | 'tease' }>> = {
    startOver: { value: 2, name: 'Start Over', kind: 'magic' },
    mirror: { value: 0, name: 'Mirror', kind: 'magic' },
    gotcha: { value: 9, name: 'You lose', kind: 'tease' },
    clearAll: { value: 10, name: 'Clear all', kind: 'magic' },
    callNext: { value: 14, name: 'Call Next', kind: 'magic' },
};

export const SPECIAL_CARD_IDS = Object.keys(SPECIAL_CARDS) as SpecialCardId[];

/** The special card with this name as the server sends it ("Clear all": 'clearAll'), undefined for an ordinary card. */
export function specialCardId(name: string): SpecialCardId | undefined {
    return SPECIAL_CARD_IDS.find(id => SPECIAL_CARDS[id].name === name);
}

/** A suit's values in the deck's order, 2 to Ace (the 8 is 0, "Mirror"). */
export const DECK_VALUES: readonly number[] = [2, 3, 4, 5, 6, 7, 0, 9, 10, 11, 12, 13, 14];

/** The card of this value and suit as the deck has it: special cards with their name and flag, J / Q / K by letter, the rest by number. */
export function deckCard(value: number, color: string): TCard {
    const id = SPECIAL_CARD_IDS.find(special => SPECIAL_CARDS[special].value === value);
    if (!id) return { name: value >= 11 ? cardRank({ value }) : String(value), value, color };
    const { name, kind } = SPECIAL_CARDS[id];
    return { name, value, color, ...(kind === 'magic' ? { isMagicCard: true } : { isTeaseCard: true }) };
}
