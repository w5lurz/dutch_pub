import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { store } from '@/store';
import { setFriends } from '@/store/friendsSlice';
import { setUser } from '@/store/userSlice';

import { AddFriendButton } from '../AddFriendButton';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const mockSocket = { emit: jest.fn(), on: jest.fn(), off: jest.fn() };
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));

const show = (username: string) =>
    render(
        <Provider store={store}>
            <AddFriendButton username={username} />
        </Provider>,
    );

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
