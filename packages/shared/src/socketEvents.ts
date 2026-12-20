// Socket.io event contracts. Use with socket.io-client's typed socket:
//   Socket<ServerToClientEvents, ClientToServerEvents>
// Server handlers live in backend/src/{rooms,game,chat,guests}.js.

import type { BotSpeed, ChatMessage, DirectMessage, DirectMessagePage, FriendRequest, FriendsList, Game, ModerationWarning, ReportReason, RoomInvite, RoomSettings, TCard, TRooms } from './types';
import type { Emote, EmoteSent } from './emotes';

/** Reply to `get-game-state`: everything a client needs to re-sync after a reconnect. */
export type GameState = {
    rooms: TRooms;
    /** The room the user is in, or null. */
    roomId: number | null;
    /** The user's view of their room's game, or null if not started (or not in a room). */
    game: Game | null;
    /** Chat history of the user's room. */
    messages: Array<ChatMessage>;
};

/** Events the server emits to clients. */
export interface ServerToClientEvents {
    /** Also broadcast when a player in a room changes their avatar (`PUT /api/auth/me/avatar`). */
    'rooms-listed': (rooms: TRooms) => void;
    'joined-room': (rooms: TRooms) => void;
    'left-room': (rooms: TRooms) => void;
    'room-deleted': (rooms: TRooms) => void;
    'game-started': (game: Game, rooms: TRooms, roomId: number) => void;
    'card-laid': (game: Game, rooms: TRooms, roomId?: number) => void;
    'cards-drawn': (game: Game, rooms: TRooms, roomId?: number) => void;
    /** Any other change of the game: cards swapped, a player ready, the play phase starting, a missed blind card shown. */
    'game-updated': (game: Game, rooms: TRooms, roomId?: number) => void;
    /** `username` ran out of time: their turn was skipped (the new turn follows in `game-updated`). */
    'turn-timed-out': (username: string) => void;
    /** `username`'s app is gone and the table skips absent players: their turn was skipped. */
    'turn-skipped-away': (username: string) => void;
    /**
     * The room owner changed the bots' speed during the game (`set-bot-speed`): a notice for
     * everyone at the table, the owner too. The setting itself comes with `rooms-listed`.
     */
    'bot-speed-changed': (speed: BotSpeed, owner: string) => void;
    'game-won': (winnerUsername: string, rooms: TRooms) => void;
    /** The room owner stopped the game (nobody won); the room is gone from `rooms`. */
    /** `reason` 'owner-left': the owner was disconnected for 2 minutes, so the server stopped it. */
    'game-stopped': (ownerUsername: string, rooms: TRooms, reason?: 'owner-left') => void;
    'message-sent': (messages: Array<ChatMessage>) => void;
    /** Someone in the room showed an emotion (a bubble above their name for a moment). */
    'emote-sent': (emote: EmoteSent) => void;
    /** Sent only to the player whose `lay-card` was refused by the server (not their turn, invalid card, ...). */
    'lay-card-rejected': (reason: string) => void;
    /** Sent only to the sender when any other action was refused (not logged in, not the owner, ...). */
    'action-rejected': (reason: string) => void;
    'game-state': (state: GameState) => void;
    /** Your friends and requests: the reply to `list-friends`, and again after any change (backend/src/friends.js). */
    'friends-listed': (list: FriendsList) => void;
    /**
     * Reply to `search-players`: players you could add (`query`: what was searched). `limited`: too
     * many searches, so this one wasn't made (no players doesn't mean nobody has that name).
     */
    'players-found': (result: { query: string; players: Array<FriendRequest>; limited?: boolean }) => void;
    /** A friend opened the app or left it. */
    'friend-online': (notice: { username: string; online: boolean }) => void;
    /** `username` asked you to be friends. */
    'friend-requested': (notice: { username: string }) => void;
    /** `username` said yes: you are friends now. */
    'friend-accepted': (notice: { username: string }) => void;
    /** A room's owner invited you (the room list has your name in its `invited` too). */
    'room-invited': (invite: RoomInvite) => void;
    /** To the owner: `username` declined the invitation to room `roomId`. */
    'invite-declined': (notice: { roomId: number; username: string }) => void;
    /** To the owner: the table's invitation link (`url` null when the server has no PUBLIC_URL). */
    'invite-link': (link: { roomId: number; url: string | null }) => void;
    /** An invitation link was accepted: you are on room `roomId`'s `invited` list now. */
    'invite-link-opened': (notice: { roomId: number }) => void;
    /** A chat message between friends, to all apps of both (the sender's too). */
    'dm-received': (message: DirectMessage) => void;
    /** Reply to `dm-history`. */
    'dm-history': (page: DirectMessagePage) => void;
    /** The user read the chat with `with` (on any of their apps). */
    'dm-read': (notice: { with: string }) => void;
    /** Your report was saved. */
    'report-received': (notice: { username: string }) => void;
    /** A moderator's warning: shown until `warning-seen`. */
    'moderation-warning': (warning: ModerationWarning) => void;
    /** This account was suspended (why, in English, as the login answer); the server disconnects. */
    'account-suspended': (message: string) => void;
}

