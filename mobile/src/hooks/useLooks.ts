import type { LooksState, LooksUpdate } from '@dutch-pub/shared';

import { serverMessage } from '@/i18n';
import { api } from '@/lib/api';
import { applyLooksState, getLooks, previewLooks, resetLooks, restoreLooks, setLooksStatus } from '@/lib/looks';

// The player's looks on the server (`/api/users/me/looks`), kept in lib/looks.ts.

/** Loads the player's looks (guests get the defaults). An older server (404): defaults only. */
export async function loadLooks(): Promise<void> {
    if (getLooks().status !== 'ready') setLooksStatus('loading');
    try {
        const res = await api.getLooks();
        if (res.status === 404) return resetLooks('unsupported');
        if (!res.ok) return setLooksStatus('error');
        applyLooksState((await res.json()) as LooksState);
    } catch {
        // Offline: the last known choice stays.
        setLooksStatus('error');
    }
}

export type ChooseResult = { ok: true } | { ok: false; message: string };

/**
 * Chooses a table skin and / or card back: shown at once, saved on the account, put back as it
 * was if the server refuses (the message says why, in the app's language).
 */
export async function chooseLooks(update: LooksUpdate): Promise<ChooseResult> {
    const previous = previewLooks(update);
    try {
        const res = await api.setLooks(update);
        if (res.ok) {
            applyLooksState((await res.json()) as LooksState);
            return { ok: true };
        }
        restoreLooks(previous);
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        return { ok: false, message: serverMessage(body?.message ?? 'Something went wrong. Please try again.') };
    } catch {
        restoreLooks(previous);
        return { ok: false, message: serverMessage('Something went wrong. Please try again.') };
    }
}
