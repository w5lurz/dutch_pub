import type { Ref } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Pill } from '@/components/ui';
import i18n from '@/i18n';

import type { ViewRef } from '../cards/CardDrag';
import { useCardSize } from '../hooks/useCardSize';
import { isCloseToWinning } from '../logic/closeToWinning';
import { BADGE_ROOM } from '../seats/seatConstants';
import { SeatAvatar } from '../seats/SeatAvatar';
import { useTableTheme } from '../theme/tableTheme';
import { TurnCountdown } from '../hud/TurnCountdown';

type YouBadgeProps = {
    username?: string;
    /** Your chosen avatar id; null / missing: the one generated from your name. */
    avatar?: string | null;
    active: boolean;
    /** Your cards left in total (hand, face-up, face-down): close to winning, a red halo. */
    cardsLeft: number;
    /** Turn timer: seconds left of your turn (a countdown over your avatar); null: not timed. */
    secondsLeft?: number | null;
    /** How many cards you selected: from 2, a pill says so. */
    selectedCount: number;
    /** Keep room under you for the countdown (anything under you would be covered otherwise). */
    roomBelow: boolean;
    /** Set to your avatar and name (the winner's shot glass stops beside them). */
    avatarRef?: Ref<ViewRef | null>;
    /** Tapping your avatar or name (opens the emotions). */
    onPress?: () => void;
};

/** You at the table: your avatar and name on one line, like at the opponents' seats. */
export function YouBadge({ username, avatar, active, cardsLeft, secondsLeft, selectedCount, roomBelow, avatarRef, onPress }: YouBadgeProps) {
    const { labelStyle, nameColors } = useTableTheme();
    const { width: avatarCard } = useCardSize('xs');
    return (
        <Pressable
            accessible
            accessibilityRole={onPress ? 'button' : undefined}
            accessibilityLabel={[i18n.t('game.you', { name: username ?? '' }), ...(active ? [i18n.t('game.seat.onTurn')] : [])].join(', ')}
            accessibilityHint={onPress ? i18n.t('game.emote.hint') : undefined}
            disabled={!onPress}
            onPress={onPress}
            hitSlop={6}
            testID="you"
            className="flex-row items-center justify-center active:opacity-70"
            // Room for the countdown hanging below your avatar, on turn or not (as at the other seats):
            // it doesn't cover your stacks under you. Beside them (sideways) nothing is under you.
            style={roomBelow ? { marginBottom: BADGE_ROOM } : undefined}
        >
            {/* Just the avatar and the name (measured for the winner's shot glass). */}
            <View ref={avatarRef} collapsable={false} className="flex-row items-center gap-1.5">
                <SeatAvatar
                    name={username ?? '?'}
                    active={active}
                    danger={isCloseToWinning(cardsLeft)}
                    size={Math.max(24, Math.round(avatarCard * 0.8))}
                    avatarId={avatar}
                    // Over the avatar, as at the other seats: beside the name it moved you sideways on each turn.
                    badge={active && secondsLeft != null ? <TurnCountdown seconds={secondsLeft} mine /> : null}
                />
                <Text
                    numberOfLines={1}
                    className="max-w-32 text-xs font-semibold"
                    style={[labelStyle, { color: active ? nameColors.active : nameColors.other }]}
                >
                    {username ?? ''}
                </Text>
                {selectedCount > 1 ? (
                    // Literal colours: the table's palette doesn't follow the app's colours.
                    <Pill
                        colors={{ background: '#2563eb', text: '#ffffff' }}
                        accessibilityLiveRegion="polite"
                        style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}
                        textStyle={{ fontSize: 12, fontWeight: '700' }}
                    >
                        {i18n.t('game.selected', { count: selectedCount })}
                    </Pill>
                ) : null}
            </View>
        </Pressable>
    );
}

export default YouBadge;
