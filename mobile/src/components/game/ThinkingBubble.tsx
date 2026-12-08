import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import type { Game } from '@dutch-pub/shared';

import { measure, type Rect, type ViewRef } from './CardDrag';

/**
 * The bot whose move everyone is waiting for, or null: a bot on turn, in play (not the swap phase),
 * with no missed blind card or pick-up being shown (nobody moves then) and nobody has won.
 */
export function thinkingBot(game: Game, bots: readonly string[] | undefined, winner?: string | null): string | null {
    if (!bots?.length || winner || game.phase === 'swap' || game.blindMiss || game.pickedUp) return null;
    const onTurn = Object.entries(game.opponents).find(([, opponent]) => opponent.active)?.[0];
    return onTurn && bots.includes(onTurn) ? onTurn : null;
}

/** The bubble's size (dp): three dots in a small pill. */
const WIDTH = 38;
const HEIGHT = 20;
const DOT = 6;
/** One dot's rise and fall, and the delay between the dots. */
const DOT_MS = 300;
const DOT_STAGGER_MS = 150;
/** Re-measured once a moment after it appears: a table of 5+ sideways places its seats after its first layout. */
const REMEASURE_MS = 300;
/** The bubble's distance from the screen's edges (dp). */
const EDGE = 2;

/** Where the bubble sits, its tail toward the avatar: above it, or beside it on its left or right. */
export type BubblePlace = { left: number; top: number; side: 'above' | 'left' | 'right' };

/**
 * The bubble's place for an avatar at `rect` on the table `root` (window coordinates): just above
 * it, centred, its tail on the avatar's top (centred: at a table of 5+ the hand's card is right beside
 * the avatar, and the seat above is close). A seat at the top edge
 * (the top seats, below the status bar `insets.top`) has no room above: then on the avatar's left
 * (the name is on its right), or on its right at the screen's left edge. Kept on the table.
 */
export function bubblePlace(root: Rect, rect: Rect, insets: Pick<EdgeInsets, 'top' | 'left' | 'right' | 'bottom'>): BubblePlace {
    const x = rect.x - root.x;
    const y = rect.y - root.y;
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const fitX = (left: number) => clamp(left, insets.left + EDGE, root.width - insets.right - WIDTH - EDGE);
    const fitY = (top: number) => clamp(top, insets.top + EDGE, root.height - insets.bottom - HEIGHT - EDGE);
    const above = y - HEIGHT + 5;
    if (above >= insets.top + EDGE) return { left: fitX(x + rect.width / 2 - WIDTH / 2), top: fitY(above), side: 'above' };
    // Beside the avatar, level with its upper half.
    const top = fitY(y + rect.height * 0.35 - HEIGHT / 2);
    const left = x - WIDTH - 7;
    if (left >= insets.left + EDGE) return { left, top, side: 'left' };
    return { left: fitX(x + rect.width + 7), top, side: 'right' };
}

/** The tail (a small turned square half under the bubble) on the side facing the avatar. */
const TAIL: Record<BubblePlace['side'], { left: number; top: number }> = {
    above: { left: WIDTH / 2 - 4.5, top: HEIGHT - 6 },
    left: { left: WIDTH - 6, top: HEIGHT / 2 - 4.5 },
    right: { left: -3, top: HEIGHT / 2 - 4.5 },
};

function Dot({ index, still }: { index: number; still: boolean }) {
    const lift: SharedValue<number> = useSharedValue(0);
    useEffect(() => {
        if (still) return;
        const up = withTiming(1, { duration: DOT_MS, easing: Easing.out(Easing.quad) });
        const down = withTiming(0, { duration: DOT_MS, easing: Easing.in(Easing.quad) });
        // A pause after each wave, so the three dots ripple one after the other.
        lift.set(withDelay(index * DOT_STAGGER_MS, withRepeat(withSequence(up, down, withTiming(0, { duration: DOT_STAGGER_MS * 2 })), -1, false)));
    }, [lift, index, still]);
    const moving = useAnimatedStyle(() => ({
        opacity: 0.45 + 0.55 * lift.get(),
        transform: [{ translateY: -2.5 * lift.get() }],
    }));
    return (
        <Animated.View
            testID="thinking-dot"
            style={[{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: '#4b5563' }, still ? { opacity: 0.8 } : moving]} // gray-600
        />
    );
}

type ThinkingBubbleProps = {
    /** The bot on turn (`thinkingBot`). */
    name: string;
    /** A player's avatar view (`null`: the game table's root view, the coordinates' origin), as for `EmoteFace`. */
    viewOf: (name: string | null) => ViewRef | null;
};

/**
 * A bot is thinking about its move: a small speech bubble with three dots rising one after the
 * other (like a chat's "typing…"), over its seat's avatar (`bubblePlace`), its tail pointing at it.
 * Placed over the table like the emotions (`EmoteFace`), so it fits every seat layout, kept on
 * the table. Static dots with "reduce motion". Not read out: the seat's label says "thinking".
 */
export function ThinkingBubble({ name, viewOf }: ThinkingBubbleProps) {
    const window = useWindowDimensions();
    const still = useReducedMotion();
    const { top, left, right, bottom } = useSafeAreaInsets();
    const [place, setPlace] = useState<BubblePlace | null>(null);

    useEffect(() => {
        let cancelled = false;
        const placeIt = () =>
            Promise.all([measure(viewOf(null)), measure(viewOf(name))]).then(([root, rect]) => {
                if (!cancelled && root && rect) setPlace(bubblePlace(root, rect, { top, left, right, bottom }));
            });
        placeIt();
        const again = setTimeout(placeIt, REMEASURE_MS);
        return () => {
            cancelled = true;
            clearTimeout(again);
        };
    }, [viewOf, name, window.width, window.height, top, left, right, bottom]);

    if (!place) return null;
    return (
        <View
            testID="thinking-bubble"
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={{ position: 'absolute', left: place.left, top: place.top, width: WIDTH, height: HEIGHT }}
        >
            {/* The tail, pointing at the avatar. */}
            <View
                testID={`thinking-tail-${place.side}`}
                style={{
                    position: 'absolute',
                    ...TAIL[place.side],
                    width: 9,
                    height: 9,
                    backgroundColor: '#ffffff',
                    transform: [{ rotate: '45deg' }],
                    elevation: 6,
                }}
            />
            <View
                className="flex-row items-center justify-center"
                style={{
                    width: WIDTH,
                    height: HEIGHT,
                    gap: 4,
                    borderRadius: HEIGHT / 2,
                    backgroundColor: '#ffffff',
                    elevation: 6,
                    shadowColor: '#000',
                    shadowOpacity: 0.3,
                    shadowRadius: 4,
                    shadowOffset: { width: 0, height: 2 },
                }}
            >
                {[0, 1, 2].map(index => (
                    <Dot key={index} index={index} still={still} />
                ))}
            </View>
        </View>
    );
}

export default ThinkingBubble;
