import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';

import { SwapPanel } from '../SwapPanel';
import { TableMenu } from '../TableMenu';
import { TableThemeProvider } from '../tableTheme';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

const show = async (onStop: () => void) =>
    render(
        <TableThemeProvider>
            <TableMenu onStop={onStop} />
        </TableThemeProvider>,
    );

describe('the table menu', () => {
    it('holds Stop game, which asks first, then stops the game', async () => {
        const onStop = jest.fn();
        await show(onStop);
        await fireEvent.press(screen.getByRole('button', { name: 'Table menu' }));
        await fireEvent.press(screen.getByTestId('stop-game'));
        expect(onStop).not.toHaveBeenCalled();
        expect(screen.getByText('Stop the game?')).toBeTruthy();
        await fireEvent.press(screen.getByTestId('confirm-stop-game'));
        expect(onStop).toHaveBeenCalledTimes(1);
    });

    it('keeps playing when cancelled', async () => {
        const onStop = jest.fn();
        await show(onStop);
        await fireEvent.press(screen.getByRole('button', { name: 'Table menu' }));
        await fireEvent.press(screen.getByTestId('stop-game'));
        await fireEvent.press(screen.getByText('Keep playing'));
        expect(onStop).not.toHaveBeenCalled();
        expect(screen.queryByText('Stop the game?')).toBeNull();
    });
});

describe('SwapPanel', () => {
    it('offers Ready until you are ready, then shows who is', async () => {
        const onReady = jest.fn();
        const { rerender } = await render(<SwapPanel ready={false} readyCount={1} playerCount={3} onReady={onReady} />);
        expect(screen.getByText('1 / 3 ready')).toBeTruthy();
        await fireEvent.press(screen.getByTestId('swap-ready'));
        expect(onReady).toHaveBeenCalledTimes(1);
        await rerender(<SwapPanel ready readyCount={2} playerCount={3} onReady={onReady} />);
        expect(screen.queryByTestId('swap-ready')).toBeNull();
        expect(screen.getByText('2 / 3 ready')).toBeTruthy();
    });

    it('shows the swap time left when the table has a turn timer', async () => {
        const { rerender } = await render(<SwapPanel ready={false} readyCount={1} playerCount={3} onReady={jest.fn()} secondsLeft={12} />);
        expect(screen.getByText('12s')).toBeTruthy();
        await rerender(<SwapPanel ready={false} readyCount={1} playerCount={3} onReady={jest.fn()} />);
        expect(screen.queryByTestId('turn-countdown')).toBeNull();
    });

    it('explains the swap in full the first time, in one line after a swap phase on this phone', async () => {
        const { unmount } = await render(<SwapPanel ready={false} readyCount={0} playerCount={2} onReady={jest.fn()} />);
        expect(screen.getByText(/Tap a card in your hand, then one of your face-up cards/)).toBeTruthy();
        await act(async () => unmount());
        expect(setDeviceSetting).toHaveBeenCalledWith('swapHowToSeen', '1');

        jest.mocked(getDeviceSetting).mockResolvedValueOnce('1');
        await render(<SwapPanel ready={false} readyCount={0} playerCount={2} onReady={jest.fn()} />);
        expect(await screen.findByText('Tap two cards to swap them, then Ready.')).toBeTruthy();
    });
});
