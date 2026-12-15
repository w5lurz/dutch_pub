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
import type { Opponent } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { Avatar, Rotated } from '@/components/ui';
import { useEmotes } from '@/lib/emotes';

import { useCardSize, type CardSize, type TableLayout } from '../hooks/useCardSize';
import { AvatarAnchors } from '../theme/emoteAnchors';
import { HandFan } from './HandFan';
import { PlayingCard } from '../cards/PlayingCard';
import type { SeatPosition } from '../logic/seats';
import { stackOffset, TableStacks, tableSpots, useTableStacksWidth } from '../hand/TableStacks';
import { useTableTheme } from '../theme/tableTheme';
import { TurnCountdown } from '../hud/TurnCountdown';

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

/**
 * How far a `badge` reaches below the avatar (dp): low enough that it covers only the bottom of the
 * face. It hangs into `BADGE_ROOM`, so it doesn't cover the name or the cards under the avatar.
 */
const BADGE_DROP = 8;

/**
 * Room kept under every avatar for its badge (dp), on turn or not, so a seat never changes size
 * when the countdown comes and goes. The gap under an avatar left room for a drop of 4; this
 * makes room for the rest of `BADGE_DROP`: keep the two in step.
 */
export const BADGE_ROOM = 4;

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

/** At most this many cards left in total (hand, face-up, face-down): close to winning. */
export const DANGER_CARDS = 3;

/** Whether a player with `total` cards left is close to winning (but hasn't won). */
export const isCloseToWinning = (total: number) => total > 0 && total <= DANGER_CARDS;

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

type SeatProps = {
    name: string;
    opponent: Opponent;
    position: SeatPosition;
    layout: TableLayout;
    /** The player's chosen avatar id; null / missing: the one generated from the name. */
    avatarId?: string | null;
    /** A picture to show instead of the avatar (e.g. in tests). */
    avatar?: ReactNode;
    /** Top seats: avatar and name beside the cards instead of above them (short windows). */
    compact?: boolean;
    /** Swap phase: whether the player is done swapping (a tick before the name); undefined after it. */
    ready?: boolean;
    /** Turn timer: seconds left while the player is on turn (a countdown over the avatar's lower edge); null: not timed. */
    secondsLeft?: number | null;
    /** Called by an Ace (and on turn now): an amber glow and a "Called" tag over the avatar's upper edge. */
    called?: boolean;
    /** A bot on turn, about to move: the table shows a bubble at its avatar (`ThinkingBubble`); the label says so. */
    thinking?: boolean;
    /**
     * A table of 5+ (`CROWDED_OPPONENTS`): a small upright seat wherever it sits, so several fit
     * down each side. The avatar with the hand as one numbered card back, the name, the stacks.
     */
    small?: boolean;
    /**
     * Top seats: the most room across the seat may take (dp), e.g. two seats side by side at the top
     * of a narrow phone: a long name then ends in "…" sooner, instead of the seats running into each
     * other or off the screen.
     */
    maxWidth?: number;
};

/**
 * How far the "Called" tag reaches above the seat's avatar row (dp): it covers only the top of the
 * face (the countdown covers the bottom). A top seat in portrait sits this far below the safe area
 * (the top row's padding), so the tag stays clear of the status bar; sideways with 5+ players the
 * top seats keep this much room too (`GameTable`).
 */
export const CALLED_RISE = 4;

/**
 * Over a called player's avatar row, centred: everyone waits for them (a magic card or a pick-up).
 * Laid over the seat rather than under the name: the tag shows only while they are on turn, and a
 * seat must keep its size, or the seats around it move. The last child of the row, so it is drawn
 * over the name. Literal colours, the same on the day and the night table, like the called player's
 * own banner, with a light edge that sets it off from the amber glow. The seat's accessibility
 * label says it already.
 */
function CalledTag() {
    return (
        // Wider than the row (left / right below 0), so a long label ("📣 Aufgerufen") stays on one line, centred.
        <View testID="called-tag-spot" pointerEvents="none" style={{ position: 'absolute', top: -CALLED_RISE, left: -60, right: -60, alignItems: 'center' }}>
            <Text
                testID="called-tag"
                numberOfLines={1}
                importantForAccessibility="no"
                accessibilityElementsHidden
                style={{ backgroundColor: '#f59e0b', borderColor: '#fef3c7', borderWidth: 1, color: '#451a03', fontSize: 11, fontWeight: '800', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6 }}
            >
                {`📣 ${i18n.t('game.seat.called')}`}
            </Text>
        </View>
    );
}

