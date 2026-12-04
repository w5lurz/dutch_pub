import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { Provider } from 'react-redux';

import { store } from '@/store';

import { FriendsSheet } from '../FriendsSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));
const listeners: Record<string, (payload: unknown) => void> = {};
const mockSocket = {
    emit: jest.fn(),
    on: jest.fn((event: string, listener: (payload: unknown) => void) => (listeners[event] = listener)),
    off: jest.fn(),
};
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));

const searches = () => mockSocket.emit.mock.calls.filter(([event]) => event === 'search-players').map(([, query]) => query);
const answer = async (query: string, names: string[]) =>
    act(async () => listeners['players-found']({ query, players: names.map(username => ({ username, avatar: null })) }));

describe('Add friend suggestions', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        mockSocket.emit.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    const open = async () => {
        await render(
            <Provider store={store}>
                <FriendsSheet visible onClose={jest.fn()} />
            </Provider>,
        );
        return screen.getByLabelText('Add a friend');
    };

    it('lists the first players at once, searches 500 ms after typing stops, and fills in a tapped name', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await act(async () => jest.advanceTimersByTime(0));
        expect(searches()).toEqual(['']);
        await answer('', ['Anna', 'Bence']);
        expect(screen.getByText('Bence')).toBeTruthy();

        // Typing: one search after the pause, not one per character.
        await fireEvent.changeText(field, 'j');
        await act(async () => jest.advanceTimersByTime(200));
        await fireEvent.changeText(field, 'ju');
        await act(async () => jest.advanceTimersByTime(200));
        await fireEvent.changeText(field, 'jul');
        await act(async () => jest.advanceTimersByTime(499));
        expect(searches()).toEqual(['']);
        await act(async () => jest.advanceTimersByTime(1));
        expect(searches()).toEqual(['', 'jul']);

        // An older answer arriving late is ignored.
        await answer('', ['Zoli']);
        expect(screen.queryByText('Zoli')).toBeNull();
        await answer('jul', ['Julcsi']);
        await fireEvent.press(screen.getByRole('button', { name: 'Choose Julcsi' }));
        expect(field.props.value).toBe('Julcsi');
        expect(screen.queryByTestId('player-suggestions')).toBeNull();
    });

    it('closes on a tap outside it, and when the keyboard closes', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await act(async () => jest.advanceTimersByTime(0));
        await answer('', ['Anna']);
        expect(screen.getByTestId('player-suggestions')).toBeTruthy();
        await fireEvent.press(screen.getByTestId('suggestions-backdrop', { includeHiddenElements: true }));
        expect(screen.queryByTestId('player-suggestions')).toBeNull();

        // Open again; the keyboard closes (Android's back): the dropdown too.
        let keyboardHidden: (() => void) | undefined;
        const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, listener: () => void) => {
            if (event === 'keyboardDidHide') keyboardHidden = listener;
            return { remove: jest.fn() };
        }) as unknown as typeof Keyboard.addListener);
        await fireEvent(field, 'focus');
        await answer('', ['Anna']);
        expect(screen.getByTestId('player-suggestions')).toBeTruthy();
        await act(async () => keyboardHidden?.());
        expect(screen.queryByTestId('player-suggestions')).toBeNull();
        spy.mockRestore();
    });

    it('closes the keyboard after adding a friend', async () => {
        const dismiss = jest.spyOn(Keyboard, 'dismiss');
        const field = await open();
        await fireEvent(field, 'focus');
        await fireEvent.changeText(field, 'Julcsi');
        await fireEvent(field, 'submitEditing');
        expect(mockSocket.emit).toHaveBeenCalledWith('add-friend', 'Julcsi');
        expect(dismiss).toHaveBeenCalled();
        expect(field.props.value).toBe('');
        expect(screen.queryByTestId('player-suggestions')).toBeNull();
        dismiss.mockRestore();
    });

    it('says when nobody matches', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await fireEvent.changeText(field, 'xyz');
        await act(async () => jest.advanceTimersByTime(500));
        await answer('xyz', []);
        expect(screen.getByText('No players found')).toBeTruthy();
    });
});
