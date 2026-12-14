import { act, fireEvent, screen } from '@testing-library/react-native';

import { store } from '@/store';
import { setFriends } from '@/store/friendsSlice';
import { setUser } from '@/store/userSlice';
import { createMockSocket } from '@/test/mockSocket';
import { renderWithStore } from '@/test/renderWithStore';

import { AddFriendButton } from '../AddFriendButton';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const mockSocket = createMockSocket();
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));

const show = (username: string) => renderWithStore(<AddFriendButton username={username} />, { store });

describe('"Add as friend" for a player met elsewhere', () => {
    beforeEach(async () => {
        mockSocket.emit.mockClear();
        await act(() => {
            store.dispatch(setUser({ username: 'me', isGuest: false } as never));
            store.dispatch(
                setFriends({
                    friends: [{ username: 'Julcsi', avatar: null, online: true }],
                    incoming: [{ username: 'Bence', avatar: null }],
                    outgoing: [{ username: 'Zsófi', avatar: null }],
                    blocked: [],
                }),
            );
        });
    });

    it('asks a new player', async () => {
        await show('Tom');
        await fireEvent.press(screen.getByRole('button', { name: 'Add Tom as a friend' }));
        expect(mockSocket.emit).toHaveBeenCalledWith('add-friend', 'Tom');
    });

    it('accepts their request, or says where you stand', async () => {
        await show('Bence');
        await fireEvent.press(screen.getByRole('button', { name: 'Accept Bence as a friend' }));
        expect(mockSocket.emit).toHaveBeenCalledWith('accept-friend', 'Bence');
        await show('Julcsi');
        expect(screen.getByText('You are friends')).toBeTruthy();
        await show('Zsófi');
        expect(screen.getByText('Request sent')).toBeTruthy();
    });

    it('nothing for yourself, bots, deleted accounts, or when you are a guest', async () => {
        for (const name of ['me', '🤖 Lady Luck', '[deleted]']) {
            await show(name);
            expect(screen.queryByRole('button')).toBeNull();
        }
        await act(() => {
            store.dispatch(setUser({ username: 'guest', isGuest: true } as never));
        });
        await show('Tom');
        expect(screen.queryByRole('button')).toBeNull();
    });
});
