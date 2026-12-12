import type { ReactNode } from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import type { Game, TCard } from '@dutch-pub/shared';

import { useGameActions } from '../useGameActions';
import chatReducer from '@/store/chatSlice';
import gameReducer, { updateGame } from '@/store/gameSlice';
import generalReducer from '@/store/generalSlice';
import roomsReducer, { setRooms } from '@/store/roomsSlice';
import userReducer, { setUser } from '@/store/userSlice';

const mockSocket = { emit: jest.fn() };
jest.mock('@/providers/SocketProvider', () => ({
    useSocket: () => ({ socket: mockSocket, connected: true }),
}));

const card = (value: number, color = 'hearts'): TCard => ({ name: String(value), value, color });

const ROOM = 7;

async function setup(game: Partial<Game>, rooms?: Parameters<typeof setRooms>[0]) {
    const store = configureStore({
        reducer: { user: userReducer, rooms: roomsReducer, game: gameReducer, general: generalReducer, chat: chatReducer },
    });
    store.dispatch(setUser({ id: 1, username: 'me', inGame: ROOM }));
    if (rooms) store.dispatch(setRooms(rooms));
    store.dispatch(
        updateGame({
            userCards: { hand: [card(5), card(12)], tableFlipped: [], table: 3 },
            opponents: {},
            deck: 10,
            laidCards: [card(9)],
            burntCards: null,
            active: true,
            ...game,
        }),
    );
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
    const hook = await renderHook(() => useGameActions(), { wrapper });
    return { store, hook };
}

beforeEach(() => mockSocket.emit.mockClear());

describe('useGameActions.layCard', () => {
    it('sends a valid move and reports it as sent', async () => {
        const { hook } = await setup({ laidCards: [card(4)] });
        let sent = false;
        await act(async () => {
            sent = hook.result.current.layCard(card(5), 0, true);
        });
        expect(sent).toBe(true);
        expect(mockSocket.emit).toHaveBeenCalledWith('lay-card', { card: card(5), cardIndex: 0, roomId: ROOM, username: 'me' });
    });

    it('sends several cards of the same value together', async () => {
        const { hook } = await setup({ laidCards: [card(4)] });
        const fives = [card(5), card(5, 'spades'), card(5, 'clubs')];
        await act(async () => {
            expect(hook.result.current.layCard(fives, 1, true)).toBe(true);
        });
        expect(mockSocket.emit).toHaveBeenCalledWith('lay-card', { card: fives[0], cards: fives, cardIndex: 1, roomId: ROOM, username: 'me' });
    });

    it('refuses several cards of different values', async () => {
        const { hook, store } = await setup({ laidCards: [card(4)] });
        await act(async () => {
            expect(hook.result.current.layCard([card(5), card(6)], 0, true)).toBe(false);
        });
        expect(mockSocket.emit).not.toHaveBeenCalledWith('lay-card', expect.anything());
        expect(store.getState().general.toast?.message).toBe('Only cards of the same value can be laid together.');
    });

    it('refuses a card that does not fit the pile, with a toast', async () => {
        const { hook, store } = await setup({ laidCards: [card(12)] });
        let sent = true;
        await act(async () => {
            sent = hook.result.current.layCard(card(5), 0, true);
        });
        expect(sent).toBe(false);
        expect(mockSocket.emit).not.toHaveBeenCalledWith('lay-card', expect.anything());
        expect(store.getState().general.toast?.message).toBe('You cannot lay that card.');
    });

    it('refuses moves out of turn or of cards that are not playable yet', async () => {
        const { hook, store } = await setup({ active: false, laidCards: [card(4)] });
        await act(async () => {
            expect(hook.result.current.layCard(card(5), 0, true)).toBe(false);
        });
        expect(store.getState().general.toast?.message).toBe("It's not your turn yet.");

        const other = await setup({ laidCards: [card(4)] });
        await act(async () => {
            expect(other.hook.result.current.layCard(card(9), 0, false)).toBe(false);
        });
        expect(other.store.getState().general.toast?.message).toBe('You cannot place that card!');
        expect(mockSocket.emit).not.toHaveBeenCalledWith('lay-card', expect.anything());
    });
});

