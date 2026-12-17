import type { Game } from '@dutch-pub/shared';

import type { CardSize } from '../hooks/useCardSize';
import { SwapPanel } from '../hud/SwapPanel';
import { PileArea } from '../pile/PileArea';

type TablePilesProps = {
    game: Game;
    /** Whether it is your turn (not during the pause after a pick-up). */
    active: boolean;
    username?: string;
    /** Swap phase (right after the deal): the swap panel instead of the piles. */
    swapPhase: boolean;
    /** The turn timer (also times the swap phase). */
    secondsLeft: number | null;
    /** Out of turn, more of the card you just laid may follow it (`addOnValue`); null: none. */
    addOn: number | null;
    size: CardSize;
    /** A short window (a phone turned sideways). */
    short: boolean;
    /** Sideways (and short): the swap panel in one row. */
    compact: boolean;
    /** Portrait with side seats: the piles stand in a column between them. */
    column: boolean;
    onReady?: () => void;
    /** A tap on the pile (while you must pick it up by hand). */
    tapPile?: () => void;
};

/** The middle of the table: the deck, laid and burnt piles, or while swapping the swap panel. */
export function TablePiles({ game, active, username, swapPhase, secondsLeft, addOn, size, short, compact, column, onReady, tapPile }: TablePilesProps) {
    if (swapPhase) {
        const opponentList = Object.values(game.opponents);
        const readyCount = opponentList.filter(opponent => opponent.ready).length + (game.ready ? 1 : 0);
        return (
            <SwapPanel
                ready={!!game.ready}
                readyCount={readyCount}
                playerCount={opponentList.length + 1}
                onReady={() => onReady?.()}
                // The swap phase is timed with the room's turn timer.
                secondsLeft={secondsLeft}
                compact={compact}
            />
        );
    }
    const activeOpponent = game.pickedUp ? undefined : Object.entries(game.opponents).find(([, opponent]) => opponent.active)?.[0];
    const turnOf = active ? null : activeOpponent;
    return (
        <PileArea
            deck={game.deck}
            laidCards={game.laidCards}
            burntCards={game.burntCards}
            turnOf={turnOf}
            size={size}
            tight={short}
            column={column}
            blindMiss={game.blindMiss}
            pickedUp={game.pickedUp}
            username={username}
            call={game.call}
            addOn={addOn !== null ? game.laidCards?.[0] : null}
            reversed={game.direction === -1}
            onPickUp={active ? tapPile : undefined}
        />
    );
}
