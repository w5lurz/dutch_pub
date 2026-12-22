import { canLayCard, type CardRules, type Cards, type GamePhase, type TCard } from '@dutch-pub/shared';

import type { ToastType } from '@/lib/types';

/** Why a move is refused before it is sent (the server checks again). */
export type LayRefusal = 'swapFirst' | 'busy' | 'sameValue' | 'notYourTurn' | 'cannotPlace' | 'cannotLay';

export type LayCheckInput = {
    /** A hand / face-up card, several of them of the same value, or the index of a face-down card. */
    card: TCard | number | Cards;
    phase: GamePhase | undefined;
    /** The table takes moves at all now (`canAct`). */
    mayAct: boolean;
    /** It is your turn. */
    active: boolean;
    /** Out of turn: the value you may still add (`addOnValue`), or null. */
    addOn: number | null;
    /** The card may be touched now (e.g. face-up cards only once the hand is empty). */
    touchable: boolean;
    laidCards: Cards | null;
    rules: CardRules;
};

export type LayCheck =
    | { ok: true; first: TCard | number; several: Cards | null }
    | { ok: false; refusal: LayRefusal };

/**
 * Whether the move may be sent, checked in the same order the player would notice what is wrong.
 * `first` is the card that must fit the pile; `several` the cards laid together (null: just one).
 */
export function checkLay({ card, phase, mayAct, active, addOn, touchable, laidCards, rules }: LayCheckInput): LayCheck {
    if (phase === 'swap') return { ok: false, refusal: 'swapFirst' };
    // A missed blind card is being shown, or everyone is seeing who picked up the pile: no moves.
    if (!mayAct) return { ok: false, refusal: 'busy' };
    // Several cards laid together: all of the same value, the first must fit the pile.
    const several = Array.isArray(card) ? card : null;
    const first = several ? several[0] : (card as TCard | number);
    if (several && (several.length === 0 || several.some(other => other.value !== several[0].value))) {
        return { ok: false, refusal: 'sameValue' };
    }
    // Out of turn, only more of the card you just laid (`addOnValue`): they fit whatever the pile's rules.
    const adding = !active && addOn !== null && typeof first === 'object' && (several ?? [first]).every((own) => own.value === addOn);
    if (!active && !adding) return { ok: false, refusal: 'notYourTurn' };
    if (!touchable) return { ok: false, refusal: 'cannotPlace' };
    if (!adding && (first === undefined || !canLayCard(first, laidCards, rules))) return { ok: false, refusal: 'cannotLay' };
    return { ok: true, first, several };
}

type LayToastKey = 'server.swapFirst' | 'server.sameValue' | 'game.toast.notYourTurnYet' | 'game.toast.cannotPlace' | 'server.cannotLay';

/** The toast for each refusal; null: none (the table already shows why nothing can be laid). */
export const LAY_REFUSAL_TOAST: Record<LayRefusal, { type: ToastType; key: LayToastKey } | null> = {
    swapFirst: { type: 'info', key: 'server.swapFirst' },
    busy: null,
    sameValue: { type: 'warning', key: 'server.sameValue' },
    notYourTurn: { type: 'warning', key: 'game.toast.notYourTurnYet' },
    cannotPlace: { type: 'warning', key: 'game.toast.cannotPlace' },
    cannotLay: { type: 'sad', key: 'server.cannotLay' },
};
