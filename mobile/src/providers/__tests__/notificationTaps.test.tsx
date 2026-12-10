import { useEffect } from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { act, render } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Provider } from 'react-redux';

import { useSession } from '@/hooks/useSession';
import { api } from '@/lib/api';
import chatReducer from '@/store/chatSlice';
import dmReducer, { setOpenChat } from '@/store/dmSlice';
import friendsReducer from '@/store/friendsSlice';
import gameReducer from '@/store/gameSlice';
import generalReducer from '@/store/generalSlice';
import roomsReducer from '@/store/roomsSlice';
import userReducer from '@/store/userSlice';

import { GameSync } from '../GameSync';
import { NotificationTaps } from '../NotificationTaps';

const mockRouter = { push: jest.fn(), navigate: jest.fn(), replace: jest.fn() };
let mockNavigationKey: string | undefined = 'root';
jest.mock('expo-router', () => ({
    useRouter: () => mockRouter,
    useRootNavigationState: () => (mockNavigationKey ? { key: mockNavigationKey } : undefined),
}));

const mockSocket = { connected: true, emit: jest.fn(), connect: jest.fn(), on: jest.fn(), off: jest.fn() };
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true, reconnect: jest.fn() }) }));
// No push registration (no server) in these tests; the tap handling is the real one.
jest.mock('@/lib/notifications', () => ({ ...jest.requireActual('@/lib/notifications'), registerForPush: jest.fn(), clearNotifications: jest.fn() }));

// The session restore: a stored token, and the server answers with the user when told to.
let mockStoredToken: string | null = 'x.e30.sig';
let answerUser: (user: object) => void = () => {};
jest.mock('@/lib/authToken', () => ({
    getToken: jest.fn(async () => mockStoredToken),
    getRefreshToken: jest.fn(async () => null),
    setToken: jest.fn(async () => {}),
    clearToken: jest.fn(async () => {}),
}));
jest.mock('@/lib/api', () => ({
    api: {
        getUser: jest.fn(
            () =>
                new Promise(resolve => {
                    answerUser = user => resolve({ ok: true, status: 200, json: async () => user });
                }),
        ),
    },
}));

const ME = { id: 1, username: 'me', isGuest: false };

let tapCount = 0;
/** A tapped notification with `data` (a new one each time, as the phone gives them). */
const tap = (data: Record<string, unknown>, identifier = `tap-${++tapCount}`) =>
    ({ actionIdentifier: 'expo.modules.notifications.actions.DEFAULT', notification: { date: Date.now(), request: { identifier, content: { title: 'x', body: 'y', data } } } }) as never;

/** The listener the app subscribed to taps with (the latest). */
const tapListener = () => {
    const calls = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls;
    return calls[calls.length - 1][0] as (response: unknown) => void;
};

/** RestoreSession of the root layout. */
function Restore() {
    const { restoreSession } = useSession();
    useEffect(() => {
        restoreSession();
    }, [restoreSession]);
    return null;
}

const makeStore = () =>
    configureStore({
        reducer: { user: userReducer, rooms: roomsReducer, game: gameReducer, general: generalReducer, chat: chatReducer, friends: friendsReducer, dm: dmReducer },
    });

/** The root layout's order: the restore, GameSync, then the taps. */
const show = (store: ReturnType<typeof makeStore>) =>
    render(
        <Provider store={store}>
            <Restore />
            <GameSync />
            <NotificationTaps />
        </Provider>,
    );

/** The server answers the restore with `user`. */
const restored = async (user: object = ME) => {
    await act(async () => {
        answerUser(user);
    });
};

beforeEach(() => {
    mockRouter.push.mockClear();
    mockRouter.navigate.mockClear();
    mockNavigationKey = 'root';
    mockStoredToken = 'x.e30.sig';
    jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(null);
    jest.mocked(Notifications.clearLastNotificationResponse).mockClear();
    jest.mocked(Notifications.addNotificationResponseReceivedListener).mockClear();
});

