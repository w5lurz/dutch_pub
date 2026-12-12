import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { canLayCard, type BotSpeed, type Cards, type Emote, type ReportReason, type TCard } from '@dutch-pub/shared';

import { addOnValue } from '@/components/game/addOn';
import { pileDrawSignature } from '@/components/game/autoDraw';
import { faceUpChoice } from '@/components/game/faceUpPick';
import { useRoomSettings } from '@/hooks/useRoomSettings';
import i18n from '@/i18n';
import { playSound } from '@/lib/sounds';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { setToast } from '@/store/generalSlice';

/** Minimum time between two chat messages (as on the web). */
export const CHAT_COOLDOWN_MS = 3000;
/** The server takes one emotion per 2 seconds per player (more often is ignored there). */
export const EMOTE_COOLDOWN_MS = 2000;

/**
 * The player's moves in the running game (`user.inGame` is the room id):
 * - `layCard(card, cardIndex, touchable)`: `card` is a hand / face-up card, several of them
 *   of the same value (laid together), or the index of a face-down card. Checked locally first (turn, `touchable`, `canLayCard`); the server
 *   validates again and answers `lay-card-rejected` (toasted by GameSync). Returns whether
 *   the card was sent (false: refused locally, with a toast).
 * - `callPlayer(call?)`: your Ace turned up from a face-down card (`game.callPick`) calls `call`
 *   (none: the next player).
 * - Auto pick-up: on your turn with no playable card it emits `draw-cards` once per state. A table
 *   set to pick up by hand (`pickUp: 'manual'`) waits instead: `mustPickUp` is true and `pickUpPile()`
 *   (a tap on the pile) emits it. With an empty hand and no face-up card that fits, you first choose
 *   which face-up cards go along (`faceUpChoice`, the groups to choose from; `openFaceUpChoice`: show
 *   the choice without a tap, on a table that picks up at once); `pickUpPile(faceUp)` sends it.
 * - `sendMessage(text)` with a 3 s cooldown (`canSend`).
 * - `sendEmote(emote)`: an emotion above your name for everyone (one per 2 s).
 * - `stopGame()`: the room owner ends the game for everyone (`canStop`: you own the room).
 * - `setBotSpeed(speed)`: the room owner sets the bots' speed (`canSetBotSpeed`: you own the room, bots sit at it).
 * - Swap phase: `swapCards(hand, faceUp)` trades a hand card with a face-up card, `setReady()`
 *   says you are done (no moves until everyone is).
 *
 * Call it once, in the game screen (it owns the auto pick-up effect), and pass the
 * callbacks down.
 */
