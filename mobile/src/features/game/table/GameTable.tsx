import { useState } from 'react';
import { View } from 'react-native';
import type { BotSpeed, CardBackId, CardRules, Cards, Emote, Game, TCard } from '@dutch-pub/shared';

import { Screen } from '@/components/ui';

import { CardDragProvider } from '../cards/CardDrag';
import { CardSettingsProvider, type CardSettings } from '../cards/cardSettings';
import { useAceCall } from '../hooks/useAceCall';
import { useAvatarViews } from '../hooks/useAvatarViews';
import { useChatUnread } from '../hooks/useChatUnread';
import { useFaceUpChoice } from '../hooks/useFaceUpChoice';
import { useGameSounds } from '../hooks/useGameSounds';
import { MENU_LEFT, MENU_TOP, useTableGeometry } from '../hooks/useTableGeometry';
import { useWinnerGlass } from '../hooks/useWinnerGlass';
import { PlayerBoard } from '../hand/PlayerBoard';
import { ChatButton } from '../hud/ChatButton';
import { LampButton } from '../hud/LampButton';
import { TableMenu } from '../hud/TableMenu';
import { useTurnSecondsLeft } from '../hud/TurnCountdown';
import { addOnValue } from '../logic/addOn';
import { GLASS_SIZE } from '../logic/glassPath';
import { thinkingBot } from '../seats/ThinkingBubble';
import { ShotGlass } from '../shows/ShotGlass';
import { AvatarAnchors } from '../theme/emoteAnchors';
import { useTableTheme } from '../theme/tableTheme';
import { TableAmbience } from './TableAmbience';
import { TableBackground } from './TableBackground';
import { TableLighting } from './TableLighting';
import { TableOverlays } from './TableOverlays';
import { TablePiles } from './TablePiles';
import { TableSeats } from './TableSeats';
import { TableSheets, type GameTableChat } from './TableSheets';

export type GameTableProps = {
    game: Game;
    /** Whether it is your turn. */
    active: boolean;
    username?: string;
    /**
     * Turn order of all players (you included), e.g. the room's player list. Seats follow it
     * clockwise. Without it (or for names missing from it) the opponents' order is used.
     */
    playerOrder?: readonly string[];
    /**
     * Chosen avatar ids by username (you included), e.g. from the room's player list. Players
     * missing from it (or with null) get the avatar generated from their name.
     */
    avatars?: Readonly<Record<string, string | null | undefined>>;
    /**
     * Previews only (the dev table): the back chosen in the Looks store, instead of this player's own
     * (null: none chosen). Every face-down card on the table shows it (`useTableCardBack`).
     */
    chosenCardBack?: CardBackId | null;
    /**
     * Plays a card (or several of the same value at once); returns whether the move was legal (see
     * `useGameActions.layCard`). `call`: with an Ace, the player who must lay a magic card next.
     */
    onLayCard: (card: TCard | number | Cards, cardIndex: number, touchable: boolean, call?: string) => boolean;
    /**
     * Your face-down card turned out to be an Ace (`game.callPick`): the player it calls (none: the
     * next player). Missing: no choice is offered (the dev preview).
     */
    onCallPlayer?: (call?: string) => void;
    /** The room's house rules that change which cards fit (dimmed cards, the Ace check). */
    cardRules?: CardRules;
    /** Picks the table's random details the same on every device (the room id): e.g. the cigarettes. */
    tableSeed?: number;
    /** The table's chat: its messages, sending, reporting, a guest's read-only view. */
    chat: GameTableChat;
    /** Shows an emotion to everyone at the table (tap your avatar or name). Missing: no emotions. */
    onSendEmote?: (emote: Emote) => void;
    /** The room's card settings (special-card stamps, the back colour for players without their own); room defaults if omitted. */
    cardSettings?: Partial<CardSettings>;
    /** Ends the game for everyone; only for the room owner (the table menu in the top-left corner offers it). */
    onStopGame?: () => void;
    /** The table's bot speed (the room's setting), marked in the owner's table menu. */
    botSpeed?: BotSpeed;
    /** The owner changes the bots' speed during the game (the table menu); missing: no such choice (no bots). */
    onSetBotSpeed?: (speed: BotSpeed) => void;
    /** Who won (set while the game-won message shows): a shot glass slides over to them. */
    winner?: string | null;
    /** Swap phase: your hand card and face-up card trade places. */
    onSwapCards?: (hand: TCard, faceUp: TCard) => void;
    /** Swap phase: you are done swapping. */
    onReady?: () => void;
    /**
     * Set while you must pick up the pile by hand (nothing fits, a table set so, or a choice of
     * face-up cards to make): a tap on the pile calls it, with the face-up cards chosen to go along.
     */
    onPickUp?: (faceUp?: Cards) => void;
    /**
     * Your hand is empty and none of your face-up cards fits: your face-up cards by value, to choose
     * which go along with the pile (`FaceUpPickSheet`, opened by a tap on the pile). Missing: no choice.
     */
    faceUpChoice?: Cards[] | null;
    /** Opens the face-up choice without a tap (a table that picks up at once). */
    openFaceUpChoice?: boolean;
    /** The bots at the table (by name): one on turn shows a "thinking…" bubble until it moves. */
    bots?: readonly string[];
};

