import { canLayCard, checkFaceUpPick, defaultFaceUpPick, hasAnyPlayableCard, isCallNext, isReverse, normalizeRoomSettings, takesFaceUp } from '@dutch-pub/shared';
import { emptySocketRoom, games, modifyRooms, roomById, roomsList } from './rooms.js';
import { modifyRoomMessages, roomMessages } from './chat.js';
import { identityError } from './socketAuth.js';
import { notifyTurn } from './push.js';
import { isBot, scheduleBotTurn } from './bots.js';
import { endStreaks } from './streaks.js';

import db from './models/index.js';
const PlayedGame = db.played_game;

/** How long a missed blind card stays on the pile before its player picks the pile up (env for tests). */
const BLIND_REVEAL_MS = Number(process.env.BLIND_REVEAL_MS ?? 3000);
/** One second of the room's turn timer, in ms (env for tests, which run the clock faster). */
const TURN_SECOND_MS = Number(process.env.TURN_SECOND_MS ?? 1000);
/** How long everyone sees who picked up the pile before the next turn starts (env for tests; 0 = no pause). */
const PICK_UP_PAUSE_MS = Number(process.env.PICK_UP_PAUSE_MS ?? 5000);
/**
 * At a table without a turn timer: how long the player of an Ace turned up from a face-down card
 * has to choose whom it calls (`game.callPick`), then the next player is called (env for tests).
 * Apps from before that choice can't make it, and must not hold up the table for ever.
 */
const ACE_PICK_MS = Number(process.env.ACE_PICK_MS ?? 30000);

/** The running turn clock of each game (cleared when the turn changes, the game ends or is stopped). */
const turnClocks = new WeakMap();

/**
 * How long a table set to skip absent players waits before skipping one (env for tests). None:
 * a player is absent only once their app's connection is gone, which itself takes a while
 * (players asked for the skip at once, 2026-11-30).
 */
const AWAY_SKIP_MS = Number(process.env.AWAY_SKIP_MS ?? 0);
/** Each game's timers for absent players: username -> timer (`watchAwayPlayers`). */
const awayTimers = new WeakMap();

/** Stops game `game`'s timers for absent players. */
const clearAwayTimers = game => {
    awayTimers.get(game)?.forEach(timer => clearTimeout(timer));
    awayTimers.delete(game);
};

/** Whether any socket of `username` is connected (a socket that just disconnected is gone already). */
const isConnected = (io, username) => [...io.of('/').sockets.values()].some(socket => socket.data.user?.username === username);

/**
 * `username`'s app connected (`away` false) or the last one went (`away` true): in each running game
 * they play, `players[username].away` changes, and everyone's view shows it (a faded seat), on any table.
 */
const markAway = (io, username, away) => {
    Object.entries(games).forEach(([roomId, running]) => {
        const player = running?.players?.[username];
        const room = roomsList[roomId];
        if (!player || !room || isBot(room, username) || !!player.away === away) return;
        player.away = away;
        sendUiDataToSocket(io, room, running, 'game-updated');
    });
};

/**
 * A table set to skip absent players (`awayPlayers: 'skip'`; 'wait', the default, leaves it to the
 * turn timer): a player with no connected app is waited for AWAY_SKIP_MS (none by default), then in the swap
 * phase they are marked ready (their cards as they are), in play their turn is skipped
 * (`turn-skipped-away`, as a timed-out turn). Bots are never absent. Called when a turn starts,
 * the swap phase starts, or a player disconnects; a later call replaces the earlier timers.
 */
export const watchAwayPlayers = (io, roomId, game) => {
    clearAwayTimers(game);
    const room = roomsList[roomId];
    if (!room || games[roomId] !== game || normalizeRoomSettings(room.settings).awayPlayers !== 'skip') return;
    if (game.blindMiss || game.pickedUp) return;
    const absent = username => !isBot(room, username) && !isConnected(io, username);
    // Nobody at the table (everyone's app gone, no bots): no skipping round and round.
    if (Object.keys(game.players).every(absent)) return;
    // Someone alone with bots is waited for, as without a timer (`timerAppliesTo`).
    const watched = (
        game.phase === 'swap'
            ? Object.keys(game.players).filter(username => !game.players[username].ready && absent(username))
            : [activeName(game)].filter(username => username && absent(username))
    ).filter(username => timerAppliesTo(room, game, username));
    const timers = new Map();
    for (const username of watched) {
        timers.set(
            username,
            setTimeout(() => {
                timers.delete(username);
                if (games[roomId] !== game || game.blindMiss || game.pickedUp || !absent(username)) return;
                if (game.phase === 'swap') {
                    if (game.players[username].ready) return;
                    if (markReady(game, username)) startTurnClock(io, roomId, game);
                } else {
                    if (activeName(game) !== username) return;
                    // Their face-down Ace still calls someone: the next player, as nobody chose.
                    if (game.callPick === username) {
                        performCall(io, roomId, username);
                        return;
                    }
                    // Nothing of theirs fits: they pick up the pile (as the app would do for them).
                    if (mustPickUp(game, username)) {
                        performDraw(io, roomId, username);
                        return;
                    }
                    timeOutTurn(game);
                    io.to(`game-${roomId}`).emit('turn-skipped-away', username);
                    startTurnClock(io, roomId, game);
                }
                sendUiDataToSocket(io, roomsList[roomId] ?? room, game, 'game-updated');
            }, AWAY_SKIP_MS),
        );
    }
    if (timers.size > 0) awayTimers.set(game, timers);
};

/**
 * Whether time limits apply to `username` in `game` of room `room`: the turn timer, the swap
 * phase's clock, a face-down Ace's choice (`ACE_PICK_MS`) and skipping them while away. Always
 * for a bot; for a person only while another person plays in the game too. Someone alone with
 * bots (a practice table) is never hurried: the bots wait for them and keep their own pace
 * (testers, 2026-12-12: the bots played on without them). Asked each time a clock starts. The
 * players of a game are fixed from its start (nobody joins or leaves a running game), and a
 * person whose app is away still plays in it, so they still count.
 */
