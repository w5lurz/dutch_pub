import { act, renderHook } from '@testing-library/react-native';
import type { ChatMessage, Game, ServerToClientEvents, TRooms } from '@dutch-pub/shared';

import { GameSync } from '../GameSync';
import { useEmotes } from '@/lib/emotes';
import { initialState as emptyGame } from '@/store/gameSlice';
import { createMockSocket } from '@/test/mockSocket';
import { renderWithStore } from '@/test/renderWithStore';

// A socket that remembers its listeners, so a test can play the server's events.
const mockSocket = createMockSocket();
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

const fire = async <Event extends keyof ServerToClientEvents>(event: Event, ...args: Parameters<ServerToClientEvents[Event]>) => {
    await act(() => {
        mockSocket.serverEmit(event, ...args);
    });
};

const wait = async (ms: number) => {
    await act(() => {
        jest.advanceTimersByTime(ms);
    });
};

async function setup() {
    const { store } = await renderWithStore(<GameSync />, {
        preloadedState: { user: { id: 1, username: 'me', inGame: ROOM }, rooms: tableRooms, game: runningGame, chat },
    });
    return store;
}

beforeEach(() => {
    jest.useFakeTimers();
    mockSocket.reset();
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


// An emotion bubble lasts 3 s; one from the last game must not show on the next table.
describe('emote bubbles', () => {
    const shown = async () => (await renderHook(() => useEmotes())).result;

    it('are cleared when a game is stopped', async () => {
        await setup();
        const emotes = await shown();
        await fire('emote-sent', { username: 'Bot Béla', emote: 'hello' });
        expect(emotes.current['Bot Béla']?.emote).toBe('hello');
        await fire('game-stopped', 'me', afterWin);
        expect(emotes.current).toEqual({});
    });

    it('are cleared when a new game starts', async () => {
        await setup();
        const emotes = await shown();
        await fire('emote-sent', { username: 'Bot Béla', emote: 'angry' });
        await fire('game-started', runningGame, tableRooms, ROOM);
        expect(emotes.current).toEqual({});
    });

    it('are cleared when the table closes after a win', async () => {
        await setup();
        const emotes = await shown();
        await fire('game-won', 'me', afterWin);
        await wait(WIN_WAIT_MS - 1);
        await fire('emote-sent', { username: 'Bot Béla', emote: 'thumbsUp' });
        expect(emotes.current['Bot Béla']?.emote).toBe('thumbsUp');
        await wait(1);
        expect(emotes.current).toEqual({});
    });
});
