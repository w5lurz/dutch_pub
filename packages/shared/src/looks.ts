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
 * A look's id across both kinds (a table skin and a card back may share a name): what the server
 * stores for a look a player owns (`user_items.item`) and counts its progress under.
 */
export type LookItemId = `table:${TableSkinId}` | `back:${CardBackId}`;
export const tableItem = (id: TableSkinId): LookItemId => `table:${id}`;
export const backItem = (id: CardBackId): LookItemId => `back:${id}`;

/**
 * How a look is unlocked (for a player who doesn't own it, see `LooksProgress.owned`):
 * - 'default': everyone has it (guests too);
 * - `{ games, released }`: after that many finished games (recorded games: practice games with bots
 *   don't count), counted from when the account was made and, with `released`, from that day on;
 * - 'paid': bought (no purchases yet: the store says "Coming soon");
 * - `{ season, friendGames, released }`: earned in its season by finishing that many games with at
 *   least one accepted friend at the table, counted from the same moment.
 * While the server's LOOKS_FREE is on (the closed test), every look is unlocked for every player
 * with an account, whatever its rule (`LooksProgress.allFree`).
 *
 * ADDING A LOOK that needs games: always set `released` to the day it goes live ('YYYY-MM-DD',
 * midnight UTC). Without it, everyone who has played enough before has it the moment it comes out.
 * Only the looks of the closed test have none (the testers own them, `CLOSED_TEST_LOOKS`; newer
 * accounts start at zero anyway).
 */
export type UnlockRule =
    | 'default'
    | 'paid'
    | { games: number; released?: string }
    | { season: Season; friendGames: number; released?: string };

/** What unlocks depend on, for one player. */
export type LooksProgress = {
    /** Finished (recorded) games the player was in since their account was made. */
    games: number;
    /** The same, with at least one accepted friend at the table. */
    friendGames: number;
    /**
     * The games that count for each look that needs them: fewer than `games` / `friendGames` when
     * the look came out after the account was made (`released`). Missing from an older server
     * (then `games` / `friendGames` count).
     */
    counts?: Partial<Record<LookItemId, number>>;
    /** The looks that are the player's for good, whatever the rules (`user_items`). Missing from an older server. */
    owned?: LookItemId[];
    /**
     * Every look is free for everyone (the server's LOOKS_FREE, the closed test); the rules count
     * again once it is off.
     */
    allFree: boolean;
};

/** Games to play before the first release's earned looks (the kitchen oilcloth, the Holland Pub back) unlock. */
export const FIRST_RELEASE_GAMES = 10;

// The public release (the owner's rule): one table and one back are earned by playing; every
// other look that isn't a default is paid.
export const TABLE_SKIN_UNLOCKS: Record<TableSkinId, UnlockRule> = {
    garden: 'default',
    felt: 'paid',
    oilcloth: { games: FIRST_RELEASE_GAMES },
    // A new look that needs games: { games: 25, released: '2027-02-01' } (see UnlockRule).
    oilclothFlowers: 'paid',
    pubWood: 'paid',
};

export const CARD_BACK_UNLOCKS: Record<CardBackId, UnlockRule> = {
    red: 'default',
    blue: 'default',
    green: 'paid',
    charcoal: 'paid',
    hollandPub: { games: FIRST_RELEASE_GAMES },
};

/**
 * The looks released during the closed test. Every account that existed when it ended owns them
 * for good, the paid ones too (backend/src/closedTestLooks.js stores them). FROZEN: never add a
 * look here, not even a new one; testers get later looks by the same rules as everyone.
 */
export const CLOSED_TEST_LOOKS: readonly LookItemId[] = [
    'table:garden',
    'table:felt',
    'table:oilcloth',
    'table:oilclothFlowers',
    'table:pubWood',
    'back:red',
    'back:blue',
    'back:green',
    'back:charcoal',
    'back:hollandPub',
];

/** Every look with its rule. */
export const lookRules = (): { item: LookItemId; rule: UnlockRule }[] => [
    ...TABLE_SKIN_IDS.map(id => ({ item: tableItem(id), rule: TABLE_SKIN_UNLOCKS[id] })),
    ...CARD_BACK_IDS.map(id => ({ item: backItem(id), rule: CARD_BACK_UNLOCKS[id] })),
];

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

/** The games that count toward `item` (with the counted `rule`). */
const countFor = (item: LookItemId, rule: Exclude<UnlockRule, string>, progress: LooksProgress): number =>
    progress.counts?.[item] ?? ('games' in rule ? progress.games : progress.friendGames);

/** Whether the look `item`, with `rule`, is unlocked for a player with `progress`: theirs already, or its rule is met. */
export function isUnlocked(item: LookItemId, rule: UnlockRule, progress: LooksProgress): boolean {
    if (rule === 'default' || progress.allFree || progress.owned?.includes(item)) return true;
    if (rule === 'paid') return false;
    // Seasonal: once earned it stays (the friend games still count after the season).
    return countFor(item, rule, progress) >= ('games' in rule ? rule.games : rule.friendGames);
}

/**
 * How far a player is toward the counted unlock of `item` (`{ done, needed }`, done capped at
 * needed), or null for rules without a count (default, paid).
 */
export function unlockProgress(item: LookItemId, rule: UnlockRule, progress: LooksProgress): { done: number; needed: number } | null {
    if (rule === 'default' || rule === 'paid') return null;
    const needed = 'games' in rule ? rule.games : rule.friendGames;
    return { done: Math.min(countFor(item, rule, progress), needed), needed };
}

/** Every look `progress` unlocks. With no progress (guests, or unknown): the defaults only. */
export function unlockedLooks(progress: LooksProgress | null): { tables: TableSkinId[]; backs: CardBackId[] } {
    const open = (item: LookItemId, rule: UnlockRule) => (progress ? isUnlocked(item, rule, progress) : rule === 'default');
    return {
        tables: TABLE_SKIN_IDS.filter(id => open(tableItem(id), TABLE_SKIN_UNLOCKS[id])),
        backs: CARD_BACK_IDS.filter(id => open(backItem(id), CARD_BACK_UNLOCKS[id])),
    };
}

/**
 * `GET /api/users/me/looks` (and the answer to `PUT`): the player's chosen looks (null: the
 * default table / the room's back, also when the saved one is locked for them), what unlocks depend on, and what is unlocked. Guests get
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
