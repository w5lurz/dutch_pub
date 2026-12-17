import { useLayoutEffect, useRef, useState } from 'react';
import type { Cards, TableSpot, TCard } from '@dutch-pub/shared';

import type { Companion } from '../cards/CardDrag';
import { upId } from '../hand/TableStacks';
import { nextSelection } from '../logic/selection';

type HandSelectionOptions = {
    hand: Cards;
    /** Your table spots (`tableSpots`): their face-up cards can be selected too. */
    spots: readonly TableSpot[];
    /** Face-up cards of this value may join a hand of one value (the deck is gone), or null. */
    combineValue: number | null;
    /** Plays one card, a face-down card's index, or several cards of one value; returns whether it was played. */
    onLayCard: (card: TCard | number | Cards, cardIndex: number, touchable: boolean) => boolean;
    /** Swap phase: a hand card and a face-up card selected one after the other are swapped. */
    onSwap?: (hand: TCard, faceUp: TCard) => void;
};

/**
 * Which of your cards are selected, and playing them. Tap a card to select it; several cards of
 * the same value (from your hand, or from your face-up cards) can be selected, and dragging any of
 * them lays them all (`nextSelection`). In the swap phase a hand card and a face-up card make a swap.
 * `select`, `play` and `playHandCard` always act on the latest cards: a card that didn't change
 * doesn't render again (`DraggableCard` is memoized), so the callbacks it holds must not close over
 * old state.
 */
export function useHandSelection({ hand, spots, combineValue, onLayCard, onSwap }: HandSelectionOptions) {
    // Keyed by the card (plus its occurrence, in case of duplicates), not its position: the cards
    // then animate in / out and glide along the arc, and newly drawn ones fly in (useDrawnCards).
    const handIds = hand.map((card, i) => {
        const occurrence = hand.slice(0, i).filter(c => c.color === card.color && c.value === card.value).length;
        return `hand-${card.color}-${card.value}-${occurrence}`;
    });
    // Selected cards (ids include the card, so a selection never jumps to a different card when
    // the cards change; ids of cards no longer there are ignored).
    const cardsById = new Map<string, TCard>([
        ...hand.map((card, i): [string, TCard] => [handIds[i], card]),
        ...spots.flatMap((spot, i): [string, TCard][] => (spot.faceUp ? [[upId(spot.faceUp, i), spot.faceUp]] : [])),
    ]);
    const [selection, setSelection] = useState<readonly string[]>([]);
    const selectedIds = selection.filter(id => cardsById.has(id) || id.startsWith('down-'));
    const toggleSelected = (id: string) => {
        if (!onSwap) return setSelection(nextSelection(selectedIds, id, other => cardsById.get(other), combineValue));
        // Swap phase: one hand card and one face-up card make a swap; face-down cards can't be swapped.
        if (id.startsWith('down-')) return;
        const current = selectedIds.find(selected => cardsById.has(selected));
        const card = cardsById.get(id);
        const other = current ? cardsById.get(current) : undefined;
        if (current && other && card && current.startsWith('hand-') !== id.startsWith('hand-')) {
            const [handCard, faceUp] = id.startsWith('hand-') ? [card, other] : [other, card];
            onSwap(handCard, faceUp);
            setSelection([]);
            return;
        }
        setSelection(current === id ? [] : [id]);
    };
    // Dragging a selected card lays every selected card (all of the same value); any other card alone.
    const play = (card: TCard | number, cardIndex: number, touchable: boolean, id: string) => {
        const group = selectedIds.includes(id) ? selectedIds.flatMap(selected => cardsById.get(selected) ?? []) : [];
        // Face-up cards selected with the whole hand (deck gone): playable now, whichever card is dragged.
        const withHand = group.length > 1 && combineValue !== null && selectedIds.some(selected => selected.startsWith('hand-'));
        const played = onLayCard(group.length > 1 ? group : card, cardIndex, touchable || withHand);
        if (played) setSelection([]);
        return played;
    };
    // The cards' callbacks call these, the latest of them.
    const live = useRef({ toggleSelected, play, playHandCard: (_id: string) => false as boolean });
    useLayoutEffect(() => {
        live.current = {
            toggleSelected,
            play,
            // By id, at the time of the drop (its index may have changed since the card last rendered).
            playHandCard: (id: string) => {
                const index = handIds.indexOf(id);
                return index >= 0 ? play(hand[index], index, true, id) : false;
            },
        };
    });
    const groupSize = selectedIds.filter(id => cardsById.has(id)).length;
    // The other selected cards, carried along when card `id` is dragged (it is part of a selection of several).
    const companionsOf = (id: string): Companion[] | undefined =>
        groupSize > 1 && selectedIds.includes(id)
            ? selectedIds.flatMap(other => {
                  const card = cardsById.get(other);
                  return other !== id && card ? [{ id: other, card }] : [];
              })
            : undefined;

    return {
        /** Your hand cards' ids (selection, drag and animation keys), in hand order. */
        handIds,
        selectedIds,
        /** How many cards are selected (face-down cards not counted). */
        groupSize,
        companionsOf,
        /** Taps card `id`: selects or deselects it (or swaps, in the swap phase). */
        select: (id: string) => live.current.toggleSelected(id),
        /** Plays a table card (or the selection it is part of); returns whether it was played. */
        play: (card: TCard | number, cardIndex: number, touchable: boolean, id: string) => live.current.play(card, cardIndex, touchable, id),
        /** Plays hand card `id` (or the selection it is part of), wherever it is in the hand by then. */
        playHandCard: (id: string) => live.current.playHandCard(id),
    };
}