export const timerAppliesTo = (room, game, username) =>
    isBot(room, username) || Object.keys(game.players).some(other => other !== username && !isBot(room, other));

/** Stops game `game`'s turn clock (no turn is timed meanwhile). */
export const clearTurnClock = game => {
    clearAwayTimers(game);
    clearTimeout(turnClocks.get(game));
    turnClocks.delete(game);
    game.turnEndsAt = null;
    game.turnTime = null;
};

/**
 * Whether `username` must pick up the pile in `game`: there is a pile and none of their cards fits
 * it (a face-down card always may be tried). A timed-out or skipped turn picks it up then, so a
 * table where the pile is picked up by hand can't be dodged by waiting.
 */
export const mustPickUp = (game, username) => {
    const cards = game.players[username]?.userCards;
    if (!cards || !game.laidCards?.length) return false;
    const view = { hand: cards.hand ?? [], tableFlipped: present(cards.tableFlipped), table: present(cards.table).length };
    if (view.hand.length === 0 && view.tableFlipped.length === 0 && view.table === 0) return false;
    return !hasAnyPlayableCard(view, game.laidCards, game.rules ?? {});
};

/**
 * The swap phase of game `game` in room `roomId`, with the room's turn timer on: everyone has the
 * turn time to swap; then whoever isn't ready yet is (their cards as they are), and play starts. The
 * views carry the time left (`turnTimeLeft`), so the apps count down. Replaced by the turn clock once
 * play starts (`startTurnClock`); stopped with the game (`clearTurnClock`).
 */
export const startSwapClock = (io, roomId, game) => {
    clearTimeout(turnClocks.get(game));
    turnClocks.delete(game);
    const room = roomsList[roomId];
    const limit = normalizeRoomSettings(room?.settings).turnTimer * TURN_SECOND_MS;
    if (!room || games[roomId] !== game || game.phase !== 'swap' || limit <= 0) return;
    // One clock for everyone: none when someone plays alone with bots (the bots get ready by themselves).
    if (Object.keys(game.players).some(username => !timerAppliesTo(room, game, username))) return;
    game.turnEndsAt = Date.now() + limit;
    game.turnTime = limit;
    turnClocks.set(
        game,
        setTimeout(() => {
            turnClocks.delete(game);
            if (games[roomId] !== game || game.phase !== 'swap') return;
            let started = false;
            Object.keys(game.players)
                .filter(username => !game.players[username].ready)
                .forEach(username => {
                    if (markReady(game, username)) started = true;
                });
            if (started) startTurnClock(io, roomId, game);
            sendUiDataToSocket(io, roomsList[roomId] ?? room, game, 'game-updated');
        }, limit),
    );
};

/**
 * Time ran out for whoever is on turn in `game`: their turn is skipped (nothing laid, nothing
 * picked up), the next player is on. Returns the skipped player's name, or undefined.
 */
export const timeOutTurn = game => {
    const entry = Object.entries(game.players).find(([, player]) => player.active);
    if (!entry) return undefined;
    game.call = null;
    game.callPick = null;
    game.addOnBy = null;
    // A skipped turn is the last move now, not the burn or pick-up before it.
    game.pileGone = null;
    setActivePlayerNext(game);
    return entry[0];
};

/**
 * (Re)starts the turn clock of game `game` in room `roomId`: call it whenever a new turn
 * starts, before the new view is sent (the view carries the time left). No clock while the
 * room's timer is off, in the swap phase, during a missed blind card, for someone alone with
 * bots (`timerAppliesTo`), or once the game is gone. When it runs out, the turn is skipped (`timeOutTurn`), everyone gets
 * `turn-timed-out` and the new view, and the next turn's clock starts.
 */
export const startTurnClock = (io, roomId, game) => {
    clearTurnClock(game);
    // Whoever is on turn now gets a notification if the app is away (with or without a timer).
    notifyTurn(io, roomId, game);
    // A bot on turn makes its move in a moment.
    scheduleBotTurn(io, roomId, game);
    // An absent player on turn is skipped in a moment (if the table says so).
    watchAwayPlayers(io, roomId, game);
    const room = roomsList[roomId];
    const turnLimit = normalizeRoomSettings(room?.settings).turnTimer * TURN_SECOND_MS;
    // No turn timer: a face-down Ace's choice is still timed (`ACE_PICK_MS`). Someone alone with bots: neither.
    const timed = !!room && timerAppliesTo(room, game, activeName(game));
    const limit = !timed ? 0 : turnLimit > 0 ? turnLimit : game.callPick ? ACE_PICK_MS : 0;
    if (!room || games[roomId] !== game || game.phase === 'swap' || game.blindMiss || game.pickedUp || limit <= 0) return;
    game.turnEndsAt = Date.now() + limit;
    game.turnTime = limit;
    turnClocks.set(
        game,
        setTimeout(() => {
            turnClocks.delete(game);
            if (games[roomId] !== game || game.blindMiss || game.pickedUp) return;
            // A face-down Ace nobody was chosen for: it calls the next player (as before there was a choice).
            if (game.callPick) {
                performCall(io, roomId, game.callPick);
                return;
            }
            // Nothing of theirs fits (a table where the pile is picked up by hand): time picks it up.
            const onTurn = activeName(game);
            if (onTurn && mustPickUp(game, onTurn)) {
                performDraw(io, roomId, onTurn);
                return;
            }
            const skipped = timeOutTurn(game);
            if (!skipped) return;
            io.to(`game-${roomId}`).emit('turn-timed-out', skipped);
            startTurnClock(io, roomId, game);
            sendUiDataToSocket(io, roomsList[roomId] ?? room, game, 'game-updated');
        }, limit),
    );
};

/**
 * `username` takes the laid pile into their hand, with face-up cards `faceUp` (`faceUpTaken`; only
 * those still on their table), and the next player is on (after a called player: the one after them).
 */