describe('useGameActions.callPlayer (a face-down Ace)', () => {
    const ace = { ...card(14), name: 'Call Next', isMagicCard: true };

    it('sends whom your face-down Ace calls, or nobody named (the next player)', async () => {
        const { hook } = await setup({ laidCards: [ace], callPick: 'me', userCards: { hand: [], tableFlipped: [], table: 2 } });
        await act(async () => hook.result.current.callPlayer('Julcsi'));
        expect(mockSocket.emit).toHaveBeenCalledWith('call-player', { roomId: ROOM, username: 'me', call: 'Julcsi' });
        await act(async () => hook.result.current.callPlayer());
        expect(mockSocket.emit).toHaveBeenLastCalledWith('call-player', { roomId: ROOM, username: 'me' });
    });

    it('does nothing when the server is not waiting for your choice', async () => {
        const { hook } = await setup({ laidCards: [ace], callPick: 'Julcsi' });
        await act(async () => hook.result.current.callPlayer('Lacika'));
        expect(mockSocket.emit).not.toHaveBeenCalledWith('call-player', expect.anything());
    });

    it('never picks up the pile while you choose', async () => {
        await setup({ laidCards: [ace], callPick: 'me', userCards: { hand: [card(5)], tableFlipped: [], table: 0 } });
        expect(mockSocket.emit).not.toHaveBeenCalledWith('draw-cards', expect.anything());
    });
});

describe('useGameActions add-ons', () => {
    it('lays another card of the value you just laid out of turn, even if it would not fit by the rules', async () => {
        const { hook } = await setup({ active: false, addOnBy: 'me', userCards: { hand: [card(9, 'spades'), card(12)], tableFlipped: [], table: 3 }, laidCards: [card(9)] });
        await act(async () => {
            expect(hook.result.current.layCard(card(9, 'spades'), 0, true)).toBe(true);
        });
        expect(mockSocket.emit).toHaveBeenCalledWith('lay-card', { card: card(9, 'spades'), cardIndex: 0, roomId: ROOM, username: 'me' });
    });

    it('refuses other cards, and add-ons once someone else laid the top card', async () => {
        const { hook, store } = await setup({ active: false, addOnBy: 'me', userCards: { hand: [card(9, 'spades'), card(12)], tableFlipped: [], table: 3 }, laidCards: [card(9)] });
        await act(async () => {
            expect(hook.result.current.layCard(card(12), 1, true)).toBe(false);
        });
        expect(store.getState().general.toast?.message).toBe("It's not your turn yet.");
        const later = await setup({ active: false, addOnBy: 'you', userCards: { hand: [card(9, 'spades')], tableFlipped: [], table: 3 }, laidCards: [card(9)] });
        await act(async () => {
            expect(later.hook.result.current.layCard(card(9, 'spades'), 0, true)).toBe(false);
        });
        expect(mockSocket.emit).not.toHaveBeenCalledWith('lay-card', expect.anything());
    });
});

/** The room you play in, with the given way of picking up (a table picks up by tap by default). */
const roomPickingUp = (pickUp: 'auto' | 'manual') =>
    ({
        [ROOM]: {
            name: 'r',
            owner: 'me',
            players: [{ username: 'me' }, { username: 'other' }],
            slots: 2,
            socketRoomId: 'game-' + ROOM,
            visibility: 'public',
            inGame: true,
            settings: { pickUp },
        },
    }) as never;

