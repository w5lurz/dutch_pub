import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import i18n from '@/i18n';
import { cardName } from '@/i18n/cards';
import type { BlindMiss, Cards, PickedUp, TCard } from '@dutch-pub/shared';

import Animated, {
    Easing,
    FadeIn,
    interpolate,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
    ZoomIn,
} from 'react-native-reanimated';

import { CardDropZone, measure, useCardDrag, type Rect, type ViewRef } from './CardDrag';
import { useCardSize, type CardSize } from './cardSize';
import { cardJitter } from './jitter';
import { mirrorRun } from './mirror';
import { MirrorPeek } from './MirrorPeek';
import { EmptyCardSlot, PlayingCard } from './PlayingCard';
import { useTableTheme } from './tableTheme';

/**
 * You were called by an Ace (a magic card or pick up): not the everyday pill but a red banner
 * that pulses gently (still with "reduce motion"), with a warning buzz when it appears. Literal
 * colours: it must look the same on the day and the night table.
 */
function CalledBanner({ text }: { text: string }) {
    const window = useWindowDimensions();
    // A narrow (portrait) phone: smaller text, wrapping onto two lines within the screen's width
    // (with room for the pulse).
    const narrow = window.width < 500;
    const still = useReducedMotion();
    const pulse = useSharedValue(0);
    useEffect(() => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        if (!still) pulse.set(withRepeat(withTiming(1, { duration: 650, easing: Easing.inOut(Easing.quad) }), -1, true));
    }, [still, pulse]);
    const breathing = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.get() * 0.06 }] }));
    return (
        <Animated.View
            testID="called-banner"
            entering={ZoomIn.duration(220)}
            style={[
                {
                    backgroundColor: '#dc2626',
                    borderColor: '#fde047',
                    borderWidth: 2,
                    borderRadius: 18,
                    paddingHorizontal: narrow ? 12 : 16,
                    paddingVertical: 5,
                    maxWidth: Math.min(window.width - 48, 420),
                },
                { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 5 },
                breathing,
            ]}
        >
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: '#ffffff', fontSize: narrow ? 14 : 16, lineHeight: narrow ? 18 : 21, fontWeight: '800', textAlign: 'center' }}>
                {`📣 ${text}`}
            </Text>
        </Animated.View>
    );
}

/**
 * An Ace's call, for everyone else (and its caller): stronger than the everyday pill, amber with
 * a border, and it flashes twice when it appears (not with "reduce motion"), not to compete
 * with the called player's pulsing banner. Literal colours, like the banner.
 */
function CallPill({ text }: { text: string }) {
    const window = useWindowDimensions();
    const still = useReducedMotion();
    const flash = useSharedValue(0);
    useEffect(() => {
        if (still) return;
        const beat = () => withSequence(withTiming(1, { duration: 160 }), withTiming(0, { duration: 200 }));
        flash.set(withSequence(beat(), beat()));
    }, [still, flash]);
    const flashing = useAnimatedStyle(() => ({ transform: [{ scale: 1 + flash.get() * 0.1 }] }));
    return (
        <Animated.View
            testID="call-pill"
            style={[
                {
                    backgroundColor: '#fde68a',
                    borderColor: '#f59e0b',
                    borderWidth: 2,
                    borderRadius: 16,
                    paddingHorizontal: 12,
                    paddingVertical: 3,
                    maxWidth: Math.min(window.width - 48, 420),
                },
                flashing,
            ]}
        >
            <Text accessibilityLiveRegion="polite" style={{ color: '#78350f', fontSize: 14, lineHeight: 19, fontWeight: '700', textAlign: 'center' }}>
                {`📣 ${text}`}
            </Text>
        </Animated.View>
    );
}

/** Nothing fits and the table picks up by tap: an orange pill that may wrap onto two lines. */
function PickUpPill({ text }: { text: string }) {
    const window = useWindowDimensions();
    return (
        <View
            testID="pick-up-pill"
            style={{ backgroundColor: '#fed7aa', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 2, maxWidth: Math.min(window.width - 48, 420) }}
        >
            <Text accessibilityLiveRegion="polite" style={{ color: '#7c2d12', fontSize: 14, lineHeight: 19, fontWeight: '600', textAlign: 'center' }}>
                {text}
            </Text>
        </View>
    );
}

/**
 * Your turn: a solid green pill with white text (the turn's most important moment, not the quiet
 * pill of whose turn it is), that pops twice when your turn starts (not with "reduce motion").
 * Literal colours, the same on the day and the night table (a light ring sets it off from both).
 */
