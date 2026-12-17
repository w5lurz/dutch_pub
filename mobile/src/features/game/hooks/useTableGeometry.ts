import { useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Game } from '@dutch-pub/shared';

import { tableLayout, type CardSize } from './useCardSize';
import { CALLED_RISE, useSmallSeatWidth } from '../seats/Seat';
import { CROWDED_OPPONENTS, seatPositions, WIDE_SPOTS, type SeatSpot } from '../logic/seats';

/** Below this window height your hand covers half of your table stacks (a phone turned sideways). */
const SHORT_HEIGHT = 600;
/** Below this window height the portrait pile column uses smaller cards (it stacks three cards). */
const COLUMN_SHORT_HEIGHT = 800;
/** Portrait side seats' distance from the screen's edges (share of its width); 5+ players: nearer. */
const SIDE_PADDING = 0.1;
const CROWDED_SIDE_PADDING = 0.025;
/** 5+ players sideways: the seats' least distance from the screen's edges (dp, beside a camera cut-out). */
const WIDE_CROWDED_EDGE = 8;
/** 5+ players sideways: the piles start below this share of the screen's height (below the top seats). */
const WIDE_TOP_BAND = 0.35;
/** 5+ players: the gap between the seats down a side (portrait, sideways). */
const CROWDED_SEAT_GAP = 10;
/** Portrait, 5+ players: the gap between two seats down a side (6-7 players; three keep the normal gap). */
const CROWDED_PAIR_GAP = 40;
/** Portrait, 5+ players: two top seats come this far down onto the table (share of the screen's height). */
const CROWDED_TOP_DROP = 0.04;
/** Portrait, 5 players: the single side seats sit this much below the middle (share of the screen's height): about the table's middle (0.2 until 2026-12-03 was too near you). */
const CROWDED_SIDE_DROP = 0.06;
/** The table menu's button (`TableMenu`, 40dp): its distance from the safe area's top and left edges. */
export const MENU_TOP = 6;
export const MENU_LEFT = 8;
/**
 * Portrait with a top-left seat (2, 4, 6 players) and the table menu shown: the top row starts this
 * far in (dp), right of the menu's button and a small gap, so no seat sits under the button (a long
 * name put the top-left avatar under it). The other side gets the same, so the top seats stay
 * centred over the table (with room on the left only, the right seat's cards ran off the table).
 */
export const MENU_ROOM = MENU_LEFT + 40 + 4;
/** Portrait, two seats side by side at the top (3 players): the least gap between them (dp). */
const TOP_PAIR_GAP = 8;

type TableGeometryOptions = {
    game: Game;
    username?: string;
    /** Turn order of all players (you included); see `GameTableProps.playerOrder`. */
    playerOrder?: readonly string[];
    /** Whether the owner's table menu is shown in the top-left corner. */
    menu: boolean;
};

/**
 * Where everything sits on the table, from the window's size and shape (`tableLayout`) and the
 * number of players: who sits where (`seats`, see `seatPositions`), the seats' spacing, and the
 * piles' size. Sideways with 5+ players the seats' layer is measured (`onSeatLayer`).
 */
