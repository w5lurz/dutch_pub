import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { store } from '@/store';
import { invitePromptClosed, promptInvite } from '@/store/friendsSlice';
import { setRooms } from '@/store/roomsSlice';
import { setUser } from '@/store/userSlice';

import { InvitedSheet } from '../InvitedSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const mockSocket = { emit: jest.fn(), on: jest.fn(), off: jest.fn() };
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));

const ROOM = 4;
const table = (invited: string[], players = [{ username: 'Bence', socketId: 's1' }]) =>
    ({ [ROOM]: { name: 'Kocsma', owner: 'Bence', players, slots: 4, visibility: 'private', settings: {}, invited } }) as never;

const show = () =>
    render(
        <Provider store={store}>
            <InvitedSheet />
        </Provider>,
    );

describe('the invitation sheet', () => {
    beforeEach(async () => {
        mockSocket.emit.mockClear();
        mockNavigate.mockClear();
        await act(() => {
            store.dispatch(setUser({ id: 1, username: 'me', isGuest: false }));
            store.dispatch(setRooms(table(['me'])));
            store.dispatch(promptInvite(ROOM));
        });
    });

    afterEach(async () => {
        await act(() => {
            store.dispatch(invitePromptClosed());
        });
    });

    it('says who invites you to which table, and Join takes you there', async () => {
        await show();
        expect(screen.getByText('Bence invites you')).toBeTruthy();
        expect(screen.getByText('Come and play at Kocsma.')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: 'Join table Kocsma' }));
        expect(mockSocket.emit).toHaveBeenCalledWith('join-room', { username: 'me', roomId: ROOM });
        expect(mockNavigate).toHaveBeenCalledWith('/play');
        expect(store.getState().friends.invitePrompt).toBeNull();
    });

    it('Decline tells the owner; Not now only closes it', async () => {
        await show();
        await fireEvent.press(screen.getByRole('button', { name: 'Decline the invitation to Kocsma' }));
        expect(mockSocket.emit).toHaveBeenCalledWith('decline-invite', ROOM);
        expect(store.getState().friends.invitePrompt).toBeNull();

        await act(() => {
            store.dispatch(promptInvite(ROOM));
        });
        mockSocket.emit.mockClear();
        await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
        expect(mockSocket.emit).not.toHaveBeenCalled();
        expect(store.getState().friends.invitePrompt).toBeNull();
    });

    it('shows nothing once the invitation no longer stands (you are at the table, or not invited)', async () => {
        await act(() => {
            store.dispatch(setRooms(table([], [{ username: 'Bence', socketId: 's1' }, { username: 'me', socketId: 's2' }])));
        });
        await show();
        expect(screen.queryByText('Bence invites you')).toBeNull();
    });
});