function YourTurnPill({ text }: { text: string }) {
    const still = useReducedMotion();
    const pop = useSharedValue(0);
    useEffect(() => {
        if (still) return;
        const beat = () => withSequence(withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.inOut(Easing.quad) }));
        pop.set(withSequence(beat(), beat()));
    }, [still, pop]);
    const popping = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pop.get() * 0.14 }] }));
    return (
        <Animated.View
            testID="your-turn-pill"
            entering={still ? undefined : ZoomIn.duration(200)}
            style={[
                {
                    backgroundColor: '#16a34a', // green-600
                    borderColor: '#bbf7d0', // green-200
                    borderWidth: 2,
                    borderRadius: 999,
                    paddingHorizontal: 16,
                    paddingVertical: 3,
                },
                { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
                popping,
            ]}
        >
            <Text accessibilityLiveRegion="polite" style={{ color: '#ffffff', fontSize: 16, lineHeight: 21, fontWeight: '800', textAlign: 'center' }}>
                {text}
            </Text>
        </Animated.View>
    );
}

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
/** Cards shown under the laid pile's top card (peeking out, as on a real messy pile). */
const LAID_BELOW = 3;
/** Most cards drawn for the deck's thickness, and cards per drawn edge. */
const DECK_EDGES = 4;
const CARDS_PER_EDGE = 8;
/**
 * The burnt heap's opacity, on top of its pale grey backs (`burnt`, 2026-12-14). Opacity alone
 * (0.6 before) sank the cards into dark tables, where they just looked darker red; the grey
 * backs read as "used up" on any table, so only a little of the table shows through.
 */
const BURNT_OPACITY = 0.85;
/** Most backs drawn for the burnt heap, and burnt cards per drawn back. */
const BURNT_BACKS = 5;
const CARDS_PER_BACK = 4;

function Pile({ title, children, inset = false, raised = false }: { title: string; children: ReactNode; inset?: boolean; raised?: boolean }) {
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

/** How long the burnt card takes to sweep from the laid pile onto the burnt heap. */
const BURN_MS = 450;

/**
 * The burn: the card that burnt the pile sweeps from the laid pile onto the burnt heap,
 * spinning, arcing a little and turning face-down on the way (`dx` / `dy`: the heap's centre
 * relative to the pile's).
 */
function BurnSweep({ card, size, dx, dy, onDone }: { card: TCard; size: CardSize; dx: number; dy: number; onDone: () => void }) {
    const progress = useSharedValue(0);
    useEffect(() => {
        progress.set(withTiming(1, { duration: BURN_MS, easing: Easing.inOut(Easing.cubic) }));
        const timer = setTimeout(onDone, BURN_MS + 50);
        return () => clearTimeout(timer);
    }, [progress, onDone]);
    const moving = useAnimatedStyle(() => {
        const p = progress.get();
        return {
            transform: [
                { translateX: dx * p },
                { translateY: dy * p - Math.sin(p * Math.PI) * 18 },
                { rotate: `${interpolate(p, [0, 1], [0, 160])}deg` },
                { scale: interpolate(p, [0, 0.5, 1], [1, 1.08, 0.94]) },
            ],
        };
    });
    const face = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0.3, 0.55], [1, 0], 'clamp') }));
    return (
        <Animated.View pointerEvents="none" style={moving}>
            <PlayingCard faceDown size={size} decorative />
            <Animated.View style={[StyleSheet.absoluteFill, face]}>
                <PlayingCard card={card} size={size} decorative />
            </Animated.View>
        </Animated.View>
    );
}

/** A card's key on a pile: the card plus its place counted from the bottom (stable while the pile grows). */
const pileKey = (card: TCard, fromBottom: number) => `${card.color}-${card.value}-${fromBottom}`;

/**
 * The laid pile: the top card and the few below it, each lying a little crooked (fixed per
 * card, see `cardJitter`), so it looks like a real pile. The newest card lands with a zoom.
 * 8s on top can be dragged aside to see what they mirror (`MirrorPeek`).
 */