export function useTableGeometry({ game, username, playerOrder, menu }: TableGeometryOptions) {
    const window = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const layout = tableLayout(window);
    const short = window.height < SHORT_HEIGHT;

    // Seats: the known turn order (only players still in the game), then anyone missing from it.
    const opponentNames = Object.keys(game.opponents);
    const known = (playerOrder ?? []).filter(name => name === username || name in game.opponents);
    const order = [...known, ...opponentNames.filter(name => !known.includes(name))];
    const seats = seatPositions(order, username, layout);

    // 5+ players: small seats, several down each side.
    const crowded = seats.length >= CROWDED_OPPONENTS;
    // Seats down each side; more than one with 7-8 players sideways, 6-8 upright.
    const sideCount = seats.filter(seat => seat.position === 'left').length;
    const portraitCrowded = crowded && layout === 'portrait';
    // Sideways, 5+ players: every seat at its own spot (`WIDE_SPOTS`).
    const wideSpots = crowded && layout === 'wide' ? WIDE_SPOTS[seats.length] : undefined;
    // Portrait, 5+ players: the side columns. Two seats a side stand further apart; a single one sits
    // lower, toward you (5 players).
    const sideColumnStyle = !portraitCrowded
        ? undefined
        : sideCount === 1
          ? { transform: [{ translateY: Math.round(window.height * CROWDED_SIDE_DROP) }] }
          : { gap: sideCount === 2 ? CROWDED_PAIR_GAP : CROWDED_SEAT_GAP };
    // Portrait, 5 or 7 players: the two top seats a bit lower, onto the table.
    const topDrop = portraitCrowded && seats.some(seat => seat.position === 'top-left') ? Math.round(window.height * CROWDED_TOP_DROP) : 0;
    const smallSeatWidth = useSmallSeatWidth();
    // Portrait, the table menu over the top-left corner: the top row starts right of its button.
    const menuRoom = menu && layout === 'portrait' && seats.some(seat => seat.position === 'top-left');
    // Portrait, two seats at the top (3 players): each gets at most half the row (its padding and a gap
    // taken off), so two long names end in "…" instead of the seats running into each other or off the screen.
    const topPairWidth =
        layout === 'portrait' && !crowded && seats.some(seat => seat.position === 'top-left')
            ? Math.floor((window.width - insets.left - insets.right - (menuRoom ? 2 * MENU_ROOM : 16) - TOP_PAIR_GAP) / 2)
            : undefined;
    // Sideways, 5+ players: a seat's place, from the screen's real edges (the safe-area padding undone),
    // kept clear of a camera cut-out at the sides.
    // The seats' layer is measured: on Android the window can be narrower than the screen the table is
    // drawn on (a camera cut-out, the status bar), and shares of the window put the seats off-centre.
    const [seatLayer, setSeatLayer] = useState<{ width: number; height: number } | null>(null);
    const onSeatLayer = (event: LayoutChangeEvent) => {
        const { width, height } = event.nativeEvent.layout;
        if (width !== seatLayer?.width || height !== seatLayer?.height) setSeatLayer({ width, height });
    };
    const tableWidth = seatLayer?.width ?? window.width;
    const tableHeight = seatLayer?.height ?? window.height;
    // The top seats stay below the status bar, with room for a "Called" tag over the avatars.
    const spotStyle = ([x, top]: SeatSpot): ViewStyle => {
        const margin = Math.max(insets.left, insets.right) + WIDE_CROWDED_EDGE;
        const left = Math.round(x * tableWidth - smallSeatWidth / 2);
        return {
            position: 'absolute',
            top: Math.max(insets.top + CALLED_RISE, Math.round(top * tableHeight)),
            left: Math.min(tableWidth - margin - smallSeatWidth, Math.max(margin, left)),
        };
    };
    // Sideways, 5+ players: the seats have their own spots; the piles start under the top ones.
    const topBand = Math.max(0, Math.round(tableHeight * WIDE_TOP_BAND) - insets.top);
    const hasSides = seats.some(seat => seat.position === 'left' || seat.position === 'right');
    // Portrait side columns: in from the screen's edges, onto the table (its rim is a few percent
    // in). Small seats (5+ players) stay nearer the edges: the piles need the middle.
    const sidePadding = Math.round(window.width * (crowded ? CROWDED_SIDE_PADDING : SIDE_PADDING));
    // Portrait with seats beside the piles (4 players): the piles stand in a column between the
    // side seats (at the table's edges), so they need little width.
    const pilesColumn = layout === 'portrait' && hasSides;
    // Smaller piles on a short window (your bigger hand needs the height, e.g. a phone turned
    // sideways); the column (three cards high) is smaller still unless the window is tall.
    // Sideways with 5+ players: smaller piles, so they fit between the top seats and your cards.
    // Portrait with only top seats (2-3 players): the middle of the table has room, so the piles and
    // your table stacks are 10% bigger.
    const roomy = layout === 'portrait' && !hasSides && !crowded && !short;
    const pileSize: CardSize = pilesColumn || wideSpots ? (short || window.height < COLUMN_SHORT_HEIGHT ? 'sm' : 'md') : short ? 'md' : roomy ? 'xl' : 'lg';

    return {
        window,
        insets,
        layout,
        short,
        order,
        seats,
        crowded,
        wideSpots,
        sideColumnStyle,
        topDrop,
        menuRoom,
        topPairWidth,
        onSeatLayer,
        spotStyle,
        topBand,
        hasSides,
        sidePadding,
        pilesColumn,
        roomy,
        pileSize,
    };
}

export type TableGeometry = ReturnType<typeof useTableGeometry>;
