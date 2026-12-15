import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import type { TCard } from '@dutch-pub/shared';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { CardSize } from '../hooks/useCardSize';
import { PlayingCard } from '../cards/PlayingCard';

/** How long the burnt card takes to sweep from the laid pile onto the burnt heap. */
const BURN_MS = 450;

/**
 * The burn: the card that burnt the pile sweeps from the laid pile onto the burnt heap,
 * spinning, arcing a little and turning face-down on the way (`dx` / `dy`: the heap's centre
 * relative to the pile's).
 */
export function BurnSweep({ card, size, dx, dy, onDone }: { card: TCard; size: CardSize; dx: number; dy: number; onDone: () => void }) {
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

export default BurnSweep;
