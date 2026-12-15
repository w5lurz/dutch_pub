import type { Dispatch } from '@reduxjs/toolkit';

import type { ToastType } from '@/lib/types';
import { setToast } from '@/store/generalSlice';

/** How long each kind of toast stays by default (what most call sites used); a chat message gets a bit longer to read. */
export const TOAST_MS: Record<ToastType, number> = {
    success: 3000,
    info: 3000,
    warning: 3000,
    error: 3000,
    sad: 3000,
    message: 4000,
};

export type ToastOptions = {
    ms?: number;
    /**
     * A fixed id: the toast host keys its animation by id, so showing the same toast again while it
     * is up only restarts its timer instead of animating a new one in.
     */
    id?: string;
};

let seq = 0;

/** Shows a toast: `ms` (or `{ ms, id }`) overrides the type's default duration. */
export function showToast(dispatch: Dispatch, type: ToastType, message: string, ms?: number | ToastOptions) {
    const options = typeof ms === 'number' ? { ms } : (ms ?? {});
    // The counter keeps two toasts in the same millisecond apart (each animates in).
    const id = options.id ?? `${type}-${Date.now()}-${++seq}`;
    dispatch(setToast({ id, type, message, duration: options.ms ?? TOAST_MS[type] }));
}
