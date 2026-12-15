import { act, render, screen } from '@testing-library/react-native';
import type { Game } from '@dutch-pub/shared';

import type { ViewRef } from '../cards/CardDrag';
import { Seat } from '../seats/Seat';
import { bubblePlace, thinkingBot, ThinkingBubble } from '../seats/ThinkingBubble';

const BOT = '🤖 Lady Luck';

// The system's "reduce motion" setting, per test.
let mockReducedMotion = false;
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-reanimated', () => ({ __esModule: true, ...jest.requireActual('react-native-reanimated'), useReducedMotion: () => mockReducedMotion }));

/** You, a bot on turn and a human (Julcsi). */
const game = (extra: Partial<Game> = {}, onTurn: string | null = BOT): Game => ({
    userCards: { hand: [], table: 3, tableFlipped: [] },
    opponents: {
        [BOT]: { hand: 3, table: 3, tableFlipped: [], active: onTurn === BOT },
        Julcsi: { hand: 3, table: 3, tableFlipped: [], active: onTurn === 'Julcsi' },
    },
    active: onTurn === null,
    deck: 10,
    laidCards: null,
    burntCards: null,
    phase: 'play',
    ...extra,
});

describe('thinkingBot', () => {
    it('is the bot on turn', () => {
        expect(thinkingBot(game(), [BOT])).toBe(BOT);
    });

    it('nobody while a human is on turn (an opponent or you), or without bots', () => {
        expect(thinkingBot(game({}, 'Julcsi'), [BOT])).toBeNull();
        expect(thinkingBot(game({}, null), [BOT])).toBeNull();
        expect(thinkingBot(game(), [])).toBeNull();
        expect(thinkingBot(game(), undefined)).toBeNull();
    });

    it('nobody in the swap phase, during a pick-up or a missed blind card, or once someone won', () => {
        expect(thinkingBot(game({ phase: 'swap' }), [BOT])).toBeNull();
        expect(thinkingBot(game({ pickedUp: { username: 'Julcsi', count: 3 } }), [BOT])).toBeNull();
        expect(thinkingBot(game({ blindMiss: { username: BOT, card: { name: '4', value: 4, color: 'spades' } } }), [BOT])).toBeNull();
        expect(thinkingBot(game(), [BOT], 'Julcsi')).toBeNull();
    });
});

/** A view that measures as the given rect (window coordinates). */
const fakeView = (x: number, y: number, width: number, height: number) =>
    ({ measureInWindow: (callback: (...rect: number[]) => void) => callback(x, y, width, height) }) as unknown as ViewRef;

describe('ThinkingBubble', () => {
    const views = (name: string | null) => (name === null ? fakeView(0, 0, 400, 800) : fakeView(150, 100, 40, 40));

    it('three dots over the avatar, hidden from screen readers', async () => {
        await render(<ThinkingBubble name={BOT} viewOf={views} />);
        const bubble = await screen.findByTestId('thinking-bubble', { includeHiddenElements: true });
        expect(bubble.props.style).toMatchObject({ left: 150 + 20 - 19, top: 100 - 20 + 5 });
        expect(bubble.props.accessibilityElementsHidden).toBe(true);
        expect(screen.getAllByTestId('thinking-dot', { includeHiddenElements: true })).toHaveLength(3);
    });

    it('beside the avatar at the top edge, its tail toward it', async () => {
        await render(<ThinkingBubble name={BOT} viewOf={name => (name === null ? fakeView(0, 0, 400, 800) : fakeView(150, 0, 40, 40))} />);
        const bubble = await screen.findByTestId('thinking-bubble', { includeHiddenElements: true });
        expect(bubble.props.style.left).toBe(150 - 38 - 7);
        expect(screen.getByTestId('thinking-tail-left', { includeHiddenElements: true })).toBeTruthy();
    });

    it('static dots with "reduce motion"', async () => {
        mockReducedMotion = true;
        try {
            await render(<ThinkingBubble name={BOT} viewOf={views} />);
            await screen.findByTestId('thinking-bubble', { includeHiddenElements: true });
            for (const dot of screen.getAllByTestId('thinking-dot', { includeHiddenElements: true })) {
                expect(dot.props.style).toEqual(expect.arrayContaining([{ opacity: 0.8 }]));
            }
        } finally {
            mockReducedMotion = false;
        }
    });

    it('measures again a moment later (seats placed after the first layout)', async () => {
        jest.useFakeTimers();
        try {
            let y = 100;
            await render(<ThinkingBubble name={BOT} viewOf={name => (name === null ? fakeView(0, 0, 400, 800) : fakeView(150, y, 40, 40))} />);
            y = 300;
            await act(async () => jest.advanceTimersByTime(300));
            expect(screen.getByTestId('thinking-bubble', { includeHiddenElements: true }).props.style.top).toBe(300 - 20 + 5);
        } finally {
            jest.useRealTimers();
        }
    });
});

describe('bubblePlace', () => {
    const root = { x: 0, y: 0, width: 400, height: 800 };
    const none = { top: 0, left: 0, right: 0, bottom: 0 };

    it('above the avatar when there is room, kept on the table', () => {
        expect(bubblePlace(root, { x: 100, y: 300, width: 40, height: 40 }, none)).toEqual({ left: 100 + 20 - 19, top: 285, side: 'above' });
        expect(bubblePlace(root, { x: 380, y: 300, width: 40, height: 40 }, none)).toMatchObject({ left: 400 - 38 - 2, side: 'above' });
    });

    it('below the status bar: beside the avatar (left, or right at the left edge)', () => {
        const notch = { ...none, top: 40 };
        expect(bubblePlace(root, { x: 180, y: 44, width: 40, height: 40 }, notch)).toEqual({ left: 180 - 45, top: 44 + 14 - 10, side: 'left' });
        expect(bubblePlace(root, { x: 10, y: 44, width: 40, height: 40 }, notch)).toMatchObject({ left: 57, side: 'right' });
        // Room above below the status bar: above.
        expect(bubblePlace(root, { x: 180, y: 70, width: 40, height: 40 }, notch).side).toBe('above');
    });
});

describe('the seat of a thinking bot', () => {
    it('says "thinking" in its label while on turn', async () => {
        const opponent = { hand: 3, table: 3, tableFlipped: [], active: true };
        const view = await render(<Seat name={BOT} opponent={opponent} position="top" layout="portrait" thinking />);
        expect(screen.getByLabelText(`${BOT}, on turn, thinking: 3 in hand, 0 face-up, 3 face-down`)).toBeTruthy();
        await view.rerender(<Seat name={BOT} opponent={{ ...opponent, active: false }} position="top" layout="portrait" thinking />);
        expect(screen.getByLabelText(`${BOT}: 3 in hand, 0 face-up, 3 face-down`)).toBeTruthy();
    });
});