const takePile = (game, username, faceUp = []) => {
    const userCards = game.players[username].userCards;
    const { spots, taken } = takeFromSpots(userCards.tableFlipped, faceUp);
    userCards.tableFlipped = spots;
    userCards.hand = [...(userCards.hand ?? []), ...(game.laidCards ?? []), ...taken].sort((a, b) => a.value - b.value);
    game.laidCards = null;
    game.call = null;
    game.addOnBy = null;
    // The next turn starts after a pick-up (a bot on turn takes a longer moment, see bots.js).
    game.pileGone = 'picked-up';
    setActivePlayerNext(game);
};

/**
 * `username` (on turn) picks up the pile in game `game` of room `roomId`, with face-up cards `faceUp`
 * (checked: `faceUpTaken`). First everyone sees the pile still on the table and who picks it up
 * (`game.pickedUp`, with the face-up cards taken along) for `PICK_UP_PAUSE_MS` (no moves, no clock,
 * no bot meanwhile); then the cards go to their hand and the next turn starts (`finishPickUpPause`).
 * Nothing to see (an empty pile) or no pause: all at once.
 */
const pickUpPile = (io, roomId, game, username, faceUp = []) => {
    const count = game.laidCards?.length ?? 0;
    if (PICK_UP_PAUSE_MS <= 0 || count === 0) {
        takePile(game, username, faceUp);
        startTurnClock(io, roomId, game);
        return;
    }
    clearTurnClock(game);
    // An Ace's call or an add-on is over: the pick-up is all that's shown now.
    game.call = null;
    game.addOnBy = null;
    // `count` stays the pile's size (what the pile shows); the face-up cards are listed apart.
    game.pickedUp = { username, count, ...(faceUp.length > 0 ? { faceUp } : {}) };
    setTimeout(() => finishPickUpPause(io, roomId, game), PICK_UP_PAUSE_MS).unref?.();
};

/** Ends the pause of a pick-up (`pickUpPile`): the pile goes to its player's hand, the next turn starts. Nothing when the game is gone. */
export const finishPickUpPause = (io, roomId, game) => {
    if (games[roomId] !== game || !game.pickedUp) return;
    const { username, faceUp } = game.pickedUp;
    game.pickedUp = null;
    takePile(game, username, faceUp);
    startTurnClock(io, roomId, game);
    if (roomsList[roomId]) sendUiDataToSocket(io, roomsList[roomId], game, 'game-updated');
};

/**
 * Ends a missed blind card's moment (`game.blindMiss`): its player picks up the pile with it and
 * the next player is on. Nothing when the game was stopped or finished meanwhile.
 */
export const finishBlindMiss = (io, roomId, game) => {
    if (games[roomId] !== game || !game.blindMiss) return;
    const { username } = game.blindMiss;
    game.blindMiss = null;
    pickUpPile(io, roomId, game, username);
    if (roomsList[roomId]) sendUiDataToSocket(io, roomsList[roomId], game, 'cards-drawn');
};

/**
 * Checks that `socket` is authenticated as `username` and plays in game `roomId`.
 * Returns `{ error }` or `{ player, game }` (the server-side player and game state).
 */
const validatePlayer = (socket, { roomId, username }) => {
    const authError = identityError(socket, username);
    if (authError) {
        return { error: authError };
    }
    const currentRoom = roomById(roomId);
    const currentGame = currentRoom && Object.hasOwn(games, roomId) ? games[roomId] : undefined;
    if (!currentRoom || !currentGame) {
        return { error: 'This game does not exist.' };
    }
    const player = Object.hasOwn(currentGame.players, username) ? currentGame.players[username] : undefined;
    const roomPlayer = currentRoom.players.find(roomPlayer => roomPlayer.username === username);
    if (!player || !roomPlayer || roomPlayer.socketId !== socket.id) {
        return { error: 'You are not a player in this game.' };
    }
    return { player, game: currentGame };
};

/**
 * Like `validatePlayer`, and that cards can be played now (the swap phase is over, no
 * missed blind card is being shown) and it is their turn. Returns `{ error }` or `{ player }`.
 */
const validateTurn = (socket, { roomId, username }) => {
    const { error, player, game } = validatePlayer(socket, { roomId, username });
    if (error) {
        return { error };
    }
    const waitError = noMovesError(game);
    if (waitError) {
        return { error: waitError };
    }
    if (!player.active) {
        return { error: 'It is not your turn.' };
    }
    return { player };
};

/** Why nobody can move in `game` now (the swap phase, a missed blind card, the pause after a pick-up, a face-down Ace's choice), or null. */
const noMovesError = game => {
    if (game.phase === 'swap') return 'Swap your cards first, then tap Ready.';
    if (game.blindMiss || game.pickedUp) return 'Wait a moment, the pile is being picked up.';
    if (game.callPick) return 'First choose whom the Ace calls.';
    return null;
};

/**
 * Swap phase: hand card `hand` and face-up card `faceUp` of `username` trade places (one
 * copy each; the face-up card keeps its spot). Returns an error message, or null.
 */
export const swapCards = (game, username, hand, faceUp) => {
    const player = game.players[username];
    if (game.phase !== 'swap') return 'Cards can only be swapped before the game starts.';
    if (player.ready) return 'You are ready already.';
    const same = wanted => own => wanted && own && own.value === wanted.value && own.color === wanted.color;
    const handIndex = player.userCards.hand.findIndex(same(hand));
    const faceUpIndex = player.userCards.tableFlipped.findIndex(same(faceUp));
    if (handIndex < 0 || faceUpIndex < 0) return "You don't have that card.";
    const fromHand = player.userCards.hand[handIndex];
    player.userCards.hand[handIndex] = player.userCards.tableFlipped[faceUpIndex];
    player.userCards.tableFlipped[faceUpIndex] = fromHand;
    return null;
};