describe('useGameActions auto pick-up (a table set to Automatic)', () => {
    const autoRoom = roomPickingUp('auto');
    it('picks up the pile once when no card can be laid, also across re-renders', async () => {
        const { hook } = await setup({ userCards: { hand: [card(5)], tableFlipped: [], table: 3 }, laidCards: [card(13)] }, autoRoom);
        await hook.rerender({});
        await hook.rerender({});
        const draws = mockSocket.emit.mock.calls.filter(([event]) => event === 'draw-cards');
        expect(draws).toEqual([['draw-cards', { roomId: ROOM, username: 'me' }]]);
    });

    it('does not pick up when a card can be laid', async () => {
        await setup({ laidCards: [card(4)] }, autoRoom);
        expect(mockSocket.emit).not.toHaveBeenCalledWith('draw-cards', expect.anything());
    });

    it('does not pick up when it is not your turn', async () => {
        await setup({ active: false, laidCards: [card(13)] }, autoRoom);
        expect(mockSocket.emit).not.toHaveBeenCalledWith('draw-cards', expect.anything());
    });

    it('picks up again for a new stuck state', async () => {
        const { store } = await setup({ userCards: { hand: [card(5)], tableFlipped: [], table: 3 }, laidCards: [card(13)] }, autoRoom);
        await act(async () => {
            store.dispatch(
                updateGame({ ...store.getState().game, userCards: { hand: [card(3)], tableFlipped: [], table: 3 }, laidCards: [card(12)] }),
            );
        });
        expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'draw-cards')).toHaveLength(2);
    });
});

describe('useGameActions picking up by tap', () => {
    const manualRoom = roomPickingUp('manual');
    const stuck = { userCards: { hand: [card(5)], tableFlipped: [], table: 3 }, laidCards: [card(13)] };

    it('waits for a tap on the pile instead of picking up at once', async () => {
        const { hook } = await setup(stuck, manualRoom);
        expect(mockSocket.emit).not.toHaveBeenCalledWith('draw-cards', expect.anything());
        expect(hook.result.current.mustPickUp).toBe(true);
        await act(async () => {
            hook.result.current.pickUpPile();
            hook.result.current.pickUpPile();
        });
        expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'draw-cards')).toEqual([['draw-cards', { roomId: ROOM, username: 'me' }]]);
    });

    it('does not ask for a pick-up when a card fits, or out of turn', async () => {
        const fits = await setup({ laidCards: [card(4)] }, manualRoom);
        expect(fits.hook.result.current.mustPickUp).toBe(false);
        const notMyTurn = await setup({ ...stuck, active: false }, manualRoom);
        expect(notMyTurn.hook.result.current.mustPickUp).toBe(false);
        await act(async () => notMyTurn.hook.result.current.pickUpPile());
        expect(mockSocket.emit).not.toHaveBeenCalledWith('draw-cards', expect.anything());
    });
});

