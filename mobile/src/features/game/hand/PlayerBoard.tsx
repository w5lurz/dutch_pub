import type { ReactNode, Ref } from 'react';
import { View } from 'react-native';
import { canLayCard, type CardRules, type Cards, type TCard, type UserCards } from '@dutch-pub/shared';

import type { ViewRef } from '../cards/CardDrag';
import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { useDrawnCards } from '../hooks/useDrawnCards';
import { useHandSelection } from '../hooks/useHandSelection';
import { PlayerHand } from './PlayerHand';
import { TableStacks, tableSpots } from './TableStacks';
import { YouBadge } from './YouBadge';

/** Horizontal room kept free on each side of the hand. */
const HAND_PADDING = 8;
/** Room kept free on both sides of the hand for the corner buttons (chat, lamp: 48dp + margins). */
const CORNER_SPACE = 60;

type PlayerBoardProps = {
    userCards: UserCards;
    laidCards: Cards | null;
    active: boolean;
    /** Out of turn: the value you may still add to the pile (`addOnValue`); your other cards are dimmed meanwhile. */
    addOnValue?: number | null;
    username?: string;
    /** Your chosen avatar id; null / missing: the one generated from your name. */
    avatar?: string | null;
    /**
     * `card`: one card, a face-down card's index, or several cards of the same value laid
     * together. `touchable`: whether it may be played at all right now (hand first, then
     * face-up, then face-down). Returns whether it was played.
     */
    onLayCard: (card: TCard | number | Cards, cardIndex: number, touchable: boolean) => boolean;
    /** Size of your hand cards (bigger in the wide layout). Default 'md'. */
    handSize?: CardSize;
    /**
     * The hand covers the lower half of your table stacks (short windows, e.g. a phone turned
     * sideways), like cards held above the ones lying in front of you. The stacks cannot be
     * played while the hand has cards, and without a hand nothing covers them.
     */
    overlapStacks?: boolean;
    /** With `overlapStacks`: the hand hangs further off the bottom edge (a crowded table sideways needs the height). */
    lowHand?: boolean;
    /**
     * Your avatar and name beside your table cards instead of above them (a phone turned
     * sideways: the height is short, the width plenty). Above the hand when no table cards are left.
     */
    youBeside?: boolean;
    /** Size of your table cards once the hand is empty (they are what you play then); default `handSize`. */
    lastStackSize?: CardSize;
    /** Size of your table stacks under a hand (default sm; smPlus where the table has room). */
    stackSize?: CardSize;
    /** Size of your face-up cards while swapping (default md; sm in landscape with side seats, so they fit between them). */
    swapStackSize?: CardSize;
    /** Shown in the bottom-left corner (the chat button). */
    corner?: ReactNode;
    /** Shown in the bottom-right corner (the lamp switch). */
    cornerRight?: ReactNode;
    /** Set to your avatar and name (the winner's shot glass stops beside them). */
    avatarRef?: Ref<ViewRef | null>;
    /** Tapping your avatar or name (opens the emotions). */
    onPressYou?: () => void;
    /**
     * Swap phase, until you are ready: tapping a hand card and a face-up card (either first)
     * swaps them (`onSwap`); your face-up cards are shown full size meanwhile.
     */
    onSwap?: (hand: TCard, faceUp: TCard) => void;
    /** Turn timer: seconds left of your turn (a countdown by your name); null: not timed. */
    secondsLeft?: number | null;
    /** The room's house rules that change which cards fit (for dimming). */
    cardRules?: CardRules;
    /** The deck is gone: face-up cards may join a hand of one value (`nextSelection`). */
    deckEmpty?: boolean;
};

/**
 * Your side of the table (bottom of the game screen), one centred column: your avatar and
 * name (`YouBadge`), your table stacks on the table in front of you, and your hand along the
 * bottom edge (`PlayerHand`), held as a fan (`handArcLayout`: tilted cards on an arc, closing
 * up when long instead of scrolling); the chat button (`corner`) in the bottom-left corner. On short windows the
 * hand covers the lower half of the stacks (`overlapStacks`).
 * Play order: hand, then face-up cards once the hand is empty, then face-down cards once
 * both are empty. While the hand still has cards the stacks are drawn small and faded (not
 * playable yet). On your turn, cards that cannot be laid on the pile are dimmed.
 *
 * Tap a card to select it, drag it onto the laid pile to play it. Several cards of the same
 * value (from your hand, or from your face-up cards) can be selected: dragging any of them lays
 * them all (`useHandSelection`).
 */
