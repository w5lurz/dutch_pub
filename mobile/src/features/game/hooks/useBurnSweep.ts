import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Cards, TCard } from '@dutch-pub/shared';
import { useReducedMotion } from 'react-native-reanimated';

import { measure, type Rect, type ViewRef } from '../cards/CardDrag';
import { useCardSize, type CardSize } from './useCardSize';

/** A burn sweep under way: the burnt card, where it starts (in the pile area) and how far it goes. */
export type Sweep = { key: number; card: TCard; x: number; y: number; dx: number; dy: number };

/**
 * The burn sweep: when the burnt pile grows, its newest card (`burntCards[0]`) sweeps over from
 * the laid pile (`laidRef`, the drop zone) onto the burnt heap (`burntRef`). The piles are
 * measured after each change, ready for the next burn. Nothing sweeps with "reduce motion".
 * Set `areaRef` to the pile area (the sweep's position is relative to it) and `burntRef` to the
 * burnt heap; draw `BurnSweep` for `sweep` while it is set, and call `endSweep` when it is done.
 */
export function useBurnSweep({
    burntCards,
    size,
    column,
    laidRef,
}: {
    burntCards: Cards | null;
    size: CardSize;
    /** The piles are laid out in a column: measured again when it changes. */
    column: boolean;
    laidRef: RefObject<ViewRef | null>;
}) {
    const burnt = burntCards?.length ?? 0;
    const still = useReducedMotion();
    const { width: cardWidth, height: cardHeight } = useCardSize(size);
    const areaRef = useRef<ViewRef | null>(null);
    const burntRef = useRef<ViewRef | null>(null);
    const rects = useRef<{ area: Rect | null; laid: Rect | null; heap: Rect | null }>({ area: null, laid: null, heap: null });
    const [sweep, setSweep] = useState<Sweep | null>(null);
    const endSweep = useCallback(() => setSweep(null), []);
    const lastBurnt = useRef(burnt);
    useEffect(() => {
        const { area, laid, heap } = rects.current;
        const grew = burnt > lastBurnt.current;
        lastBurnt.current = burnt;
        if (grew && !still && burntCards?.[0] && area && laid && heap) {
            const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
            const from = centre(laid);
            const to = centre(heap);
            setSweep({
                key: burnt,
                card: burntCards[0],
                // Card-sized, centred on the laid pile (the drop zone adds a border and padding).
                x: from.x - area.x - cardWidth / 2,
                y: from.y - area.y - cardHeight / 2,
                dx: to.x - from.x,
                dy: to.y - from.y,
            });
        }
        let cancelled = false;
        Promise.all([measure(areaRef.current), measure(laidRef.current), measure(burntRef.current)]).then(
            ([areaRect, laidRect, heapRect]) => {
                if (!cancelled) rects.current = { area: areaRect, laid: laidRect, heap: heapRect };
            },
        );
        return () => {
            cancelled = true;
        };
    }, [burnt, burntCards, still, laidRef, cardWidth, cardHeight, column]);
    return { areaRef, burntRef, sweep, endSweep };
}
