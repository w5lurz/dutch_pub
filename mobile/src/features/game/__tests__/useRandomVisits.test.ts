import { act, renderHook } from '@testing-library/react-native';

import { useRandomVisits } from '../hooks/useRandomVisits';

// With Math.random fixed at 0.5: the first visit after 2 s, the next 6 s after one left.
const TIMING = { first: { min: 1000, max: 3000 }, next: { min: 4000, max: 8000 } };

type Visit = { duration: number; n: number; kind?: string };

/** A plan that numbers its visits, each lasting half a second. */
function counting(label = 'a') {
    let n = 0;
    return jest.fn((kind?: string): Visit & { label: string } => ({ duration: 500, n: n++, kind, label }));
}

describe('useRandomVisits', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(Math, 'random').mockReturnValue(0.5);
    });
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('sends the first visit after the first wait, the next one after the pause', async () => {
        const plan = counting();
        const { result } = await renderHook(() => useRandomVisits(plan, TIMING));
        await act(() => jest.advanceTimersByTime(1999));
        expect(result.current.visit).toBeNull();
        await act(() => jest.advanceTimersByTime(1));
        expect(result.current.visit).toMatchObject({ n: 0 });
        // Gone after its duration.
        await act(() => jest.advanceTimersByTime(500));
        expect(result.current.visit).toBeNull();
        await act(() => jest.advanceTimersByTime(5999));
        expect(result.current.visit).toBeNull();
        await act(() => jest.advanceTimersByTime(1));
        expect(result.current.visit).toMatchObject({ n: 1 });
    });

    it('visitNow comes at once, with its kind, in place of the wait', async () => {
        const plan = counting();
        const { result } = await renderHook(() => useRandomVisits<Visit, string>(plan, TIMING));
        await act(() => result.current.visitNow('bee'));
        expect(result.current.visit).toMatchObject({ n: 0, kind: 'bee' });
        await act(() => jest.advanceTimersByTime(500));
        expect(result.current.visit).toBeNull();
        // The first wait was replaced: nothing comes at 2 s, the next one 6 s after it left.
        await act(() => jest.advanceTimersByTime(5999));
        expect(plan).toHaveBeenCalledTimes(1);
        await act(() => jest.advanceTimersByTime(1));
        expect(result.current.visit).toMatchObject({ n: 1, kind: undefined });
    });

    it('plans with the latest plan without restarting the wait', async () => {
        const first = counting('first');
        const second = counting('second');
        const { result, rerender } = await renderHook(({ plan }: { plan: typeof first }) => useRandomVisits(plan, TIMING), {
            initialProps: { plan: first },
        });
        await act(() => jest.advanceTimersByTime(1000));
        await rerender({ plan: second });
        await act(() => jest.advanceTimersByTime(1000));
        expect(first).not.toHaveBeenCalled();
        expect(result.current.visit).toMatchObject({ label: 'second' });
    });

    it('stops on unmount', async () => {
        const plan = counting();
        const { result, unmount } = await renderHook(() => useRandomVisits<Visit, string>(plan, TIMING));
        const { visitNow } = result.current;
        await unmount();
        visitNow('bee');
        await act(() => jest.advanceTimersByTime(60000));
        expect(plan).not.toHaveBeenCalled();
    });
});
