import { useSyncExternalStore } from 'react';
import {
    DEFAULT_TABLE_SKIN,
    isCardBackId,
    isTableSkinId,
    unlockedLooks,
    type CardBackId,
    type LooksState,
    type LooksUpdate,
    type TableSkinId,
} from '@dutch-pub/shared';

import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';

// The player's looks (packages/shared looks.ts): the table skin and the card back on their own
// screen (every face-down card there; others see their own choice). The account (the server) is the truth; this device keeps the
// last known choice, so the table shows it at once on the next start and when offline. Talking
// to the server is `useLooks.ts`; this module only holds the state (no network: the game
// table reads it).

export type LooksStatus =
    /** Not asked yet (just started, signed out). */
    | 'idle'
    | 'loading'
    | 'ready'
    /** An older server without looks: defaults only, nothing to unlock. */
    | 'unsupported'
    /** Couldn't reach the server: the last known choice stays. */
    | 'error';

export type LooksSnapshot = {
    /** The table on this player's screen. */
    tableSkin: TableSkinId;
    /** The back on every card on their screen (null: none chosen, the room's colour). */
    cardBack: CardBackId | null;
    /** The server's last answer (null: not loaded, or an older server). */
    state: LooksState | null;
    status: LooksStatus;
};

const TABLE_SETTING = 'table-skin';
const BACK_SETTING = 'card-back';

const DEFAULTS: LooksSnapshot = { tableSkin: DEFAULT_TABLE_SKIN, cardBack: null, state: null, status: 'idle' };
let snapshot: LooksSnapshot = DEFAULTS;
const listeners = new Set<() => void>();

const publish = (next: Partial<LooksSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    listeners.forEach(listener => listener());
};

/** Remembers the choice on this device (read on the next start). */
const remember = (tableSkin: TableSkinId, cardBack: CardBackId | null) => {
    void setDeviceSetting(TABLE_SETTING, tableSkin);
    void setDeviceSetting(BACK_SETTING, cardBack ?? '');
};

/** On app start: the last known choice from this device, so the first table already has it. */
export async function initLooks(): Promise<void> {
    const [table, back] = await Promise.all([getDeviceSetting(TABLE_SETTING), getDeviceSetting(BACK_SETTING)]);
    // The server may have answered meanwhile: it wins.
    if (snapshot.state) return;
    publish({ tableSkin: isTableSkinId(table) ? table : DEFAULT_TABLE_SKIN, cardBack: isCardBackId(back) ? back : null });
}

/**
 * The server's looks (`GET` / `PUT /api/users/me/looks`): shown and remembered. A choice that is
 * locked now (an older server still sends it) is the default.
 */
export function applyLooksState(state: LooksState): void {
    const { tables, backs } = unlockedOf(state);
    const tableSkin = isTableSkinId(state.tableSkin) && tables.includes(state.tableSkin) ? state.tableSkin : DEFAULT_TABLE_SKIN;
    const cardBack = isCardBackId(state.cardBack) && backs.includes(state.cardBack) ? state.cardBack : null;
    publish({ state, tableSkin, cardBack, status: 'ready' });
    remember(tableSkin, cardBack);
}

/** Signed out, or an older server (`unsupported`): the defaults, and this device forgets the choice. */
export function resetLooks(status: LooksStatus = 'idle'): void {
    publish({ ...DEFAULTS, status });
    remember(DEFAULT_TABLE_SKIN, null);
}

export function setLooksStatus(status: LooksStatus): void {
    publish({ status });
}

/**
 * Shows a choice at once, before the server confirms it (`chooseLooks` in useLooks.ts puts
 * the previous snapshot back if it refuses). Not remembered until the server has it.
 */
export function previewLooks(update: LooksUpdate): LooksSnapshot {
    const previous = snapshot;
    publish({
        ...('tableSkin' in update ? { tableSkin: update.tableSkin ?? DEFAULT_TABLE_SKIN } : {}),
        ...('cardBack' in update ? { cardBack: update.cardBack ?? null } : {}),
    });
    return previous;
}

export function restoreLooks(previous: LooksSnapshot): void {
    publish(previous);
}

export function getLooks(): LooksSnapshot {
    return snapshot;
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** The player's looks (re-renders when they change). */
export function useLooksSnapshot(): LooksSnapshot {
    return useSyncExternalStore(subscribe, () => snapshot);
}

/** The table skin for this player's screen. */
export function useChosenTableSkin(): TableSkinId {
    return useSyncExternalStore(subscribe, () => snapshot.tableSkin);
}

/** The card back chosen in the Looks store (null: none, the room's); `useTableCardBack` draws it. */
export function useChosenCardBack(): CardBackId | null {
    return useSyncExternalStore(subscribe, () => snapshot.cardBack);
}

/** What is unlocked: the server's answer, or only the defaults while it is unknown. */
export function unlockedOf(state: LooksState | null): { tables: TableSkinId[]; backs: CardBackId[] } {
    if (!state?.unlocked) return unlockedLooks(null);
    return { tables: state.unlocked.tables.filter(isTableSkinId), backs: state.unlocked.backs.filter(isCardBackId) };
}

/** Tests: back to a fresh start. */
export function resetLooksForTests(): void {
    snapshot = DEFAULTS;
    listeners.forEach(listener => listener());
}
