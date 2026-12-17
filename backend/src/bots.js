// Bots: seats a room's owner can fill when there aren't enough friends around. A bot is a room
// player `{ username, socketId: null, avatar, bot: true }`; it has no socket. On its turn the
// server makes its move after a moment's "thinking", through the same checks and code as a
// player's (`checkCards`, `performLay`, `performDraw`), so a bot can never break a rule. Games
// with a bot are practice: never recorded (see `performLay`).

import { AVATAR_IDS, canLayCard, cardStrength, isCallNext, normalizeRoomSettings } from '@dutch-pub/shared';

import { activeName, checkAddOn, checkCards, combinesWithFaceUp, faceUpTaken, markReady, performCall, performDraw, performLay, present, sendUiDataToSocket, startTurnClock, swapCards } from './game.js';
import { games, roomsList } from './rooms.js';

/** The bots' names (the robot keeps them apart from real names, which can't contain emoji). */
export const BOT_NAMES = [
    '🤖 Sir Bluffalot',
    '🤖 Count Cardula',
    '🤖 Lady Luck',
    '🤖 Captain Shuffle',
    '🤖 Dizzy Dealer',
    '🤖 Professor Pip',
    '🤖 Wild Card Willy',
    '🤖 Queen Bee',
];

/** At most this many bots in a room (with 8 seats there is always one human). */
export const MAX_BOTS = 7;

/**
 * How long a bot "thinks" before a move (ms), so people can follow the game. Env for tests.
 * (Was 0.9-1.8 s until 2026-12-08: the endgame went by too fast to see.)
 */
const THINK_MIN_MS = Number(process.env.BOT_THINK_MIN_MS ?? 1300);
const THINK_MAX_MS = Number(process.env.BOT_THINK_MAX_MS ?? 2300);
/**
 * Slower in the endgame: a card from the table (face-up: x1.5, ~2-3.5 s; blind face-down: x1.7,
 * ~2.2-3.9 s), where every card counts and the moves are small and quick to miss.
 */
const FACE_UP_FACTOR = 1.5;
const BLIND_FACTOR = 1.7;
/**
 * Extra thinking right after the pile was burnt or picked up (`game.pileGone`, see `applyLay` and
 * `takePile`), so people see the empty table (and who took the pile) before the bot moves: 0.9 x
 * the shortest think time, ~1.2 s by default (tiny with the tests' tiny think times).
 */
const PILE_GONE_FACTOR = 0.9;
/** The room setting `botSpeed`: every bot delay (moves, add-ons, the swap phase) is multiplied by this. */
export const BOT_SPEED_FACTORS = Object.freeze({ slow: 1.6, normal: 1, fast: 0.6 });
/**
 * Room `room`'s bot speed factor (a room from before the setting existed: 'normal'). Read when a
 * delay is scheduled, from the room as it is then: a change during the game (`set-bot-speed`)
 * applies from the next move on, a bot already thinking keeps the delay it started with.
 */
export const speedOf = room => BOT_SPEED_FACTORS[normalizeRoomSettings(room?.settings).botSpeed] ?? 1;
const thinkTime = (factor = 1) => (THINK_MIN_MS + Math.random() * Math.max(0, THINK_MAX_MS - THINK_MIN_MS)) * factor;
/**
 * The bot's next move's thinking time in room `room`: by where its card comes from (hand, face-up
 * or blind), longer right after a burn or a pick-up, all of it times the room's bot speed.
 */
export const moveThinkTime = (room, game, username) => {
    const cards = game.players[username]?.userCards;
    const factor = !cards || cards.hand.length > 0 ? 1 : present(cards.tableFlipped).length > 0 ? FACE_UP_FACTOR : BLIND_FACTOR;
    const pileGone = game.pileGone ? THINK_MIN_MS * PILE_GONE_FACTOR : 0;
    return (thinkTime(factor) + pileGone) * speedOf(room);
};

export const isBot = (room, username) => !!room?.players.some(player => player.username === username && player.bot);

/** A new bot for `room`: a name not used in it yet, a random avatar. */
export const newBot = room => {
    const taken = new Set(room.players.map(player => player.username));
    const free = BOT_NAMES.filter(name => !taken.has(name));
    const username = free[Math.floor(Math.random() * free.length)];
    return { username, socketId: null, avatar: AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)], bot: true };
};

/**
 * Swap phase: the bot puts its strongest cards face up (they are played late, when they help
 * most) by swapping with its hand, then it is ready. A moment later, like a player.
 */
export const readyBots = (io, roomId, game) => {
    const room = roomsList[roomId];
    if (!room || game.phase !== 'swap') return;
    room.players
        .filter(player => player.bot && !game.players[player.username]?.ready)
        .forEach(bot => {
            setTimeout(() => {
                if (games[roomId] !== game || game.phase !== 'swap') return;
                arrangeFaceUp(game, bot.username);
                if (markReady(game, bot.username)) startTurnClock(io, roomId, game);
                sendUiDataToSocket(io, roomsList[roomId], game, 'game-updated');
            }, thinkTime() * speedOf(room));
        });
};

