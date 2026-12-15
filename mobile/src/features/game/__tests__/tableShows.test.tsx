import { act, render, renderHook, screen } from '@testing-library/react-native';
import type { Game } from '@dutch-pub/shared';

import { useBigPickUp } from '../hooks/useBigPickUp';
import { bigPickUp } from '../logic/bigPickUp';
import { glassPath } from '../logic/glassPath';
import { Librarian, LIBRARIAN_MS } from '../shows/Librarian';
import { ShotGlass } from '../shows/ShotGlass';

const game = (hand: number, opponentHand: number, laid: number): Game => ({
    userCards: { hand: Array.from({ length: hand }, () => ({ name: '5', value: 5, color: 'hearts' })), table: 3, tableFlipped: [] },
    opponents: { Julcsi: { hand: opponentHand, table: 3, tableFlipped: [] } },
    deck: 10,
    laidCards: laid ? Array.from({ length: laid }, () => ({ name: '7', value: 7, color: 'clubs' })) : null,
    burntCards: null,
});

describe('bigPickUp', () => {
    it("the server's pick-up of more than six cards, you or an opponent", () => {
        expect(bigPickUp({ username: 'me', count: 7 })).toEqual({ name: 'me', count: 7 });
        expect(bigPickUp({ username: 'Julcsi', count: 22 })).toEqual({ name: 'Julcsi', count: 22 });
        expect(bigPickUp({ username: 'me', count: 6 })).toBeNull();
        expect(bigPickUp(null)).toBeNull();
    });

    it("an empty view in between (a reconnect) doesn't make your whole hand look picked up", async () => {
        const seen: (string | null)[] = [];
        const { rerender } = await renderHook(({ view }: { view: Game }) => {
            const [shown] = useBigPickUp(view);
            seen.push(shown ? `${shown.name} ${shown.count}` : null);
        }, { initialProps: { view: game(3, 3, 4) } });
        // Empty for a moment, then a 22-card hand and an empty pile (no pick-up from the server).
        await rerender({ view: game(0, 3, 0) });
        await rerender({ view: game(22, 3, 0) });
        expect(seen.filter(Boolean)).toEqual([]);
        // A real big pick-up: the librarian, with the pile's size.
        await rerender({ view: { ...game(15, 3, 0), pickedUp: { username: 'me', count: 8 } } });
        expect(seen.at(-1)).toBe('me 8');
    });
});

describe('glassPath', () => {
    const root = { x: 0, y: 0, width: 400, height: 800 };
    it('stops beside a seat, on the side facing the middle', () => {
        expect(glassPath(root, { x: 10, y: 300, width: 60, height: 100 }).to).toEqual({ x: 106, y: 350 });
        expect(glassPath(root, { x: 330, y: 300, width: 60, height: 100 }).to).toEqual({ x: 294, y: 350 });
        expect(glassPath(root, { x: 150, y: 600, width: 100, height: 30 }).to).toEqual({ x: 286, y: 615 });
    });
    it('starts in the middle and stays on the table', () => {
        const path = glassPath(root, { x: 330, y: 0, width: 80, height: 20 });
        expect(path.from).toEqual({ x: 200, y: 400 });
        expect(path.to.y).toBe(30);
    });
});

describe('Librarian', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("shows who picked up the pile, then goes", async () => {
        const onDone = jest.fn();
        await render(<Librarian name="Julcsi" count={8} onDone={onDone} />);
        expect(screen.getByText('Julcsi', { includeHiddenElements: true })).toBeTruthy();
        expect(screen.getByText(/is the librarian now/, { includeHiddenElements: true })).toBeTruthy();
        await act(async () => jest.advanceTimersByTime(LIBRARIAN_MS + 100));
        expect(onDone).toHaveBeenCalledTimes(1);
    });
});

describe('ShotGlass', () => {
    it('renders without touches', async () => {
        await render(<ShotGlass from={{ x: 200, y: 400 }} to={{ x: 100, y: 300 }} />);
        expect(screen.getByTestId('shot-glass', { includeHiddenElements: true }).props.pointerEvents).toBe('none');
    });
});
