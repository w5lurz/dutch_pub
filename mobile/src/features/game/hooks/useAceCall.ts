import { useState } from 'react';
import type { CardRules, Cards, Game, TCard } from '@dutch-pub/shared';

import { needsAceCall } from '../logic/aceCall';

type AceCallOptions = {
    game: Game;
    username?: string;
    /** Whether it is your turn (not during the pause after a pick-up). */
    active: boolean;
    swapPhase: boolean;
    /** The other players at the table, in turn order: the ones an Ace can call. */
    others: readonly string[];
    cardRules?: CardRules;
    winner?: string | null;
    onLayCard: (card: TCard | number | Cards, cardIndex: number, touchable: boolean, call?: string) => boolean;
    onCallPlayer?: (call?: string) => void;
};

/**
 * Calling a player with an Ace (the one who must lay a magic card next). An Ace dropped on the
 * pile (with 2+ others to choose from): first pick whom it calls; the Ace stays in your hand until
 * then (`aceCall`, `callAce`, `cancelAceCall`). With one other player it is always them. Your
 * face-down card was an Ace (`blindAceCall`, `callFromBlindAce`): it is already on the pile and the
 * server waits for whom it calls. `layCard` lays a card, asking first when it is such an Ace.
 */
export function useAceCall({ game, username, active, swapPhase, others, cardRules, winner, onLayCard, onCallPlayer }: AceCallOptions) {
    const [aceCall, setAceCall] = useState<{ card: TCard | Cards; cardIndex: number } | null>(null);
    if (aceCall && (!active || swapPhase)) setAceCall(null); // the turn is over (e.g. the timer ran out)
    const layCard = (card: TCard | number | Cards, cardIndex: number, touchable: boolean) => {
        const situation = { touchable, active, swapPhase, others: others.length, laidCards: game.laidCards, rules: cardRules };
        if (!needsAceCall(card, situation)) return onLayCard(card, cardIndex, touchable);
        setAceCall({ card: card as TCard | Cards, cardIndex });
        return false;
    };
    const callAce = (player: string) => {
        if (aceCall) onLayCard(aceCall.card, aceCall.cardIndex, true, player);
        setAceCall(null);
    };
    const cancelAceCall = () => setAceCall(null);
    // Once chosen the sheet closes (a second tap before the server's answer would be refused); if
    // the choice got lost, the server's clock calls the next player.
    const choosing = !!username && game.callPick === username;
    const [callSent, setCallSent] = useState(false);
    if (callSent && !choosing) setCallSent(false); // the server took it: ready for the next one
    const blindAceCall = !!onCallPlayer && choosing && active && !winner && !callSent;
    const callFromBlindAce = (player?: string) => {
        setCallSent(true);
        onCallPlayer?.(player);
    };
    return { aceCall: !!aceCall, layCard, callAce, cancelAceCall, blindAceCall, callFromBlindAce };
}

export type AceCall = ReturnType<typeof useAceCall>;
