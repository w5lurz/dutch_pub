import { fireEvent, render, screen } from '@testing-library/react-native';

import { ChatModal } from '@/components/game/ChatModal';

import { FriendMenu } from '../FriendMenu';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));
const mockSocket = { emit: jest.fn(), on: jest.fn(), off: jest.fn() };
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));

describe("a friend's menu", () => {
    beforeEach(() => mockSocket.emit.mockClear());

    it('mutes a friend, or turns their notifications back on', async () => {
        const onClose = jest.fn();
        const { rerender } = await render(<FriendMenu username="Julcsi" onClose={onClose} isFriend muted={false} />);
        await fireEvent.press(screen.getByText('Mute notifications'));
        expect(mockSocket.emit).toHaveBeenCalledWith('mute-friend', 'Julcsi');
        expect(onClose).toHaveBeenCalled();
        await rerender(<FriendMenu username="Julcsi" onClose={onClose} isFriend muted />);
        await fireEvent.press(screen.getByText('Turn notifications back on'));
        expect(mockSocket.emit).toHaveBeenLastCalledWith('unmute-friend', 'Julcsi');
    });

    it('reports a friend (from the Friends sheet too): the report sheet opens with their name', async () => {
        let open: string | null = 'Julcsi';
        const { rerender } = await render(<FriendMenu username={open} onClose={() => (open = null)} isFriend muted={false} />);
        await fireEvent.press(screen.getByText('Report Julcsi'));
        await rerender(<FriendMenu username={open} onClose={() => (open = null)} isFriend muted={false} />);
        await fireEvent.press(screen.getByRole('radio', { name: 'Spam or scam' }));
        await fireEvent.press(screen.getByText('Send report'));
        expect(mockSocket.emit).toHaveBeenCalledWith('report-player', { username: 'Julcsi', context: 'chat', reason: 'spam' });
    });

    it('no longer friends: only Report and Block', async () => {
        await render(<FriendMenu username="Julcsi" onClose={jest.fn()} isFriend={false} muted={false} />);
        expect(screen.queryByText('Mute notifications')).toBeNull();
        expect(screen.getByText('Report Julcsi')).toBeTruthy();
        expect(screen.getByText('Block Julcsi')).toBeTruthy();
    });
});

describe('links in the chat', () => {
    it("can't be sent: said under the input, Send is off", async () => {
        const onSend = jest.fn(() => true);
        await render(<ChatModal visible onClose={jest.fn()} messages={[]} username="me" onSend={onSend} canSend />);
        await fireEvent.changeText(screen.getByLabelText('Send a message'), 'nézd: bit.ly/abc');
        expect(screen.getByText('Links are not allowed in the chat.')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Send' }).props.accessibilityState?.disabled).toBe(true);
        await fireEvent.changeText(screen.getByLabelText('Send a message'), 'Szia!');
        expect(screen.queryByText('Links are not allowed in the chat.')).toBeNull();
    });
});