/** Swap phase: `username` is done swapping; once everyone is, the play phase starts. Returns whether it started. */
export const markReady = (game, username) => {
    game.players[username].ready = true;
    if (game.phase === 'swap' && Object.values(game.players).every(player => player.ready)) {
        game.phase = 'play';
        return true;
    }
    return false;
};

/**
 * Checks a `lay-card` request against the server-side game state.
 * Returns `{ error }` when the move must be rejected, otherwise `{ card }`: the server's own
 * copy of the card (so client-sent flags like isMagicCard are never trusted), or the
 * face-down table card index for a blind play. With `cards` (several cards laid together)
 * it returns `{ card, cards }`: the server's copies, one per requested card (two requests
 * for the same card need two copies, possible with two decks), all of the same value, the
 * first one fitting the pile.
 */
export const validateLayCard = (socket, { card, cards, roomId, username }) => {
    const { error, player, game: currentGame } = validatePlayer(socket, { roomId, username });
    if (error) {
        return { error };
    }
    const waitError = noMovesError(currentGame);
    if (waitError) {
        return { error: waitError };
    }
    if (!player.active) {
        return checkAddOn(currentGame, username, { card, cards });
    }
    return checkCards(currentGame, player, { card, cards });
};

/**
 * An add-on: `username` laid the top of the pile and nobody has moved since (`game.addOnBy`, e.g.
 * they drew another 7 after laying a 7), so they may lay more cards of that value now, out of
 * turn, as if laid together with the first ones (they fit whatever the pile's rules). Not blind.
 * Returns `{ error }`, or `checkCards`' result with `addOn: true`.
 */
export const checkAddOn = (game, username, { card, cards }) => {
    const top = game.laidCards?.[0];
    if (game.addOnBy !== username || !top || typeof card === 'number' || game.players[username].active) {
        return { error: 'It is not your turn.' };
    }
    const checked = checkCards(game, game.players[username], { card, cards }, { sameAs: top.value });
    return checked.error ? checked : { ...checked, addOn: true };
};

/**
 * The cards part of `validateLayCard` (for a player whose turn it is): `{ error }`, or the
 * server's own `{ card }` / `{ card, cards }` / face-down index. Bots' moves go through it too.
 */
export const checkCards = (currentGame, player, { card, cards }, { sameAs } = {}) => {
    // An add-on (`checkAddOn`): only cards of value `sameAs`, whatever the pile's rules.
    const fits = own => (sameAs === undefined ? canLayCard(own, currentGame.laidCards, currentGame.rules) : own.value === sameAs);
    const { hand } = player.userCards;
    const tableFlipped = present(player.userCards.tableFlipped);
    const table = present(player.userCards.table);
    if (typeof card === 'number') {
        if (hand.length !== 0 || tableFlipped.length !== 0) {
            return { error: 'You have to play your other cards first.' };
        }
        // The how-manieth face-down card still there (left to right), not the spot.
        if (!Number.isInteger(card) || card < 0 || card >= table.length) {
            return { error: 'That card does not exist.' };
        }
        // Blind card: whether it fits the pile is decided after revealing it.
        return { card };
    }

    const playableCards = hand.length !== 0 ? hand : tableFlipped;
    if (Array.isArray(cards) && cards.length > 0) {
        // At most 8 cards of one value exist (two decks).
        if (cards.length > 8) {
            return { error: "You don't have that card." };
        }
        // Face-up cards may join the hand's cards when the deck is gone and the whole hand (all of
        // one value) is laid with them: the hand empties, so they would be next anyway.
        const canCombine = combinesWithFaceUp(currentGame, hand);
        const pool = [...playableCards];
        const faceUpPool = canCombine ? [...tableFlipped] : [];
        const serverCards = [];
        let fromFaceUp = 0;
        for (const requested of cards) {
            const matches = own => requested && own.value === requested.value && own.color === requested.color;
            const i = requested ? pool.findIndex(matches) : -1;
            if (i >= 0) {
                serverCards.push(pool.splice(i, 1)[0]);
                continue;
            }
            const j = requested ? faceUpPool.findIndex(matches) : -1;
            if (j < 0) {
                return { error: "You don't have that card." };
            }
            serverCards.push(faceUpPool.splice(j, 1)[0]);
            fromFaceUp++;
        }
        if (fromFaceUp > 0 && serverCards.length - fromFaceUp < hand.length) {
            return { error: 'Face-up cards can only join your whole hand.' };
        }
        if (serverCards.some(own => own.value !== serverCards[0].value)) {
            return { error: 'Only cards of the same value can be laid together.' };
        }
        if (!fits(serverCards[0])) {
            return { error: sameAs === undefined ? 'You cannot lay that card.' : 'It is not your turn.' };
        }
        return { card: serverCards[0], cards: serverCards };
    }
    const serverCard = card && playableCards.find(ownCard => ownCard.value === card.value && ownCard.color === card.color);
    if (!serverCard) {
        return { error: "You don't have that card." };
    }
    if (!fits(serverCard)) {
        return { error: sameAs === undefined ? 'You cannot lay that card.' : 'It is not your turn.' };
    }
    return { card: serverCard };
};

/**
 * Lays checked cards (`validation`: `checkCards` / `validateLayCard`) for `username` in room
 * `roomId`: a blind face-down card is revealed (it fits, or is shown and picked up), a win ends
 * the game, otherwise the next turn starts. Players' `lay-card` and bots' moves both come here.
 */
