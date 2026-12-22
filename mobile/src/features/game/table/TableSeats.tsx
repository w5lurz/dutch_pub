import type { ReactNode, RefObject } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { Game } from '@dutch-pub/shared';

import { i18n } from '@/i18n';

import type { ViewRef } from '../cards/CardDrag';
import { MENU_ROOM, type TableGeometry } from '../hooks/useTableGeometry';
import type { SeatAssignment, SeatPosition } from '../logic/seats';
import { Seat } from '../seats/Seat';

type TableSeatsProps = {
    game: Game;
    geometry: TableGeometry;
    /** Swap phase: the seats show who is ready instead of who is on turn. */
    swapPhase: boolean;
    secondsLeft: number | null;
    /** The bot thinking about its move (a bubble at its seat). */
    thinking: string | null;
    avatars?: Readonly<Record<string, string | null | undefined>>;
    /** Every seat registers its view here (measured for the winner's shot glass). */
    seatRefs: RefObject<Map<string, ViewRef>>;
    /** The piles (or the swap panel): in the middle row, between the side seats when there are any. */
    children: ReactNode;
};

/**
 * The opponents' seats around the table and the piles between them (see `useTableGeometry` for
 * where they go). Your own board comes below, from `GameTable`.
 */
export function TableSeats({ game, geometry, swapPhase, secondsLeft, thinking, avatars, seatRefs, children: piles }: TableSeatsProps) {
    const { window, insets, layout, short, seats, crowded, wideSpots, sideColumnStyle, topDrop, menuRoom, topPairWidth } = geometry;
    const { onSeatLayer, spotStyle, topBand, hasSides, sidePadding } = geometry;
    // Play goes up the left side: the first left seat is the lowest (drawn last).
    const leftUpward = [...seats].reverse();
    const renderSeat = (seat: SeatAssignment, style?: StyleProp<ViewStyle>) => (
        // Measured for the winner's shot glass.
        <View
            key={seat.name}
            pointerEvents="box-none"
            collapsable={false}
            style={style}
            ref={view => {
                if (view) seatRefs.current.set(seat.name, view);
                else seatRefs.current.delete(seat.name);
            }}
        >
            <Seat
                name={seat.name}
                opponent={swapPhase || game.pickedUp ? { ...game.opponents[seat.name], active: false } : game.opponents[seat.name]}
                ready={swapPhase ? !!game.opponents[seat.name].ready : undefined}
                secondsLeft={secondsLeft}
                // Called by an Ace (shown while they are on turn): everyone sees who must lay a magic card.
                called={!game.blindMiss && game.call?.target === seat.name}
                thinking={thinking === seat.name}
                position={seat.position}
                layout={layout}
                avatarId={avatars?.[seat.name]}
                // A phone turned sideways: the top seat in one row, close to the table's edge.
                compact={layout === 'wide' && short}
                small={crowded}
                maxWidth={seat.position === 'top-left' || seat.position === 'top-right' ? topPairWidth : undefined}
            />
        </View>
    );
    const seatAt = (position: SeatPosition) =>
        (position === 'left' ? leftUpward : seats).filter(seat => seat.position === position).map(seat => renderSeat(seat));

    return (
        <>
            {/* Seats placed on their own (sideways): drawn first, under everything else, so the
            call banner and the turn pill (with the piles) are drawn over the top seats' cards. */}
            {wideSpots ? (
                // Sideways, 5+ players: every seat at its spot around the table, measured from the screen's real edges.
                <View
                    pointerEvents="box-none"
                    className="absolute"
                    style={{ top: -insets.top, bottom: -insets.bottom, left: -insets.left, right: -insets.right }}
                    onLayout={onSeatLayer}
                    accessibilityLabel={i18n.t('game.opponents', { count: seats.length })}
                >
                    {seats.map((seat, i) => renderSeat(seat, spotStyle(wideSpots[i])))}
                </View>
            ) : layout === 'wide' && hasSides ? (
                // Wide: the side seats at the edges, centred on the whole screen (the safe-area padding
                // undone), so they stay put while your hand grows or shrinks and sit at the table's middle.
                // Measured from the screen's real edges (the safe-area padding undone on all sides), with the
                // same margin left and right: a camera cut-out on one side made the seats lopsided.
                <View
                    pointerEvents="box-none"
                    className="absolute flex-row items-center justify-between"
                    style={{
                        top: -insets.top,
                        bottom: -insets.bottom,
                        left: -insets.left,
                        right: -insets.right,
                        paddingHorizontal: Math.max(insets.left, insets.right) + Math.round(window.width * 0.012),
                    }}
                >
                    <View pointerEvents="box-none">{seatAt('left')}</View>
                    <View pointerEvents="box-none">{seatAt('right')}</View>
                </View>
            ) : null}

            {wideSpots ? (
                // Sideways, 5+ players: the seats have their own spots (below); the piles start under the top ones.
                <View style={{ height: topBand }} />
            ) : (
                <View
                    className={`flex-row items-start justify-around px-2 ${layout === 'wide' && short ? 'pt-2' : 'pt-1'}`}
                    style={[topDrop > 0 ? { marginTop: topDrop } : undefined, menuRoom ? { paddingHorizontal: MENU_ROOM } : undefined]}
                    accessibilityLabel={i18n.t('game.opponents', { count: seats.length })}
                >
                    {seatAt('top-left')}
                    {seatAt('top')}
                    {seatAt('top-right')}
                </View>
            )}

            {/* minHeight 0: the row may get shorter than the side seats; they then reach down beside
            your cards (which are centred), and your hand always stays fully on screen. */}
            {layout === 'portrait' && hasSides ? (
                // The side seats at the table's edges, the pile column in the middle.
                // In from the screen's edges, onto the table (its rim is a few percent in), the same on both sides.
                <View
                    className="flex-1 flex-row items-center justify-between"
                    style={{ minHeight: 0, paddingHorizontal: sidePadding }}
                >
                    <View style={sideColumnStyle}>{seatAt('left')}</View>
                    {/* Drawn over the side seats: a call banner wider than this column (the right column comes later), and while swapping the wider swap panel. */}
                    <View className="flex-1 items-center" style={{ minWidth: 0, zIndex: swapPhase ? 2 : 1, elevation: swapPhase ? 2 : 0 }}>
                        {piles}
                    </View>
                    <View style={sideColumnStyle}>{seatAt('right')}</View>
                </View>
            ) : (
                // While swapping, drawn above your board: on a short window the panel may reach over
                // it, and its Ready button must stay tappable.
                <View
                    className="flex-1 items-center justify-center"
                    style={{ minHeight: 0, zIndex: swapPhase ? 2 : 0, elevation: swapPhase ? 2 : 0 }}
                >
                    {piles}
                </View>
            )}
        </>
    );
}