/** Swaps hand cards stronger than face-up ones until the face-up cards are the strongest. */
export const arrangeFaceUp = (game, username) => {
    const cards = game.players[username].userCards;
    for (let i = 0; i < 3; i++) {
        const weakestUp = present(cards.tableFlipped).reduce((weakest, card) => (!weakest || cardStrength(card) < cardStrength(weakest) ? card : weakest), null);
        const strongestHand = cards.hand.reduce((strongest, card) => (!strongest || cardStrength(card) > cardStrength(strongest) ? card : strongest), null);
        if (!weakestUp || !strongestHand || cardStrength(strongestHand) <= cardStrength(weakestUp)) return;
        if (swapCards(game, username, strongestHand, weakestUp)) return;
    }
};

/** The opponent with the fewest cards left (the one to stop): whom a bot's Ace calls. */
const leader = (game, username) =>
    Object.entries(game.players)
        .filter(([name]) => name !== username)
        .map(([name, player]) => [name, player.userCards.hand.length + present(player.userCards.tableFlipped).length + present(player.userCards.table).length])
        .sort((a, b) => a[1] - b[1])[0]?.[0];

/**
 * The bot's move: from its hand while it has cards, then its face-up cards (the lowest card that
 * fits, all its copies together; magic cards kept for when nothing else fits), then a face-down
 * card blind. `{ draw: true }` when nothing fits. An Ace calls the opponent closest to winning
 * (a face-down one once it is turned up, see `scheduleBotTurn`).
 */
export const botMove = (game, username) => {
    const { hand, tableFlipped, table } = game.players[username].userCards;
    const faceUp = present(tableFlipped);
    const pool = hand.length > 0 ? hand : faceUp;
    if (pool.length === 0) {
        // Blind: the first face-down card still there.
        const spot = table.findIndex(Boolean);
        return { card: 0, cardIndex: Math.max(0, spot) };
    }
    const playable = pool.filter(card => canLayCard(card, game.laidCards, game.rules));
    if (playable.length === 0) return { draw: true };
    const choice = [...playable].sort((a, b) => Number(!!a.isMagicCard) - Number(!!b.isMagicCard) || a.value - b.value)[0];
    // All copies of that value; with the deck gone and a hand of only that value, face-up copies too.
    const copies = [...pool.filter(card => card.value === choice.value), ...(hand.length > 0 && combinesWithFaceUp(game, hand) ? faceUp.filter(card => card.value === choice.value) : [])];
    const call = isCallNext(choice) ? leader(game, username) : undefined;
    const cardIndex = hand.length > 0 ? hand.indexOf(choice) : tableFlipped.indexOf(choice);
    return copies.length > 1 ? { cards: copies, cardIndex, call } : { card: choice, cardIndex, call };
};

/**
 * The face-up cards a bot takes along when it picks up the pile with an empty hand and none of
 * its face-up cards fits (`faceUpTaken`): as the owner decided, the same as a player who doesn't
 * choose (one card of the weakest value, `defaultFaceUpPick`). Undefined when none go along.
 */
export const botFaceUpPick = (game, username) => {
    const cards = faceUpTaken(game, username).cards ?? [];
    return cards.length > 0 ? cards : undefined;
};

/**
 * Called whenever a turn starts (`startTurnClock`): if a bot is on turn, it moves after a
 * moment, if it is still its turn then (nothing changed meanwhile, e.g. the game was stopped).
 */
export const scheduleBotTurn = (io, roomId, game) => {
    const room = roomsList[roomId];
    if (!room || games[roomId] !== game || game.phase === 'swap' || game.blindMiss || game.pickedUp) return;
    const username = activeName(game);
    if (!isBot(room, username)) return;
    setTimeout(async () => {
        if (games[roomId] !== game || game.phase === 'swap' || game.blindMiss || game.pickedUp || activeName(game) !== username) return;
        try {
            // Its face-down card was an Ace: it calls the opponent closest to winning, as with any Ace.
            if (game.callPick === username) {
                performCall(io, roomId, username, leader(game, username));
                return;
            }
            const move = botMove(game, username);
            const validation = move.draw ? { error: 'draw' } : checkCards(game, game.players[username], move);
            if (validation.error) performDraw(io, roomId, username, botFaceUpPick(game, username));
            else {
                await performLay(io, roomId, username, validation, { cardIndex: move.cardIndex, call: move.call });
                scheduleBotAddOn(io, roomId, game, username);
            }
        } catch (error) {
            console.log('BOT MOVE FAILED', error.message);
        }
    }, moveThinkTime(room, game, username)).unref?.();
};

/**
 * After a bot's lay: when it now holds more cards of the value it just laid (drawn from the deck),
 * it adds them a moment later, like a player could (`checkAddOn`), unless someone moved meanwhile.
 */
const scheduleBotAddOn = (io, roomId, game, username) => {
    const copies = () => {
        const top = game.laidCards?.[0];
        const { hand, tableFlipped } = game.players[username]?.userCards ?? {};
        const pool = hand?.length > 0 ? hand : present(tableFlipped);
        return top ? pool.filter(card => card.value === top.value) : [];
    };
    if (games[roomId] !== game || game.addOnBy !== username || copies().length === 0) return;
    setTimeout(async () => {
        if (games[roomId] !== game || game.addOnBy !== username || game.blindMiss || game.pickedUp) return;
        const cards = copies();
        const validation = cards.length > 0 ? checkAddOn(game, username, { cards }) : { error: 'none' };
        if (validation.error) return;
        try {
            await performLay(io, roomId, username, validation, { cardIndex: game.players[username].userCards.hand.indexOf(cards[0]) });
        } catch (error) {
            console.log('BOT ADD-ON FAILED', error.message);
        }
    }, (thinkTime() / 2) * speedOf(roomsList[roomId])).unref?.();
};