export function PlayerBoard({
    userCards,
    laidCards,
    active,
    addOnValue = null,
    username,
    avatar,
    onLayCard,
    handSize = 'md',
    overlapStacks = false,
    lowHand = false,
    youBeside = false,
    stackSize = 'sm',
    lastStackSize = handSize,
    swapStackSize = 'md',
    corner,
    cornerRight,
    avatarRef,
    onPressYou,
    onSwap,
    secondsLeft,
    cardRules,
    deckEmpty = false,
}: PlayerBoardProps) {
    const { hand, tableFlipped, table } = userCards;
    const { height: stackCardHeight } = useCardSize(stackSize);
    const handPlayable = hand.length > 0;
    const faceUpPlayable = hand.length === 0;
    const faceDownPlayable = hand.length === 0 && tableFlipped.length === 0;
    const dim = (card: TCard) => (active ? !canLayCard(card, laidCards, cardRules) : addOnValue !== null && card.value !== addOnValue);
    // With the deck gone and a hand of only one value, face-up cards of that value may join it.
    const combineValue = deckEmpty && hand.length > 0 && hand.every(own => own.value === hand[0].value) ? hand[0].value : null;
    const hasTableCards = tableFlipped.length > 0 || table > 0;
    const spots = tableSpots(tableFlipped, table, userCards.spots);
    const { handIds, selectedIds, groupSize, companionsOf, select, play, playHandCard } = useHandSelection({ hand, spots, combineValue, onLayCard, onSwap });
    const { boardRef, enterFrom: drawnFrom } = useDrawnCards(handIds, laidCards?.length ?? 0);

    // Under a hand the stacks are small, faded (not playable yet) and, on short windows, mostly covered (the top 40% shows).
    // While swapping, the face-up cards are full size and never covered (you pick from them). Once the
    // hand is gone they are the cards you play: as big as the hand was (`lastStackSize`).
    const stacksSmall = handPlayable && !onSwap;
    const covered = overlapStacks && stacksSmall;
    const stacks = hasTableCards ? (
        <View className="items-center" style={{ marginBottom: covered ? -Math.round(stackCardHeight * 0.6) : 4 }}>
            <TableStacks
                faceUp={tableFlipped}
                faceDownCount={table}
                spots={spots}
                size={stacksSmall ? stackSize : onSwap ? swapStackSize : lastStackSize}
                faded={stacksSmall}
                play={{
                    faceUpPlayable,
                    faceDownPlayable,
                    dim,
                    onLayCard: play,
                    selectedIds,
                    onSelect: select,
                    companionsOf,
                }}
            />
        </View>
    ) : null;

    // One centred column: you, your table stacks, your hand (drawn last, so it lies on top of
    // covered stacks). The chat button (`corner`) and the lamp switch (`cornerRight`) sit in the
    // bottom corners; the hand keeps room on both sides, so it never covers them and stays centred.
    return (
        <View ref={boardRef} collapsable={false} className="pb-1">
            {/* The same wrapper either way: turning the phone must not rebuild your cards (they faded in again). */}
            <View className={youBeside && stacks ? 'flex-row items-center justify-center gap-4' : ''}>
                <YouBadge
                    username={username}
                    avatar={avatar}
                    active={active}
                    cardsLeft={hand.length + tableFlipped.length + table}
                    secondsLeft={secondsLeft}
                    selectedCount={groupSize}
                    roomBelow={!(youBeside && stacks)}
                    avatarRef={avatarRef}
                    onPress={onPressYou}
                />
                {stacks}
            </View>
            {/* Always there, drawing nothing without cards: it keeps its measured width for your next hand. */}
            <PlayerHand
                hand={hand}
                ids={handIds}
                size={handSize}
                padding={corner || cornerRight ? CORNER_SPACE : HAND_PADDING}
                overlapStacks={overlapStacks}
                lowHand={lowHand}
                selectedIds={selectedIds}
                dim={dim}
                enterFrom={drawnFrom}
                onSelect={select}
                onPlay={playHandCard}
                companionsOf={companionsOf}
            />
            {corner ? <View className="absolute bottom-2 left-2">{corner}</View> : null}
            {cornerRight ? <View className="absolute bottom-2 right-2">{cornerRight}</View> : null}
        </View>
    );
}

export default PlayerBoard;