describe('tapping a notification', () => {
    it('a chat message that opened the closed app opens that chat once the user is back', async () => {
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(tap({ chatWith: 'Bence' }));
        const store = makeStore();
        await show(store);
        // No user yet: the chat would send to the Account tab.
        expect(mockRouter.push).not.toHaveBeenCalled();
        await restored();
        expect(store.getState().user?.username).toBe('me');
        expect(mockRouter.push).toHaveBeenCalledTimes(1);
        expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/chat/[username]', params: { username: 'Bence' } });
        expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
    });

    it('waits for the navigator too', async () => {
        mockNavigationKey = undefined;
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(tap({ chatWith: 'Bence' }));
        const store = makeStore();
        const view = await show(store);
        await restored();
        expect(mockRouter.push).not.toHaveBeenCalled();
        mockNavigationKey = 'root';
        await view.rerender(
            <Provider store={store}>
                <Restore />
                <GameSync />
                <NotificationTaps />
            </Provider>,
        );
        expect(mockRouter.push).toHaveBeenCalledTimes(1);
    });

    it('with the app open or in the background, opens the chat at once', async () => {
        const store = makeStore();
        await show(store);
        await restored();
        await act(() => tapListener()(tap({ chatWith: 'Bence' })));
        expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/chat/[username]', params: { username: 'Bence' } });
        // That chat is already open: not a second time on top.
        mockRouter.push.mockClear();
        await act(() => {
            store.dispatch(setOpenChat('Bence'));
        });
        await act(() => tapListener()(tap({ chatWith: 'Bence' })));
        expect(mockRouter.push).not.toHaveBeenCalled();
    });

    it('the same tap, as the last response and as the event, or after subscribing again, counts once', async () => {
        const response = tap({ chatWith: 'Bence' });
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response);
        const store = makeStore();
        const view = await show(store);
        await act(() => tapListener()(response));
        await restored();
        expect(mockRouter.push).toHaveBeenCalledTimes(1);
        await act(() => tapListener()(response));
        // Mounted again (a new subscription) while the phone still reports it as the last response.
        await view.unmount();
        await show(store);
        expect(mockRouter.push).toHaveBeenCalledTimes(1);
    });

    it('an invitation that opened the app: the Play tab and its invitation sheet, after the user is back', async () => {
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(tap({ roomId: 12 }));
        const store = makeStore();
        await show(store);
        expect(mockRouter.navigate).not.toHaveBeenCalled();
        await restored();
        expect(mockRouter.navigate).toHaveBeenCalledWith('/play');
        // Not cleared by the new user's arrival (GameSync's clearFriends).
        expect(store.getState().friends.invitePrompt).toBe(12);
    });

    it('a friend request that opened the app: the Friends sheet, after the user is back', async () => {
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(tap({ friendRequest: 'Bence' }));
        const store = makeStore();
        await show(store);
        await restored();
        expect(mockRouter.navigate).toHaveBeenCalledWith('/play');
        expect(store.getState().friends.sheetOpen).toBe(true);
    });

    it('an invitation and a friend request with the app open', async () => {
        const store = makeStore();
        await show(store);
        await restored();
        await act(() => tapListener()(tap({ roomId: 3 })));
        expect(mockRouter.navigate).toHaveBeenCalledWith('/play');
        expect(store.getState().friends.invitePrompt).toBe(3);
        await act(() => tapListener()(tap({ friendRequest: 'Bence' })));
        expect(store.getState().friends.sheetOpen).toBe(true);
    });

    it('logged out: the tap just opens the app', async () => {
        mockStoredToken = null;
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(tap({ chatWith: 'Bence' }));
        const store = makeStore();
        await show(store);
        await act(async () => {});
        expect(store.getState().general.sessionRestored).toBe(true);
        expect(mockRouter.push).not.toHaveBeenCalled();
        expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('in a running game: the game stays ("your turn" and a chat message alike)', async () => {
        const store = makeStore();
        await show(store);
        await restored({ ...ME, inGame: 5 });
        await act(() => tapListener()(tap({ roomId: 5 })));
        await act(() => tapListener()(tap({ chatWith: 'Bence' })));
        expect(mockRouter.push).not.toHaveBeenCalled();
        expect(mockRouter.navigate).not.toHaveBeenCalled();
        expect(store.getState().friends.invitePrompt).toBeNull();
    });

    it('the server out of reach on start: no user, the tap just opens the app', async () => {
        jest.mocked(api.getUser).mockRejectedValueOnce(new Error('offline'));
        jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(tap({ friendRequest: 'Bence' }));
        const store = makeStore();
        await show(store);
        await act(async () => {});
        expect(store.getState().general.sessionRestored).toBe(true);
        expect(store.getState().user).toBeNull();
        expect(mockRouter.navigate).not.toHaveBeenCalled();
        expect(store.getState().friends.sheetOpen).toBe(false);
    });
});
