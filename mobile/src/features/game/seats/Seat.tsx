import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { Opponent } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { Rotated } from '@/components/ui';

import { useCardSize, type TableLayout } from '../hooks/useCardSize';
import { useSmallSeatWidth } from '../hooks/useSmallSeatWidth';
import { isCloseToWinning } from '../logic/closeToWinning';
import { HandCount } from './HandCount';
import { HandFan } from './HandFan';
import type { SeatPosition } from '../logic/seats';
import { AWAY_OPACITY, BADGE_ROOM, SEAT_SIZES } from './seatConstants';
import { SeatAvatar } from './SeatAvatar';
import { SEAT_LAYOUTS, type SeatLayoutKind } from './seatLayouts';
import { AwayTag, CalledTag } from './SeatTags';
import { stackOffset, TableStacks, tableSpots } from '../hand/TableStacks';
import { useTableStacksWidth } from '../hooks/useTableStacksWidth';
import { useTableTheme } from '../theme/tableTheme';
import { TurnCountdown } from '../hud/TurnCountdown';

// Still imported from here by `GameTable`, which is being split at the same time: switch it to the
// new homes (`./seatConstants`, `../hooks/useSmallSeatWidth`) and drop these two lines.
export { CALLED_RISE } from './seatConstants';
export { useSmallSeatWidth } from '../hooks/useSmallSeatWidth';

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
 * An opponent's seat at the table: avatar (green glow while on turn), name, their hand as
 * a fan of card backs ("×N" only when it is too long to fit), and their table stacks.
 * Left and right seats turn their cards toward the centre, as if the player sat there;
 * text stays upright. Seats have no background: they sit directly on the table. A player whose
 * app isn't connected (`away`) is faded, with a "Not here" tag. Where the pieces go depends on
 * where the seat sits (`SEAT_LAYOUTS`).
 */
export function Seat({ name, opponent, position, layout, avatarId, avatar, compact = false, ready, secondsLeft, called: calledProp = false, thinking = false, small = false, maxWidth }: SeatProps) {
    const { labelStyle, nameColors } = useTableTheme();
    // Small seats are upright wherever they sit: laid out like a top seat.
    const side = !small && (position === 'left' || position === 'right');
    const sizes = SEAT_SIZES[small ? 'small' : side ? (layout === 'portrait' ? 'sidePortrait' : 'side') : 'top'];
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
    // The room for the badge goes right under the avatar: between it and the name where the name
    // is under it (compact and side seats), under the whole row where they sit side by side.
    const nameUnder = !small && (side || compact);
    const avatarView = (
        <View style={[dim, nameUnder ? { marginBottom: BADGE_ROOM } : undefined]}>
            <SeatAvatar name={name} active={active} size={avatarSize} avatarId={avatarId} avatar={avatar} danger={danger} called={called} badge={countdown} />
        </View>
    );
    // A small seat has no room for a fan: one numbered back.
    const hand = (
        <View style={dim}>
            {small ? <HandCount count={opponent.hand} size={sizes.stacks} /> : <HandFan count={opponent.hand} fit={sizes.fit} rotate={rotate} />}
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

    const kind: SeatLayoutKind = small ? 'small' : !side ? (compact ? 'compactTop' : 'top') : layout === 'portrait' ? 'sidePortrait' : 'sideWide';
    return SEAT_LAYOUTS[kind]({
        avatar: avatarView,
        name: nameText,
        // "Not here" stays under the name (it doesn't come and go with the turns); "Called" lies over the avatar row.
        awayTag: away ? <AwayTag /> : null,
        calledTag: called ? <CalledTag /> : null,
        hand,
        stacks,
        position,
        width: small ? smallWidth : sideWidth,
    });
}

export default Seat;
