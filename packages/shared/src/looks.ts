// Looks: the table skin and the card back each player picks for their own screen (the back is on
// every card at their table; the others see their own choice). The ids and the unlock rules are shared, so the server (which checks a
// choice) and the app (which shows what is locked and why) agree. The art lives in the mobile
// app (mobile/src/components/looks).

/** Table skins, by id. Only append: saved choices refer to these. 'garden' is the default. */
export const TABLE_SKIN_IDS = ['garden', 'felt', 'oilcloth', 'oilclothFlowers', 'pubWood'] as const;
export type TableSkinId = (typeof TABLE_SKIN_IDS)[number];

/**
 * Card backs, by id. Only append. 'red' and 'blue' are also the room's deck colours
 * (`CardBackColor`); a player without a back of their own sees the room's.
 */
export const CARD_BACK_IDS = ['red', 'blue', 'green', 'charcoal', 'hollandPub'] as const;
export type CardBackId = (typeof CARD_BACK_IDS)[number];

export const DEFAULT_TABLE_SKIN: TableSkinId = 'garden';

/** When a seasonal look can be earned (month-day, both inclusive; `from` after `to` spans the new year). */
export const SEASONS = {
    winter: { from: '12-01', to: '02-28' },
} as const;
export type Season = keyof typeof SEASONS;

/**
 * How a look is unlocked:
 * - 'default': everyone has it (guests too);
 * - `{ games }`: after that many finished games (recorded games: practice games with bots don't count);
 * - 'paid': bought (no purchases yet);
 * - `{ season, friendGames }`: earned in its season by finishing that many games with at least
 *   one accepted friend at the table.
 * While the server's LOOKS_FREE is on (the closed test), every look is unlocked for every player
 * with an account, whatever its rule (`LooksProgress.allFree`).
 */
export type UnlockRule = 'default' | 'paid' | { games: number } | { season: Season; friendGames: number };

/** What unlocks depend on, for one player. */
export type LooksProgress = {
    /** Finished (recorded) games the player was in. */
    games: number;
    /** Finished games with at least one accepted friend at the table. */
    friendGames: number;
    /**
     * Every look is free for everyone (the server's LOOKS_FREE, the closed test); the rules count
     * again once it is off.
     */
    allFree: boolean;
};

/** Games to play before the first release's looks unlock. */
export const FIRST_RELEASE_GAMES = 10;

export const TABLE_SKIN_UNLOCKS: Record<TableSkinId, UnlockRule> = {
    garden: 'default',
    felt: { games: FIRST_RELEASE_GAMES },
    oilcloth: { games: FIRST_RELEASE_GAMES },
    // Added after the first release: paid (the owner's rule), so free only while LOOKS_FREE is on.
    oilclothFlowers: 'paid',
    pubWood: 'paid',
};

export const CARD_BACK_UNLOCKS: Record<CardBackId, UnlockRule> = {
    red: 'default',
    blue: 'default',
    green: { games: FIRST_RELEASE_GAMES },
    charcoal: { games: FIRST_RELEASE_GAMES },
    hollandPub: { games: FIRST_RELEASE_GAMES },
};

// `includes` on the plain array: an id like 'constructor' or 'toString' is not a look.
export const isTableSkinId = (value: unknown): value is TableSkinId =>
    typeof value === 'string' && (TABLE_SKIN_IDS as readonly string[]).includes(value);

export const isCardBackId = (value: unknown): value is CardBackId =>
    typeof value === 'string' && (CARD_BACK_IDS as readonly string[]).includes(value);

/** Whether `date` falls in `season` (by the server's / phone's calendar). */
export function inSeason(season: Season, date: Date = new Date()): boolean {
    const { from, to } = SEASONS[season];
    const day = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return from <= to ? day >= from && day <= to : day >= from || day <= to;
}

/** Whether a look with `rule` is unlocked for a player with `progress`. */
export function isUnlocked(rule: UnlockRule, progress: LooksProgress): boolean {
    if (rule === 'default' || progress.allFree) return true;
    if (rule === 'paid') return false;
    if ('games' in rule) return progress.games >= rule.games;
    // Seasonal: once earned it stays (the friend games still count after the season).
    return progress.friendGames >= rule.friendGames;
}

/**
 * How far a player is toward a counted unlock (`{ done, needed }`, done capped at needed), or
 * null for rules without a count (default, paid).
 */
export function unlockProgress(rule: UnlockRule, progress: LooksProgress): { done: number; needed: number } | null {
    if (rule === 'default' || rule === 'paid') return null;
    const [done, needed] = 'games' in rule ? [progress.games, rule.games] : [progress.friendGames, rule.friendGames];
    return { done: Math.min(done, needed), needed };
}

/** Every look `progress` unlocks. With no progress (guests, or unknown): the defaults only. */
export function unlockedLooks(progress: LooksProgress | null): { tables: TableSkinId[]; backs: CardBackId[] } {
    const none: LooksProgress = { games: 0, friendGames: 0, allFree: false };
    const p = progress ?? none;
    return {
        tables: TABLE_SKIN_IDS.filter(id => (progress ? isUnlocked(TABLE_SKIN_UNLOCKS[id], p) : TABLE_SKIN_UNLOCKS[id] === 'default')),
        backs: CARD_BACK_IDS.filter(id => (progress ? isUnlocked(CARD_BACK_UNLOCKS[id], p) : CARD_BACK_UNLOCKS[id] === 'default')),
    };
}

/**
 * `GET /api/users/me/looks` (and the answer to `PUT`): the player's chosen looks (null: the
 * default table / the room's back), what unlocks depend on, and what is unlocked. Guests get
 * the defaults (`guest: true`, nothing chosen, no progress).
 */
export type LooksState = LooksProgress & {
    /**
     * Paid looks are free: sent as the same as `allFree`. The first apps with looks read only
     * this, and a server from before `allFree` sends only this (then only the paid looks are free).
     */
    paidFree: boolean;
    tableSkin: TableSkinId | null;
    cardBack: CardBackId | null;
    unlocked: { tables: TableSkinId[]; backs: CardBackId[] };
    guest?: boolean;
};

/** Body of `PUT /api/users/me/looks`: either or both; null = back to the default. */
export type LooksUpdate = { tableSkin?: TableSkinId | null; cardBack?: CardBackId | null };
