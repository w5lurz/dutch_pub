import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';

import type { SeatPosition } from '../logic/seats';
import { BADGE_ROOM } from './seatConstants';

/** How a seat is laid out, by where it sits (`Seat` picks one). */
export type SeatLayoutKind = 'small' | 'compactTop' | 'top' | 'sidePortrait' | 'sideWide';

/** The pieces of a seat, built by `Seat`, that a layout places. */
export type SeatParts = {
    avatar: ReactNode;
    name: ReactNode;
    awayTag: ReactNode;
    calledTag: ReactNode;
    /** The hand: a fan of backs, or a small seat's one numbered back. */
    hand: ReactNode;
    stacks: ReactNode;
    position: SeatPosition;
    /** A small or side seat's fixed width. */
    width: number;
};

const badgeRoom = { marginBottom: BADGE_ROOM };

/** A side seat's avatar, name and tags, one under the other. */
const sideHeader = ({ avatar, name, awayTag, calledTag, width }: SeatParts) => (
    <View className="items-center gap-0.5" style={{ width }}>
        {avatar}
        {name}
        {awayTag}
        {calledTag}
    </View>
);

/**
 * The seat layouts. Plain functions returning the seat's views, called by `Seat` (not rendered as
 * components): every layout then gives one tree of views, and switching between them (the window
 * resized, the phone turned) reuses the views they share, as when they were branches of `Seat`.
 * As components, each switch would build the seat anew and its cards would fade in again.
 */
export const SEAT_LAYOUTS: Record<SeatLayoutKind, (parts: SeatParts) => ReactElement> = {
    // A table of 5+: upright and narrow (the stacks' width): avatar and hand count, the name, the stacks.
    small: ({ avatar, name, awayTag, calledTag, hand, stacks, width }) => (
        <View className="items-center gap-1" style={{ width }}>
            <View className="flex-row items-center gap-1.5" style={badgeRoom}>
                {avatar}
                {hand}
                {calledTag}
            </View>
            {name}
            {awayTag}
            {stacks}
        </View>
    ),
    // A top seat in a short window, one row: avatar over the name, then the hand and the stacks.
    compactTop: ({ avatar, name, awayTag, calledTag, hand, stacks }) => (
        <View className="flex-row items-center gap-2">
            <View className="items-center gap-0.5">
                {avatar}
                {name}
                {awayTag}
                {calledTag}
            </View>
            {hand}
            {stacks}
        </View>
    ),
    // Top seats: avatar and name, then the hand and the stacks (side by side when alone at the top,
    // one above the other in the narrower top-left / top-right seats).
    top: ({ avatar, name, awayTag, calledTag, hand, stacks, position }) => (
        <View className="items-center gap-1">
            <View className="flex-row items-center gap-1.5" style={badgeRoom}>
                {avatar}
                {name}
                {calledTag}
            </View>
            {awayTag}
            <View className={`items-center gap-2 ${position === 'top' ? 'flex-row' : ''}`}>
                {hand}
                {stacks}
            </View>
        </View>
    ),
    // A side seat in portrait: a narrow column at the screen edge.
    sidePortrait: parts => (
        <View className="items-center gap-1.5" style={{ width: parts.width }}>
            {sideHeader(parts)}
            {parts.hand}
            {parts.stacks}
        </View>
    ),
    // A side seat in a wide window: a row, the stacks nearest the centre.
    sideWide: parts => (
        <View className={`items-center gap-2 ${parts.position === 'left' ? 'flex-row' : 'flex-row-reverse'}`}>
            {sideHeader(parts)}
            {parts.hand}
            {parts.stacks}
        </View>
    ),
};
