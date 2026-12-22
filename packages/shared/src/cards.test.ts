import { describe, expect, it } from 'vitest';
import { cardRank, DECK_VALUES, deckCard, isRedSuit, isSpecialCard, SPECIAL_CARD_IDS, SPECIAL_CARDS, specialCardId } from './cards';
import type { TCard } from './types';

// One suit of the deck written out, as the server deals it (it builds the deck with `deckCard`).
const SUIT: TCard[] = [
    { name: 'Start Over', value: 2, color: 'clubs', isMagicCard: true },
    { name: '3', value: 3, color: 'clubs' },
    { name: '4', value: 4, color: 'clubs' },
    { name: '5', value: 5, color: 'clubs' },
    { name: '6', value: 6, color: 'clubs' },
    { name: '7', value: 7, color: 'clubs' },
    { name: 'Mirror', value: 0, color: 'clubs', isMagicCard: true },
    { name: 'You lose', value: 9, color: 'clubs', isTeaseCard: true },
    { name: 'Clear all', value: 10, color: 'clubs', isMagicCard: true },
    { name: 'J', value: 11, color: 'clubs' },
    { name: 'Q', value: 12, color: 'clubs' },
    { name: 'K', value: 13, color: 'clubs' },
    { name: 'Call Next', value: 14, color: 'clubs', isMagicCard: true },
];

describe('cardRank', () => {
    it('maps every card of a suit to the 13 French ranks in order', () => {
        expect(SUIT.map(cardRank)).toEqual(['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
    });

    it('rejects unknown values', () => {
        expect(() => cardRank({ value: 1 })).toThrow();
        expect(() => cardRank({ value: 15 })).toThrow();
    });
});

describe('isRedSuit / isSpecialCard', () => {
    it('knows the red suits', () => {
        expect(['hearts', 'diamonds', 'clubs', 'spades'].map(isRedSuit)).toEqual([true, true, false, false]);
    });

    it('flags magic and tease cards only', () => {
        expect(SUIT.filter(isSpecialCard).map(card => card.name)).toEqual(['Start Over', 'Mirror', 'You lose', 'Clear all', 'Call Next']);
    });
});

describe('special cards / deckCard', () => {
    it('builds a suit exactly as the server deals it', () => {
        expect(DECK_VALUES.map(value => deckCard(value, 'clubs'))).toEqual(SUIT);
    });

    it('finds a special card by the name the server sends', () => {
        expect(SUIT.map(card => specialCardId(card.name))).toEqual(['startOver', undefined, undefined, undefined, undefined, undefined, 'mirror', 'gotcha', 'clearAll', undefined, undefined, undefined, 'callNext']);
    });

    it('lists every special card once, by value', () => {
        expect(SPECIAL_CARD_IDS.map(id => SPECIAL_CARDS[id].value)).toEqual([2, 0, 9, 10, 14]);
    });
});