export const performLay = async (io, roomId, username, validation, { cardIndex, call } = {}) => {
    const currentRoom = roomsList[roomId];
    const currentGame = games[roomId];
    const userCards = currentGame.players[username].userCards;

    if (typeof validation.card === 'number') {
        // A face-down card, played blind: revealed now, it either fits the pile or the
        // player picks up the pile together with it.
        // The n-th face-down card still there; its spot stays (empty) so the others keep theirs.
        const spot = nthCardSpot(userCards.table, validation.card);
        const blindCard = userCards.table[spot];
        userCards.table = userCards.table.map((own, i) => (i === spot ? null : own));
        if (!canLayCard(blindCard, currentGame.laidCards, currentGame.rules)) {
            // It doesn't fit: first everyone sees it on top of the pile for a moment (no
            // moves meanwhile), then its player picks up the pile with it.
            currentGame.laidCards = [blindCard, ...(currentGame.laidCards ?? [])];
            currentGame.blindMiss = { username, card: blindCard };
            clearTurnClock(currentGame);
            sendUiDataToSocket(io, currentRoom, currentGame, 'game-updated');
            setTimeout(() => finishBlindMiss(io, roomId, currentGame), BLIND_REVEAL_MS);
            return;
        }
        applyLay(currentGame, username, [blindCard], cardIndex, { fromTable: true });
    } else {
        applyLay(currentGame, username, validation.cards ?? [validation.card], cardIndex, { call, addOn: validation.addOn });
    }

    const won = userCards.hand.length === 0 && present(userCards.tableFlipped).length === 0 && present(userCards.table).length === 0;
    if (won) {
        const gameId = `game-${roomId}`;
        const { [roomId]: _won, ...rest } = roomsList;
        modifyRooms(rest);
        // The game is over: free it (the players' last view is sent below from `currentGame`).
        delete games[roomId];
        endStreaks(currentRoom.players.filter(player => !player.bot).map(player => player.username));
        io.to(gameId).emit('game-won', username, roomsList);
        emptySocketRoom(io, gameId);
        const { [gameId]: _messages, ...restRoomMessages } = roomMessages;
        modifyRoomMessages(restRoomMessages);
    }

    // A new turn (the next player's, or the same player's again after a burn); no clock once won.
    // An add-on that didn't burn the pile leaves the turn (and its clock) as it was.
    if (won) clearTurnClock(currentGame);
    else if (!validation.addOn || currentGame.players[username].active) startTurnClock(io, roomId, currentGame);
    sendUiDataToSocket(io, currentRoom, currentGame, 'card-laid');
    // Games with a bot are practice: not recorded anywhere.
    if (won && !currentRoom.players.some(player => player.bot)) {
        await PlayedGame.create({
            winner: username,
            players: currentRoom.players.map(player => player.username).join(','),
        });
    }
};

/**
 * `username` (on turn) picks up the pile: everyone sees it on the table during the pause, then it
 * goes to their hand and the next player is on (`pickUpPile`). Players' `draw-cards`, the turn
 * timer, absent players and bots all come here. `faceUp`: the face-up cards taken along, already
 * checked (`faceUpTaken`); missing (the timer, an absent player, an older app): the default.
 */
export const performDraw = (io, roomId, username, faceUp) => {
    const currentGame = games[roomId];
    const taken = faceUp ?? faceUpTaken(currentGame, username).cards ?? [];
    pickUpPile(io, roomId, currentGame, username, taken);
    sendUiDataToSocket(io, roomsList[roomId], currentGame, 'cards-drawn');
};

/**
 * `username`'s Ace turned up from a face-down card (`game.callPick`) calls `call` in room `roomId`
 * (`callPlayer`; missing or invalid: the next player), whose turn starts. Players' `call-player`,
 * the timers and bots all come here.
 */
export const performCall = (io, roomId, username, call) => {
    const currentGame = games[roomId];
    if (!currentGame || callPlayer(currentGame, username, call)) return;
    startTurnClock(io, roomId, currentGame);
    sendUiDataToSocket(io, roomsList[roomId], currentGame, 'game-updated');
};

export const game = io => {
    io.on('connection', socket => {
        // Back at the table (a reconnect, the app opened again): no longer faded.
        if (socket.data.user?.username) markAway(io, socket.data.user.username, false);

        // A player's app went away: shown to the others, and their table may skip them (`watchAwayPlayers`).
        socket.on('disconnect', () => {
            const username = socket.data.user?.username;
            if (!username || isConnected(io, username)) return;
            markAway(io, username, true);
            Object.entries(games).forEach(([roomId, running]) => {
                if (running?.players?.[username]) watchAwayPlayers(io, roomId, running);
            });
        });

        socket.on('lay-card', async payload => {
            const { cardIndex, roomId, username, call } = payload ?? {};
            const validation = validateLayCard(socket, payload ?? {});
            if (validation.error) {
                console.log('LAY CARD REJECTED', validation.error, payload);
                socket.emit('lay-card-rejected', validation.error);
                return;
            }
            await performLay(io, roomId, username, validation, { cardIndex, call });
        });

        // Swap phase: a hand card and a face-up card trade places; everyone sees the new face-up cards.
        socket.on('swap-cards', payload => {
            const { roomId, username, hand, faceUp } = payload ?? {};
            const { error, game: currentGame } = validatePlayer(socket, { roomId, username });
            const swapError = error ?? swapCards(currentGame, username, hand, faceUp);
            if (swapError) {
                socket.emit('action-rejected', swapError);
                return;
            }
            sendUiDataToSocket(io, roomsList[roomId], currentGame, 'game-updated');
        });

        // Swap phase: a player is done swapping; with everyone ready the play phase starts.
        socket.on('player-ready', payload => {
            const { roomId, username } = payload ?? {};
            const { error, game: currentGame } = validatePlayer(socket, { roomId, username });
            if (error || currentGame.phase !== 'swap') {
                socket.emit('action-rejected', error ?? 'The game has started already.');
                return;
            }
            // With everyone ready the first turn starts, and its clock.
            if (markReady(currentGame, username)) startTurnClock(io, roomId, currentGame);
            sendUiDataToSocket(io, roomsList[roomId], currentGame, 'game-updated');
        });

        socket.on('get-game-state', () => {
            socket.emit('game-state', buildGameState(socket.data.user?.username));
        });

        // The player of an Ace turned up from a face-down card names whom it calls.
        socket.on('call-player', payload => {
            const { roomId, username, call } = payload ?? {};
            const { error, game: currentGame } = validatePlayer(socket, { roomId, username });
            const callError = error ?? (currentGame.callPick === username ? null : 'It is not your turn.');
            if (callError) {
                socket.emit('action-rejected', callError);
                return;
            }
            performCall(io, roomId, username, call);
        });

        socket.on('draw-cards', payload => {
            const { roomId, username, faceUp } = payload ?? {};
            const { error: turnError } = validateTurn(socket, { roomId, username });
            const { error, cards } = turnError ? { error: turnError } : faceUpTaken(games[roomId], username, faceUp);
            if (error) {
                console.log('DRAW CARDS REJECTED', error, roomId, username);
                socket.emit('action-rejected', error);
                return;
            }
            performDraw(io, roomId, username, cards);
        });
    });
};