/** Events clients emit to the server. */
export interface ClientToServerEvents {
    'list-rooms': () => void;
    /** Registered users: the server answers with `friends-listed`. */
    'list-friends': () => void;
    /** Registered users: suggestions for adding a friend (names containing `query`; nobody under `SEARCH_MIN_CHARS`); answered with `players-found`. */
    'search-players': (query: string) => void;
    /** Asks `username` to be friends (or says yes, when they asked first). */
    'add-friend': (username: string) => void;
    'accept-friend': (username: string) => void;
    /** Unfriends, declines a request or takes yours back. */
    'remove-friend': (username: string) => void;
    /** Owner only, before the game: invites a friend (a toast, or a notification when they are away). */
    'invite-to-room': (payload: { roomId: number; username: string }) => void;
    /** The invited player says no: their name leaves the room's `invited`. */
    'decline-invite': (roomId: number) => void;
    /** Owner only: takes an invitation back. */
    'withdraw-invite': (payload: { roomId: number; username: string }) => void;
    /** No friendship, requests or chat with `username` until `unblock-player`. */
    'block-player': (username: string) => void;
    'unblock-player': (username: string) => void;
    /** No notifications for this friend's chat messages and invitations (`unmute-friend`: again). */
    'mute-friend': (username: string) => void;
    'unmute-friend': (username: string) => void;
    /** A chat message to a friend (1 to 500 characters). */
    'dm-send': (payload: { to: string; text: string }) => void;
    /** The latest page of the chat with `with`, or the one before message id `before`. */
    'dm-history': (payload: { with: string; before?: number }) => void;
    /** The chat with `username` is open: their messages are read. */
    'dm-read': (username: string) => void;
    /** The user read the warning with this id ("I understand"). */
    'warning-seen': (id: number) => void;
    /** Reports a player: from the chat between friends ('chat') or a table's chat ('game'). */
    'report-player': (payload: { username: string; context: 'chat' | 'game'; reason: ReportReason; note?: string }) => void;
    /** The app went to the background or came back: while away, "your turn" comes as a push notification. */
    'app-state': (state: 'active' | 'background') => void;
    /** `settings` is optional; missing or invalid values get the defaults (`DEFAULT_ROOM_SETTINGS`). */
    'create-room': (room: { name: string; owner: string; slots: number; visibility: string; settings?: Partial<RoomSettings> }) => void;
    /**
     * Owner only, before the game starts. Keys left out keep their current value; `slots` (2-8)
     * not below the players seated. On success the server broadcasts `rooms-listed`; otherwise
     * the sender gets `action-rejected`.
     */
    'update-room-settings': (payload: { roomId: number; settings?: Partial<RoomSettings>; visibility?: 'public' | 'private'; slots?: number }) => void;
    'delete-room': (roomId: number) => void;
    'join-room': (payload: { username: string; roomId: number }) => void;
    'leave-room': (payload: { username: string; roomId: number }) => void;
    /** Owner only, before the game: a bot takes a free seat (games with a bot are practice, never recorded). */
    'add-bot': (roomId: number) => void;
    /** Owner only, before the game: the bot `username` leaves the room. */
    'remove-bot': (payload: { roomId: number; username: string }) => void;
    'start-game': (roomId: number, socketId?: string) => void;
    /** One tap: a private table with `bots` bots (1-3), named `name`, started at once (guests too). */
    'start-practice': (payload: { name: string; bots: number }) => void;
    /** Owner only, before the game: asks for the table's invitation link (`invite-link`). */
    'get-invite-link': (roomId: number) => void;
    /** Opening an invitation link (`/join/<roomId>?c=<code>`): puts you on the table's `invited` list. */
    'open-invite-link': (payload: { roomId: number; code: string }) => void;
    /**
     * Owner only, while the game runs: ends it for everyone without a winner (not recorded on
     * the leaderboard) and removes the room. Everyone in it gets `game-stopped`; otherwise the
     * sender gets `action-rejected`.
     */
    'stop-game': (roomId: number) => void;
    /**
     * Owner only, at a table with at least one bot, before or during the game (unlike
     * `update-room-settings`: the bots' pace is no rule of the game): sets the room's
     * `settings.botSpeed`. On success the room list goes out (`rooms-listed`) and, during the game,
     * everyone at the table gets `bot-speed-changed`; otherwise the sender gets `action-rejected`.
     */
    'set-bot-speed': (payload: { roomId: number; speed: BotSpeed }) => void;
    /**
     * `card` is a card from hand / face-up table, or the index of a face-down table card.
     * With `cards`: several cards of the same value laid together (`card` is the first of them);
     * the first must fit the pile. Each listed card needs its own copy in the hand / face-up cards.
     */
    /**
     * `call`: with an Ace ("Call Next"), the player who must lay a magic card next (any other
     * player still in the game; missing or invalid: the next player).
     */
    'lay-card': (payload: { card: TCard | number; cards?: TCard[]; cardIndex: number; roomId: number; username?: string; call?: string }) => void;
    /**
     * Your Ace turned up from a face-down card (`Game.callPick` is you): `call` is the player who must
     * lay a magic card next (any other player; missing or invalid: the next player). Otherwise
     * `action-rejected`.
     */
    'call-player': (payload: { roomId: number; username?: string; call?: string }) => void;
    /**
     * Picks up the pile. `faceUp`: with an empty hand and no face-up card that fits (`takesFaceUp`),
     * the face-up cards taken along: one or more of one value (`checkFaceUpPick`). Missing then: the
     * server takes `defaultFaceUpPick`. Sent when they don't go with the pile: `action-rejected`.
     */
    'draw-cards': (payload: { roomId: number; username?: string; faceUp?: TCard[] }) => void;
    /** Swap phase, before you are ready: your hand card `hand` and your face-up card `faceUp` trade places. */
    'swap-cards': (payload: { roomId: number; username?: string; hand: TCard; faceUp: TCard }) => void;
    /** Swap phase: you are done swapping. Once everyone is, the play phase starts. */
    'player-ready': (payload: { roomId: number; username?: string }) => void;
    'send-message': (payload: { roomId: number; username?: string; message: string }) => void;
    /** Show an emotion to everyone in the room (`emote-sent`). Too often (see the server) is ignored. */
    'send-emote': (payload: { roomId: number; username?: string; emote: Emote }) => void;
    /** Ask for a `game-state` re-sync (after reconnecting / returning to the foreground). */
    'get-game-state': () => void;
}
