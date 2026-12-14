import type { ReactElement, ReactNode } from 'react';
import { render, renderHook } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { makeStore, type AppStore, type RootState } from '@/store';

type StoreOptions = {
    /** Starting state for a fresh store (the slices' reducers only assign, so this is the same as dispatching first). */
    preloadedState?: Partial<RootState>;
    /** A store the test already has: kept across several renders, or one made before the render. */
    store?: AppStore;
};

const storeWrapper = (store: AppStore) =>
    function StoreProvider({ children }: { children: ReactNode }) {
        return <Provider store={store}>{children}</Provider>;
    };

/** Renders `ui` with the app's real reducers; the store comes back with the result. */
export async function renderWithStore(ui: ReactElement, { preloadedState, store = makeStore(preloadedState) }: StoreOptions = {}) {
    // A wrapper rather than wrapping `ui`, so rerender() keeps the store.
    const view = await render(ui, { wrapper: storeWrapper(store) });
    // Not a spread: the result's `root` and `container` are getters.
    return Object.assign(view, { store });
}

/** renderHook with the app's real reducers; the store comes back with the result. */
export async function renderHookWithStore<Result>(hook: () => Result, { preloadedState, store = makeStore(preloadedState) }: StoreOptions = {}) {
    const view = await renderHook(hook, { wrapper: storeWrapper(store) });
    return Object.assign(view, { store });
}
