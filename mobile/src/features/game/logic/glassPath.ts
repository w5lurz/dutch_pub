import type { Rect } from '../cards/CardDrag';
import type { Point } from '../shows/ShotGlass';

/** The shot glass's diameter, and its gap to the winner's seat. */
export const GLASS_SIZE = 52;
const GLASS_GAP = 10;
/** The glass keeps this far from the table's edges. */
const EDGE = 4;

type Side = 'right' | 'left' | 'below' | 'above';

/**
 * The sides of a seat to try for the glass, the one facing the table's middle first: below a top
 * seat, toward the middle beside a side seat. Going toward the middle across alone put the
 * top-left seat's glass on its top-right neighbour, who has the other half of the top row.
 */
function sidesFacingMiddle(root: Rect, seat: Rect): Side[] {
    const dx = (root.width / 2 - (seat.x + seat.width / 2)) / root.width;
    const dy = (root.height / 2 - (seat.y + seat.height / 2)) / root.height;
    const across: Side[] = dx >= 0 ? ['right', 'left'] : ['left', 'right'];
    const down: Side[] = dy >= 0 ? ['below', 'above'] : ['above', 'below'];
    return Math.abs(dy) > Math.abs(dx) ? [down[0], across[0], across[1], down[1]] : [across[0], down[0], across[1], down[1]];
}

/** The glass's middle on one side of `seat`, lined up with the middle of `anchor` (the avatar, or the seat). */
function spotAt(side: Side, seat: Rect, anchor: Rect): Point {
    const half = GLASS_SIZE / 2;
    const middle = { x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2 };
    if (side === 'right') return { x: seat.x + seat.width + GLASS_GAP + half, y: middle.y };
    if (side === 'left') return { x: seat.x - GLASS_GAP - half, y: middle.y };
    if (side === 'below') return { x: middle.x, y: seat.y + seat.height + GLASS_GAP + half };
    return { x: middle.x, y: seat.y - GLASS_GAP - half };
}

/** Whether the glass at `spot` would cover part of `rect`. */
function covers(spot: Point, rect: Rect): boolean {
    const half = GLASS_SIZE / 2;
    return spot.x + half > rect.x && spot.x - half < rect.x + rect.width && spot.y + half > rect.y && spot.y - half < rect.y + rect.height;
}

type GlassPathOptions = {
    /** The other seats: the glass doesn't land on them. */
    others?: readonly Rect[];
    /** The winner's avatar, inside `seat`: the glass lines up with it (under it below a top seat). */
    avatar?: Rect | null;
    /** `seat` is your avatar and name: the glass goes to their right (left if a seat is there). */
    beside?: boolean;
    /** The win banner's band across the table: drawn over the glass, so the glass keeps out of it. */
    banner?: Rect | null;
};

/**
 * The shot glass's way, in the table's coordinates: from the table's middle to the winner's seat
 * `seat` (window coordinates, like `root`, `others`, `avatar` and `banner`), kept on the table. An
 * opponent's glass goes just outside their seat (which holds no cards by then) on the side facing
 * the table's middle, lined up with their avatar, or else the next side clear of the other seats,
 * so it never lands on a neighbour.
 */
export function glassPath(root: Rect, seat: Rect, { others = [], avatar, beside = false, banner }: GlassPathOptions = {}): { from: Point; to: Point } {
    const local = (rect: Rect) => ({ ...rect, x: rect.x - root.x, y: rect.y - root.y });
    const target = local(seat);
    const anchor = avatar ? local(avatar) : target;
    const neighbours = others.map(local);
    const band = banner ? local(banner) : null;
    const half = GLASS_SIZE / 2;
    const clamp = (value: number, max: number) => Math.min(max - half - EDGE, Math.max(half + EDGE, value));
    const onTable = (spot: Point): Point => ({ x: clamp(spot.x, root.width), y: clamp(spot.y, root.height) });
    // Out from under the banner, to its nearer edge: only when every side of the seat is under it.
    const outOfBanner = (spot: Point): Point => {
        if (!band || !covers(spot, band)) return spot;
        const above = band.y - half - EDGE;
        const below = band.y + band.height + half + EDGE;
        return onTable({ x: spot.x, y: spot.y - above < below - spot.y ? above : below });
    };
    const free = (spot: Point) => !neighbours.some(rect => covers(spot, rect));
    const sides: Side[] = beside ? ['right', 'left'] : sidesFacingMiddle(root, target);
    const spots = sides.map(side => onTable(spotAt(side, target, anchor)));
    return {
        from: { x: root.width / 2, y: root.height / 2 },
        // A side seat's avatar can sit behind the banner: then a side of the seat out of its band.
        to:
            spots.find(spot => free(spot) && !(band && covers(spot, band))) ??
            spots.map(outOfBanner).find(free) ??
            outOfBanner(spots[0]),
    };
}
