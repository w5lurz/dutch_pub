import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { Cards, TCard } from '@dutch-pub/shared';

import { setLanguageChoice } from '@/i18n';

import { CardDragProvider } from '../cards/CardDrag';
import { mirroredCard, mirrorLabel, mirrorRun } from '../logic/mirror';
import { PEEK_REACH, rubberBand } from '../pile/MirrorPeek';
import { PileArea } from '../pile/PileArea';
import { TableThemeProvider } from '../theme/tableTheme';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

const eight = (color = 'hearts'): TCard => ({ name: 'Mirror', value: 0, color, isMagicCard: true });
const seven: TCard = { name: '7', value: 7, color: 'clubs' };
const queen: TCard = { name: 'Q', value: 12, color: 'spades' };
const five: TCard = { name: '5', value: 5, color: 'hearts' };

describe('the run of 8s on top of the pile', () => {
    it('counts the 8s on top and finds the card they mirror', () => {
        expect(mirrorRun([eight(), seven])).toBe(1);
        expect(mirrorRun([eight(), eight('spades'), eight('clubs'), queen])).toBe(3);
        expect(mirroredCard([eight(), eight('spades'), queen, eight('clubs'), five])).toBe(queen);
        // An 8 further down doesn't count: only the run on top.
        expect(mirrorRun([seven, eight()])).toBe(0);
        expect(mirroredCard([seven, eight()])).toBeNull();
        // Only 8s: nothing to mirror (anything goes).
        expect(mirrorRun([eight(), eight('spades')])).toBe(2);
        expect(mirroredCard([eight(), eight('spades')])).toBeNull();
        expect(mirrorRun(null)).toBe(0);
        expect(mirrorRun([])).toBe(0);
    });

    it('is not fooled by a plain card of value 0 or an 8 that is not magic', () => {
        expect(mirrorRun([{ name: 'Mirror', value: 0, color: 'hearts' }, seven])).toBe(0);
    });

    it('tells screen readers what the 8s are worth', () => {
        expect(mirrorLabel([eight(), seven, five])).toBe('8 (Mirror) on top, worth 7');
        expect(mirrorLabel([eight(), eight('spades'), eight('clubs'), queen])).toBe('3 8s (Mirror) on top, worth Q');
        expect(mirrorLabel([eight()])).toBe('8 (Mirror) with nothing under it: anything goes');
        expect(mirrorLabel([eight(), eight('spades')])).toBe('2 8s (Mirror) with nothing under them: anything goes');
        expect(mirrorLabel([seven, eight()])).toBeUndefined();
    });

    it('says it in the app language', () => {
        setLanguageChoice('hu');
        try {
            expect(mirrorLabel([eight(), seven])).toBe('8-as (Tükör) felül, értéke 7');
            expect(mirrorLabel([eight(), eight('spades'), seven])).toBe('2 db 8-as (Tükör) felül, értékük 7');
        } finally {
            setLanguageChoice('en');
        }
    });
});

describe('rubberBand', () => {
    it('follows the finger at first, then slows down and never goes past the reach', () => {
        const near = rubberBand(5, 0, 100);
        expect(near.x).toBeCloseTo(5, 0);
        const far = rubberBand(1000, 0, 100);
        expect(far.x).toBeLessThanOrEqual(100);
        expect(far.x).toBeGreaterThan(99);
        // Any direction, the same distance.
        const diagonal = rubberBand(-600, 800, 100);
        expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(100 * Math.tanh(10), 3);
        expect(diagonal.x).toBeLessThan(0);
        expect(diagonal.y).toBeGreaterThan(0);
        expect(rubberBand(0, 0, 100)).toEqual({ x: 0, y: 0 });
    });
});

describe('dragging the 8s aside on the laid pile', () => {
    const piles = (laidCards: Cards, onPickUp?: () => void) =>
        render(
            <GestureHandlerRootView>
                <TableThemeProvider>
                    <CardDragProvider>
                        <PileArea deck={10} laidCards={laidCards} burntCards={null} turnOf={null} username="me" onPickUp={onPickUp} />
                    </CardDragProvider>
                </TableThemeProvider>
            </GestureHandlerRootView>,
        );

    // Jest runs Reanimated's native test utils, whose `getAnimatedStyle` takes the element (the
    // package's types are the web stub's, without arguments).
    const animatedStyle = getAnimatedStyle as unknown as (element: unknown) => { transform?: Record<string, number>[] };

    /** The translation of an 8's layer (`depth` 0: the top one). */
    const shift = (depth = 0) => {
        const layer = screen.getByTestId(`mirror-layer-${depth}`, { includeHiddenElements: true });
        const transform = animatedStyle(layer).transform ?? [];
        return Object.assign({ translateX: 0, translateY: 0 }, ...transform) as { translateX: number; translateY: number };
    };
    const topLayerShift = () => shift(0);

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('labels the pile with what the 8 is worth', async () => {
        await piles([eight(), seven, five]);
        expect(screen.getByLabelText('8 (Mirror) on top, worth 7')).toBeTruthy();
        // The card under the 8 is drawn (for the peek).
        expect(screen.getAllByTestId('mirror-peek')).toHaveLength(1);
    });

    it('moves the 8s with the finger, within reach, and springs them back on release', async () => {
        await piles([eight(), eight('spades'), seven]);
        const pan = createGestureController('mirror-peek-pan');
        await act(async () => {
            pan.begin({ x: 10, y: 10 });
            pan.activate({ translationX: 20, translationY: 0 });
            pan.update({ translationX: 40, translationY: 10 });
            jest.advanceTimersByTime(50);
        });
        const moved = topLayerShift();
        expect(moved.translateX).toBeGreaterThan(30);
        expect(moved.translateY).toBeGreaterThan(5);
        // The 8 below follows a little less: the run fans out.
        expect(shift(1).translateX).toBeGreaterThan(20);
        expect(shift(1).translateX).toBeLessThan(moved.translateX);

        // Far away: no farther than the reach (a card width and a bit).
        await act(async () => {
            pan.update({ translationX: 5000, translationY: 0 });
            jest.advanceTimersByTime(50);
        });
        const far = topLayerShift();
        expect(far.translateX).toBeGreaterThan(40);
        expect(far.translateX).toBeLessThan(200 * PEEK_REACH);

        await act(async () => {
            pan.end({ translationX: 5000, translationY: 0 });
            jest.advanceTimersByTime(2000);
        });
        const back = topLayerShift();
        expect(Math.abs(back.translateX)).toBeLessThan(0.5);
        expect(Math.abs(back.translateY)).toBeLessThan(0.5);
    });

    it('a drag changes nothing in the game, and a tap still picks up the glowing pile', async () => {
        const onPickUp = jest.fn();
        await piles([eight(), seven], onPickUp);
        const pan = createGestureController('mirror-peek-pan');
        await act(async () => {
            pan.begin({});
            pan.activate({ translationX: 30, translationY: 0 });
            pan.end({ translationX: 30, translationY: 0 });
            jest.advanceTimersByTime(2000);
        });
        expect(onPickUp).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByRole('button', { name: 'Pick up the pile' }));
        expect(onPickUp).toHaveBeenCalledTimes(1);
    });

    it('without an 8 on top there is nothing to drag and the top card speaks for itself', async () => {
        await piles([seven, eight()]);
        expect(screen.queryByLabelText(/Mirror\) on top/)).toBeNull();
        expect(screen.getByLabelText('7 of clubs')).toBeTruthy();
    });
});
