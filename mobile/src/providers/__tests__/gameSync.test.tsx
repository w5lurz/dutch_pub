import { configureStore } from '@reduxjs/toolkit';
import { act, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import type { ChatMessage, Game, TRooms } from '@dutch-pub/shared';

import { GameSync } from '../GameSync';
import chatReducer, { setMessages } from '@/store/chatSlice';
import dmReducer from '@/store/dmSlice';
import friendsReducer from '@/store/friendsSlice';
import gameReducer, { initialState as emptyGame, updateGame } from '@/store/gameSlice';
import generalReducer from '@/store/generalSlice';
import roomsReducer, { setRooms } from '@/store/roomsSlice';
import userReducer, { setUser } from '@/store/userSlice';

// A socket that remembers its listeners, so a test can play the server's events.
type Listener = (...args: unknown[]) => void;
const mockListeners = new Map<string, Set<Listener>>();
const mockSocket = {
    connected: true,
    emit: jest.fn(),
    connect: jest.fn(),
    on: jest.fn((event: string, listener: Listener) => {
        if (!mockListeners.has(event)) mockListeners.set(event, new Set());
        mockListeners.get(event)!.add(listener);
    }),
    off: jest.fn((event: string, listener: Listener) => mockListeners.get(event)?.delete(listener)),
};
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));
// No push registration in these tests.
jest.mock('@/lib/notifications', () => ({ registerForPush: jest.fn(), clearNotifications: jest.fn() }));

const ROOM = 7;
/** The running table: you and a bot (the win wait is the same at practice tables). */
const tableRoom = { name: 'Kocsma', owner: 'me', players: [{ username: 'me' }, { username: 'Bot Béla', bot: true }], slots: 2, visibility: 'public', inGame: true, settings: {} };
const tableRooms = { [ROOM]: tableRoom } as unknown as TRooms;
/** The room list the server sends with `game-won`: the won room is gone. */
const afterWin = { 9: { ...tableRoom, name: 'Other', inGame: false } } as unknown as TRooms;
const runningGame: Game = { ...emptyGame, userCards: { hand: [], table: 0, tableFlipped: [] }, deck: 0 };
const chat: ChatMessage[] = [{ id: 1, senderName: 'me', message: 'gg', time: '12:00' }];

/** The time from the win until the table closes (ms). */
const WIN_WAIT_MS = 9500;

const fire = async (event: string, ...args: unknown[]) => {
    await act(() => {
        mockListeners.get(event)?.forEach(listener => listener(...args));
    });
};

const wait = async (ms: number) => {
    await act(() => {
        jest.advanceTimersByTime(ms);
    });
};

async function setup() {
    const store = configureStore({
        reducer: { user: userReducer, rooms: roomsReducer, game: gameReducer, general: generalReducer, chat: chatReducer, friends: friendsReducer, dm: dmReducer },
    });
    store.dispatch(setUser({ id: 1, username: 'me', inGame: ROOM }));
    store.dispatch(setRooms(tableRooms));
    store.dispatch(updateGame(runningGame));
    store.dispatch(setMessages(chat));
    await render(
        <Provider store={store}>
            <GameSync />
        </Provider>,
    );
    return store;
}

beforeEach(() => {
    jest.useFakeTimers();
    mockListeners.clear();
    mockSocket.emit.mockClear();
});

afterEach(() => {
    jest.useRealTimers();
});

describe('after a win', () => {
    it('keeps the table, showing who won, for 9.5 s, then leaves it', async () => {
        const store = await setup();
        await fire('game-won', 'me', afterWin);
        expect(store.getState().general.winner).toBe('me');
        expect(store.getState().general.lastGameEnd).toBe('won');

        await wait(WIN_WAIT_MS - 1);
        // Still at the table (the old wait, 4.5 s, is long past).
        expect(store.getState().user?.inGame).toBe(ROOM);
        expect(store.getState().general.winner).toBe('me');
        expect(store.getState().rooms).toEqual(tableRooms);
        expect(store.getState().game).toEqual(runningGame);

        await wait(1);
        expect(store.getState().user?.inGame).toBeUndefined();
        expect(store.getState().general.winner).toBeNull();
        expect(store.getState().rooms).toEqual(afterWin);
        expect(store.getState().game).toEqual(emptyGame);
        // The chat stays as it was.
        expect(store.getState().chat).toEqual(chat);
    });

    it('holds a lobby room list sent meanwhile until the table closes, then shows the newest', async () => {
        const store = await setup();
        await fire('game-won', 'Bot Béla', afterWin);
        const newer = { ...afterWin, 10: { ...tableRoom, name: 'Newer', inGame: false } } as unknown as TRooms;
        await fire('rooms-listed', newer);
        // The table keeps its seats and avatars (they come from its room).
        expect(store.getState().rooms).toEqual(tableRooms);

        await wait(WIN_WAIT_MS);
        expect(store.getState().rooms).toEqual(newer);
        expect(store.getState().user?.inGame).toBeUndefined();
    });

    it('does not leave early when a re-sync finds no game', async () => {
        const store = await setup();
        await fire('game-won', 'me', afterWin);
        await wait(2000);
        await fire('game-state', { rooms: afterWin, roomId: null, game: null, messages: [] });
        expect(store.getState().user?.inGame).toBe(ROOM);
        expect(store.getState().general.winner).toBe('me');
        expect(store.getState().chat).toEqual(chat);

        await wait(WIN_WAIT_MS - 2000);
        expect(store.getState().user?.inGame).toBeUndefined();
        expect(store.getState().rooms).toEqual(afterWin);
    });
});

describe('outside the win wait', () => {
    it('a stopped game still leaves the table at once', async () => {
        const store = await setup();
        await fire('game-stopped', 'me', afterWin);
        expect(store.getState().user?.inGame).toBeUndefined();
        expect(store.getState().general.lastGameEnd).toBe('stopped');
        expect(store.getState().rooms).toEqual(afterWin);
    });

    it('room lists and a re-sync without a game apply at once', async () => {
        const store = await setup();
        await fire('rooms-listed', afterWin);
        expect(store.getState().rooms).toEqual(afterWin);
        await fire('game-state', { rooms: tableRooms, roomId: null, game: null, messages: [] });
        expect(store.getState().user?.inGame).toBeUndefined();
        expect(store.getState().rooms).toEqual(tableRooms);
    });
});
