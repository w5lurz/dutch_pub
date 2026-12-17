import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { BlindMiss, Cards, PickedUp, TCard } from '@dutch-pub/shared';
import Animated, { FadeIn } from 'react-native-reanimated';

import { i18n } from '@/i18n';

import { BurnSweep } from './BurnSweep';
import { CardDropZone, useCardDrag } from '../cards/CardDrag';
import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { useBurnSweep } from '../hooks/useBurnSweep';
import { BurntHeap, burntHeapOverhang, Deck, LaidPile } from './PileStacks';
import { EmptyCardSlot } from '../cards/PlayingCard';
import { useTableTheme } from '../theme/tableTheme';
import { TurnStatus } from './TurnStatus';

type PileAreaProps = {
    deck: number;
    laidCards: Cards | null;
    burntCards: Cards | null;
    /** Whose turn it is: `null` for you, the opponent's name, or `undefined` if unknown. */
    turnOf: string | null | undefined;
    /** Pile card size: 'lg', or smaller when seats sit beside the piles on a narrow screen. */
    size?: CardSize;
    /** Less space between the piles (narrow screens). */
    tight?: boolean;
    /** The piles one above the other (portrait with seats beside them) instead of in a row. */
    column?: boolean;
    /** A face-down card played blind that doesn't fit: it lies on top of the pile for a moment, with a message. */
    blindMiss?: BlindMiss | null;
    /** Who just picked up the pile (the pause before the next turn): the message says so. */
    pickedUp?: PickedUp | null;
    /** Out of turn: the top card, when you may add another of it (`addOnValue`): the turn text says so. */
    addOn?: TCard | null;
    /** Your username (the message then says "Your"). */
    username?: string;
    /** The last Ace's call (who must lay a magic card now). */
    call?: { by: string; target: string } | null;
    /** The turn order is reversed (a 6, with the "6 reverses" house rule). */
    reversed?: boolean;
    /**
     * Set while you must pick up the pile by hand (nothing fits, a table set to pick up by tap): the
     * laid pile glows and a tap on it calls this; the turn text says so.
     */
    onPickUp?: () => void;
};

/** The drop zone's border + padding, added around the other piles too so all three line up. */
const ZONE_INSET = 5;
/**
 * The burnt heap's opacity: the normal backs, faded so the table shows through ("used up"). The
 * whole heap fades as one layer, so the backs under the top one don't show through it. Lower: fainter.
 */
const BURNT_OPACITY = 0.5;

function Pile({
    title,
    children,
    inset = false,
    raised = false,
}: {
    title: string;
    children: ReactNode;
    inset?: boolean;
    raised?: boolean;
}) {
    const { labelStyle } = useTableTheme();
    return (
        <View className="items-center gap-0.5" style={raised ? { zIndex: 1 } : undefined}>
            <Text className="text-xs font-bold text-gray-800" style={labelStyle}>
                {title}
            </Text>
            {inset ? <View style={{ padding: ZONE_INSET }}>{children}</View> : children}
        </View>
    );
}

/**
 * Centre of the table: deck, laid cards (top card first) and burnt cards in a row (or a column), with whose
 * turn it is above them (`TurnStatus`). They look like real piles: a deck with thickness, a messy laid pile,
 * a heap of burnt backs (`PileStacks`); a burnt card sweeps onto the heap (`BurnSweep`).
 * The laid pile is where you drop a card to play it (`CardDropZone`).
 */
