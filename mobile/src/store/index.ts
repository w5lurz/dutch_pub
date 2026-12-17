import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';

import { chatReducer } from './chatSlice';
import { dmReducer } from './dmSlice';
import { friendsReducer } from './friendsSlice';
import { gameReducer } from './gameSlice';
import { generalReducer } from './generalSlice';
import { roomsReducer } from './roomsSlice';
import { userReducer } from './userSlice';

const rootReducer = combineReducers({
    user: userReducer,
    rooms: roomsReducer,
    game: gameReducer,
    general: generalReducer,
    chat: chatReducer,
    friends: friendsReducer,
    dm: dmReducer,
});

export type RootState = ReturnType<typeof rootReducer>;

/** The app's store; tests make fresh ones (with a starting state) so they don't share it. */
export const makeStore = (preloadedState?: Partial<RootState>) => configureStore({ reducer: rootReducer, preloadedState });
export type AppStore = ReturnType<typeof makeStore>;

export const store = makeStore();

export type AppDispatch = AppStore['dispatch'];

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