/**
 * Whether face-up cards may join a lay from `hand`: the deck is gone and every hand card has the
 * same value (laying them all empties the hand, which would make the face-up cards next anyway).
 */
export const combinesWithFaceUp = (game, hand) =>
    hand.length > 0 && (game.deck?.length ?? 0) === 0 && hand.every(card => card.value === hand[0].value);

/** `from` without one copy of each of `cards` (`rest`), and the cards `from` didn't hold (`missing`). */
export const takeCards = (from, cards) => {
    const rest = [...from];
    const missing = [];
    for (const card of cards) {
        const i = rest.findIndex(own => own.value === card.value && own.color === card.color);
        if (i >= 0) rest.splice(i, 1);
        else missing.push(card);
    }
    return { rest, missing };
};

/**
 * `from` without one copy of each of `cards` (same value and colour). With two decks a
 * player can hold two identical cards; only as many copies as were laid are removed.
 */
export const withoutCards = (from, cards) => {
    const rest = [...from];
    for (const card of cards) {
        const i = rest.findIndex(own => own.value === card.value && own.color === card.color);
        if (i >= 0) rest.splice(i, 1);
    }
    return rest;
};

// Table cards are kept per spot, as dealt: `table[i]` (face-down) lies under `tableFlipped[i]`
// (face-up). A played card leaves its spot empty (null), so the other cards keep their spots.

/** The cards of a spot list (`table` or `tableFlipped`), without the empty spots. */
export const present = spots => (spots ?? []).filter(Boolean);

/** The spot of the `n`-th card still in `spots` (left to right), or -1. */
export const nthCardSpot = (spots, n) => {
    let seen = -1;
    return spots.findIndex(own => own && ++seen === n);
};

/** `spots` without one copy of each of `cards` (their spots left empty), and the cards really found there (`taken`). */
export const takeFromSpots = (spots, cards) => {
    const rest = [...spots];
    const taken = [];
    for (const card of cards) {
        const i = rest.findIndex(own => own && own.value === card.value && own.color === card.color);
        if (i < 0) continue;
        taken.push(rest[i]);
        rest[i] = null;
    }
    return { spots: rest, taken };
};

/**
 * The face-up cards `username` takes along when picking up the pile in `game`, from their choice
 * `faceUp` (untrusted, e.g. `draw-cards`): `{ cards }` (none unless the rule applies, see
 * `takesFaceUp`; no choice: `defaultFaceUpPick`), or `{ error }` for a choice that isn't valid
 * (not theirs, not of one value, or sent when no face-up card goes with the pile).
 */
export const faceUpTaken = (game, username, faceUp) => {
    const cards = game?.players[username]?.userCards;
    const faceUpCards = present(cards?.tableFlipped);
    const view = { hand: cards?.hand ?? [], tableFlipped: faceUpCards, table: present(cards?.table).length };
    if (!cards || !takesFaceUp(view, game.laidCards, game.rules ?? {})) {
        return faceUp === undefined ? { cards: [] } : { error: 'No face-up card goes with the pile now.' };
    }
    if (faceUp === undefined) return { cards: defaultFaceUpPick(faceUpCards) };
    const chosen = checkFaceUpPick(faceUpCards, faceUp);
    return chosen ? { cards: chosen } : { error: 'Take one or more face-up cards of one value.' };
};

/** `spots` with one copy of each of `cards` taken out (its spot left empty). */
export const clearSpots = (spots, cards) => {
    const rest = [...spots];
    for (const card of cards) {
        const i = rest.findIndex(own => own && own.value === card.value && own.color === card.color);
        if (i >= 0) rest[i] = null;
    }
    return rest;
};

/**
 * What anyone may see of a player's table spots: each spot's face-up card and whether a
 * face-down card lies there. Empty spots at the end are left out.
 */
export const spotsView = userCards => {
    const spots = Array.from({ length: Math.max(userCards.table.length, userCards.tableFlipped.length) }, (_, i) => ({
        faceUp: userCards.tableFlipped[i] ?? null,
        faceDown: !!userCards.table[i],
    }));
    while (spots.length > 0 && !spots[spots.length - 1].faceUp && !spots[spots.length - 1].faceDown) spots.pop();
    return spots;
};

/** How many cards on top of `pile` (top first) have the top card's value. */
const topRun = pile => {
    let count = 0;
    while (count < pile.length && pile[count].value === pile[0].value) count++;
    return count;
};

/**
 * Lays `cards` (one or several of the same value, already validated) for `username`:
 * removes them from their hand, or from their face-up cards once the hand is empty (unless
 * `fromTable`: a revealed face-down card, already removed), refills the hand to 3 from the
 * deck, then puts them on the pile one after the other (the last one on top). A 10, or four
 * of a kind on top of the pile, burns it and the same player goes again; otherwise the turn
 * passes on: with an Ace ("Call Next") to the player `call` names (any other player; missing or
 * invalid: the next one), who must lay a magic card; an Ace turned up from a face-down card
 * (`fromTable`), with two or more others to choose from, keeps the turn until its player chooses
 * (`game.callPick`, `callPlayer`); with a 6 and the room's "6 reverses" rule,
 * after the direction flips (once, however many 6s). Until the next move, the player may still add
 * cards of the same value (`game.addOnBy`, `checkAddOn`). `addOn`: such cards, laid out of turn: they
 * go on the pile and the turn stays where it was (with its call and direction), unless they burn
 * it: then their player goes again. `game.pileGone` says how the last move left the table: 'burnt'
 * here, 'picked-up' by `takePile`, null once cards are on the pile again or a turn was skipped (a bot
 * on turn thinks longer while it is set, so people see what just happened).
 */
