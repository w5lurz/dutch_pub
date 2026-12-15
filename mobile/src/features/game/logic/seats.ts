import type { TableLayout } from '../hooks/useCardSize';

/** Where an opponent sits around the table, seen from you (you always sit at the bottom). */
export type SeatPosition = 'left' | 'top-left' | 'top' | 'top-right' | 'right';

export type SeatAssignment = { name: string; position: SeatPosition };

/** At least this many opponents (5+ players): smaller seats, several down each side (`Seat`'s `small`). */
export const CROWDED_OPPONENTS = 4;

/** A seat's place on the screen: its centre across and its top, as shares of the screen's width and height. */
export type SeatSpot = readonly [x: number, top: number];

/**
 * Sideways with 5+ players: where each seat sits, in the order of `seatPositions` (clockwise from
 * the player after you). Around the table's rounded ends like at a real table: the first side seat
 * in the middle of the left end, the next one up in the top-left corner, then the top row, and the
 * same mirrored on the right. The top row's seats sit halfway between their neighbours. With 8
 * players the top row sits higher (0.06, was 0.085): on a phone its face-up cards reached down to
 * the call banner and the turn pill (`GameTable` keeps it below the status bar).
 */
export const WIDE_SPOTS: Record<number, readonly SeatSpot[]> = {
    4: [[0.11, 0.38], [0.33, 0.085], [0.67, 0.085], [0.89, 0.38]],
    5: [[0.11, 0.4], [0.2, 0.13], [0.5, 0.085], [0.8, 0.13], [0.89, 0.4]],
    6: [[0.11, 0.4], [0.155, 0.13], [0.35, 0.085], [0.65, 0.085], [0.845, 0.13], [0.89, 0.4]],
    7: [[0.11, 0.4], [0.155, 0.13], [0.33, 0.06], [0.5, 0.06], [0.67, 0.06], [0.845, 0.13], [0.89, 0.4]],
};

/**
 * Seats by number of opponents, in clockwise order (bottom → left → top → right). With several
 * left seats the first sits lowest (play goes up the left side); several right seats go downward.
 */
const SEATS: Record<TableLayout, Record<number, SeatPosition[]>> = {
    portrait: {
        1: ['top'],
        2: ['top-left', 'top-right'],
        3: ['left', 'top', 'right'],
        4: ['left', 'top-left', 'top-right', 'right'],
        5: ['left', 'left', 'top', 'right', 'right'],
        6: ['left', 'left', 'top-left', 'top-right', 'right', 'right'],
        7: ['left', 'left', 'left', 'top', 'right', 'right', 'right'],
    },
    wide: {
        1: ['top'],
        2: ['left', 'right'],
        3: ['left', 'top', 'right'],
        4: ['left', 'top-left', 'top-right', 'right'],
        5: ['left', 'left', 'top', 'right', 'right'],
        6: ['left', 'left', 'top-left', 'top-right', 'right', 'right'],
        7: ['left', 'left', 'top-left', 'top', 'top-right', 'right', 'right'],
    },
};

/**
 * Seats the opponents around the table in turn order, starting with the player after you,
 * so play goes clockwise like at a real table (you sit at the bottom):
 *
 * | Players | Portrait                          | Wide                                  |
 * |---------|-----------------------------------|---------------------------------------|
 * | 2       | top                               | top                                   |
 * | 3       | top-left, top-right               | left, right                           |
 * | 4       | left, top, right                  | left, top, right                      |
 * | 5       | left, top-left, top-right, right  | left, top-left, top-right, right      |
 * | 6       | 2 left, top, 2 right              | 2 left, top, 2 right                  |
 * | 7       | 2 left, top-left, top-right, 2 right | 2 left, top-left, top-right, 2 right |
 * | 8       | 3 left, top, 3 right              | 2 left, top-left, top, top-right, 2 right |
 *
 * `playerOrder` is the turn order of all players (you included). If `me` is not in it,
 * the order is taken as starting after you. More than 7 opponents (not possible) fill the
 * top between left and right.
 */
export function seatPositions(playerOrder: readonly string[], me: string | undefined, layout: TableLayout): SeatAssignment[] {
    const unique = playerOrder.filter((name, i) => playerOrder.indexOf(name) === i);
    const myIndex = me === undefined ? -1 : unique.indexOf(me);
    const opponents = myIndex < 0 ? unique : [...unique.slice(myIndex + 1), ...unique.slice(0, myIndex)];
    const count = opponents.length;
    const positions: SeatPosition[] =
        SEATS[layout][count] ?? (count === 0 ? [] : ['left', ...Array<SeatPosition>(Math.max(0, count - 2)).fill('top'), 'right']);
    return opponents.map((name, i) => ({ name, position: positions[i] }));
}
