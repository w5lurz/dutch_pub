import type { Rect } from '../cards/CardDrag';
import type { Point } from '../shows/ShotGlass';

/** The shot glass's diameter, and its gap to the winner's seat. */
export const GLASS_SIZE = 52;
const GLASS_GAP = 10;

/**
 * The shot glass's way, in the table's coordinates: from the table's middle to beside the
 * winner's seat `seat` (window coordinates, like `root`), on the side facing the middle (or
 * the right for seats in the middle: the top seat, you), kept on the table.
 */
export function glassPath(root: Rect, seat: Rect): { from: Point; to: Point } {
    const x = seat.x - root.x;
    const y = seat.y - root.y;
    const middle = root.width / 2;
    const toRight = x + seat.width / 2 <= middle + 20;
    const half = GLASS_SIZE / 2;
    const clamp = (value: number, max: number) => Math.min(max - half - 4, Math.max(half + 4, value));
    return {
        from: { x: middle, y: root.height / 2 },
        to: {
            x: clamp(toRight ? x + seat.width + GLASS_GAP + half : x - GLASS_GAP - half, root.width),
            y: clamp(y + seat.height / 2, root.height),
        },
    };
}