export const applyLay = (game, username, cards, cardIndex = 0, { fromTable = false, call, addOn = false } = {}) => {
    const userCards = game.players[username].userCards;
    if (!fromTable) {
        if (userCards.hand.length !== 0) {
            // From the hand; any the hand doesn't hold are face-up cards laid with it (`checkCards`).
            const { rest, missing } = takeCards(userCards.hand, cards);
            userCards.hand = rest;
            if (missing.length) userCards.tableFlipped = clearSpots(userCards.tableFlipped, missing);
        } else userCards.tableFlipped = clearSpots(userCards.tableFlipped, cards);
    }
    // New cards go where the laid one was (the client keeps the hand in its order).
    let at = Math.max(0, Math.min(Number.isInteger(cardIndex) ? cardIndex : 0, userCards.hand.length));
    while (userCards.hand.length < 3 && game.deck.length > 0) {
        userCards.hand.splice(at++, 0, game.deck.shift());
    }

    const pile = [...[...cards].reverse(), ...(game.laidCards ?? [])];
    if (cards[0].value === 10 || topRun(pile) >= 4) {
        game.burntCards = [...pile, ...(game.burntCards ?? [])];
        game.laidCards = null;
        game.call = null;
        game.addOnBy = null;
        // The same player goes again after a burn (a bot takes a longer moment, see bots.js).
        game.pileGone = 'burnt';
        if (addOn) setActivePlayerNext(game, username);
        return;
    }
    game.laidCards = pile;
    game.addOnBy = username;
    game.pileGone = null;
    if (addOn) return;
    if (game.rules?.sixReverses && isReverse(cards[0])) {
        game.direction = game.direction === -1 ? 1 : -1;
    }
    const others = Object.keys(game.players).length - 1;
    const cardsLeft = userCards.hand.length + present(userCards.tableFlipped).length + present(userCards.table).length;
    if (isCallNext(cards[0]) && fromTable && others > 1 && cardsLeft > 0) {
        // Nobody could be named before the card was turned up: its player chooses now, and the
        // turn waits (a call they answered with it is over). With their last card they win instead.
        game.call = null;
        game.callPick = username;
        return;
    }
    const target = isCallNext(cards[0]) ? callTarget(game, username, call) : undefined;
    setActivePlayerNext(game, target);
    game.call = isCallNext(cards[0]) ? { by: username, target: activeName(game) } : null;
};

/** Whom `username`'s Ace may call: `call` when it names another player of `game`, else undefined (the next player). */
const callTarget = (game, username, call) =>
    // Only a player of this game (not a built-in property name like `__proto__`, which would leave nobody on turn).
    call !== username && typeof call === 'string' && Object.hasOwn(game.players, call) ? call : undefined;

/**
 * `username` chooses whom their Ace turned up from a face-down card calls (`game.callPick`):
 * `call` (missing or invalid: the next player) is on turn and must lay a magic card. Returns an
 * error message (not their choice to make), or null.
 */
export const callPlayer = (game, username, call) => {
    if (!game.callPick || game.callPick !== username) return 'It is not your turn.';
    game.callPick = null;
    setActivePlayerNext(game, callTarget(game, username, call));
    game.call = { by: username, target: activeName(game) };
    return null;
};

/** Who is on turn in `game`. */
export const activeName = game => Object.keys(game.players).find(name => game.players[name].active);

/**
 * What `username` may see of `game`: their own cards (face-down table cards only as a
 * count), opponents' card counts and face-up cards, the pile, the deck size and the turn.
 */
export const buildPlayerView = (room, game, username) => {
    const opponents = {};
    room.players.forEach(otherPlayer => {
        if (otherPlayer.username !== username) {
            const { userCards, active, ready, away } = game.players[otherPlayer.username];
            opponents[otherPlayer.username] = {
                ...(away ? { away: true } : {}),
                table: present(userCards.table).length,
                hand: userCards.hand.length,
                tableFlipped: present(userCards.tableFlipped),
                spots: spotsView(userCards),
                active,
                ready: !!ready,
            };
        }
    });
    const own = game.players[username];
    return {
        userCards: {
            hand: own.userCards.hand,
            tableFlipped: present(own.userCards.tableFlipped),
            table: present(own.userCards.table).length,
            spots: spotsView(own.userCards),
        },
        opponents,
        laidCards: game.laidCards ? game.laidCards : null,
        burntCards: game.burntCards ? game.burntCards : null,
        deck: game.deck.length,
        active: own.active,
        phase: game.phase ?? 'play',
        ready: !!own.ready,
        blindMiss: game.blindMiss ?? null,
        pickedUp: game.pickedUp ?? null,
        direction: game.direction === -1 ? -1 : 1,
        call: game.call ?? null,
        callPick: game.callPick ?? null,
        addOnBy: game.addOnBy ?? null,
        turnTimeLeft: game.turnEndsAt ? Math.max(0, game.turnEndsAt - Date.now()) : null,
        turnTime: game.turnEndsAt ? game.turnTime : null,
        streak: game.streak ?? 1,
        // Tells the app that this server takes face-up cards along with a pick-up (and its choice of them).
        faceUpPickUp: true,
    };
};

