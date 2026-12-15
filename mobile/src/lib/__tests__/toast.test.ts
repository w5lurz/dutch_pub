import { makeStore } from '@/store';

import { showToast, TOAST_MS } from '../toast';

describe('showToast', () => {
    it("shows the toast for its type's default time", () => {
        const store = makeStore();
        showToast(store.dispatch, 'error', 'Nope.');
        expect(store.getState().general.toast).toMatchObject({ type: 'error', message: 'Nope.', duration: TOAST_MS.error });
        showToast(store.dispatch, 'message', 'Hi!');
        expect(store.getState().general.toast).toMatchObject({ type: 'message', duration: 4000 });
    });

    it('takes a duration, alone or with a fixed id', () => {
        const store = makeStore();
        showToast(store.dispatch, 'sad', 'Suspended.', 8000);
        expect(store.getState().general.toast?.duration).toBe(8000);
        showToast(store.dispatch, 'info', 'Log in first.', { ms: 5000, id: 'invite-link-login-7' });
        expect(store.getState().general.toast).toMatchObject({ id: 'invite-link-login-7', duration: 5000 });
        showToast(store.dispatch, 'info', 'Stay.', { id: 'game-back-blocked' });
        expect(store.getState().general.toast).toMatchObject({ id: 'game-back-blocked', duration: TOAST_MS.info });
    });

    // The toast host keys its animation by id: each new toast must animate in, even in the same millisecond.
    it('gives every toast without a fixed id a new id', () => {
        const store = makeStore();
        showToast(store.dispatch, 'info', 'One');
        const first = store.getState().general.toast?.id;
        showToast(store.dispatch, 'info', 'Two');
        expect(store.getState().general.toast?.id).not.toBe(first);
    });
});
