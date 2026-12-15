import { useCallback, useEffect, useMemo, useRef } from 'react';
import { BackHandler, Pressable, Text } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import i18n from '@/i18n';
import { AddFriendButton } from '@/features/friends';
import { useRoomSettings } from '@/features/rooms';
import { useAppDispatch, useAppSelector } from '@/store';
import { showToast } from '@/lib/toast';
import { useAnyOrientationWhileFocused } from '@/lib/orientation';

import { GameTable } from './table/GameTable';
import { TableThemeProvider } from './theme/tableTheme';
import { useGameActions } from './hooks/useGameActions';

/**
 * The running game. Opens in portrait; while it is focused the orientation follows the device,
 * so turning a phone switches the table to its wide layout (the rest of the app is portrait).
 * Connects the store and socket actions to `GameTable`, which draws the table. The root
 * layout brings the user here when `user.inGame` is set; this screen leaves when it clears
 * (game won, or a re-sync without a game) and blocks Android's back button meanwhile.
 */
export default function GameScreen() {
    const router = useRouter();
    const dispatch = useAppDispatch();
    const game = useAppSelector(state => state.game);
    const inGame = useAppSelector(state => state.user?.inGame);
    const isGuest = useAppSelector(state => !!state.user?.isGuest);
    const messages = useAppSelector(state => state.chat);
    // Turn order for the seats: the room's player list (the server takes turns in that order).
    const roomPlayers = useAppSelector(state => (inGame !== undefined ? state.rooms[inGame]?.players : undefined));
    const playerOrder = useMemo(() => roomPlayers?.map(player => player.username), [roomPlayers]);
    // The bots at the table: one on turn shows that it is thinking.
    const bots = useMemo(() => roomPlayers?.filter(player => player.bot).map(player => player.username), [roomPlayers]);
    const {
        layCard,
        callPlayer,
        sendMessage,
        sendEmote,
        reportPlayer,
        canSend,
        active,
        username,
        canStop,
        stopGame,
        canSetBotSpeed,
        setBotSpeed,
        swapCards,
        setReady,
        mustPickUp,
        pickUpPile,
        faceUpChoice,
        openFaceUpChoice,
    } = useGameActions();
    const lastGameEnd = useAppSelector(state => state.general.lastGameEnd);
    const winner = useAppSelector(state => state.general.winner);
    // Chosen avatars from the room (kept current by the server); yours from your account, so a
    // change shows at once.
    const ownAvatar = useAppSelector(state => state.user?.avatar);
    const avatars = useMemo(() => {
        const byName: Record<string, string | null | undefined> = Object.fromEntries(
            (roomPlayers ?? []).map(player => [player.username, player.avatar]),
        );
        return ownAvatar !== undefined && username ? { ...byName, [username]: ownAvatar } : byName;
    }, [roomPlayers, ownAvatar, username]);
    const roomSettings = useRoomSettings();
    const cardRules = useMemo(() => ({ nineOnMagic: roomSettings.nineOnMagic }), [roomSettings.nineOnMagic]);
    const running = inGame !== undefined;

    useAnyOrientationWhileFocused();

    // Leave when the game is over: to the leaderboard after a win, to Play when the owner
    // stopped it (or we never were in a game: deep link).
    const wasInGame = useRef(false);
    useEffect(() => {
        if (running) {
            wasInGame.current = true;
            return;
        }
        router.replace(wasInGame.current && lastGameEnd !== 'stopped' ? '/leaderboard' : '/play');
    }, [running, router, lastGameEnd]);

    // No leaving a running game with the hardware back button (Android).
    useFocusEffect(
        useCallback(() => {
            if (!running) return;
            const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
                showToast(dispatch, 'info', i18n.t('server.cannotLeaveGame'), { id: 'game-back-blocked' });
                return true;
            });
            return () => subscription.remove();
        }, [running, dispatch]),
    );

    return (
        <TableThemeProvider>
            <GameTable
                game={game}
                active={active}
                username={username}
                playerOrder={playerOrder}
                bots={bots}
                avatars={avatars}
                cardSettings={roomSettings}
                onLayCard={layCard}
                onCallPlayer={callPlayer}
                chat={{
                    messages,
                    onSend: sendMessage,
                    onReport: reportPlayer,
                    // Met at the table: add them as a friend from their chat message.
                    playerActions: name => <AddFriendButton username={name} />,
                    guest: isGuest,
                    canSend,
                }}
                onSendEmote={sendEmote}
                onStopGame={canStop ? stopGame : undefined}
                // The owner of a table with bots: their speed in the table menu.
                botSpeed={roomSettings.botSpeed}
                onSetBotSpeed={canSetBotSpeed ? setBotSpeed : undefined}
                winner={winner}
                onSwapCards={swapCards}
                onReady={setReady}
                // A table picking up by hand, with nothing that fits: a tap on the pile picks it up.
                onPickUp={mustPickUp ? pickUpPile : undefined}
                // An empty hand and no face-up card that fits: which of them go along with the pile.
                faceUpChoice={faceUpChoice}
                openFaceUpChoice={openFaceUpChoice}
                cardRules={cardRules}
                tableSeed={inGame}
            />
            {__DEV__ ? (
                // Dev builds only: the card preview, also during a game (back returns here).
                <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/dev/cards')}
                    className="absolute right-2 top-10 rounded-full bg-gray-800/80 px-3 py-1"
                >
                    <Text className="text-xs font-semibold text-white">Cards (dev)</Text>
                </Pressable>
            ) : null}
        </TableThemeProvider>
    );
}
