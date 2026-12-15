import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import type { Cards } from '@dutch-pub/shared';

import i18n from '@/i18n';

import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { mirrorLabel, mirrorRun } from '../logic/mirror';
import { EmptyCardSlot } from '../cards/PlayingCard';

/** The finger moves this far before the 8s follow: a shorter touch stays a tap (picking up the glowing pile). */
export const PEEK_THRESHOLD = 8;
/** The farthest the 8s go, in card widths: far enough to show the card below, near enough to stay on the table. */
export const PEEK_REACH = 1.15;
/** Each 8 below the top one follows a little less, so a run of 8s fans out and shows how many there are. */
const FAN_STEP = 0.12;
/** How much the 8s grow while held (as if lifted off the pile). */
const LIFT_SCALE = 0.05;
/** The spring back onto the pile: quick, with a little bounce. (With "reduce motion" they jump back.) */
const SPRING = { damping: 16, stiffness: 240, mass: 0.7 } as const;

/**
 * Where the 8s are for a finger moved by (x, y): they follow it at first, then ever more slowly
 * (a rubber band), never farther than `reach`. Runs on the UI thread (gesture callbacks).
 */
export function rubberBand(x: number, y: number, reach: number): { x: number; y: number } {
    'worklet';
    const distance = Math.hypot(x, y);
    if (distance === 0 || reach <= 0) return { x: 0, y: 0 };
    const scale = (reach * Math.tanh(distance / reach)) / distance;
    return { x: x * scale, y: y * scale };
}

/** One 8 of the run (`depth` 0: the top one), moved by the drag. */
function MirrorLayer({ depth, x, y, lifted, children }: { depth: number; x: SharedValue<number>; y: SharedValue<number>; lifted: SharedValue<number>; children: ReactNode }) {
    const follow = 1 - depth * FAN_STEP;
    const moved = useAnimatedStyle(() => ({
        transform: [{ translateX: x.get() * follow }, { translateY: y.get() * follow }, { scale: 1 + lifted.get() * LIFT_SCALE }],
    }));
    return (
        <Animated.View pointerEvents="none" testID={`mirror-layer-${depth}`} style={[StyleSheet.absoluteFill, moved]}>
            {children}
        </Animated.View>
    );
}

type MirrorPeekProps = {
    /** The laid pile, top card first. */
    cards: Cards;
    size: CardSize;
    /** The drawn cards of the pile, top card first, each absolutely placed in a card-sized box. */
    drawn: ReactNode[];
};

/**
 * The laid pile, whose 8s on top ("Mirror": worth the card below them) can be dragged aside by
 * hand to see what they mirror. On release they spring back: only a peek, nothing changes in the
 * game. Works for everyone at any time, also over the glowing pile you tap to pick up (a drag
 * cancels that tap, a touch shorter than `PEEK_THRESHOLD` is still a tap). Without an 8 on top it
 * is the plain pile. Screen readers hear what the 8s are worth instead (`mirrorLabel`).
 */
export function MirrorPeek({ cards, size, drawn }: MirrorPeekProps) {
    const { width, height } = useCardSize(size);
    const run = Math.min(mirrorRun(cards), drawn.length);
    const x = useSharedValue(0);
    const y = useSharedValue(0);
    const lifted = useSharedValue(0);
    // Whether the touch that just ended dragged the 8s (not a tap): see `swallowDragClick`.
    const dragged = useSharedValue(false);
    const reach = width * PEEK_REACH;

    // The 8s on top changed (laid on, burnt, picked up) mid-peek: start over in place.
    useEffect(() => {
        x.set(0);
        y.set(0);
        lifted.set(0);
    }, [cards.length, run, x, y, lifted]);

    // Worklets (autoworkletized): the 8s follow the finger on the UI thread. (No object spread
    // in gesture hook configs: the worklets Babel plugin rejects it.)
    const pan = usePanGesture({
        enabled: run > 0,
        minDistance: PEEK_THRESHOLD,
        testID: 'mirror-peek-pan',
        onBegin: () => {
            dragged.set(false);
        },
        onActivate: () => {
            dragged.set(true);
            lifted.set(withTiming(1, { duration: 120 }));
        },
        onUpdate: event => {
            const to = rubberBand(event.translationX, event.translationY, reach);
            x.set(to.x);
            y.set(to.y);
        },
        // Released or cancelled (e.g. the pile was picked up): back onto the pile.
        onFinalize: () => {
            x.set(withSpring(0, SPRING));
            y.set(withSpring(0, SPRING));
            lifted.set(withTiming(0, { duration: 160 }));
        },
    });

    // Only 8s on the pile: an empty spot shows through as they move away ("nothing under it").
    const emptyShows = useAnimatedStyle(() => ({
        opacity: interpolate(Math.hypot(x.get(), y.get()), [0, width * 0.4], [0, 1], 'clamp'),
    }));
    const under = drawn.slice(run).reverse();
    const label = mirrorLabel(cards);

    // Web: a mouse drag still ends in a click, which would press the glowing pile around us and
    // pick it up. Stopped here, before it bubbles up to it. (On phones a drag cancels the press:
    // Gesture Handler takes the touch from React Native's responder.)
    const swallowDragClick = (event: { stopPropagation: () => void; preventDefault: () => void }) => {
        if (!dragged.get()) return;
        dragged.set(false);
        event.stopPropagation();
        event.preventDefault();
    };

    return (
        <GestureDetector gesture={pan}>
            <View
                collapsable={false}
                {...(Platform.OS === 'web' ? { onClick: swallowDragClick } : {})}
                testID="mirror-peek"
                accessible={!!label}
                accessibilityRole={label ? 'image' : undefined}
                accessibilityLabel={label}
                style={{ width, height }}
            >
                {/* The label says it all for screen readers (the cards' own labels would say "Mirror (0)"). */}
                <View
                    style={StyleSheet.absoluteFill}
                    accessibilityElementsHidden={!!label}
                    importantForAccessibility={label ? 'no-hide-descendants' : 'auto'}
                >
                    {run > 0 && under.length === 0 ? (
                        <Animated.View style={emptyShows}>
                            <EmptyCardSlot size={size} label={i18n.t('game.pile.laidEmpty')} />
                        </Animated.View>
                    ) : null}
                    {under}
                    {/* Drawn bottom first, so the top 8 ends up on top; keyed by place from the bottom (stable as the pile grows). */}
                    {drawn
                        .slice(0, run)
                        .map((card, depth) => (
                            <MirrorLayer key={`mirror-${cards.length - depth}`} depth={depth} x={x} y={y} lifted={lifted}>
                                {card}
                            </MirrorLayer>
                        ))
                        .reverse()}
                </View>
            </View>
        </GestureDetector>
    );
}

export default MirrorPeek;
