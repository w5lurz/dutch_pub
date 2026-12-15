import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react-native';
import { DEFAULT_ROOM_SETTINGS } from '@dutch-pub/shared';

import { RoomSettingsFields } from '@/features/rooms/RoomSettingsFields';

import { Seat } from '../seats/Seat';
import { BADGE_ROOM } from '../seats/seatConstants';
import { SwapPanel } from '../hud/SwapPanel';
import { TurnCountdown } from '../hud/TurnCountdown';
import { useTurnSecondsLeft } from '../hooks/useTurnSecondsLeft';

describe('useTurnSecondsLeft', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('counts down from the ms left the server sent', async () => {
        const view = { turnTimeLeft: 15000 };
        const { result } = await renderHook(() => useTurnSecondsLeft(view));
        expect(result.current).toBe(15);
        await act(() => jest.advanceTimersByTime(1000));
        expect(result.current).toBe(14);
        await act(() => jest.advanceTimersByTime(13500));
        expect(result.current).toBe(1);
        await act(() => jest.advanceTimersByTime(1000));
        expect(result.current).toBe(0);
        await act(() => jest.advanceTimersByTime(5000));
        expect(result.current).toBe(0);
    });

    it('starts again with each new view, even with the same time left', async () => {
        const { result, rerender } = await renderHook(({ view }: { view: { turnTimeLeft: number } }) => useTurnSecondsLeft(view), {
            initialProps: { view: { turnTimeLeft: 30000 } },
        });
        await act(() => jest.advanceTimersByTime(10000));
        expect(result.current).toBe(20);
        await rerender({ view: { turnTimeLeft: 30000 } });
        expect(result.current).toBe(30);
    });

    it('is null while no turn is timed', async () => {
        const { result } = await renderHook(() => useTurnSecondsLeft({ turnTimeLeft: null }));
        expect(result.current).toBeNull();
        const { result: older } = await renderHook(() => useTurnSecondsLeft({}));
        expect(older.current).toBeNull();
    });
});

describe('TurnCountdown', () => {
    it('shows the seconds and reads them out', async () => {
        await render(<TurnCountdown seconds={12} mine />);
        expect(screen.getByText('12s')).toBeTruthy();
        expect(screen.getByLabelText('12 seconds left of your turn')).toBeTruthy();
    });

    it('turns red for the last seconds', async () => {
        const { rerender } = await render(<TurnCountdown seconds={6} />);
        expect(screen.getByTestId('turn-countdown')).not.toHaveStyle({ backgroundColor: '#dc2626' });
        await rerender(<TurnCountdown seconds={5} />);
        expect(screen.getByTestId('turn-countdown')).toHaveStyle({ backgroundColor: '#dc2626' });
    });
});

describe('the countdown at a seat', () => {
    const opponent = { hand: 3, table: 3, tableFlipped: [], active: true };
    // Every seat layout: small (5+ players), top, compact top, side (upright and sideways).
    const layouts = [
        { position: 'left', layout: 'portrait', small: true },
        { position: 'top', layout: 'portrait' },
        { position: 'top', layout: 'wide', compact: true },
        { position: 'left', layout: 'portrait' },
        { position: 'right', layout: 'wide' },
    ] as const;

    it.each(layouts)('lies over the avatar, taking no room (%o): the seats around it stay put', async props => {
        await render(<Seat name="anna" opponent={opponent} secondsLeft={12} {...props} />);
        const badge = screen.getByTestId('avatar-badge');
        expect(badge).toHaveStyle({ position: 'absolute' });
        expect(within(badge).getByTestId('turn-countdown')).toBeTruthy();
    });

    it.each(layouts)('has room kept under the avatar off turn too (%o): the seat is as tall either way', async props => {
        // Off turn there is no badge, but the room it hangs into is there.
        const roomUnder = () => JSON.stringify(screen.toJSON()).includes(`"marginBottom":${BADGE_ROOM}`);
        await render(<Seat name="anna" opponent={{ ...opponent, active: false }} {...props} />);
        expect(roomUnder()).toBe(true);
        await render(<Seat name="anna" opponent={opponent} secondsLeft={12} {...props} />);
        expect(roomUnder()).toBe(true);
    });

    it('is not shown off turn', async () => {
        await render(<Seat name="anna" opponent={{ ...opponent, active: false }} secondsLeft={12} position="left" layout="portrait" small />);
        expect(screen.queryByTestId('turn-countdown')).toBeNull();
        expect(screen.queryByTestId('avatar-badge')).toBeNull();
    });

    it.each(layouts)('and the "Called" tag lie over the seat, taking no room (%o): a called seat keeps its size', async props => {
        // Everything in the flow, without the glow's colours (amber when called), its animation and the seat's label
        // (it says "Called"): the same called or not.
        const flow = () =>
            JSON.stringify(screen.toJSON(), (key, value) => {
                if (Array.isArray(value)) return value.filter(child => child?.props?.testID !== 'called-tag-spot');
                if (key === 'testID' && /turn-glow$/.test(value)) return 'glow';
                return ['backgroundColor', 'borderColor', 'accessibilityLabel', 'jestAnimatedStyle'].includes(key) ? undefined : value;
            }).replace(/_r_[a-z0-9]+_/g, '_id_'); // the card backs' SVG pattern ids (\`useId\`) differ per render
        await render(<Seat name="anna" opponent={opponent} secondsLeft={12} {...props} />);
        const plain = flow();
        await render(<Seat name="anna" opponent={opponent} secondsLeft={12} called {...props} />);
        const spot = screen.getByTestId('called-tag-spot');
        expect(spot).toHaveStyle({ position: 'absolute' });
        expect(within(spot).getByText('📣 Called', { includeHiddenElements: true })).toBeTruthy();
        expect(flow()).toBe(plain);
    });
});