/**
 * The game table: opponents seated around it, deck / laid / burnt piles in the centre, your
 * table cards and hand at the bottom, and the chat. Two layouts, by the window's aspect
 * ratio (`tableLayout`): portrait (phones upright) and wide (tablets in landscape, the
 * desktop browser, phones turned sideways); see `seatPositions` for who sits where.
 * Purely presentational (data and actions come in as props), so the game screen and the
 * dev preview screen render the same thing. Cards are played by dragging them onto the
 * laid pile (`CardDragProvider`). At night (`TableThemeProvider`, the lamp switch in the
 * bottom-right corner) the table is lit by a lamp (`TableLighting`).
 */
export function GameTable({
    game,
    active: activeProp,
    username,
    playerOrder,
    avatars,
    chosenCardBack,
    onLayCard,
    onCallPlayer,
    chat,
    onSendEmote,
    cardSettings,
    onStopGame,
    botSpeed,
    onSetBotSpeed,
    winner,
    onSwapCards,
    onReady,
    onPickUp,
    faceUpChoice,
    openFaceUpChoice = false,
    cardRules,
    tableSeed = 0,
    bots,
}: GameTableProps) {
    // Right after a pick-up everyone sees who it was for a moment: nobody is on turn meanwhile.
    const active = activeProp && !game.pickedUp;
    const { paletteClass } = useTableTheme();
    const geometry = useTableGeometry({ game, username, playerOrder, menu: !!onStopGame });
    const { insets, layout, short, order, wideSpots, hasSides, roomy } = geometry;
    // Chat: unread = messages that arrived while the modal was closed.
    const chatUnread = useChatUnread(chat.messages);
    // Your emotions come from a picker above your avatar (tap your avatar or name).
    const [emotePicker, setEmotePicker] = useState(false);
    const { views, registerAvatar, viewOf } = useAvatarViews(username);
    const { rootRef, avatarRef, seatRefs } = views;
    const glass = useWinnerGlass(winner, username, views);
    // A bot on turn thinks about its move for a moment (the server waits a second or two): a bubble at its seat.
    const thinking = thinkingBot(game, bots, winner);
    // Out of turn: more of the card you just laid may follow it until the next player moves.
    const addOn = addOnValue(game, username);
    // Swap phase (right after the deal): nobody is on turn yet; you can swap until you are ready.
    const swapPhase = game.phase === 'swap';
    // Turn timer: one countdown for whoever is on turn (shown by their name).
    const secondsLeft = useTurnSecondsLeft(game);
    // The table's sounds (a card laid, a burn, a pick-up, the win).
    useGameSounds(game, winner);
    const others = order.filter(name => name !== username);
    const ace = useAceCall({ game, username, active, swapPhase, others, cardRules, winner, onLayCard, onCallPlayer });
    const faceUp = useFaceUpChoice({ game, faceUpChoice, onPickUp, openFaceUpChoice, active, winner });

    return (
        // The table's own palette (light on the white table, also in dark mode).
        <AvatarAnchors.Provider value={registerAvatar}>
            <View ref={rootRef} collapsable={false} className={`${paletteClass} flex-1`}>
                <TableBackground layout={layout} />
                <TableLighting layer="table" />
                <TableAmbience layer="table" layout={layout} streak={game.streak} seed={tableSeed} insetTop={insets.top} />
                <Screen edges={['top', 'bottom', 'left', 'right']} padded={false} background="none">
                    <CardSettingsProvider settings={cardSettings} chosenBack={chosenCardBack}>
                        <CardDragProvider>
                            <TableSeats
                                game={game}
                                geometry={geometry}
                                swapPhase={swapPhase}
                                secondsLeft={secondsLeft}
                                thinking={thinking}
                                avatars={avatars}
                                seatRefs={seatRefs}
                            >
                                <TablePiles
                                    game={game}
                                    active={active}
                                    username={username}
                                    swapPhase={swapPhase}
                                    secondsLeft={secondsLeft}
                                    addOn={addOn}
                                    size={geometry.pileSize}
                                    short={short}
                                    compact={layout === 'wide' && short}
                                    column={geometry.pilesColumn}
                                    onReady={onReady}
                                    tapPile={faceUp.tapPile}
                                />
                            </TableSeats>
                            <PlayerBoard
                                userCards={game.userCards}
                                laidCards={game.laidCards}
                                active={active && !swapPhase}
                                addOnValue={addOn}
                                username={username}
                                avatar={username ? avatars?.[username] : undefined}
                                onLayCard={ace.layCard}
                                cardRules={cardRules}
                                handSize={layout === 'wide' ? 'lg' : 'md'}
                                overlapStacks={short}
                                // Sideways with 5+ players: the seats around the table need the height.
                                lowHand={!!wideSpots}
                                stackSize={roomy ? 'smPlus' : 'sm'}
                                deckEmpty={game.deck === 0}
                                youBeside={layout === 'wide'}
                                // Sideways with side seats: room between them for your face-up cards while swapping.
                                swapStackSize={layout === 'wide' && hasSides ? 'sm' : 'md'}
                                corner={<ChatButton unread={chatUnread.unread} onPress={() => chatUnread.toggleChat(true)} />}
                                cornerRight={<LampButton />}
                                avatarRef={avatarRef}
                                onPressYou={onSendEmote ? () => setEmotePicker(true) : undefined}
                                onSwap={swapPhase && !game.ready ? onSwapCards : undefined}
                                secondsLeft={secondsLeft}
                            />
                        </CardDragProvider>
                    </CardSettingsProvider>
                    <TableSheets
                        username={username}
                        avatars={avatars}
                        others={others}
                        ace={ace}
                        faceUp={faceUp}
                        faceUpGroups={faceUpChoice ?? []}
                        cardSettings={cardSettings}
                        chosenCardBack={chosenCardBack}
                        chat={chat}
                        chatUnread={chatUnread}
                    />
                </Screen>
                {/* The owner's table menu (bot speed, Stop game), in the top-left corner: out of the way of the cards and the chat. */}
                {onStopGame ? (
                    <View style={{ position: 'absolute', top: insets.top + MENU_TOP, left: insets.left + MENU_LEFT }}>
                        <TableMenu onStop={onStopGame} botSpeed={botSpeed} onBotSpeed={onSetBotSpeed} />
                    </View>
                ) : null}
                {/* The winner's shot, sliding over the table (lit by the lamp at night, like the cards). */}
                {glass ? <ShotGlass from={glass.from} to={glass.to} size={GLASS_SIZE} /> : null}
                {/* Last: the lamp lights every card the same, the dragged one included (night only). */}
                <TableLighting layer="cards" />
                <TableAmbience layer="above" layout={layout} streak={game.streak} seed={tableSeed} insetTop={insets.top} />
                <TableOverlays
                    game={game}
                    username={username}
                    winner={winner}
                    winBannerRef={views.bannerRef}
                    avatars={avatars}
                    thinking={thinking}
                    viewOf={viewOf}
                    emotePicker={emotePicker}
                    onCloseEmotePicker={() => setEmotePicker(false)}
                    onSendEmote={onSendEmote}
                />
            </View>
        </AvatarAnchors.Provider>
    );
}