/** Under the name of a player whose app isn't connected (`Opponent.away`): not at the table now. */
function AwayTag() {
    return (
        <Text
            testID="away-tag"
            importantForAccessibility="no"
            accessibilityElementsHidden
            style={{ backgroundColor: '#4b5563', color: '#ffffff', fontSize: 11, fontWeight: '800', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 1 }}
        >
            {`📴 ${i18n.t('game.seat.away')}`}
        </Text>
    );
}

/** An away player's avatar, name and cards: faded. */
const AWAY_OPACITY = 0.4;

/** Cards of a seat, by where it is (`small`: every seat at a table of 5+). */
const SIZES: Record<'top' | 'side' | 'sidePortrait' | 'small', { stacks: CardSize; fit: number }> = {
    top: { stacks: 'xs', fit: 10 },
    side: { stacks: 'xs', fit: 8 },
    sidePortrait: { stacks: 'xxs', fit: 8 },
    small: { stacks: 'xxs', fit: 8 },
};

/** Width of a small seat (5+ players): its three table stacks side by side. */
export function useSmallSeatWidth(): number {
    return useTableStacksWidth(SIZES.small.stacks, 3);
}

/**
 * A small seat's hand (5+ players): one card back with the number of cards on it, instead of a
 * fan (there is no room for one). Faded with no cards.
 */
function HandCount({ count, size }: { count: number; size: CardSize }) {
    const { height } = useCardSize(size);
    return (
        <View accessible accessibilityLabel={i18n.t('game.cardsInHand', { count })} style={{ opacity: count === 0 ? 0.45 : 1 }}>
            <PlayingCard faceDown size={size} decorative />
            <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center">
                <Text
                    testID="hand-count"
                    style={{
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: Math.max(11, Math.round(height * 0.38)),
                        textShadowColor: 'rgba(0, 0, 0, 0.8)',
                        textShadowRadius: 3,
                    }}
                >
                    {count}
                </Text>
            </View>
        </View>
    );
}

/**
 * An opponent's seat at the table: avatar (green glow while on turn), name, their hand as
 * a fan of card backs ("×N" only when it is too long to fit), and their table stacks.
 * Left and right seats turn their cards toward the centre, as if the player sat there;
 * text stays upright. Seats have no background: they sit directly on the table. A player whose
 * app isn't connected (`away`) is faded, with a "Not here" tag.
 */