function LaidPile({ cards, size }: { cards: Cards; size: CardSize }) {
    const { width } = useCardSize(size);
    // The card the 8s on top mirror is always drawn, however many 8s lie on it.
    const shown = cards.slice(0, Math.max(LAID_BELOW, mirrorRun(cards)) + 1);
    return (
        <MirrorPeek
            cards={cards}
            size={size}
            drawn={shown.map((card, i) => {
                const fromBottom = cards.length - i;
                const { rotation, dx, dy } = cardJitter(pileKey(card, fromBottom), 7, Math.round(width * 0.06));
                const style = { position: 'absolute' as const, left: dx, top: dy, transform: [{ rotate: `${rotation}deg` }] };
                return i === 0 ? (
                    // Keyed by the pile size: every newly laid card lands with a short zoom. (The
                    // zoom animates its own transform, so the tilt sits on the card inside.)
                    <Animated.View
                        key={`laid-${cards.length}`}
                        entering={ZoomIn.duration(200)}
                        style={{ position: 'absolute', left: dx, top: dy }}
                    >
                        <PlayingCard card={card} size={size} style={{ transform: [{ rotate: `${rotation}deg` }] }} />
                    </Animated.View>
                ) : (
                    <PlayingCard key={pileKey(card, fromBottom)} card={card} size={size} style={style} decorative />
                );
            })}
        />
    );
}

/** The deck: a neat stack of backs whose visible edge gets thinner as it runs out. */
function Deck({ count, size }: { count: number; size: CardSize }) {
    const { width, height } = useCardSize(size);
    const edges = Math.min(DECK_EDGES, Math.ceil(count / CARDS_PER_EDGE));
    return (
        <View accessible accessibilityLabel={i18n.t('game.pile.deckLabel', { count })} style={{ width, height }}>
            {Array.from({ length: edges }, (_, i) => {
                // Lower cards sit a little lower-right, so the stack shows its thickness.
                const depth = edges - 1 - i;
                return (
                    <PlayingCard
                        key={i}
                        faceDown
                        size={size}
                        decorative
                        style={{ position: 'absolute', left: depth * 1.5, top: depth * 1.5 }}
                    />
                );
            })}
        </View>
    );
}

/** The burnt pile: a messy heap of backs only (like in real life, nobody sees what was burnt). */
function BurntHeap({ count, size }: { count: number; size: CardSize }) {
    const { width, height } = useCardSize(size);
    const backs = Math.min(BURNT_BACKS, Math.ceil(count / CARDS_PER_BACK));
    return (
        <View accessible accessibilityLabel={i18n.t('game.pile.burntLabel', { count })} style={{ width, height }}>
            {Array.from({ length: backs }, (_, i) => {
                const { rotation, dx, dy } = cardJitter(`burnt-${i}`, 18, Math.round(width * 0.08));
                return (
                    <PlayingCard
                        key={i}
                        faceDown
                        burnt
                        size={size}
                        decorative
                        style={{ position: 'absolute', left: dx, top: dy, transform: [{ rotate: `${rotation}deg` }] }}
                    />
                );
            })}
        </View>
    );
}

/**
 * Centre of the table: deck, laid cards (top card first) and burnt cards in a row (or a column), with whose
 * turn it is above them. They look like real piles: a deck with thickness, a messy laid pile,
 * a heap of burnt backs.
 * The laid pile is where you drop a card to play it (`CardDropZone`).
 */
