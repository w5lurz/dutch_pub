// Domain types shared by the backend contract and the mobile client.

import type { AvatarId } from './avatars';
import type { CardBackId } from './looks';

export type User = {
    id: number;
    username: string;
    email?: string;
    inGame?: number;
    isGuest?: boolean;
    /** The chosen avatar (registered users only); null / missing = generated from the name. */
    avatar?: AvatarId | null;
    /** False for an account made with Google (it has no password). Missing from older servers: true. */
    hasPassword?: boolean;
    /** Whether a Google account is connected to it. Missing from older servers (which can't connect one): nothing is offered. */
    hasGoogle?: boolean;
} | null;

/**
 * A player in a room. `avatar` is their chosen avatar (null or missing: not chosen, or a
 * guest; show the one generated from the name, see `avatarFor`). Older servers omit it.
 */
/**
 * A room player; `bot`: a seat the owner filled with a bot (no socket: `socketId` is null).
 * `cardBack`: the back this player chose (null / missing: none chosen, a guest or a bot, or an
 * older server). The first apps with looks drew it on this player's cards; the back is now only
 * a player's own view (each app draws its own choice on every card), so newer apps ignore it.
 */
export type Player = { username: string; socketId: string | null; avatar?: AvatarId | null; bot?: boolean; cardBack?: CardBackId | null };

/** Colour of the card backs. */
export type CardBackColor = 'red' | 'blue';

/** Options the room owner picks (defaults and validation in roomSettings.ts). */
export type RoomSettings = {
    /** Special cards show what they do on their face (e.g. CLEAR ALL). */
    showCardPowers: boolean;
    /** Colour of the card backs (every face-down card) for players without a back of their own (looks). */
    cardBack: CardBackColor;
    /** Seconds each player has for a turn before it is skipped (and for the swap phase); 0 = no timer. */
    turnTimer: TurnTimer;
    /** House rule: a 9 (Gotcha) may be laid on a magic card (true: the base game). */
    nineOnMagic: boolean;
    /** House rule: a 6 reverses the turn order. */
    sixReverses: boolean;
    /** Decks in the game: 0 = auto (2 with 4 players, else 1). */
    decks: DeckCount;
    /** A player whose app is gone: 'wait' (the turn timer decides) or 'skip' them after a few seconds. */
    awayPlayers: AwayPlayers;
    /**
     * With no card that fits: 'auto' picks up the pile at once; 'manual' waits for a tap on the pile
     * (the turn timer, when on, picks it up when time runs out). The default is 'manual'; missing from an
     * older server's room: that server picks up automatically ('auto').
     */
    pickUp: PickUpMode;
    /** How long the room's bots think before a move (and before getting ready). Missing (older rooms): 'normal'. */
    botSpeed: BotSpeed;
};

/** The bots' pace: 'slow' (x1.6), 'normal' (about 1-2 s a move) or 'fast' (x0.6). */
export type BotSpeed = 'slow' | 'normal' | 'fast';

/** How a player with no card that fits picks up the pile. */
export type PickUpMode = 'auto' | 'manual';

/** What a table does with a player whose app is gone (disconnected). */
export type AwayPlayers = 'wait' | 'skip';

/** The deck choices: 0 = auto. */
export type DeckCount = 0 | 1 | 2;

/** The turn timer choices, in seconds (0 = off). */
export type TurnTimer = 0 | 15 | 30 | 60;

export type TRoom = {
    name: string;
    owner: string;
    players: Array<Player>;
    slots: number;
    visibility: string;
    inGame?: boolean;
    settings: RoomSettings;
    /** Whom the owner invited: only they can join while the room is private (missing in older rooms). */
    invited?: Array<string>;
};

/** A friend in `friends-listed`: `online` = their app is open now; `unread` = their chat messages you haven't read; `muted` = no notifications from them. */
export type Friend = { username: string; avatar: string | null; online: boolean; unread?: number; muted?: boolean };

/** A friend request (received or sent). */
export type FriendRequest = { username: string; avatar: string | null };

/** Reply to `list-friends` (and sent again after any change), each list by name. `blocked`: whom you blocked. */
export type FriendsList = { friends: Array<Friend>; incoming: Array<FriendRequest>; outgoing: Array<FriendRequest>; blocked?: Array<FriendRequest> };

/** A chat message between two friends (backend/src/messages.js); `at` is an ISO date. */
export type DirectMessage = { id: number; from: string; to: string; text: string; at: string };

/** A page of the chat with `with`, oldest first; `more`: older ones exist; `before`: the id this page ends before (null: the latest). */
export type DirectMessagePage = { with: string; messages: Array<DirectMessage>; more: boolean; before: number | null };

/** Why a player is reported (backend/src/reports.js). */
export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'other';

export const REPORT_REASONS: ReadonlyArray<ReportReason> = ['harassment', 'hate', 'sexual', 'spam', 'other'];

