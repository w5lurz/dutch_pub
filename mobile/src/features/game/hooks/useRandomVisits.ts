import { useEffect, useRef, useState } from 'react';

import { between, type Range } from '../logic/random';

/** When the first visit comes, and the pause after one left before the next. */
export type VisitTiming = { first: Range; next: Range };

/**
 * One random visitor at a time, now and then (the moth by night, the bees and butterflies by
 * day): the first comes `timing.first` after mount, each next one `timing.next` after the last
 * one left. `plan` makes a visit, which lasts its `duration`; it gets a `kind` only when
 * `visitNow` was given one. The schedule starts once: a new `plan` (e.g. after the window was
 * resized) is used for the next visit without restarting the wait. Unmounting stops it.
 */
export function useRandomVisits<V extends { duration: number }, K = never>(plan: (kind?: K) => V, timing: VisitTiming) {
    const [visit, setVisit] = useState<V | null>(null);
    // The latest plan and timing for the next visit, without restarting the schedule when they change.
    const latest = useRef({ plan, timing });
    useEffect(() => {
        latest.current = { plan, timing };
    }, [plan, timing]);

    // The running schedule's "come now", for `visitNow`; null once unmounted.
    const come = useRef<((kind?: K) => void) | null>(null);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        const start = (kind?: K) => {
            // A visit called in early replaces the wait (or the visit) that was running.
            clearTimeout(timer);
            const next = latest.current.plan(kind);
            setVisit(next);
            timer = setTimeout(() => {
                setVisit(null);
                timer = setTimeout(() => start(), between(latest.current.timing.next));
            }, next.duration);
        };
        timer = setTimeout(() => start(), between(latest.current.timing.first));
        come.current = start;
        return () => {
            clearTimeout(timer);
            come.current = null;
        };
    }, []);

    // Stable (it depends on nothing, so React Compiler keeps one copy), so a caller can register
    // it once (the dev table's "summon" buttons).
    const visitNow = (kind?: K) => come.current?.(kind);
    return { visit, visitNow };
}
