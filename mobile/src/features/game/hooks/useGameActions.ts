import { useCallback, useEffect, useMemo, useRef } from 'react';
import { canAct, type BotSpeed, type Cards, type TCard } from '@dutch-pub/shared';

import { haptic } from '@/lib/haptics';
import { useRoomSettings } from '@/features/rooms';
import i18n from '@/i18n';
import { playSound } from '@/lib/sounds';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { showToast } from '@/lib/toast';

import { addOnValue } from '../logic/addOn';
import { pileDrawSignature } from '../logic/autoDraw';
import { faceUpChoice } from '../logic/faceUpPick';
import { checkLay, LAY_REFUSAL_TOAST } from '../logic/layCheck';
import { useReportPlayer } from './useReportPlayer';
import { useSendEmote } from './useSendEmote';
import { useTableChat } from './useTableChat';

/**
 * The player's moves in the running game (`user.inGame` is the room id):
 * - `layCard(card, cardIndex, touchable)`: `card` is a hand / face-up card, several of them
 *   of the same value (laid together), or the index of a face-down card. Checked locally first (`checkLay`: turn, `touchable`, `canLayCard`); the server
 *   validates again and answers `lay-card-rejected` (toasted by GameSync). Returns whether
 *   the card was sent (false: refused locally, with a toast).
 * - `callPlayer(call?)`: your Ace turned up from a face-down card (`game.callPick`) calls `call`
 *   (none: the next player).
 * - Auto pick-up: on your turn with no playable card it emits `draw-cards` once per state. A table
 *   set to pick up by hand (`pickUp: 'manual'`) waits instead: `mustPickUp` is true and `pickUpPile()`
 *   (a tap on the pile) emits it. With an empty hand and no face-up card that fits, you first choose
 *   which face-up cards go along (`faceUpChoice`, the groups to choose from; `openFaceUpChoice`: show
 *   the choice without a tap, on a table that picks up at once); `pickUpPile(faceUp)` sends it.
 * - `sendMessage(text)` with a 3 s cooldown (`canSend`), from `useTableChat`.
 * - `sendEmote(emote)`: an emotion above your name for everyone (one per 2 s), from `useSendEmote`.
 * - `reportPlayer(player, reason, note?)`: reports a player of the table's chat, from `useReportPlayer`.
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
    // The table takes moves at all now (`canAct`: not while swapping, nor while a missed blind card or a pick-up is shown).
    const mayAct = canAct(game);
    // The room's house rules that change which cards fit.
    const { nineOnMagic, pickUp } = useRoomSettings();
    const manualPickUp = pickUp === 'manual';
    const cardRules = useMemo(() => ({ nineOnMagic }), [nineOnMagic]);

    const layCard = useCallback(
        (card: TCard | number | Cards, cardIndex: number, touchable = true, call?: string): boolean => {
            if (roomId === undefined) return false;
            const check = checkLay({ card, phase: game.phase, mayAct, active, addOn, touchable, laidCards, rules: cardRules });
            if (!check.ok) {
                const toast = LAY_REFUSAL_TOAST[check.refusal];
                if (toast) showToast(dispatch, toast.type, i18n.t(toast.key));
                if (check.refusal === 'cannotLay') {
                    haptic('error');
                    playSound('invalid');
                }
                return false;
            }
            const { first, several } = check;
            socket.emit('lay-card', {
                card: first,
                ...(several && several.length > 1 ? { cards: several } : {}),
                ...(call ? { call } : {}),
                cardIndex,
                roomId,
                username,
            });
            haptic('light');
            return true;
        },
        [active, addOn, laidCards, roomId, username, socket, dispatch, game.phase, mayAct, cardRules],
    );

    // Your face-down card was an Ace: whom it calls (none: the next player). Only while the server waits for it.
    const choosingCall = !!username && game.callPick === username;
    const callPlayer = useCallback(
        (call?: string) => {
            if (roomId === undefined || !choosingCall) return;
            socket.emit('call-player', { roomId, username, ...(call ? { call } : {}) });
            haptic('light');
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
            haptic('warning');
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

    const { sendMessage, canSend } = useTableChat();
    const reportPlayer = useReportPlayer();
    const sendEmote = useSendEmote();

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