export function useGameActions() {
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const username = useAppSelector(state => state.user?.username);
    const roomId = useAppSelector(state => state.user?.inGame);
    const game = useAppSelector(state => state.game);
    const active = !!game.active;
    const laidCards = game.laidCards;
    // Out of turn: more of the card you just laid (until the next player moves).
    const addOn = addOnValue(game, username);
    // The room's house rules that change which cards fit.
    const { nineOnMagic, pickUp } = useRoomSettings();
    const manualPickUp = pickUp === 'manual';
    const cardRules = useMemo(() => ({ nineOnMagic }), [nineOnMagic]);

    const layCard = useCallback(
        (card: TCard | number | Cards, cardIndex: number, touchable = true, call?: string): boolean => {
            if (roomId === undefined) return false;
            if (game.phase === 'swap') {
                dispatch(
                    setToast({ id: `swap-first-${Date.now()}`, type: 'info', message: i18n.t('server.swapFirst'), duration: 3000 }),
                );
                return false;
            }
            // A missed blind card is being shown, or everyone is seeing who picked up the pile: no moves.
            if (game.blindMiss || game.pickedUp) return false;
            // Several cards laid together: all of the same value, the first must fit the pile.
            const several = Array.isArray(card) ? card : null;
            const first = several ? several[0] : (card as TCard | number);
            if (several && (several.length === 0 || several.some(other => other.value !== several[0].value))) {
                dispatch(
                    setToast({
                        id: `lay-cards-mixed-${Date.now()}`,
                        type: 'warning',
                        message: i18n.t('server.sameValue'),
                        duration: 3000,
                    }),
                );
                return false;
            }
            // Out of turn, only more of the card you just laid (`addOnValue`): they fit whatever the pile's rules.
            const adding = !active && addOn !== null && typeof first === 'object' && (several ?? [first]).every((own) => own.value === addOn);
            if (!active && !adding) {
                dispatch(setToast({ id: `not-your-turn-${Date.now()}`, type: 'warning', message: i18n.t('game.toast.notYourTurnYet'), duration: 3000 }));
                return false;
            }
            if (!touchable) {
                dispatch(setToast({ id: `place-card-failed-${Date.now()}`, type: 'warning', message: i18n.t('game.toast.cannotPlace'), duration: 3000 }));
                return false;
            }
            if (!adding && (first === undefined || !canLayCard(first, laidCards, cardRules))) {
                dispatch(setToast({ id: `lay-card-failed-${Date.now()}`, type: 'sad', message: i18n.t('server.cannotLay'), duration: 3000 }));
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
                playSound('invalid');
                return false;
            }
            socket.emit('lay-card', {
                card: first,
                ...(several && several.length > 1 ? { cards: several } : {}),
                ...(call ? { call } : {}),
                cardIndex,
                roomId,
                username,
            });
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            return true;
        },
        [active, addOn, laidCards, roomId, username, socket, dispatch, game.phase, game.blindMiss, game.pickedUp, cardRules],
    );

    // Your face-down card was an Ace: whom it calls (none: the next player). Only while the server waits for it.
    const choosingCall = !!username && game.callPick === username;
    const callPlayer = useCallback(
        (call?: string) => {
            if (roomId === undefined || !choosingCall) return;
            socket.emit('call-player', { roomId, username, ...(call ? { call } : {}) });
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        },
        [roomId, choosingCall, username, socket],
    );

    // Swap phase: trade a hand card with a face-up card, and say when you are done.
    const swapping = game.phase === 'swap' && !game.ready;
    const swapCards = useCallback(
        (hand: TCard, faceUp: TCard) => {
            if (roomId !== undefined && swapping) socket.emit('swap-cards', { roomId, username, hand, faceUp });
        },
        [roomId, swapping, username, socket],
    );
    const setReady = useCallback(() => {
        if (roomId !== undefined && swapping) socket.emit('player-ready', { roomId, username });
    }, [roomId, swapping, username, socket]);

    // Auto pick-up. `drawnFor` holds the signature of the state we already sent `draw-cards`
    // for; it is cleared once a draw is no longer needed, and while offline (an emit lost to
    // a disconnect is re-sent after reconnecting, if the re-synced state still needs it).
    const drawnFor = useRef<string | null>(null);
    const drawSignature = connected ? pileDrawSignature(roomId, game, cardRules) : null;
    // `faceUp`: the face-up cards you chose to take along (`faceUpChoice`); none: the server's default.
    const drawPile = useCallback(
        (faceUp?: Cards) => {
            if (drawSignature === null || drawnFor.current === drawSignature || roomId === undefined) return;
            drawnFor.current = drawSignature;
            // Only a real choice (a tap handler may pass its press event).
            socket.emit('draw-cards', { roomId, username, ...(Array.isArray(faceUp) && faceUp.length > 0 ? { faceUp } : {}) });
            // Everyone, you too, then sees who picked up the pile (the banner during the pause after it).
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        },
        [drawSignature, roomId, username, socket],
    );
    // Your hand is empty and none of your face-up cards fits: you choose which of them go along with
    // the pile (`FaceUpPickSheet`), so it is never picked up automatically then.
    const faceUpGroups = useMemo(() => (drawSignature === null ? null : faceUpChoice(game, cardRules)), [drawSignature, game, cardRules]);
    useEffect(() => {
        if (drawSignature === null) {
            drawnFor.current = null;
            return;
        }
        // Picking up by hand: a tap on the pile does it (`pickUpPile`), or the turn timer.
        if (!manualPickUp && !faceUpGroups) drawPile();
    }, [drawSignature, manualPickUp, faceUpGroups, drawPile]);
    // Picking up by hand, or choosing face-up cards: nothing fits now (a second tap before the server
    // answers is ignored by `drawPile`).
    const mustPickUp = (manualPickUp || !!faceUpGroups) && drawSignature !== null;

    // Chat cooldown.
    const [canSend, setCanSend] = useState(true);
    const cooldownTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(cooldownTimer.current), []);

    const sendMessage = useCallback(
        (text: string): boolean => {
            const message = text.trim();
            if (!message || !canSend || roomId === undefined) return false;
            socket.emit('send-message', { roomId, username, message });
            setCanSend(false);
            clearTimeout(cooldownTimer.current);
            cooldownTimer.current = setTimeout(() => setCanSend(true), CHAT_COOLDOWN_MS);
            return true;
        },
        [canSend, roomId, username, socket],
    );

    // Reporting a player of the table's chat (the server keeps its latest messages with it).
    const reportPlayer = useCallback(
        (player: string, reason: ReportReason, note?: string) => socket.emit('report-player', { username: player, context: 'game', reason, ...(note && { note }) }),
        [socket],
    );

    // Emotions (a bubble above your name on every phone at the table). Too soon again does nothing.
    const lastEmote = useRef(0);
    const sendEmote = useCallback(
        (emote: Emote) => {
            if (roomId === undefined || Date.now() - lastEmote.current < EMOTE_COOLDOWN_MS) return;
            lastEmote.current = Date.now();
            socket.emit('send-emote', { roomId, username, emote });
        },
        [roomId, username, socket],
    );

    // Stopping the game: only the room's owner (the server checks again). Everyone then gets
    // `game-stopped` (GameSync), which ends the game on every device.
    const owner = useAppSelector(state => (roomId !== undefined ? state.rooms[roomId]?.owner : undefined));
    const canStop = roomId !== undefined && !!username && owner === username;
    const stopGame = useCallback(() => {
        if (canStop && roomId !== undefined) socket.emit('stop-game', roomId);
    }, [canStop, roomId, socket]);

    // The bots' speed: the owner may change it during the game, at a table with bots (the server
    // checks again). The new setting comes back in the room (`rooms-listed`), with a notice for all.
    const hasBots = useAppSelector(state => (roomId !== undefined ? !!state.rooms[roomId]?.players.some(player => player.bot) : false));
    const canSetBotSpeed = canStop && hasBots;
    const setBotSpeed = useCallback(
        (speed: BotSpeed) => {
            if (canSetBotSpeed && roomId !== undefined) socket.emit('set-bot-speed', { roomId, speed });
        },
        [canSetBotSpeed, roomId, socket],
    );

    return {
        layCard,
        callPlayer,
        sendMessage,
        sendEmote,
        reportPlayer,
        canSend,
        active,
        username,
        roomId,
        canStop,
        stopGame,
        canSetBotSpeed,
        setBotSpeed,
        swapCards,
        setReady,
        mustPickUp,
        pickUpPile: drawPile,
        faceUpChoice: faceUpGroups,
        // Picking up at once (the table's setting): the choice opens by itself.
        openFaceUpChoice: !!faceUpGroups && !manualPickUp,
    };
}

export default useGameActions;
