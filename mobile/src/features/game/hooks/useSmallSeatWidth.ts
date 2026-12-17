import { useTableStacksWidth } from './useTableStacksWidth';
import { SEAT_SIZES } from '../seats/seatConstants';

/** Width of a small seat (5+ players): its three table stacks side by side. */
export function useSmallSeatWidth(): number {
    return useTableStacksWidth(SEAT_SIZES.small.stacks, 3);
}