/**
 * Sends each player of `room` their view of `game` as `message`, with a room list: the whole list
 * when the game starts, afterwards only the game's own room. The list doesn't change with a move,
 * and with many rooms it was nearly all of the data (110 KB per move at 200 rooms, see
 * test/load). An app replaces its list with it, so during a game it holds just its own room; the
 * whole list comes back with `game-won` / `game-stopped`. (Players of running games get no room
 * list broadcasts either, see `broadcastRooms`.)
 */
export const sendUiDataToSocket = (io, room, game, message, roomId) => {
    const id = roomId ?? room.socketRoomId?.replace('game-', '');
    const rooms = message === 'game-started' || id === undefined ? roomsList : { [id]: room };
    room.players.forEach(player => {
        if (player.bot) return; // no socket
        io.to(player.socketId).emit(message, buildPlayerView(room, game, player.username), rooms, roomId);
    });
};

/** The room `username` is in, as `[roomId, room]`, or undefined. */
const findRoomOf = username => {
    const entry = Object.entries(roomsList).find(([, room]) => room.players.some(player => player.username === username));
    return entry && [Number(entry[0]), entry[1]];
};

/**
 * Full state for one client, used to re-sync after a reconnect or when the app returns to
 * the foreground: all rooms, the user's room (if any), their view of its game (if
 * started) and the room's chat history.
 */
export const buildGameState = username => {
    const found = username ? findRoomOf(username) : undefined;
    if (!found) {
        return { roomId: null, game: null, rooms: roomsList, messages: [] };
    }
    const [roomId, room] = found;
    const game = room.inGame && games[roomId] ? buildPlayerView(room, games[roomId], username) : null;
    return { roomId, game, rooms: roomsList, messages: roomMessages[`game-${roomId}`] ?? [] };
};

/**
 * Passes the turn on in `game`: to player `to` when given (an Ace's call), otherwise to the
 * next player after whoever is on turn, in the game's direction (seat order, or reversed).
 */
export const setActivePlayerNext = (game, to) => {
    const names = Object.keys(game.players);
    const from = names.findIndex(name => game.players[name].active);
    const step = game.direction === -1 ? -1 : 1;
    const next = to && Object.hasOwn(game.players, to) ? to : names[(from + step + names.length) % names.length];
    names.forEach(name => {
        game.players[name].active = name === next;
    });
};

export let deck = [
    // Clubs
    { name: 'Start Over', value: 2, color: 'clubs', isMagicCard: true }, // value itt hogy legyen?
    { name: '3', value: 3, color: 'clubs' },
    { name: '4', value: 4, color: 'clubs' },
    { name: '5', value: 5, color: 'clubs' },
    { name: '6', value: 6, color: 'clubs' },
    { name: '7', value: 7, color: 'clubs' },
    { name: 'Mirror', value: 0, color: 'clubs', isMagicCard: true },
    { name: 'You lose', value: 9, color: 'clubs', isTeaseCard: true },
    { name: 'Clear all', value: 10, color: 'clubs', isMagicCard: true },
    { name: 'J', value: 11, color: 'clubs' },
    { name: 'Q', value: 12, color: 'clubs' },
    { name: 'K', value: 13, color: 'clubs' },
    { name: 'Call Next', value: 14, color: 'clubs', isMagicCard: true },
    // Diamonds
    { name: 'Start Over', value: 2, color: 'diamonds', isMagicCard: true }, // value itt hogy legyen?
    { name: '3', value: 3, color: 'diamonds' },
    { name: '4', value: 4, color: 'diamonds' },
    { name: '5', value: 5, color: 'diamonds' },
    { name: '6', value: 6, color: 'diamonds' },
    { name: '7', value: 7, color: 'diamonds' },
    { name: 'Mirror', value: 0, color: 'diamonds', isMagicCard: true },
    { name: 'You lose', value: 9, color: 'diamonds', isTeaseCard: true },
    { name: 'Clear all', value: 10, color: 'diamonds', isMagicCard: true },
    { name: 'J', value: 11, color: 'diamonds' },
    { name: 'Q', value: 12, color: 'diamonds' },
    { name: 'K', value: 13, color: 'diamonds' },
    { name: 'Call Next', value: 14, color: 'diamonds', isMagicCard: true },
    // Hearts
    { name: 'Start Over', value: 2, color: 'hearts', isMagicCard: true }, // value itt hogy legyen?
    { name: '3', value: 3, color: 'hearts' },
    { name: '4', value: 4, color: 'hearts' },
    { name: '5', value: 5, color: 'hearts' },
    { name: '6', value: 6, color: 'hearts' },
    { name: '7', value: 7, color: 'hearts' },
    { name: 'Mirror', value: 0, color: 'hearts', isMagicCard: true },
    { name: 'You lose', value: 9, color: 'hearts', isTeaseCard: true },
    { name: 'Clear all', value: 10, color: 'hearts', isMagicCard: true },
    { name: 'J', value: 11, color: 'hearts' },
    { name: 'Q', value: 12, color: 'hearts' },
    { name: 'K', value: 13, color: 'hearts' },
    { name: 'Call Next', value: 14, color: 'hearts', isMagicCard: true },
    // Spades
    { name: 'Start Over', value: 2, color: 'spades', isMagicCard: true }, // value itt hogy legyen?
    { name: '3', value: 3, color: 'spades' },
    { name: '4', value: 4, color: 'spades' },
    { name: '5', value: 5, color: 'spades' },
    { name: '6', value: 6, color: 'spades' },
    { name: '7', value: 7, color: 'spades' },
    { name: 'Mirror', value: 0, color: 'spades', isMagicCard: true },
    { name: 'You lose', value: 9, color: 'spades', isTeaseCard: true },
    { name: 'Clear all', value: 10, color: 'spades', isMagicCard: true },
    { name: 'J', value: 11, color: 'spades' },
    { name: 'Q', value: 12, color: 'spades' },
    { name: 'K', value: 13, color: 'spades' },
    { name: 'Call Next', value: 14, color: 'spades', isMagicCard: true },
];

export const shuffleDeck = deck => [...deck].sort(() => Math.random() - 0.5);