export function Seat({ name, opponent, position, layout, avatarId, avatar, compact = false, ready, secondsLeft, called: calledProp = false, thinking = false, small = false, maxWidth }: SeatProps) {
    const { labelStyle, nameColors } = useTableTheme();
    // Small seats are upright wherever they sit: laid out like a top seat.
    const side = !small && (position === 'left' || position === 'right');
    const sizes = SIZES[small ? 'small' : side ? (layout === 'portrait' ? 'sidePortrait' : 'side') : 'top'];
    const spots = tableSpots(opponent.tableFlipped, opponent.table, opponent.spots);
    const { width: cardWidth, height: cardHeight } = useCardSize(sizes.stacks);
    const { width: xsWidth } = useCardSize('xs');
    const stacksWidth = useTableStacksWidth(sizes.stacks, spots.length);
    const smallWidth = useSmallSeatWidth();
    const stacksHeight = cardHeight + stackOffset(cardWidth);
    const rotate = side ? (position === 'left' ? 90 : -90) : 0;
    const active = !!opponent.active;
    const called = active && calledProp;
    const away = !!opponent.away;
    const dim = away ? { opacity: AWAY_OPACITY } : undefined;
    const danger = isCloseToWinning(opponent.hand + opponent.tableFlipped.length + opponent.table);
    // Small seats keep the avatar of a normal top seat (their cards are smaller).
    const avatarSize = Math.max(24, Math.round((small ? xsWidth : cardWidth) * 0.8));
    // Side seats get a fixed width. Portrait: the turned cards plus a margin (they share the column).
    // Wide: just the avatar and name (the cards sit beside them), scaled with the cards: ~74dp on a
    // phone turned sideways (a wider column pushed the cards toward the piles), 104dp on tablets.
    // Names wrap to two lines.
    const sideWidth =
        layout === 'wide' ? Math.min(104, Math.max(72, Math.round(cardWidth * 2.4))) : Math.max(64, stacksHeight + 16);
    // A top seat's name sits beside the avatar (its padding and the row's gap: 6 + 6).
    const topNameWidth = maxWidth ? Math.max(40, Math.min(120, maxWidth - avatarSize - 12)) : 120;

    const summary =
        i18n.t('game.seat.summary', {
            name: [
                name,
                ...(active ? [i18n.t('game.seat.onTurn')] : []),
                ...(active && thinking ? [i18n.t('game.seat.thinking')] : []),
                ...(called ? [i18n.t('game.seat.called')] : []),
                ...(away ? [i18n.t('game.seat.away')] : []),
                ...(ready ? [i18n.t('game.seat.ready')] : []),
                ...(danger ? [i18n.t('game.seat.closeToWinning')] : []),
            ].join(', '),
            hand: opponent.hand,
            faceUp: opponent.tableFlipped.length,
            faceDown: opponent.table,
        });
    const nameText = (
        <Text
            accessibilityLabel={summary}
            numberOfLines={side ? 2 : 1}
            className="text-xs font-semibold"
            style={[{ maxWidth: side ? sideWidth : small ? smallWidth : topNameWidth, textAlign: 'center' }, labelStyle, { color: active ? nameColors.active : nameColors.other }, dim]}
        >
            {ready ? <Text style={{ color: '#16a34a', fontWeight: '800' }}>✓ </Text> : null}
            {name}
        </Text>
    );
    const countdown = active && secondsLeft != null ? <TurnCountdown seconds={secondsLeft} /> : null;
    // "Not here" stays under the name (it doesn't come and go with the turns); "Called" lies over the avatar row.
    const awayTag = away ? <AwayTag /> : null;
    const calledTag = called ? <CalledTag /> : null;
    // The room for the badge goes right under the avatar: between it and the name where the name
    // is under it (compact and side seats), under the whole row where they sit side by side.
    const nameUnder = !small && (side || compact);
    const badgeRoom = { marginBottom: BADGE_ROOM };
    const avatarView = (
        <View style={[dim, nameUnder ? badgeRoom : undefined]}>
            <SeatAvatar name={name} active={active} size={avatarSize} avatarId={avatarId} avatar={avatar} danger={danger} called={called} badge={countdown} />
        </View>
    );
    const fan = (
        <View style={dim}>
            <HandFan count={opponent.hand} fit={sizes.fit} rotate={rotate} />
        </View>
    );
    const stacks =
        spots.length > 0 ? (
            <View style={dim}>
                <Rotated degrees={rotate} width={stacksWidth} height={stacksHeight}>
                    <TableStacks faceUp={opponent.tableFlipped} faceDownCount={opponent.table} spots={spots} size={sizes.stacks} />
                </Rotated>
            </View>
        ) : null;

    if (small) {
        // Upright and narrow (the stacks' width): avatar and hand count, the name, the stacks.
        return (
            <View className="items-center gap-1" style={{ width: smallWidth }}>
                <View className="flex-row items-center gap-1.5" style={badgeRoom}>
                    {avatarView}
                    <View style={dim}>
                        <HandCount count={opponent.hand} size={sizes.stacks} />
                    </View>
                    {calledTag}
                </View>
                {nameText}
                {awayTag}
                {stacks}
            </View>
        );
    }
    if (!side && compact) {
        // One row: avatar over the name, then the hand and the stacks.
        return (
            <View className="flex-row items-center gap-2">
                <View className="items-center gap-0.5">
                    {avatarView}
                    {nameText}
                    {awayTag}
                    {calledTag}
                </View>
                {fan}
                {stacks}
            </View>
        );
    }
    if (!side) {
        // Top seats: avatar and name, then the hand and the stacks (side by side when alone
        // at the top, one above the other in the narrower top-left / top-right seats).
        return (
            <View className="items-center gap-1">
                <View className="flex-row items-center gap-1.5" style={badgeRoom}>
                    {avatarView}
                    {nameText}
                    {calledTag}
                </View>
                {awayTag}
                <View className={`items-center gap-2 ${position === 'top' ? 'flex-row' : ''}`}>
                    {fan}
                    {stacks}
                </View>
            </View>
        );
    }

    const header = (
        <View className="items-center gap-0.5" style={{ width: sideWidth }}>
            {avatarView}
            {nameText}
            {awayTag}
            {calledTag}
        </View>
    );
    if (layout === 'portrait') {
        // Narrow column at the screen edge.
        return (
            <View className="items-center gap-1.5" style={{ width: sideWidth }}>
                {header}
                {fan}
                {stacks}
            </View>
        );
    }
    // Wide: a row, the stacks nearest the centre.
    return (
        <View className={`items-center gap-2 ${position === 'left' ? 'flex-row' : 'flex-row-reverse'}`}>
            {header}
            {fan}
            {stacks}
        </View>
    );
}

export default Seat;
