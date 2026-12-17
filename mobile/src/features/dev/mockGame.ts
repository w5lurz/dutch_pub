import { canLayCard, deckCard, type Cards, type ChatMessage, type Game, type Opponents, type TCard } from '@dutch-pub/shared';

/**
 * The dev table's mock game (DevTableScreen): the deterministic deal and the moves played on it,
 * as the server would. The URL parameters that set up a situation for screenshots are in
 * devTable.ts.
 */

const SUITS = ['hearts', 'spades', 'diamonds', 'clubs'] as const;
/** A card as the server deals it. */
export const card = (value: number, suit: (typeof SUITS)[number]): TCard => deckCard(value, suit);

/** A deterministic mix of every value and suit. */
const VALUES = [3, 4, 5, 6, 7, 0, 9, 10, 11, 12, 13, 14, 2];
export const deal = (count: number, offset = 0): Cards =>
    Array.from({ length: count }, (_, i) => card(VALUES[(i + offset) % VALUES.length], SUITS[(i + offset) % SUITS.length]));

/** Up to 7 opponents (a table seats 8). */
export const OPPONENT_NAMES = ['Julcsi', 'lacika', 'Bence', 'Csilla', 'Dani', 'Emese', 'Feri'];
export const HAND_SIZES = [0, 3, 8, 15];
/** Opponents' hand sizes: a few cards, or so many that the fans compress ("×N"). */
const OPPONENT_HANDS = { few: [3, 7, 5, 2, 4, 6, 1], many: [9, 14, 20, 11, 16, 12, 18] };
/** Turn order for the seats: you first, so Julcsi sits next (left, at the bottom, with 4+ players). */
export const PLAYER_ORDER = ['test', ...OPPONENT_NAMES];
/** Chosen avatars of the mock players (UI-PLAN.md U6); the others get the one generated from their name. */
export const AVATARS = { lacika: 'owl' };

export function mockGame(opponents: number, handSize: number, piles: boolean, yourTurn: boolean, many: boolean, onTurn = 0): Game {
    const others: Opponents = {};
    OPPONENT_NAMES.slice(0, opponents).forEach((name, i) => {
        others[name] = {
            hand: OPPONENT_HANDS[many ? 'many' : 'few'][i],
            table: 3,
            tableFlipped: i === 1 ? deal(2, 7) : deal(3, 4 + i),
            active: !yourTurn && i === Math.min(onTurn, opponents - 1),
            // With 6+ opponents one of them isn't connected (the "Not here" tag).
            ...(i === 5 ? { away: true } : {}),
        };
    });
    return {
        userCards: { hand: deal(handSize).sort((a, b) => a.value - b.value), table: 3, tableFlipped: deal(3, 9) },
        active: yourTurn,
        opponents: others,
        deck: piles ? 21 : 0,
        laidCards: piles ? [card(5, 'hearts'), card(4, 'clubs')] : null,
        burntCards: piles ? deal(6, 2) : null,
    };
}

/** The chat as the table opens. */
export const MESSAGES: ChatMessage[] = [
    { id: 1, senderName: 'Julcsi', message: 'Hi!', time: '17:09' },
    { id: 2, senderName: 'Julcsi', message: '[sticker:thumbsUp]', time: '17:10' },
];

/**
 * Plays on the mock pile: hand, then face-up, then face-down (by index), like the server.
 * Null when the cards can't be laid (different values, or they don't fit the pile).
 */