describe('turn timer room setting', () => {
    it('offers Off, 15s, 30s and 1m and reports the choice', async () => {
        const onChange = jest.fn();
        await render(<RoomSettingsFields value={{ ...DEFAULT_ROOM_SETTINGS }} onChange={onChange} />);
        await fireEvent.press(screen.getByTestId('house-rules-toggle'));
        expect(screen.getByText('Turn timer')).toBeTruthy();
        expect(screen.getByRole('radio', { name: '30s' })).toBeSelected();
        await fireEvent.press(screen.getByRole('radio', { name: '1m' }));
        expect(onChange).toHaveBeenCalledWith({ turnTimer: 60 });
        await fireEvent.press(screen.getByRole('radio', { name: 'Off' }));
        expect(onChange).toHaveBeenCalledWith({ turnTimer: 0 });
    });
});

// Someone alone with bots has no time limit: the server sends their turns (and the swap phase)
// without a deadline (`turnTimeLeft: null`), and nothing counts down for them.
describe('no time limit (alone with bots)', () => {
    it('shows no countdown at a seat on turn, or in the swap panel, without a deadline', async () => {
        const { result } = await renderHook(() => useTurnSecondsLeft({ turnTimeLeft: null }));
        const secondsLeft = result.current;
        await render(<Seat name="anna" opponent={{ hand: 3, table: 3, tableFlipped: [], active: true }} secondsLeft={secondsLeft} position="top" layout="portrait" />);
        expect(screen.queryByTestId('turn-countdown')).toBeNull();
        await render(<SwapPanel ready={false} readyCount={2} playerCount={3} onReady={jest.fn()} secondsLeft={secondsLeft} />);
        expect(screen.queryByTestId('turn-countdown')).toBeNull();
        await render(<SwapPanel ready={false} readyCount={2} playerCount={3} onReady={jest.fn()} secondsLeft={15} />);
        expect(screen.getByTestId('turn-countdown')).toBeTruthy();
    });

    it('the turn timer setting says it holds only for the bots', async () => {
        const settings = { ...DEFAULT_ROOM_SETTINGS };
        await render(<RoomSettingsFields value={settings} onChange={jest.fn()} hasBots onlyBots />);
        await fireEvent.press(screen.getByTestId('house-rules-toggle'));
        expect(screen.getByText('Only the bots are timed: with no other player at the table, they wait for you')).toBeTruthy();
        await render(<RoomSettingsFields value={settings} onChange={jest.fn()} hasBots />);
        await fireEvent.press(screen.getByTestId('house-rules-toggle'));
        expect(screen.queryByText(/Only the bots are timed/)).toBeNull();
        expect(screen.getByText('Time to lay a card (and to swap at the start); when it runs out the turn is skipped')).toBeTruthy();
    });
});
