import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { chatPreview } from '@dutch-pub/shared';
import type { BotSpeed, ChatMessage, DirectMessage, DirectMessagePage, EmoteSent, FriendsList, Game, GameState, RoomInvite, TRooms } from '@dutch-pub/shared';

import i18n, { serverMessage } from '@/i18n';
import { botSpeedNotice } from '@/components/game/botSpeed';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { setMessages } from '@/store/chatSlice';
import { addMessage, addPage, clearChats } from '@/store/dmSlice';
import { addUnread, clearFriends, clearUnread, promptInvite, setFriendOnline, setFriends } from '@/store/friendsSlice';
import { initialState as emptyGame, updateGame } from '@/store/gameSlice';
import { clearNotifications, registerForPush } from '@/lib/notifications';
import { isBlocked } from '@/lib/blockedPlayers';
import { clearEmotes, showEmote } from '@/lib/emotes';
import { playSound } from '@/lib/sounds';
import { setLastGameEnd, setToast, setWinner } from '@/store/generalSlice';
import { setRooms } from '@/store/roomsSlice';
import { setInGame } from '@/store/userSlice';

/**
 * How long the table stays after a win, showing who won (`WinBanner` and the winner's shot glass),
 * before the game is cleared and the players leave for the leaderboard. 4.5 s was too short to
 * take in who won, so it waits 5 s more. The server has already closed the game by then: only
 * the app waits.
 */
const GAME_WON_DELAY_MS = 9500;

const haptic = (type: Haptics.NotificationFeedbackType) => {
    Haptics.notificationAsync(type).catch(() => {}); // unsupported on some platforms (web)
};

/**
 * Mirrors every server event into the store, so screens only read the store and emit.
 * - Rooms: `rooms-listed`, `joined-room`, `left-room`, `room-deleted`.
 * - Game: `game-started` (sets `user.inGame`, which redirects to /game), `card-laid`,
 *   `cards-drawn`, `game-won` (who won and the winner's shot glass, then clears the game after 9.5 s), `game-stopped` (the
 *   owner ended it: toast, clears the game at once), `lay-card-rejected`, `bot-speed-changed` (a toast).
 * - Chat: `message-sent`. Re-sync: `game-state`.
 * - Friends (registered users): `friends-listed`, `friend-online`; toasts for `friend-requested`,
 *   `friend-accepted`, `room-invited` (not during a game: the invitation waits in the room list)
 *   and `invite-declined`.
 * - Chat between friends: `dm-received` (unread and a toast unless that chat is open; not
 *   during a game), `dm-history`, `dm-read`; `report-received` (a thank-you toast).
 * - On every (re)connect it emits `list-rooms`, `list-friends` for a registered user, and `get-game-state` for a signed-in user
 *   (the server has already re-bound the user's seat to the new socket by then).
 * - When the app returns to the foreground it re-syncs too (events may have been missed
 *   while JS was suspended), or reconnects if the socket dropped.
 * Mount once, inside <SocketProvider>.
 */