describe('useGameActions taking face-up cards along (an empty hand, none of them fits)', () => {
    const queens = [card(12), card(12, 'spades')];
    // A King on the pile, a 5 and two Queens face up: which go along with the pile?
    const stuck = { userCards: { hand: [], tableFlipped: [card(5, 'clubs'), ...queens], table: 3 }, laidCards: [card(13)], deck: 0, faceUpPickUp: true };

    it('a table picking up at once waits for the choice, which opens by itself', async () => {
        const { hook } = await setup(stuck, roomPickingUp('auto'));
        expect(mockSocket.emit).not.toHaveBeenCalledWith('draw-cards', expect.anything());
        expect(hook.result.current.faceUpChoice).toEqual([[card(5, 'clubs')], queens]);
        expect(hook.result.current.openFaceUpChoice).toBe(true);
        expect(hook.result.current.mustPickUp).toBe(true);
        await act(async () => hook.result.current.pickUpPile(queens));
        expect(mockSocket.emit.mock.calls.filter(([event]) => event === 'draw-cards')).toEqual([['draw-cards', { roomId: ROOM, username: 'me', faceUp: queens }]]);
    });

    it('a table picking up by tap: the tap opens it (not by itself)', async () => {
        const { hook } = await setup(stuck, roomPickingUp('manual'));
        expect(hook.result.current.faceUpChoice).toHaveLength(2);
        expect(hook.result.current.openFaceUpChoice).toBe(false);
        expect(hook.result.current.mustPickUp).toBe(true);
    });

    it('a single face-up card: no choice, picked up at once (the server takes it)', async () => {
        const { hook } = await setup({ ...stuck, userCards: { hand: [], tableFlipped: [card(5, 'clubs')], table: 3 } }, roomPickingUp('auto'));
        expect(hook.result.current.faceUpChoice).toBeNull();
        expect(mockSocket.emit).toHaveBeenCalledWith('draw-cards', { roomId: ROOM, username: 'me' });
    });

    it('an older server (no faceUpPickUp): no choice, as before', async () => {
        const { hook } = await setup({ ...stuck, faceUpPickUp: undefined }, roomPickingUp('auto'));
        expect(hook.result.current.faceUpChoice).toBeNull();
        expect(mockSocket.emit).toHaveBeenCalledWith('draw-cards', { roomId: ROOM, username: 'me' });
    });

    it('a press event passed by a tap handler is no choice', async () => {
        const { hook } = await setup(stuck, roomPickingUp('manual'));
        await act(async () => (hook.result.current.pickUpPile as (event: unknown) => void)({ nativeEvent: {} }));
        expect(mockSocket.emit).toHaveBeenCalledWith('draw-cards', { roomId: ROOM, username: 'me' });
    });
});

describe('useGameActions.stopGame', () => {
    const room = (owner: string) => ({
        [ROOM]: { name: 'r', owner, players: [{ username: 'me' }, { username: 'other' }], slots: 2, socketRoomId: `game-${ROOM}`, visibility: 'public' },
    });

    it('lets the room owner stop the game', async () => {
        const { store, hook } = await setup({});
        await act(async () => {
            store.dispatch(setRooms(room('me') as never));
        });
        expect(hook.result.current.canStop).toBe(true);
        await act(async () => hook.result.current.stopGame());
        expect(mockSocket.emit).toHaveBeenCalledWith('stop-game', ROOM);
    });

    it('does nothing for the other players', async () => {
        const { store, hook } = await setup({});
        await act(async () => {
            store.dispatch(setRooms(room('other') as never));
        });
        expect(hook.result.current.canStop).toBe(false);
        await act(async () => hook.result.current.stopGame());
        expect(mockSocket.emit).not.toHaveBeenCalledWith('stop-game', expect.anything());
    });
});

describe('useGameActions.setBotSpeed', () => {
    const room = (owner: string, bot: boolean) => ({
        [ROOM]: {
            name: 'r',
            owner,
            players: [{ username: 'me' }, { username: bot ? '🤖 Queen Bee' : 'other', ...(bot && { bot: true }) }],
            slots: 2,
            socketRoomId: `game-${ROOM}`,
            visibility: 'private',
        },
    });

    it('lets the owner of a table with bots change their speed', async () => {
        const { store, hook } = await setup({});
        await act(async () => {
            store.dispatch(setRooms(room('me', true) as never));
        });
        expect(hook.result.current.canSetBotSpeed).toBe(true);
        await act(async () => hook.result.current.setBotSpeed('fast'));
        expect(mockSocket.emit).toHaveBeenCalledWith('set-bot-speed', { roomId: ROOM, speed: 'fast' });
    });

    it('does nothing without bots, or for the other players', async () => {
        for (const [owner, bot] of [['me', false], ['other', true]] as const) {
            const { store, hook } = await setup({});
            await act(async () => {
                store.dispatch(setRooms(room(owner, bot) as never));
            });
            expect(hook.result.current.canSetBotSpeed).toBe(false);
            await act(async () => hook.result.current.setBotSpeed('slow'));
        }
        expect(mockSocket.emit).not.toHaveBeenCalledWith('set-bot-speed', expect.anything());
    });
});
