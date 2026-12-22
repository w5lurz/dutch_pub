import { useState } from 'react';
import type { Cards, Game } from '@dutch-pub/shared';

type FaceUpChoiceOptions = {
    game: Game;
    /** Your face-up cards by value, to choose which go along with the pile (missing: no choice). */
    faceUpChoice?: Cards[] | null;
    /** Picks up the pile, with the face-up cards chosen to go along. */
    onPickUp?: (faceUp?: Cards) => void;
    /** Opens the choice without a tap (a table that picks up at once). */
    openFaceUpChoice: boolean;
    /** Whether it is your turn (not during the pause after a pick-up). */
    active: boolean;
    winner?: string | null;
};

/**
 * Your hand is empty and none of your face-up cards fits: a tap on the pile (`tapPile`) asks which
 * go along (on a table that picks up at once, it asks by itself, once per situation). Closed, the
 * pile stays tappable; once sent, the pick-up's pause ends your turn and the sheet goes.
 * `choiceKey` names the situation (null: no choice to make).
 */
export function useFaceUpChoice({ game, faceUpChoice, onPickUp, openFaceUpChoice, active, winner }: FaceUpChoiceOptions) {
    const choiceKey = faceUpChoice?.length && onPickUp && active && !winner ? JSON.stringify([game.laidCards, game.userCards.tableFlipped]) : null;
    const [faceUpOpenFor, setFaceUpOpenFor] = useState<string | null>(null);
    const [autoOpenedFor, setAutoOpenedFor] = useState<string | null>(null);
    if (openFaceUpChoice && choiceKey && autoOpenedFor !== choiceKey) {
        setAutoOpenedFor(choiceKey);
        setFaceUpOpenFor(choiceKey);
    }
    const faceUpSheet = choiceKey !== null && faceUpOpenFor === choiceKey;
    const tapPile = onPickUp ? () => (choiceKey ? setFaceUpOpenFor(choiceKey) : onPickUp()) : undefined;
    const closeFaceUpSheet = () => setFaceUpOpenFor(null);
    const pickFaceUp = (cards: Cards) => {
        setFaceUpOpenFor(null);
        onPickUp?.(cards);
    };
    return { choiceKey, faceUpSheet, tapPile, closeFaceUpSheet, pickFaceUp };
}

export type FaceUpChoice = ReturnType<typeof useFaceUpChoice>;