export function layOnMockPile(game: Game, played: TCard | number | Cards): Game | null {
    const { hand, tableFlipped, table } = game.userCards;
    if (typeof played === 'number') {
        return { ...game, userCards: { ...game.userCards, table: table - 1 }, laidCards: [deal(1, played + 5)[0], ...(game.laidCards ?? [])] };
    }
    // One card, or several of the same value laid together (the last one ends up on top).
    const cards = Array.isArray(played) ? played : [played];
    if (cards.some(c => c.value !== cards[0].value) || !canLayCard(cards[0], game.laidCards)) return null;
    const without = (from: Cards) => {
        const rest = [...from];
        for (const laid of cards) {
            const i = rest.findIndex(c => c.value === laid.value && c.color === laid.color);
            if (i >= 0) rest.splice(i, 1);
        }
        return rest;
    };
    const fromHand = hand.length > 0;
    // Like the real game: refill the hand to 3 from the deck; a 10 or four of a kind on top burns the pile.
    let newHand = fromHand ? without(hand) : hand;
    let deck = game.deck;
    while (fromHand && newHand.length < 3 && deck > 0) {
        newHand = [...newHand, deal(1, deck * 3)[0]].sort((a, b) => a.value - b.value);
        deck -= 1;
    }
    const pile = [...[...cards].reverse(), ...(game.laidCards ?? [])];
    let run = 0;
    while (run < pile.length && pile[run].value === pile[0].value) run++;
    const burns = cards[0].value === 10 || run >= 4;
    return {
        ...game,
        deck,
        userCards: { hand: newHand, tableFlipped: fromHand ? tableFlipped : without(tableFlipped), table },
        laidCards: burns ? null : pile,
        burntCards: burns ? [...pile, ...(game.burntCards ?? [])] : game.burntCards,
    };
}

/**
 * The end of your pick-up (after the banner): the laid pile, and the face-up cards `taken` along,
 * go to your hand.
 */
export function pickedUpIntoHand(game: Game, taken: Cards): Game {
    return {
        ...game,
        userCards: {
            ...game.userCards,
            hand: [...game.userCards.hand, ...(game.laidCards ?? []), ...taken].sort((a, b) => a.value - b.value),
            tableFlipped: game.userCards.tableFlipped.filter(own => !taken.some(t => t.value === own.value && t.color === own.color)),
        },
        laidCards: null,
        pickedUp: null,
    };
}

/** Swap phase: a hand card and a face-up card change places; null if either isn't yours. */
export function swapMockCards(game: Game, hand: TCard, faceUp: TCard): Game | null {
    const { userCards } = game;
    const i = userCards.hand.findIndex(c => c.value === hand.value && c.color === hand.color);
    const j = userCards.tableFlipped.findIndex(c => c.value === faceUp.value && c.color === faceUp.color);
    if (i < 0 || j < 0) return null;
    const newHand = [...userCards.hand];
    const newFaceUp = [...userCards.tableFlipped];
    newHand[i] = faceUp;
    newFaceUp[j] = hand;
    return { ...game, userCards: { ...userCards, hand: newHand, tableFlipped: newFaceUp } };
}

/** A missed blind card (Julcsi's): on the pile, with the server's notice. */
export function withBlindMiss(game: Game): Game {
    const missed = card(4, 'spades');
    const pile = [missed, card(12, 'hearts'), ...(game.laidCards ?? [])];
    return { ...game, laidCards: pile, blindMiss: { username: 'Julcsi', card: missed } };
}

/** After the missed blind card: Julcsi picks up the pile (`count` cards, as it was then). */
export function blindMissPickedUp(game: Game, count: number): Game {
    return {
        ...game,
        blindMiss: null,
        laidCards: null,
        opponents: { ...game.opponents, Julcsi: { ...game.opponents.Julcsi, hand: game.opponents.Julcsi.hand + count } },
    };
}

/**
 * A big pick-up (8 cards, as if the pile had them), for you or for Julcsi: the server's
 * pickedUp says so, which brings the librarian.
 */
export function withBigPickUp(game: Game, who: 'you' | 'Julcsi'): Game {
    const cards = deal(8, 3);
    if (who === 'you') {
        return { ...game, userCards: { ...game.userCards, hand: [...game.userCards.hand, ...cards].sort((a, b) => a.value - b.value) }, laidCards: null, pickedUp: { username: 'test', count: cards.length } };
    }
    const julcsi = game.opponents.Julcsi;
    return { ...game, opponents: { ...game.opponents, Julcsi: { ...julcsi, hand: julcsi.hand + cards.length } }, laidCards: null, pickedUp: { username: 'Julcsi', count: cards.length } };
}
