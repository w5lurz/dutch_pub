import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';
import {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
    ZoomIn,
} from 'react-native-reanimated';

import { Pill } from '@/components/ui';
import { haptic } from '@/lib/haptics';

/**
 * You were called by an Ace (a magic card or pick up): not the everyday pill but a red banner
 * that pulses gently (still with "reduce motion"), with a warning buzz when it appears. Literal
 * colours: it must look the same on the day and the night table.
 */
export function CalledBanner({ text }: { text: string }) {
    const window = useWindowDimensions();
    // A narrow (portrait) phone: smaller text, wrapping onto two lines within the screen's width
    // (with room for the pulse).
    const narrow = window.width < 500;
    const still = useReducedMotion();
    const pulse = useSharedValue(0);
    useEffect(() => {
        haptic('warning');
        if (!still) pulse.set(withRepeat(withTiming(1, { duration: 650, easing: Easing.inOut(Easing.quad) }), -1, true));
    }, [still, pulse]);
    const breathing = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.get() * 0.06 }] }));
    return (
        <Pill
            testID="called-banner"
            colors={{ background: '#dc2626', border: '#fde047', text: '#ffffff' }}
            icon="📣"
            entering={ZoomIn.duration(220)}
            animatedStyle={breathing}
            style={{
                borderRadius: 18,
                paddingHorizontal: narrow ? 12 : 16,
                paddingVertical: 5,
                maxWidth: Math.min(window.width - 48, 420),
                shadowColor: '#000',
                shadowOpacity: 0.3,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
                elevation: 5,
            }}
            textStyle={{ textAlign: 'center', fontSize: narrow ? 14 : 16, lineHeight: narrow ? 18 : 21, fontWeight: '800' }}
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
        >
            {text}
        </Pill>
    );
}

/**
 * An Ace's call, for everyone else (and its caller): stronger than the everyday pill, amber with
 * a border, and it flashes twice when it appears (not with "reduce motion"), not to compete
 * with the called player's pulsing banner. Literal colours, like the banner.
 */
export function CallPill({ text }: { text: string }) {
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
        <Pill
            testID="call-pill"
            accessibilityLiveRegion="polite"
            colors={{ background: '#fde68a', border: '#f59e0b', text: '#78350f' }}
            icon="📣"
            animatedStyle={flashing}
            style={{ borderRadius: 16, paddingHorizontal: 12, paddingVertical: 3, maxWidth: Math.min(window.width - 48, 420) }}
            textStyle={{ textAlign: 'center', fontSize: 14, lineHeight: 19, fontWeight: '700' }}
        >
            {text}
        </Pill>
    );
}

/** Nothing fits and the table picks up by tap: an orange pill that may wrap onto two lines. */
export function PickUpPill({ text }: { text: string }) {
    const window = useWindowDimensions();
    return (
        <Pill
            testID="pick-up-pill"
            accessibilityLiveRegion="polite"
            colors={{ background: '#fed7aa', text: '#7c2d12' }}
            style={{ borderRadius: 14, paddingHorizontal: 12, paddingVertical: 2, maxWidth: Math.min(window.width - 48, 420) }}
            textStyle={{ textAlign: 'center', fontSize: 14, lineHeight: 19, fontWeight: '600' }}
        >
            {text}
        </Pill>
    );
}

/**
 * Your turn: a solid green pill with white text (the turn's most important moment, not the quiet
 * pill of whose turn it is), that pops twice when your turn starts (not with "reduce motion").
 * Literal colours, the same on the day and the night table (a light ring sets it off from both).
 */
export function YourTurnPill({ text }: { text: string }) {
    const still = useReducedMotion();
    const pop = useSharedValue(0);
    useEffect(() => {
        if (still) return;
        const beat = () => withSequence(withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.inOut(Easing.quad) }));
        pop.set(withSequence(beat(), beat()));
    }, [still, pop]);
    const popping = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pop.get() * 0.14 }] }));
    return (
        <Pill
            testID="your-turn-pill"
            accessibilityLiveRegion="polite"
            // green-600, a green-200 ring
            colors={{ background: '#16a34a', border: '#bbf7d0', text: '#ffffff' }}
            entering={still ? undefined : ZoomIn.duration(200)}
            animatedStyle={popping}
            style={{
                borderRadius: 999,
                paddingHorizontal: 16,
                paddingVertical: 3,
                shadowColor: '#000',
                shadowOpacity: 0.3,
                shadowRadius: 5,
                shadowOffset: { width: 0, height: 2 },
                elevation: 4,
            }}
            textStyle={{ textAlign: 'center', fontSize: 16, lineHeight: 21, fontWeight: '800' }}
        >
            {text}
        </Pill>
    );
}
