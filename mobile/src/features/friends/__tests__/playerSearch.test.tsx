import { act, fireEvent, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { createMockSocket } from '@/test/mockSocket';
import { renderWithStore } from '@/test/renderWithStore';

import { FriendsSheet } from '../FriendsSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));
const mockSocket = createMockSocket();
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));

/** The hint is hidden from screen readers: they get it with the field. */
const HIDDEN = { includeHiddenElements: true };
const searches = () => mockSocket.emit.mock.calls.filter(([event]) => event === 'search-players').map(([, query]) => query);
const answer = async (query: string, names: string[]) =>
    act(async () => mockSocket.serverEmit('players-found', { query, players: names.map(username => ({ username, avatar: null })) }));

describe('Add friend suggestions', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        mockSocket.emit.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    const open = async () => {
        await renderWithStore(<FriendsSheet visible onClose={jest.fn()} />);
        return screen.getByLabelText('Add a friend');
    };

    it('searches 500 ms after typing stops, and fills in a tapped name', async () => {
        const field = await open();
        await fireEvent(field, 'focus');

        // Typing: one search after the pause, not one per character.
        await fireEvent.changeText(field, 'j');
        await act(async () => jest.advanceTimersByTime(200));
        await fireEvent.changeText(field, 'ju');
        await act(async () => jest.advanceTimersByTime(200));
        await fireEvent.changeText(field, 'jul');
        await act(async () => jest.advanceTimersByTime(499));
        expect(searches()).toEqual([]);
        await act(async () => jest.advanceTimersByTime(1));
        expect(searches()).toEqual(['jul']);

        // An answer to another text is ignored.
        await answer('zol', ['Zoli']);
        expect(screen.queryByText('Zoli')).toBeNull();
        await answer('jul', ['Julcsi']);
        await fireEvent.press(screen.getByRole('button', { name: 'Choose Julcsi' }));
        expect(field.props.value).toBe('Julcsi');
        expect(screen.queryByTestId('player-suggestions')).toBeNull();
    });

    it('asks and shows nothing under 3 letters, only a hint', async () => {
        const field = await open();
        expect(screen.queryByTestId('search-hint', HIDDEN)).toBeNull();
        await fireEvent(field, 'focus');
        // Two emoji are four UTF-16 units, but two characters.
        for (const text of ['', 'j', 'ju', ' ju ', '😀😀']) {
            await fireEvent.changeText(field, text);
            await act(async () => jest.advanceTimersByTime(2000));
            // Even if the server answered (an empty list to an empty text).
            await answer(text.trim(), []);
            expect(screen.queryByTestId('player-suggestions')).toBeNull();
            expect(screen.getByTestId('search-hint', HIDDEN)).toHaveTextContent('Type at least 3 letters to search');
        }
        expect(searches()).toEqual([]);
        await fireEvent.changeText(field, 'jul');
        expect(screen.queryByTestId('search-hint', HIDDEN)).toBeNull();
    });

    it('clears the suggestions when the text gets shorter than 3 letters, and ignores a late answer', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await fireEvent.changeText(field, 'jul');
        await act(async () => jest.advanceTimersByTime(500));
        await answer('jul', ['Julcsi']);
        expect(screen.getByTestId('player-suggestions')).toBeTruthy();
        await fireEvent.changeText(field, 'ju');
        expect(screen.queryByTestId('player-suggestions')).toBeNull();
        // Not back while the next search waits.
        await fireEvent.changeText(field, 'jup');
        expect(screen.queryByTestId('player-suggestions')).toBeNull();

        // Asked, then shortened before the answer came.
        await act(async () => jest.advanceTimersByTime(500));
        await fireEvent.changeText(field, 'ju');
        await answer('jup', ['Jupiter']);
        expect(screen.queryByTestId('player-suggestions')).toBeNull();
        await fireEvent.changeText(field, 'jupi');
        expect(screen.queryByText('Jupiter')).toBeNull();
    });

    it('a name shorter than 3 letters can still be added', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await fireEvent.changeText(field, 'Jo');
        await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
        expect(mockSocket.emit).toHaveBeenCalledWith('add-friend', 'Jo');
        expect(searches()).toEqual([]);
    });

    it('closes on a tap outside it, and when the keyboard closes', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await fireEvent.changeText(field, 'ann');
        await act(async () => jest.advanceTimersByTime(500));
        await answer('ann', ['Anna']);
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
        await answer('ann', ['Anna']);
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

    it('says nothing when the server refused a search as one too many', async () => {
        const field = await open();
        await fireEvent(field, 'focus');
        await fireEvent.changeText(field, 'xyz');
        await act(async () => jest.advanceTimersByTime(500));
        await act(async () => mockSocket.serverEmit('players-found', { query: 'xyz', players: [], limited: true }));
        expect(screen.queryByText('No players found')).toBeNull();
    });
});
