// Per-room options chosen by the room owner. Rooms live in server memory, so adding a
// setting means: add it to `RoomSettings`, `DEFAULT_ROOM_SETTINGS` and `SETTING_VALIDATORS`.

import type { AwayPlayers, BotSpeed, CardBackColor, DeckCount, PickUpMode, RoomSettings, TurnTimer } from './types';

export const CARD_BACK_COLORS: readonly CardBackColor[] = ['red', 'blue'];
/** Turn timer choices in seconds (0 = off). */
export const TURN_TIMERS: readonly TurnTimer[] = [0, 15, 30, 60];
/** Deck choices (0 = auto). */
export const DECK_COUNTS: readonly DeckCount[] = [0, 1, 2];
/** What a table does with a player whose app is gone. */
export const AWAY_PLAYERS: readonly AwayPlayers[] = ['wait', 'skip'];
/** How a player with no card that fits picks up the pile. */
export const PICK_UP_MODES: readonly PickUpMode[] = ['auto', 'manual'];
/** How fast the room's bots move. */
export const BOT_SPEEDS: readonly BotSpeed[] = ['slow', 'normal', 'fast'];

export const DEFAULT_ROOM_SETTINGS: Readonly<RoomSettings> = Object.freeze({
    showCardPowers: true,
    cardBack: 'red',
    turnTimer: 30,
    nineOnMagic: true,
    sixReverses: false,
    decks: 0,
    awayPlayers: 'wait',
    pickUp: 'manual',
    botSpeed: 'normal',
});

/** Whether a value is valid for each known setting. */
const SETTING_VALIDATORS: { [K in keyof RoomSettings]: (value: unknown) => value is RoomSettings[K] } = {
    showCardPowers: (value): value is boolean => typeof value === 'boolean',
    cardBack: (value): value is CardBackColor => CARD_BACK_COLORS.includes(value as CardBackColor),
    turnTimer: (value): value is TurnTimer => TURN_TIMERS.includes(value as TurnTimer),
    nineOnMagic: (value): value is boolean => typeof value === 'boolean',
    sixReverses: (value): value is boolean => typeof value === 'boolean',
    decks: (value): value is DeckCount => DECK_COUNTS.includes(value as DeckCount),
    awayPlayers: (value): value is AwayPlayers => AWAY_PLAYERS.includes(value as AwayPlayers),
    pickUp: (value): value is PickUpMode => PICK_UP_MODES.includes(value as PickUpMode),
    botSpeed: (value): value is BotSpeed => BOT_SPEEDS.includes(value as BotSpeed),
};

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Turns untrusted input (e.g. from a socket event) into valid `RoomSettings`: unknown keys
 * are dropped, missing keys or invalid values fall back to `base` (the defaults unless
 * given, e.g. a room's current settings for a partial update).
 */
export function normalizeRoomSettings(input: unknown, base: RoomSettings = DEFAULT_ROOM_SETTINGS): RoomSettings {
    const source = isObject(input) ? input : {};
    const settings = { ...DEFAULT_ROOM_SETTINGS } as Record<keyof RoomSettings, unknown>;
    (Object.keys(SETTING_VALIDATORS) as Array<keyof RoomSettings>).forEach(key => {
        const valid = SETTING_VALIDATORS[key];
        const value = valid(source[key]) ? source[key] : base?.[key];
        settings[key] = valid(value) ? value : DEFAULT_ROOM_SETTINGS[key];
    });
    return settings as RoomSettings;
}
