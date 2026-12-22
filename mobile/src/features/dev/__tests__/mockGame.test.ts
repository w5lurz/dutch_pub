import type { Game } from '@dutch-pub/shared';

import { blindMissPickedUp, card, deal, layOnMockPile, mockGame, pickedUpIntoHand, swapMockCards, withBigPickUp, withBlindMiss } from '../mockGame';

/** Your turn with `hand` and `laid` on the pile, Julcsi holding 3 cards. */
const table = (hand: Game['userCards']['hand'], laid: Game['laidCards'], deck = 21): Game => ({
    userCards: { hand, table: 3, tableFlipped: [card(9, 'clubs'), card(11, 'hearts')] },
    active: true,
    opponents: { Julcsi: { hand: 3, table: 3, tableFlipped: [], active: false } },
    deck,
    laidCards: laid,
    burntCards: null,
});

describe('dev table mock game', () => {
    it('deals the same cards every time', () => {
        expect(deal(4, 2)).toEqual(deal(4, 2));
        expect(mockGame(3, 8, true, false, true, 1)).toEqual(mockGame(3, 8, true, false, true, 1));
    });

    it('seats the opponents with the one on turn active', () => {
        const game = mockGame(3, 3, true, false, false, 1);
        expect(Object.keys(game.opponents)).toEqual(['Julcsi', 'lacika', 'Bence']);
        expect(Object.values(game.opponents).map(o => o.active)).toEqual([false, true, false]);
        expect(game.userCards.hand).toHaveLength(3);
        expect(game.active).toBe(false);
    });

    it('leaves the piles empty when asked', () => {
        const game = mockGame(1, 0, false, true, false);
        expect([game.deck, game.laidCards, game.burntCards]).toEqual([0, null, null]);
    });
});

describe('playing on the mock pile', () => {
    it('lays a hand card on top and refills the hand to 3 from the deck', () => {
        const six = card(6, 'hearts');
        const next = layOnMockPile(table([six, card(9, 'spades'), card(12, 'clubs')], [card(5, 'hearts')]), six);
        expect(next?.laidCards?.[0]).toEqual(six);
        expect(next?.userCards.hand).toHaveLength(3);
        expect(next?.deck).toBe(20);
    });

    it('refuses cards that do not fit, or of different values', () => {
        const queen = card(12, 'hearts');
        expect(layOnMockPile(table([queen], [card(13, 'diamonds')]), queen)).toBeNull();
        expect(layOnMockPile(table([card(6, 'hearts'), card(7, 'hearts')], null), [card(6, 'hearts'), card(7, 'hearts')])).toBeNull();
    });

    it('burns the pile with a 10', () => {
        const ten = card(10, 'spades');
        const next = layOnMockPile(table([ten], [card(5, 'hearts')], 0), ten);
        expect(next?.laidCards).toBeNull();
        expect(next?.burntCards).toEqual([ten, card(5, 'hearts')]);
    });

    it('burns the pile with four of a kind on top', () => {
        const sixes = [card(6, 'spades'), card(6, 'clubs')];
        const next = layOnMockPile(table(sixes, [card(6, 'hearts'), card(6, 'diamonds'), card(4, 'clubs')], 0), sixes);
        expect(next?.laidCards).toBeNull();
        expect(next?.burntCards).toHaveLength(5);
    });

    it('plays face-up cards once the hand is empty', () => {
        const nine = card(9, 'clubs');
        const next = layOnMockPile(table([], [card(5, 'hearts')]), nine);
        expect(next?.userCards.tableFlipped).toEqual([card(11, 'hearts')]);
        expect(next?.deck).toBe(21);
    });

    it('turns a face-down card by index', () => {
        const next = layOnMockPile(table([], [card(5, 'hearts')]), 0);
        expect(next?.userCards.table).toBe(2);
        expect(next?.laidCards).toHaveLength(2);
    });
});

describe('the other mock moves', () => {
    it('picks the pile and the face-up cards taken along into the hand', () => {
        const next = pickedUpIntoHand({ ...table([card(14, 'hearts')], [card(5, 'hearts')]), pickedUp: { username: 'test', count: 1 } }, [card(9, 'clubs')]);
        expect(next.userCards.hand.map(c => c.value)).toEqual([5, 9, 14]);
        expect(next.userCards.tableFlipped).toEqual([card(11, 'hearts')]);
        expect([next.laidCards, next.pickedUp]).toEqual([null, null]);
    });

    it('swaps a hand card with a face-up card, only if both are yours', () => {
        const ace = card(14, 'hearts');
        const game = table([ace], null);
        expect(swapMockCards(game, ace, card(9, 'clubs'))?.userCards).toMatchObject({ hand: [card(9, 'clubs')], tableFlipped: [ace, card(11, 'hearts')] });
        expect(swapMockCards(game, card(2, 'hearts'), card(9, 'clubs'))).toBeNull();
    });

    it("puts Julcsi's missed blind card on the pile, then gives her the pile", () => {
        const missed = withBlindMiss(table([], [card(5, 'hearts')]));
        expect(missed.blindMiss?.username).toBe('Julcsi');
        expect(missed.laidCards).toHaveLength(3);
        const after = blindMissPickedUp(missed, 3);
        expect(after.opponents.Julcsi.hand).toBe(6);
        expect([after.laidCards, after.blindMiss]).toEqual([null, null]);
    });

    it('brings the librarian with a big pick-up', () => {
        expect(withBigPickUp(table([], null), 'you').userCards.hand).toHaveLength(8);
        const julcsi = withBigPickUp(table([], null), 'Julcsi');
        expect(julcsi.opponents.Julcsi.hand).toBe(11);
        expect(julcsi.pickedUp).toEqual({ username: 'Julcsi', count: 8 });
    });
});
