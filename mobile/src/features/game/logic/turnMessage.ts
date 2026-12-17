import type { BlindMiss, PickedUp, TCard } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
import { cardName } from '@/i18n/cards';

/** An Ace's call: who called whom (the called player must lay a magic card or pick up). */
export type AceCall = { by: string; target: string };

/** What the turn text above the piles depends on (`PileArea`'s props of the same names). */
export type TurnState = {
    /** Whose turn it is: `null` for you, the opponent's name, or `undefined` if unknown. */
    turnOf: string | null | undefined;
    /** Who just picked up the pile (the pause before the next turn). */
    pickedUp?: PickedUp | null;
    /** A face-down card played blind that doesn't fit. */
    blindMiss?: BlindMiss | null;
    /** Out of turn: the top card, when you may add another of it. */
    addOn?: TCard | null;
    /** The last Ace's call. */
    call?: AceCall | null;
    /** Your username. */
    username?: string;
    /** You must pick up the pile by hand (nothing fits, a table set to pick up by tap). */
    pickUp?: boolean;
};

/**
 * The Ace's call that is in force: the called player is on turn now (and no blind card is being
 * picked up). Null otherwise: the call is over once someone else is on turn.
 */
export function activeCall({ blindMiss, call, turnOf, username }: TurnState): AceCall | null {
    if (blindMiss || !call) return null;
    const calledOnTurn = turnOf === null ? call.target === username : turnOf === call.target;
    return calledOnTurn ? call : null;
}

/**
 * The text above the piles, the first that applies: a pick-up, a blind card that doesn't fit, a
 * card you may add, an Ace's call, picking up by tap, then whose turn it is.
 */
export function turnMessage(state: TurnState): string {
    const { pickedUp, blindMiss, addOn, username, pickUp, turnOf } = state;
    if (pickedUp) {
        return pickedUp.username === username
            ? i18n.t('game.turn.youPickedUp', { count: pickedUp.count })
            : i18n.t('game.turn.pickedUp', { name: pickedUp.username, count: pickedUp.count });
    }
    if (blindMiss) {
        return blindMiss.username === username
            ? i18n.t('game.turn.yourBlindMiss', { card: cardName(blindMiss.card) })
            : i18n.t('game.turn.blindMiss', { name: blindMiss.username, card: cardName(blindMiss.card) });
    }
    if (addOn) return i18n.t('game.turn.addOn', { card: cardName(addOn) });
    const call = activeCall(state);
    if (call) {
        if (call.by === username) return i18n.t('game.turn.youCalled', { target: call.target });
        if (call.target === username) return i18n.t('game.turn.calledYou', { by: call.by });
        return i18n.t('game.turn.called', { by: call.by, target: call.target });
    }
    if (pickUp) return i18n.t('game.turn.tapToPickUp');
    if (turnOf === null) return i18n.t('game.turn.yours');
    return turnOf ? i18n.t('game.turn.player', { name: turnOf }) : i18n.t('game.turn.waiting');
}
