import { describe, expect, it } from 'vitest';
import { canAct, canLayCard, cardStrength, checkFaceUpPick, defaultFaceUpPick, faceUpGroups, hasAnyPlayableCard, isCallNext, isReverse, takesFaceUp } from './rules';
import type { Cards, TCard, UserCards } from './types';

// One suit of the deck as the server deals it (suit doesn't affect the rules).
const SUIT: Cards = [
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

const byName = (name: string): TCard => {
    const card = SUIT.find(c => c.name === name);
    if (!card) throw new Error(`No card ${name}`);
    return card;
};

/** The rule as it was written inline in the former web app (frontend/src/hooks/useCard.ts) before extraction. */
function legacyCanLayCard(card: TCard | number, laidCards: Cards | null): boolean {
    const getSecondArrayItem = (arr: any[]) => arr && arr.length >= 2 && arr[1];
    const lastLaidCard: any = laidCards ? laidCards[0] : null;
    if (typeof card === 'number') return true;
    return !!(
        !laidCards ||
        (lastLaidCard.value <= card.value &&
            ((!lastLaidCard.isMagicCard && !lastLaidCard.isTeaseCard) || (lastLaidCard.isMagicCard && lastLaidCard.value === 2))) ||
        (laidCards && !lastLaidCard.isTeaseCard && card.isMagicCard) ||
        (laidCards && lastLaidCard.isMagicCard && lastLaidCard.value === 14 && card.isMagicCard) ||
        (laidCards &&
            lastLaidCard.isMagicCard &&
            lastLaidCard.value === 0 &&
            ((getSecondArrayItem(laidCards) as any).value <= card.value || !getSecondArrayItem(laidCards))) ||
        (laidCards && lastLaidCard.isMagicCard && lastLaidCard.value === 2 && lastLaidCard.value <= card.value) ||
        (laidCards && lastLaidCard.isTeaseCard && card.value >= 3 && card.value <= 7)
    );
}

describe('canLayCard', () => {
    // The legacy rule only looked one card below a Mirror; for piles of up to two cards that is
    // the same as looking for the first non-Mirror card, so the results must match exactly.
    it('matches the legacy inline rule for every pile of up to two cards', () => {
        const piles: Array<Cards | null> = [null];
        for (const top of SUIT) {
            piles.push([top]);
            for (const below of SUIT) piles.push([top, below]);
        }
        for (const pile of piles) {
            for (const card of SUIT) {
                expect(canLayCard(card, pile), `${card.name} on ${pile?.map(c => c.name).join(' > ') ?? 'empty'}`).toBe(
                    legacyCanLayCard(card, pile),
                );
            }
        }
    });

    it('allows anything on an empty pile', () => {
        expect(canLayCard(byName('3'), null)).toBe(true);
        expect(canLayCard(byName('3'), [])).toBe(true);
    });

    it('always allows a face-down table card (played blind, checked by the server)', () => {
        expect(canLayCard(1, [byName('K')])).toBe(true);
    });

    it('requires equal or higher value on a regular card', () => {
        expect(canLayCard(byName('Q'), [byName('J')])).toBe(true);
        expect(canLayCard(byName('J'), [byName('J')])).toBe(true);
        expect(canLayCard(byName('4'), [byName('J')])).toBe(false);
    });

    it('allows magic cards on anything except a tease card', () => {
        expect(canLayCard(byName('Mirror'), [byName('K')])).toBe(true);
        expect(canLayCard(byName('Clear all'), [byName('K')])).toBe(true);
        expect(canLayCard(byName('Start Over'), [byName('You lose')])).toBe(false);
    });

    it('"Start Over" (2) lets anything of value >= 2 follow', () => {
        expect(canLayCard(byName('3'), [byName('Start Over'), byName('K')])).toBe(true);
    });

    it('"Call Next" (14) only lets magic cards follow', () => {
        expect(canLayCard(byName('K'), [byName('Call Next')])).toBe(false);
        expect(canLayCard(byName('Mirror'), [byName('Call Next')])).toBe(true);
    });

    it('a "Mirror" on a "Call Next" passes it on: the next player still needs a magic card', () => {
        const pile = [byName('Mirror'), byName('Call Next')];
        expect(canLayCard(byName('K'), pile)).toBe(false);
        expect(canLayCard(byName('3'), pile)).toBe(false);
        expect(canLayCard(byName('Start Over'), pile)).toBe(true);
        expect(canLayCard(byName('Call Next'), pile)).toBe(true);
        expect(canLayCard(byName('Mirror'), [byName('Mirror'), ...pile])).toBe(true);
    });

    it('house rule "9 on a magic card" off: a 9 never goes on a magic card', () => {
        const off = { nineOnMagic: false };
        expect(canLayCard(byName('You lose'), [byName('Start Over')])).toBe(true);
        expect(canLayCard(byName('You lose'), [byName('Start Over')], off)).toBe(false);
        expect(canLayCard(byName('You lose'), [byName('Mirror'), byName('5')], off)).toBe(false);
        expect(canLayCard(byName('You lose'), [byName('5')], off)).toBe(true);
        expect(canLayCard(byName('K'), [byName('Start Over')], off)).toBe(true);
    });

    it('a "Mirror" can never go on a 9', () => {
        expect(canLayCard(byName('Mirror'), [byName('You lose')])).toBe(false);
    });

    it('tells the Ace and the 6 apart', () => {
        expect(isCallNext(byName('Call Next'))).toBe(true);
        expect(isCallNext(byName('K'))).toBe(false);
        expect(isReverse(byName('6'))).toBe(true);
        expect(isReverse(byName('7'))).toBe(false);
    });

    it('"Mirror" (0) compares against the card below it', () => {
        expect(canLayCard(byName('3'), [byName('Mirror')])).toBe(true);
        expect(canLayCard(byName('Q'), [byName('Mirror'), byName('J')])).toBe(true);
        expect(canLayCard(byName('4'), [byName('Mirror'), byName('J')])).toBe(false);
    });

    it('stacked "Mirror"s all mirror the first non-Mirror card, however deep', () => {
        const pile = [byName('Mirror'), byName('Mirror'), byName('Mirror'), byName('Mirror'), byName('J'), byName('3')];
        expect(canLayCard(byName('Q'), pile)).toBe(true);
        expect(canLayCard(byName('J'), pile)).toBe(true);
        expect(canLayCard(byName('4'), pile)).toBe(false);
    });

    it('a pile of only "Mirror"s lets anything follow', () => {
        expect(canLayCard(byName('3'), [byName('Mirror'), byName('Mirror'), byName('Mirror')])).toBe(true);
    });

    it('a tease card (9) only lets 3-7 follow', () => {
        expect(canLayCard(byName('3'), [byName('You lose')])).toBe(true);
        expect(canLayCard(byName('7'), [byName('You lose')])).toBe(true);
        expect(canLayCard(byName('J'), [byName('You lose')])).toBe(false);
    });
});

describe('hasAnyPlayableCard', () => {
    const cards = (hand: Cards, tableFlipped: Cards = [], table = 3): UserCards => ({ hand, tableFlipped, table });

    it('checks the hand while it has cards, ignoring face-up table cards', () => {
        expect(hasAnyPlayableCard(cards([byName('4')], [byName('K')]), [byName('J')])).toBe(false);
        expect(hasAnyPlayableCard(cards([byName('4'), byName('Q')]), [byName('J')])).toBe(true);
    });

    it('checks face-up table cards once the hand is empty', () => {
        expect(hasAnyPlayableCard(cards([], [byName('K')]), [byName('J')])).toBe(true);
        expect(hasAnyPlayableCard(cards([], [byName('4')]), [byName('J')])).toBe(false);
    });

    it('is always true when only face-down table cards are left', () => {
        expect(hasAnyPlayableCard(cards([], [], 2), [byName('Call Next')])).toBe(true);
    });

    it('is false when no cards are left at all', () => {
        expect(hasAnyPlayableCard(cards([], [], 0), [byName('J')])).toBe(false);
    });
});

describe('taking face-up cards along with the pile', () => {
    const q = (color: string): TCard => ({ ...byName('Q'), color });
    const cards = (hand: Cards, tableFlipped: Cards, table = 3): UserCards => ({ hand, tableFlipped, table });

    it('takesFaceUp: only with an empty hand, face-up cards left and none of them fitting the pile', () => {
        // Márk: two Queens face up, a King on the pile.
        expect(takesFaceUp(cards([], [q('hearts'), q('spades')]), [byName('K')])).toBe(true);
        expect(takesFaceUp(cards([], [q('hearts'), byName('K')]), [byName('K')])).toBe(false);
        expect(takesFaceUp(cards([byName('3')], [q('hearts')]), [byName('K')])).toBe(false);
        expect(takesFaceUp(cards([], [], 2), [byName('K')])).toBe(false);
        expect(takesFaceUp(cards([], [q('hearts')]), null)).toBe(false);
        // The house rule: with "9 on a magic card" off, a face-up 9 doesn't go on a 2.
        expect(takesFaceUp(cards([], [byName('You lose')]), [byName('Start Over')], { nineOnMagic: false })).toBe(true);
        expect(takesFaceUp(cards([], [byName('You lose')]), [byName('Start Over')])).toBe(false);
    });

    it('faceUpGroups: by value, the weakest first, magic cards last', () => {
        const groups = faceUpGroups([byName('Start Over'), q('hearts'), byName('4'), q('spades')]);
        expect(groups.map(group => group.map(card => card.name))).toEqual([['4'], ['Q', 'Q'], ['Start Over']]);
        expect(cardStrength(byName('Mirror'))).toBeGreaterThan(cardStrength(byName('K')));
        expect(faceUpGroups([])).toEqual([]);
    });

    it('defaultFaceUpPick: one card of the weakest value', () => {
        expect(defaultFaceUpPick([byName('Clear all'), q('hearts'), q('spades')])).toEqual([q('hearts')]);
        expect(defaultFaceUpPick([byName('J')])).toEqual([byName('J')]);
        expect(defaultFaceUpPick([])).toEqual([]);
    });

    it('checkFaceUpPick: one or more own cards of one value, as the own copies', () => {
        const faceUp = [q('hearts'), q('spades'), byName('4')];
        expect(checkFaceUpPick(faceUp, [{ name: 'Q', value: 12, color: 'spades', isMagicCard: true }])).toEqual([q('spades')]);
        expect(checkFaceUpPick(faceUp, [q('hearts'), q('spades')])).toEqual([q('hearts'), q('spades')]);
        expect(checkFaceUpPick(faceUp, [byName('4')])).toEqual([byName('4')]);
    });

    it('checkFaceUpPick: refuses anything else', () => {
        const faceUp = [q('hearts'), q('spades'), byName('4')];
        for (const chosen of [undefined, null, 'Q', {}, [], [null], [q('clubs')], [q('hearts'), q('hearts')], [q('hearts'), byName('4')], [byName('K')], [q('hearts'), q('spades'), byName('4'), byName('4')]]) {
            expect(checkFaceUpPick(faceUp, chosen)).toBeNull();
        }
        // Two decks: two identical Queens face up, both may go.
        expect(checkFaceUpPick([q('hearts'), q('hearts')], [q('hearts'), q('hearts')])).toHaveLength(2);
    });
});

describe('canAct', () => {
    const card: TCard = { name: '7', value: 7, color: 'hearts' };

    it('lets players act while the cards are played', () => {
        expect(canAct({ phase: 'play' })).toBe(true);
        // Older servers send no phase: that is the play phase.
        expect(canAct({})).toBe(true);
        expect(canAct({ phase: 'play', blindMiss: null, pickedUp: null })).toBe(true);
    });

    it('stops them in the swap phase', () => {
        expect(canAct({ phase: 'swap' })).toBe(false);
    });

    it('stops them while a missed blind card is shown', () => {
        expect(canAct({ phase: 'play', blindMiss: { username: 'Julcsi', card } })).toBe(false);
    });

    it('stops them in the pause after a pick-up', () => {
        expect(canAct({ phase: 'play', pickedUp: { username: 'Julcsi', count: 3 } })).toBe(false);
    });
});
