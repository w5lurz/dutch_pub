import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { serverMessage } from '@/i18n/serverMessages';

import { WarningSheet } from '../WarningSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
/** A socket whose server events the test fires (`mockHandlers`). */
const mockHandlers: Record<string, (payload: unknown) => void> = {};
const mockSocket = {
    emit: jest.fn(),
    on: (event: string, handler: (payload: unknown) => void) => (mockHandlers[event] = handler),
    off: jest.fn(),
};
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));
describe('moderation', () => {
    it('a warning shows over the app until "I understand" (told to the server); the next one follows', async () => {
        await render(<WarningSheet />);
        await waitFor(() => expect(mockHandlers['moderation-warning']).toBeDefined());
        await act(() => {
            mockHandlers['moderation-warning']({ id: 7, reason: 'spam', note: 'No ads, please.', at: '2026-11-28T10:00:00.000Z' });
            mockHandlers['moderation-warning']({ id: 8, reason: 'harassment', note: null, at: '2026-11-28T11:00:00.000Z' });
            mockHandlers['moderation-warning']({ id: 7, reason: 'spam', note: 'No ads, please.', at: '2026-11-28T10:00:00.000Z' });
        });
        expect(screen.getByText('Reason: Spam or scam')).toBeTruthy();
        expect(screen.getByText('No ads, please.')).toBeTruthy();
        await fireEvent.press(screen.getByText('I understand'));
        expect(mockSocket.emit).toHaveBeenCalledWith('warning-seen', 7);
        expect(screen.getByText('Reason: Insults or harassment')).toBeTruthy();
        await fireEvent.press(screen.getByText('I understand'));
        expect(mockSocket.emit).toHaveBeenLastCalledWith('warning-seen', 8);
        expect(screen.queryByText('I understand')).toBeNull();
    });

    it('a suspension for a while shows its end as a date', () => {
        const text = serverMessage('This account is suspended until 2026-12-05T12:00:00.000Z for breaking the chat rules.');
        expect(text).toMatch(/^This account is suspended until .*2026.* for breaking the chat rules\.$/);
        expect(text).not.toContain('T12:00:00');
    });
});