export function GameSync() {
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const signedIn = useAppSelector(state => state.user !== null);
    const username = useAppSelector(state => state.user?.username);
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    const inGame = useAppSelector(state => state.user?.inGame !== undefined);
    const openChat = useAppSelector(state => state.dm.open);
    const friends = useAppSelector(state => state.friends.friends);

    // Read inside listeners without re-subscribing (which would cancel the game-won timer).
    const usernameRef = useRef(username);
    const inGameRef = useRef(inGame);
    const openChatRef = useRef(openChat);
    const friendsRef = useRef(friends);
    useEffect(() => {
        usernameRef.current = username;
        inGameRef.current = inGame;
        openChatRef.current = openChat;
        friendsRef.current = friends;
    }, [username, inGame, openChat, friends]);

    // Someone else's friends must not show: a new list comes after the reconnect.
    useEffect(() => {
        dispatch(clearFriends());
        dispatch(clearChats());
    }, [username, dispatch]);

    useEffect(() => {
        let gameWonTimer: ReturnType<typeof setTimeout> | undefined;
        // While the table still shows who won: the newest room list, applied when the table
        // closes. The server has removed the won room already, and the table takes its seats and
        // avatars from it, so an earlier list would change them under the winner banner.
        let roomsAfterWin: TRooms | undefined;

        const onRooms = (rooms: TRooms) => {
            if (roomsAfterWin) {
                roomsAfterWin = rooms;
                return;
            }
            dispatch(setRooms(rooms));
        };
        const onGameState = (state: GameState) => {
            // A re-sync while the table shows who won finds no game (the server closed it at the
            // win): the table still stays for the rest of the wait.
            if (roomsAfterWin && !state.game) {
                roomsAfterWin = state.rooms;
                return;
            }
            dispatch(setRooms(state.rooms));
            dispatch(setMessages(state.messages));
            dispatch(updateGame(state.game ?? emptyGame));
            // `inGame` = the room whose game is running (as on the web).
            dispatch(setInGame(state.game && state.roomId !== null ? state.roomId : undefined));
        };
        const onGameStarted = (game: Game, rooms: TRooms, roomId: number) => {
            // "Your turn" notifications while the app is away: the permission is asked here, where it makes sense.
            registerForPush({ ask: true });
            clearEmotes();
            dispatch(setLastGameEnd(null));
            dispatch(setWinner(null));
            dispatch(setRooms(rooms));
            dispatch(updateGame(game));
            dispatch(setInGame(roomId));
        };
        const onGameUpdated = (game: Game, rooms: TRooms) => {
            dispatch(updateGame(game));
            dispatch(setRooms(rooms));
        };
        // Who won shows in the middle of the table (`WinBanner`, from `setWinner`) until the game closes.
        const onGameWon = (winner: string, rooms: TRooms) => {
            haptic(Haptics.NotificationFeedbackType.Success);
            dispatch(setLastGameEnd('won'));
            dispatch(setWinner(winner));
            clearTimeout(gameWonTimer);
            roomsAfterWin = rooms;
            gameWonTimer = setTimeout(() => {
                dispatch(setRooms(roomsAfterWin ?? rooms));
                roomsAfterWin = undefined;
                dispatch(updateGame(emptyGame));
                dispatch(setInGame(undefined));
                dispatch(setWinner(null));
                clearEmotes();
            }, GAME_WON_DELAY_MS);
        };
        // The room owner stopped the game, or the server did because the owner was gone for 2
        // minutes: leave it at once (nobody won, so nothing to wait for).
        const onGameStopped = (owner: string, rooms: TRooms, reason?: 'owner-left') => {
            clearTimeout(gameWonTimer);
            roomsAfterWin = undefined;
            dispatch(
                setToast({
                    id: `game-stopped-${Date.now()}`,
                    type: 'info',
                    message:
                        reason === 'owner-left'
                            ? i18n.t('game.toast.stoppedOwnerGone', { owner })
                            : owner === usernameRef.current
                              ? i18n.t('game.toast.youStopped')
                              : i18n.t('game.toast.playerStopped', { owner }),
                    duration: reason === 'owner-left' ? 5000 : 3000,
                }),
            );
            haptic(Haptics.NotificationFeedbackType.Warning);
            dispatch(setLastGameEnd('stopped'));
            dispatch(setWinner(null));
            dispatch(setRooms(rooms));
            dispatch(updateGame(emptyGame));
            dispatch(setInGame(undefined));
            clearEmotes();
        };
        // A player ran out of time and their turn was skipped (the new turn arrives in `game-updated`).
        const onTurnTimedOut = (skipped: string) => {
            const mine = skipped === usernameRef.current;
            dispatch(
                setToast({
                    id: `turn-timed-out-${Date.now()}`,
                    type: mine ? 'sad' : 'info',
                    message: mine ? i18n.t('game.toast.yourTimeUp') : i18n.t('game.toast.playerTimeUp', { name: skipped }),
                    duration: 3000,
                }),
            );
            if (mine) haptic(Haptics.NotificationFeedbackType.Warning);
        };
        // A player's app is gone and the table skips absent players: their turn was skipped.
        const onTurnSkippedAway = (skipped: string) =>
            dispatch(setToast({ id: `turn-skipped-away-${Date.now()}`, type: 'info', message: i18n.t('game.toast.playerAway', { name: skipped }), duration: 3000 }));
        // The owner changed the bots' speed during the game: everyone notices the new pace (the owner sees it took).
        const onBotSpeedChanged = (speed: BotSpeed, owner?: string) =>
            dispatch(setToast({ id: `bot-speed-changed-${Date.now()}`, type: 'info', message: botSpeedNotice(speed, owner), duration: 3000 }));
        const onLayCardRejected = (reason: string) => {
            dispatch(setToast({ id: `lay-card-rejected-${Date.now()}`, type: 'sad', message: serverMessage(reason), duration: 3000 }));
            playSound('invalid');
            haptic(Haptics.NotificationFeedbackType.Error);
        };
        const onFriends = (list: FriendsList) => dispatch(setFriends(list));
        const onFriendOnline = (notice: { username: string; online: boolean }) => dispatch(setFriendOnline(notice));
        const notify = (id: string, type: 'info' | 'success' | 'message', message: string, duration = 4000) =>
            dispatch(setToast({ id: `${id}-${Date.now()}`, type, message, duration }));
        const onFriendRequested = ({ username: name }: { username: string }) =>
            notify('friend-requested', 'info', i18n.t('friends.toast.requested', { name }));
        const onFriendAccepted = ({ username: name }: { username: string }) =>
            notify('friend-accepted', 'success', i18n.t('friends.toast.accepted', { name }));
        /** A friend whose notifications are off: no toasts for their messages and invitations either. */
        const isMuted = (name: string) => friendsRef.current.some(friend => friend.username === name && friend.muted);
        const onRoomInvited = ({ roomId, from }: RoomInvite) => {
            // The invitation still shows on the table's card.
            if (inGameRef.current || isMuted(from)) return;
            haptic(Haptics.NotificationFeedbackType.Success);
            // A sheet that stays until answered (a toast was easy to miss).
            dispatch(promptInvite(roomId));
        };
        const onInviteDeclined = ({ username: name }: { username: string }) => notify('invite-declined', 'info', i18n.t('friends.toast.declined', { name }));
        const onDirectMessage = (message: DirectMessage) => {
            const me = usernameRef.current;
            if (!me) return;
            dispatch(addMessage({ message, me }));
            if (message.from === me) return;
            // That chat is open (and the app in front): read at once.
            if (openChatRef.current === message.from && AppState.currentState === 'active') {
                socket.emit('dm-read', message.from);
                return;
            }
            dispatch(addUnread(message.from));
            if (!inGameRef.current && !isMuted(message.from)) {
                // A sticker shows as its emoji.
                const preview = chatPreview(message.text);
                const text = preview.length > 80 ? `${preview.slice(0, 79)}…` : preview;
                notify('dm', 'message', i18n.t('chat.newMessage', { name: message.from, text }), 4000);
            }
        };
        const onDirectPage = (page: DirectMessagePage) => dispatch(addPage(page));
        const onDirectRead = ({ with: other }: { with: string }) => dispatch(clearUnread(other));
        const onReportReceived = () => notify('report', 'success', i18n.t('report.sent'), 4000);
        const onMessageSent = (messages: ChatMessage[]) => dispatch(setMessages(messages));
        // Emotions of players blocked on this phone are not shown.
        const onEmoteSent = (emote: EmoteSent) => {
            if (!isBlocked(emote.username)) showEmote(emote);
        };

        socket.on('rooms-listed', onRooms);
        socket.on('joined-room', onRooms);
        socket.on('left-room', onRooms);
        socket.on('room-deleted', onRooms);
        socket.on('game-started', onGameStarted);
        socket.on('card-laid', onGameUpdated);
        socket.on('cards-drawn', onGameUpdated);
        socket.on('game-updated', onGameUpdated);
        socket.on('game-won', onGameWon);
        socket.on('game-stopped', onGameStopped);
        socket.on('turn-timed-out', onTurnTimedOut);
        socket.on('turn-skipped-away', onTurnSkippedAway);
        socket.on('bot-speed-changed', onBotSpeedChanged);
        socket.on('lay-card-rejected', onLayCardRejected);
        socket.on('game-state', onGameState);
        socket.on('message-sent', onMessageSent);
        socket.on('emote-sent', onEmoteSent);
        socket.on('friends-listed', onFriends);
        socket.on('friend-online', onFriendOnline);
        socket.on('friend-requested', onFriendRequested);
        socket.on('friend-accepted', onFriendAccepted);
        socket.on('room-invited', onRoomInvited);
        socket.on('invite-declined', onInviteDeclined);
        socket.on('dm-received', onDirectMessage);
        socket.on('dm-history', onDirectPage);
        socket.on('dm-read', onDirectRead);
        socket.on('report-received', onReportReceived);
        return () => {
            clearTimeout(gameWonTimer);
            socket.off('rooms-listed', onRooms);
            socket.off('joined-room', onRooms);
            socket.off('left-room', onRooms);
            socket.off('room-deleted', onRooms);
            socket.off('game-started', onGameStarted);
            socket.off('card-laid', onGameUpdated);
            socket.off('cards-drawn', onGameUpdated);
            socket.off('game-updated', onGameUpdated);
            socket.off('game-won', onGameWon);
            socket.off('game-stopped', onGameStopped);
            socket.off('turn-timed-out', onTurnTimedOut);
            socket.off('turn-skipped-away', onTurnSkippedAway);
            socket.off('bot-speed-changed', onBotSpeedChanged);
            socket.off('lay-card-rejected', onLayCardRejected);
            socket.off('game-state', onGameState);
            socket.off('message-sent', onMessageSent);
            socket.off('emote-sent', onEmoteSent);
            socket.off('friends-listed', onFriends);
            socket.off('friend-online', onFriendOnline);
            socket.off('friend-requested', onFriendRequested);
            socket.off('friend-accepted', onFriendAccepted);
            socket.off('room-invited', onRoomInvited);
            socket.off('invite-declined', onInviteDeclined);
            socket.off('dm-received', onDirectMessage);
            socket.off('dm-history', onDirectPage);
            socket.off('dm-read', onDirectRead);
            socket.off('report-received', onReportReceived);
        };
    }, [socket, dispatch]);

    // Room list for everyone (also anonymous users), on every (re)connect.
    useEffect(() => {
        if (connected) {
            socket.emit('list-rooms');
        }
    }, [socket, connected]);

    useEffect(() => {
        if (connected && signedIn) {
            socket.emit('get-game-state');
            // The server takes a new socket for an open app; it may have (re)connected in the background.
            if (AppState.currentState === 'background') socket.emit('app-state', 'background');
        }
    }, [socket, connected, signedIn]);

    useEffect(() => {
        if (connected && registered) socket.emit('list-friends');
    }, [socket, connected, registered, username]);

    // This phone's push token for whoever is logged in (asking for the permission waits for a game).
    useEffect(() => {
        if (username) registerForPush();
    }, [username]);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', nextState => {
            // While away, the server sends "your turn" as a notification instead.
            if (nextState === 'background' && socket.connected) socket.emit('app-state', 'background');
            if (nextState !== 'active') return;
            clearNotifications();
            if (socket.connected) socket.emit('app-state', 'active');
            if (!socket.connected) {
                socket.connect(); // `connect` then triggers the re-sync above
            } else if (signedIn) {
                socket.emit('get-game-state');
                // Friends may have come and gone while the app was away.
                if (registered) socket.emit('list-friends');
            } else {
                socket.emit('list-rooms');
            }
        });
        return () => subscription.remove();
    }, [socket, signedIn, registered]);

    return null;
}
