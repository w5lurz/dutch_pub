import { stackOffset } from '../hand/TableStacks';
import { CARD_GAP, useCardSize, type CardSize } from './useCardSize';

/** Width of `count` table stacks (`TableStacks`) of `size` in a row. */
export function useTableStacksWidth(size: CardSize, count = 3): number {
    const { width } = useCardSize(size);
    return count * (width + stackOffset(width)) + Math.max(0, count - 1) * CARD_GAP;
}