export function PileArea({ deck, laidCards, burntCards, turnOf, size = 'lg', tight = false, column = false, blindMiss, pickedUp, username, call, addOn, reversed = false, onPickUp }: PileAreaProps) {
    const burnt = burntCards?.length ?? 0;
    const { deckRef, dropZoneRef } = useCardDrag();
    const still = useReducedMotion();
    const { width: cardWidth, height: cardHeight } = useCardSize(size);

    // The burn sweep: when the burnt pile grows, its newest card (burntCards[0]) sweeps over
    // from the laid pile. The piles are measured after each change, ready for the next burn.
    const areaRef = useRef<ViewRef | null>(null);
    const burntRef = useRef<ViewRef | null>(null);
    const rects = useRef<{ area: Rect | null; laid: Rect | null; heap: Rect | null }>({ area: null, laid: null, heap: null });
    const [sweep, setSweep] = useState<{ key: number; card: TCard; x: number; y: number; dx: number; dy: number } | null>(null);
    const endSweep = useCallback(() => setSweep(null), []);
    const lastBurnt = useRef(burnt);
    useEffect(() => {
        const { area, laid, heap } = rects.current;
        const grew = burnt > lastBurnt.current;
        lastBurnt.current = burnt;
        if (grew && !still && burntCards?.[0] && area && laid && heap) {
            const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
            const from = centre(laid);
            const to = centre(heap);
            setSweep({
                key: burnt,
                card: burntCards[0],
                // Card-sized, centred on the laid pile (the drop zone adds a border and padding).
                x: from.x - area.x - cardWidth / 2,
                y: from.y - area.y - cardHeight / 2,
                dx: to.x - from.x,
                dy: to.y - from.y,
            });
        }
        let cancelled = false;
        Promise.all([measure(areaRef.current), measure(dropZoneRef.current), measure(burntRef.current)]).then(
            ([areaRect, laidRect, heapRect]) => {
                if (!cancelled) rects.current = { area: areaRect, laid: laidRect, heap: heapRect };
            },
        );
        return () => {
            cancelled = true;
        };
    }, [burnt, burntCards, still, dropZoneRef, cardWidth, cardHeight, column]);

    // An Ace's call, while the called player is on turn.
    const calling = !blindMiss && call && (turnOf === null ? call.target === username : turnOf === call.target);
    const turnText = pickedUp
        ? pickedUp.username === username
            ? i18n.t('game.turn.youPickedUp', { count: pickedUp.count })
            : i18n.t('game.turn.pickedUp', { name: pickedUp.username, count: pickedUp.count })
        : blindMiss
        ? blindMiss.username === username
            ? i18n.t('game.turn.yourBlindMiss', { card: cardName(blindMiss.card) })
            : i18n.t('game.turn.blindMiss', { name: blindMiss.username, card: cardName(blindMiss.card) })
        : addOn
        ? i18n.t('game.turn.addOn', { card: cardName(addOn) })
        : calling && call
          ? call.by === username
              ? i18n.t('game.turn.youCalled', { target: call.target })
              : call.target === username
                ? i18n.t('game.turn.calledYou', { by: call.by })
                : i18n.t('game.turn.called', { by: call.by, target: call.target })
          : onPickUp
          ? i18n.t('game.turn.tapToPickUp')
          : turnOf === null
          ? i18n.t('game.turn.yours')
          : turnOf
            ? i18n.t('game.turn.player', { name: turnOf })
            : i18n.t('game.turn.waiting');
    const calledYou = !!(calling && call && call.target === username && call.by !== username);
    const turnColours = blindMiss || pickedUp ? 'bg-red-200 text-red-900' : addOn ? 'bg-green-200 text-green-900' : calling ? 'bg-orange-200 text-orange-900' : turnOf === null ? 'bg-green-200 text-green-900' : 'bg-gray-200 text-gray-800';

    return (
        <View ref={areaRef} collapsable={false} className="items-center gap-1.5">
            {/* zIndex: the call banner (pulsing bigger) and the turn pill are drawn over the piles' titles. */}
            <View className="flex-row flex-wrap items-center justify-center gap-1.5" style={{ zIndex: 1 }}>
                {calledYou ? (
                    <CalledBanner text={turnText} />
                ) : calling ? (
                    <CallPill text={turnText} />
                ) : onPickUp && !pickedUp && !blindMiss && !addOn ? (
                    <PickUpPill text={turnText} />
                ) : turnOf === null && !pickedUp && !blindMiss && !addOn ? (
                    <YourTurnPill text={turnText} />
                ) : (
                    <Text
                        accessibilityLiveRegion="polite"
                        className={`rounded-full px-3 py-0.5 text-sm font-semibold ${turnColours}`}
                        // A pick-up: the big banner over the table (or the librarian) says it already, so
                        // the pill only keeps its place (the piles don't jump).
                        {...(pickedUp ? { style: { opacity: 0 }, importantForAccessibility: 'no' as const, accessibilityElementsHidden: true } : {})}
                    >
                        {turnText}
                    </Text>
                )}
                {reversed ? (
                    <Text
                        accessibilityLabel={i18n.t('game.pile.reversedLabel')}
                        testID="turn-reversed"
                        className="rounded-full bg-purple-200 px-2 py-0.5 text-sm font-semibold text-purple-900"
                    >
                        {`↺ ${i18n.t('game.pile.reversed')}`}
                    </Text>
                ) : null}
            </View>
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
                                    style={{ position: 'absolute', top: -4, bottom: -4, left: -4, right: -4, borderRadius: 10, borderWidth: 3, borderColor: '#f59e0b', boxShadow: '0 0 12px 4px rgba(245, 158, 11, 0.7)' }}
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
                            // Greyed and a little faded: it is only information, unlike the deck and the laid pile beside it
                            // (title stays clear). The opacity sits inside the fade-in, which would otherwise end it at 1.
                            // Composited as one layer, as iOS and the web do anyway: Android otherwise fades each card on
                            // its own and the lower ones show through the top one.
                            <Animated.View entering={FadeIn.duration(400)}>
                                <View testID="burnt-heap" needsOffscreenAlphaCompositing style={{ opacity: BURNT_OPACITY }}>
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

export default PileArea;
