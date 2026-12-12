import { faceUpGroups, takesFaceUp, type CardRules, type Cards, type Game } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { cardName } from '@/i18n/cards';

/**
 * Your pick-up takes face-up cards along (an empty hand, none of your face-up cards fits: see
 * `takesFaceUp`) and you choose which: your face-up cards by value, the weakest first. Null when
 * there is nothing to choose: not your pick-up now, no face-up card goes along, only one face-up
 * card left (the server takes it), or a server that doesn't take face-up cards along (`faceUpPickUp`).
 */
export function faceUpChoice(game: Game, rules: CardRules = {}): Cards[] | null {
    if (!game.faceUpPickUp || !game.active || game.phase === 'swap' || game.blindMiss || game.pickedUp || game.callPick) return null;
    if (game.userCards.tableFlipped.length < 2 || !takesFaceUp(game.userCards, game.laidCards, rules)) return null;
    return faceUpGroups(game.userCards.tableFlipped);
}

/** What a pick-up takes from the table besides the pile, for everyone to read ("+ 2 × Q from the table"), or null. */
export function faceUpLine(faceUp: Cards | null | undefined): string | null {
    if (!faceUp?.length) return null;
    return i18n.t('game.pickUp.faceUp', { count: faceUp.length, card: cardName(faceUp[0]) });
}