export function PileArea({
    deck,
    laidCards,
    burntCards,
    turnOf,
    size = 'lg',
    tight = false,
    column = false,
    blindMiss,
    pickedUp,
    username,
    call,
    addOn,
    reversed = false,
    onPickUp,
}: PileAreaProps) {
    const burnt = burntCards?.length ?? 0;
    const { deckRef, dropZoneRef } = useCardDrag();
    const { areaRef, burntRef, sweep, endSweep } = useBurnSweep({ burntCards, size, column, laidRef: dropZoneRef });
    const overhang = burntHeapOverhang(useCardSize(size).width);

    return (
        <View ref={areaRef} collapsable={false} className="items-center gap-1.5">
            <TurnStatus
                turnOf={turnOf}
                pickedUp={pickedUp}
                blindMiss={blindMiss}
                addOn={addOn}
                call={call}
                username={username}
                pickUp={!!onPickUp}
                reversed={reversed}
            />
            <View className={column ? 'items-center gap-1' : `flex-row items-start justify-center ${tight ? 'gap-1' : 'gap-4'}`}>
                <Pile title={i18n.t('game.pile.deck', { count: deck })} inset>
                    {/* Measured by your hand: drawn cards fly in from here. */}
                    <View ref={deckRef} collapsable={false}>
                        {deck > 0 ? <Deck count={deck} size={size} /> : <EmptyCardSlot size={size} label={i18n.t('game.pile.deckEmpty')} />}
                    </View>
                </Pile>
                {/* Raised: the 8s dragged aside (MirrorPeek) pass over the deck and the burnt heap, not under them. */}
                <Pile title={i18n.t('game.pile.laid', { count: laidCards?.length ?? 0 })} raised>
                    <CardDropZone>
                        {laidCards?.length && onPickUp ? (
                            // Picking up by hand: the pile glows amber, a tap picks it up.
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={i18n.t('game.pile.pickUp')}
                                accessibilityHint={i18n.t('game.turn.tapToPickUp')}
                                testID="pick-up-pile"
                                // Not the press event: `onPickUp` may take the face-up cards chosen.
                                onPress={() => onPickUp()}
                                className="active:opacity-70"
                            >
                                <View
                                    pointerEvents="none"
                                    style={{
                                        position: 'absolute',
                                        top: -4,
                                        bottom: -4,
                                        left: -4,
                                        right: -4,
                                        borderRadius: 10,
                                        borderWidth: 3,
                                        borderColor: '#f59e0b',
                                        boxShadow: '0 0 12px 4px rgba(245, 158, 11, 0.7)',
                                    }}
                                />
                                <LaidPile cards={laidCards} size={size} />
                            </Pressable>
                        ) : laidCards?.length ? (
                            <LaidPile cards={laidCards} size={size} />
                        ) : (
                            <EmptyCardSlot size={size} label={i18n.t('game.pile.laidEmpty')} />
                        )}
                    </CardDropZone>
                </Pile>
                <Pile title={i18n.t('game.pile.burnt', { count: burnt })} inset>
                    <View ref={burntRef} collapsable={false}>
                        {burnt > 0 ? (
                            // Stays in place when cards are burnt (the burnt card sweeps onto it); the first heap fades in.
                            // Faded: it is only information, unlike the deck and the laid pile beside it
                            // (title stays clear). The opacity sits inside the fade-in, which would otherwise end it at 1.
                            // Composited as one layer, as iOS and the web do anyway: Android otherwise fades each card on
                            // its own and the lower ones show through the top one. Android cuts that layer at the view's
                            // edges, so the view reaches past the tilted backs (padding, taken back by a negative margin);
                            // it lets touches through to what it now covers.
                            <Animated.View entering={FadeIn.duration(400)}>
                                <View
                                    testID="burnt-heap"
                                    pointerEvents="none"
                                    needsOffscreenAlphaCompositing
                                    style={{ opacity: BURNT_OPACITY, padding: overhang, margin: -overhang }}
                                >
                                    <BurntHeap count={burnt} size={size} />
                                </View>
                            </Animated.View>
                        ) : (
                            <EmptyCardSlot size={size} label={i18n.t('game.pile.burntEmpty')} />
                        )}
                    </View>
                </Pile>
            </View>
            {sweep ? (
                <View pointerEvents="none" style={{ position: 'absolute', left: sweep.x, top: sweep.y }}>
                    <BurnSweep key={sweep.key} card={sweep.card} size={size} dx={sweep.dx} dy={sweep.dy} onDone={endSweep} />
                </View>
            ) : null}
        </View>
    );
}