/** A moderator's warning for breaking the chat rules (backend/src/moderation.js), shown until read. */
export type ModerationWarning = { id: number; reason: ReportReason; note: string | null; at: string };

/** Longest chat message between friends. */
export const DIRECT_MESSAGE_MAX_LENGTH = 500;

/** `from` (the owner) invited you to room `roomId`. */
export type RoomInvite = { roomId: number; name: string; from: string };

export type TRooms = { [key: number]: TRoom };

export type TCard = {
    name: string;
    value: number;
    color: string;
    isMagicCard?: boolean;
    isTeaseCard?: boolean;
};

export type Cards = Array<TCard>;

export type Opponent = {
    hand: number;
    table: number;
    tableFlipped: Cards;
    active?: boolean;
    /** Swap phase: done swapping. */
    ready?: boolean;
    /** No app of theirs is connected now (shown faded; a table may skip them). */
    away?: boolean;
    /** Their table spots as dealt (missing from older servers: `tableFlipped` / `table` only). */
    spots?: TableSpot[];
};

export type Opponents = { [key: string]: Opponent };

/**
 * One of a player's table spots, as dealt: a face-down card with a face-up card on top. A played
 * card leaves its spot (the others keep theirs).
 */
export type TableSpot = { faceUp: TCard | null; faceDown: boolean };

/**
 * The current player's own cards. `table` is the number of face-down cards left; `spots` where
 * they lie (missing from older servers). A face-down card is played by its place among the
 * face-down cards still there (left to right), not by its spot.
 */
export type UserCards = { hand: Cards; table: number; tableFlipped: Cards; spots?: TableSpot[] };

/**
 * Phase of a game: right after the deal everyone may swap hand cards with their face-up
 * cards ('swap') until all players are ready; then the cards are played ('play').
 */
export type GamePhase = 'swap' | 'play';

/** A face-down card that was played blind and doesn't fit the pile: shown for a moment before its player picks up the pile. */
export type BlindMiss = { username: string; card: TCard };

/**
 * Someone just picked up the pile (`count` cards): everyone sees it for a few seconds before the next turn starts.
 * `faceUp`: the face-up cards they take along (their hand was empty and none fitted, see `takesFaceUp`);
 * they go to the hand with the pile, so they still lie on the table during the pause. Missing: none.
 */
export type PickedUp = { username: string; count: number; faceUp?: Cards };

/** Per-player view of a game, as sent by the server. */
export type Game = {
    userCards: UserCards;
    active?: boolean;
    opponents: Opponents;
    deck: number;
    laidCards: Array<TCard> | null;
    burntCards: Array<TCard> | null;
    /** Missing (older servers): 'play'. */
    phase?: GamePhase;
    /** Swap phase: you are done swapping. */
    ready?: boolean;
    /** Set while a missed blind card lies on top of the pile (no moves meanwhile). */
    blindMiss?: BlindMiss | null;
    /**
     * Set during the pause of a pick-up (no moves, no clock meanwhile): the pile is still on the table
     * and its player still marked active; when it ends, the pile goes to their hand and the next player is on.
     */
    pickedUp?: PickedUp | null;
    /** Games in a row at this table, this one included (the most of any player here): empty cans on the table from 2. Missing (older servers): 1. */
    streak?: number;
    /**
     * Turn timer: ms left of the current turn when this view was sent, and the whole turn's
     * length. null / missing: no clock is running (timer off, swap phase, missed blind card).
     */
    turnTimeLeft?: number | null;
    turnTime?: number | null;
    /** Turn order: 1 = as the seats go (clockwise), -1 = reversed (a 6, with "6 reverses" on). */
    direction?: 1 | -1;
    /** The last Ace's call: `by` laid it, `target` must lay a magic card (cleared by the next move). */
    call?: { by: string; target: string } | null;
    /**
     * Who turned up an Ace from a face-down card and still chooses whom it calls (`call-player`):
     * their turn waits until then. Missing (older servers): nobody.
     */
    callPick?: string | null;
    /**
     * Who laid the top of the pile, while nobody has moved since: they may add more cards of its value
     * out of turn (e.g. another 7 drawn right after laying a 7). Missing (older servers): nobody.
     */
    addOnBy?: string | null;
    /**
     * The server takes face-up cards along with a pick-up when your hand is empty and none of them
     * fits (`takesFaceUp`), and takes your choice of them with `draw-cards`. Missing (older servers):
     * it doesn't, so the app offers no choice.
     */
    faceUpPickUp?: boolean;
};

export type TLeaderBoard = Array<{
    rank: number;
    winner: string;
    wins: number;
    favouriteFriend: string;
    latestWin: string;
    /** Chosen avatars (null / missing: generated from the name). */
    winnerAvatar?: AvatarId | null;
    favouriteFriendAvatar?: AvatarId | null;
}>;

export type ChatMessage = {
    id: number;
    senderName: string;
    message: string;
    time: string;
};
