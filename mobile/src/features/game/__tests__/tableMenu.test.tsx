import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { BotSpeed } from '@dutch-pub/shared';

import { setLanguageChoice } from '@/i18n';
import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';
import { botSpeedNotice } from '@/features/rooms/logic/botSpeed';

import { SwapPanel } from '../hud/SwapPanel';
import { TableMenu } from '../hud/TableMenu';
import { TableThemeProvider } from '../theme/tableTheme';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

const show = async (onStop: () => void, bots?: { botSpeed?: BotSpeed; onBotSpeed?: (speed: BotSpeed) => void }) =>
    render(
        <TableThemeProvider>
            <TableMenu onStop={onStop} {...bots} />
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

    it('has no bot speed at a table without bots', async () => {
        await show(jest.fn());
        await fireEvent.press(screen.getByRole('button', { name: 'Table menu' }));
        expect(screen.queryByTestId('bot-speed')).toBeNull();
        expect(screen.queryByLabelText('Bot speed')).toBeNull();
    });

    it('offers the bot speed with bots at the table: the current one marked, a tap sends the new one', async () => {
        const onBotSpeed = jest.fn();
        await show(jest.fn(), { botSpeed: 'slow', onBotSpeed });
        await fireEvent.press(screen.getByRole('button', { name: 'Table menu' }));
        expect(screen.getByLabelText('Bot speed').props.accessibilityRole).toBe('radiogroup');
        expect(screen.getByRole('radio', { name: 'Slow' })).toBeSelected();
        expect(screen.getByRole('radio', { name: 'Normal' })).not.toBeSelected();
        expect(screen.getByRole('radio', { name: 'Fast' })).not.toBeSelected();
        // Each choice shows its speedometer (as on the room cards).
        for (const speed of ['slow', 'normal', 'fast']) expect(screen.getByTestId(`bot-speed-icon-${speed}`, { includeHiddenElements: true })).toBeTruthy();

        await fireEvent.press(screen.getByRole('radio', { name: 'Fast' }));
        expect(onBotSpeed).toHaveBeenCalledWith('fast');
        // The current one again: nothing to send.
        await fireEvent.press(screen.getByRole('radio', { name: 'Slow' }));
        expect(onBotSpeed).toHaveBeenCalledTimes(1);
        // Stop game is still there, below it.
        expect(screen.getByTestId('stop-game')).toBeTruthy();
    });

    it('names the speed in the notice everyone gets, in the app language', () => {
        expect(botSpeedNotice('fast')).toBe('Bot speed: Fast');
        expect(botSpeedNotice('fast', 'Anna')).toBe('Anna set the bots to Fast');
        setLanguageChoice('hu');
        expect(botSpeedNotice('slow')).toBe('Botok tempója: Lassú');
        setLanguageChoice('en');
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

    it('explains the swap in full every time (also after a swap phase on this phone)', async () => {
        const fullText = 'Tap a card in your hand, then one of your face-up cards, to swap them. Tap Ready when you are done.';
        const { unmount } = await render(<SwapPanel ready={false} readyCount={0} playerCount={2} onReady={jest.fn()} />);
        expect(screen.getByText(fullText)).toBeTruthy();
        await act(async () => unmount());

        // A phone that stored "seen" with an older version: still the full text, and nothing is remembered.
        jest.mocked(getDeviceSetting).mockResolvedValue('1');
        await render(<SwapPanel ready={false} readyCount={0} playerCount={2} onReady={jest.fn()} />);
        await act(async () => {});
        expect(screen.getByText(fullText)).toBeTruthy();
        expect(setDeviceSetting).not.toHaveBeenCalled();
    });
});
