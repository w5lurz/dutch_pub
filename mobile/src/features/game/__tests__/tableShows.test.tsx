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
    it('stops beside a side seat, toward the middle', () => {
        expect(glassPath(root, { x: 10, y: 300, width: 60, height: 100 }).to).toEqual({ x: 106, y: 350 });
        expect(glassPath(root, { x: 330, y: 300, width: 60, height: 100 }).to).toEqual({ x: 294, y: 350 });
    });
    it('stops beside your avatar and name, to their right', () => {
        expect(glassPath(root, { x: 150, y: 600, width: 100, height: 30 }, { beside: true }).to).toEqual({ x: 286, y: 615 });
        // A seat there: on the left instead.
        expect(glassPath(root, { x: 150, y: 600, width: 100, height: 30 }, { others: [{ x: 260, y: 560, width: 80, height: 100 }], beside: true }).to).toEqual({ x: 114, y: 615 });
    });
    it('stops below a top seat, not on its neighbour in the top row', () => {
        const pip = { x: 20, y: 40, width: 170, height: 60 };
        const willy = { x: 210, y: 40, width: 170, height: 120 };
        expect(glassPath(root, pip, { others: [willy] }).to).toEqual({ x: 105, y: 136 });
        expect(glassPath(root, willy, { others: [pip] }).to).toEqual({ x: 295, y: 196 });
        expect(glassPath(root, { x: 150, y: 20, width: 100, height: 60 }).to).toEqual({ x: 200, y: 116 });
        // Under the avatar (left in the seat, the name beside it), not under the seat's middle.
        expect(glassPath(root, pip, { others: [willy], avatar: { x: 24, y: 40, width: 40, height: 40 } }).to).toEqual({ x: 44, y: 136 });
        // Beside a side seat: level with its avatar (at the top of the seat).
        expect(glassPath(root, { x: 10, y: 300, width: 60, height: 100 }, { avatar: { x: 20, y: 300, width: 40, height: 40 } }).to).toEqual({ x: 106, y: 320 });
    });
    it('takes the next side when a seat is in the way', () => {
        const top = { x: 150, y: 20, width: 100, height: 60 };
        expect(glassPath(root, top, { others: [{ x: 120, y: 90, width: 160, height: 80 }] }).to).toEqual({ x: 286, y: 50 });
    });
    it('keeps out from under the win banner', () => {
        const seat = { x: 10, y: 300, width: 60, height: 100 };
        const avatar = { x: 20, y: 340, width: 40, height: 40 };
        // Beside the seat is under the banner: above the seat instead, over the avatar.
        expect(glassPath(root, seat, { avatar, banner: { x: 0, y: 320, width: 400, height: 100 } }).to).toEqual({ x: 40, y: 264 });
        // Every side under it: beside the seat, moved to the banner's nearer edge.
        expect(glassPath(root, seat, { avatar, banner: { x: 0, y: 250, width: 400, height: 250 } }).to).toEqual({ x: 106, y: 220 });
    });
    it('starts in the middle and stays on the table', () => {
        const path = glassPath(root, { x: 330, y: 0, width: 80, height: 20 });
        expect(path.from).toEqual({ x: 200, y: 400 });
        expect(path.to).toEqual({ x: 370, y: 56 });
        // In window coordinates: the table's own offset is taken off.
        expect(glassPath({ ...root, x: 30, y: 50 }, { x: 40, y: 350, width: 60, height: 100 }).to).toEqual({ x: 106, y: 350 });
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
