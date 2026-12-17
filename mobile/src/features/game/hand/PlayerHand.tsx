import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { Cards, TCard } from '@dutch-pub/shared';

import { haptic } from '@/lib/haptics';
import { i18n } from '@/i18n';

import type { Companion } from '../cards/CardDrag';
import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { DraggableCard, type EnterFrom } from '../cards/DraggableCard';
import { handAreaHeight, handArcLayout, isCrowded, spreadHandLayout } from '../logic/handArc';
import { HandSilhouette } from './HandSilhouette';

/** How far a selected hand card lifts (along its tilt); the hand keeps this much room above it. */
const HAND_LIFT = 14;
/**
 * Share of a hand card below the screen edge on short windows (`overlapStacks`): a little, so the cards
 * still look held at the table edge while their faces show (was 0.3 everywhere until 2026-12-03).
 * A crowded table (`lowHand`) keeps a third below the edge: its seats and piles need the height.
 */
const HANG_OFF = 0.08;
const LOW_HANG_OFF = 0.3;

type PlayerHandProps = {
    hand: Cards;
    /** The cards' ids, in hand order (`useHandSelection`). */
    ids: readonly string[];
    size: CardSize;
    /** Room kept free on each side of the hand (dp). */
    padding: number;
    /** Short windows: the hand hangs partly off the bottom edge, over your table stacks. */
    overlapStacks: boolean;
    /** With `overlapStacks`: it hangs further off (a crowded table sideways needs the height). */
    lowHand: boolean;
    selectedIds: readonly string[];
    /** Whether a card is dimmed (cannot be laid now). */
    dim: (card: TCard) => boolean;
    /** Where a newly drawn card flies in from (`useDrawnCards`), given its centre on the board. */
    enterFrom: (id: string, centreX: number, centreYFromBottom: number, cardWidth: number) => EnterFrom | undefined;
    onSelect: (id: string) => void;
    onPlay: (id: string) => boolean;
    companionsOf: (id: string) => Companion[] | undefined;
};

/**
 * Your hand along the bottom edge, held as a fan (`handArcLayout`: tilted cards on an arc, closing
 * up when long instead of scrolling). Holding a card of a crowded hand spreads it into two rows
 * until let go. Nothing is drawn without cards, but it stays mounted: the width it measured and
 * the spread carry over to your next hand (no second arrangement once it is measured again).
 */
export function PlayerHand({ hand, ids, size, padding, overlapStacks, lowHand, selectedIds, dim, enterFrom, onSelect, onPlay, companionsOf }: PlayerHandProps) {
    const { width: cardWidth, height: cardHeight } = useCardSize(size);
    // The fan is laid out in the width the hand has (measured), minus room at the sides.
    // Until it is measured, the window width (no empty first frame).
    const { width: windowWidth } = useWindowDimensions();
    // The measured width counts only for the window it was measured in: right after the phone
    // turned, the new window's width (no second rearrangement once the hand is measured again).
    const [measured, setMeasured] = useState({ width: 0, window: 0 });
    const handWidth = measured.window === windowWidth ? measured.width : 0;
    const handRoom = (handWidth || windowWidth) - 2 * padding;
    const arc = handArcLayout(hand.length, cardWidth, cardHeight, handRoom, HAND_LIFT);
    // Holding a card of a crowded hand spreads it into two rows (every corner index shows) until let go.
    const [spread, setSpread] = useState(false);
    const canSpread = isCrowded(arc.step, cardWidth, hand.length);
    const places = spread && canSpread ? spreadHandLayout(hand.length, cardWidth, cardHeight, handRoom, HAND_LIFT) : arc.cards;
    const startSpread = () => {
        setSpread(true);
        haptic('light');
    };
    const hangOff = overlapStacks ? Math.round(cardHeight * (lowHand ? LOW_HANG_OFF : HANG_OFF)) : 0;
    // The same height for any number of cards (a longer fan's ends dip below it): the piles stay put.
    const areaHeight = handAreaHeight(cardWidth, cardHeight, HAND_LIFT);

    if (hand.length === 0) return null;
    return (
        <View
            onLayout={event => setMeasured({ width: event.nativeEvent.layout.width, window: windowWidth })}
            // On short windows the hand hangs partly off the bottom edge (its corner indices stay
            // visible), like cards held at the table edge: the piles and seats keep their room.
            style={{ height: areaHeight, marginBottom: -hangOff }}
            accessibilityLabel={i18n.t('game.yourHand', { count: hand.length })}
        >
            {hand.map((card, i) => {
                const id = ids[i];
                const place = places[i];
                return (
                    <DraggableCard
                        key={id}
                        id={id}
                        card={card}
                        size={size}
                        rotation={place.rotation}
                        lift={HAND_LIFT}
                        selected={selectedIds.includes(id)}
                        dimmed={dim(card)}
                        // Later cards lie on top, so each card's top-left corner index stays visible.
                        style={{ position: 'absolute', left: padding + place.left, top: place.top, zIndex: i }}
                        // From the board's bottom: its padding (pb-1, 4dp), less what hangs off the screen.
                        enterFrom={enterFrom(id, padding + place.left + cardWidth / 2, hangOff - 4 - (areaHeight - place.top - cardHeight / 2), cardWidth)}
                        onSelect={() => onSelect(id)}
                        onPlay={() => onPlay(id)}
                        companions={companionsOf(id)}
                        onHold={canSpread ? startSpread : undefined}
                        onHoldEnd={() => setSpread(false)}
                    />
                );
            })}
            {/* Your thumb on the front of the fan (only a drawing: touches reach the cards below it). */}
            <HandSilhouette
                centre={(handWidth || windowWidth) / 2}
                // The hand's bottom edge, less what hangs off the screen.
                bottom={areaHeight - hangOff}
                cardWidth={cardWidth}
                style={{ zIndex: hand.length }}
            />
        </View>
    );
}
