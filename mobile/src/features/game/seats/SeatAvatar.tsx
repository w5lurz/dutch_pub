import { useContext, useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withTiming,
} from 'react-native-reanimated';

import i18n from '@/i18n';
import { Avatar } from '@/components/ui';
import { useEmotes } from '@/lib/emotes';

import { AvatarAnchors } from '../theme/emoteAnchors';
import { BADGE_DROP } from './seatConstants';

type SeatAvatarProps = {
    name: string;
    active: boolean;
    /** Diameter in dp. */
    size: number;
    /** The player's chosen avatar id; null / missing: the one generated from the name. */
    avatarId?: string | null;
    /** A picture to show instead of the avatar (e.g. in tests). */
    avatar?: ReactNode;
    /** Close to winning (`isCloseToWinning`): the glow turns orange-red, a red halo when not on turn. */
    danger?: boolean;
    /** Called by an Ace and on turn: the glow turns amber (before `danger`). */
    called?: boolean;
    /**
     * Over the avatar's lower edge, centred (the turn countdown). Laid over it rather than beside or
     * under it: a seat must keep its size while on turn, or the seats around it move.
     */
    badge?: ReactNode;
};

/** One wave of the turn glow: a green ring growing out of the avatar and fading. */
const WAVE_MS = 1400;
/** A wave of the danger glow (on turn, close to winning) and of the called glow: faster. */
const DANGER_WAVE_MS = 700;

/** The glow's colours: on turn, close to winning, called by an Ace. */
type GlowTone = 'turn' | 'danger' | 'called';
const GLOW: Record<GlowTone, { wave: string; halo: string; border: string }> = {
    turn: { wave: '#22c55e', halo: 'rgba(74, 222, 128, 0.7)', border: '#16a34a' }, // green-500 / green-400 / green-600
    danger: { wave: '#f97316', halo: 'rgba(248, 113, 113, 0.75)', border: '#ea580c' }, // orange-500 / red-400 / orange-600
    called: { wave: '#f59e0b', halo: 'rgba(251, 191, 36, 0.8)', border: '#d97706' }, // amber-500 / amber-400 / amber-600
};

/**
 * The glow around the avatar of whoever is on turn: a steady green halo, and green waves
 * rippling out of it again and again, so you see at a glance whose turn it is. Its own round
 * views, mounted only while on turn (on Android, changing a mounted view's background colour
 * drew it without its border radius: a green square). With "reduce motion": the halo only.
 * `danger` (close to winning): orange-red, rippling twice as fast; `called` (by an Ace): amber,
 * as fast (callers remount it with a `key` when the tone changes, for the same Android reason).
 */
function TurnGlow({ size, tone = 'turn' }: { size: number; tone?: GlowTone }) {
    const still = useReducedMotion();
    const wave = useSharedValue(0);
    useEffect(() => {
        if (still) return;
        wave.set(withRepeat(withTiming(1, { duration: tone === 'turn' ? WAVE_MS : DANGER_WAVE_MS, easing: Easing.out(Easing.quad) }), -1, false));
    }, [wave, still, tone]);
    const rippling = useAnimatedStyle(() => ({
        opacity: 0.75 * (1 - wave.get()),
        transform: [{ scale: 1 + wave.get() * 0.55 }],
    }));
    const round = { borderRadius: size / 2 };
    return (
        <>
            {still ? null : (
                <Animated.View
                    pointerEvents="none"
                    style={[StyleSheet.absoluteFill, round, { borderWidth: 3, borderColor: GLOW[tone].wave }, rippling]}
                />
            )}
            <View
                testID={tone === 'turn' ? 'turn-glow' : `${tone}-turn-glow`}
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, round, { backgroundColor: GLOW[tone].halo }]}
            />
        </>
    );
}

/** Close to winning, not on turn: a soft steady red halo around the avatar. */
function DangerHalo({ size }: { size: number }) {
    return (
        <View
            testID="danger-halo"
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: 'rgba(239, 68, 68, 0.4)' }]} // red-500 / 40%
        />
    );
}

/**
 * A player's avatar (chosen, or generated from the name: `Avatar`), with `TurnGlow` while the
 * player is on turn (amber when called by an Ace). When the player shows an emotion (`useEmotes`) the face changes; the table
 * shows it big over this avatar (`EmoteFace`, placed by the view registered in `AvatarAnchors`).
 */
export function SeatAvatar({ name, active, size, avatarId, avatar, danger = false, called = false, badge }: SeatAvatarProps) {
    const shown = useEmotes()[name];
    const tone: GlowTone = called ? 'called' : danger ? 'danger' : 'turn';
    const register = useContext(AvatarAnchors);
    return (
        <View ref={view => register?.(name, view)} collapsable={false} style={{ padding: 3 }}>
            {active ? <TurnGlow key={tone} size={size + 6} tone={tone} /> : danger ? <DangerHalo size={size + 6} /> : null}
            <View
                style={{
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    borderWidth: 2,
                    borderColor: active ? GLOW[tone].border : danger ? '#ef4444' : '#ffffff', // red-500 / white
                }}
                className="items-center justify-center overflow-hidden"
            >
                {avatar ?? <Avatar username={name} avatar={avatarId} size={size - 4} mood={shown?.emote ?? null} />}
            </View>
            {badge ? (
                // Wider than the avatar (left / right below 0), so a badge wider than it stays centred.
                <View
                    testID="avatar-badge"
                    pointerEvents="box-none"
                    style={{ position: 'absolute', left: -size, right: -size, bottom: -BADGE_DROP, alignItems: 'center' }}
                >
                    {badge}
                </View>
            ) : null}
            {shown ? (
                // Read out by screen readers (Android announces it); not seen.
                <Text key={shown.key} accessibilityLiveRegion="polite" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
                    {i18n.t('game.emote.shown', { name, emote: i18n.t(`game.emote.${shown.emote}`) })}
                </Text>
            ) : null}
        </View>
    );
}

export default SeatAvatar;
