import { useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { BotSpeed, CardBackId, CardRules, Cards, ChatMessage, Emote, Game, ReportReason, TCard } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { useEmotes } from '@/lib/emotes';
import { Screen } from '@/components/ui';
import { ChatModal } from '@/features/chat';

import { AceCallSheet } from '../hud/AceCallSheet';
import { Ashtray } from '../decor/Ashtray';
import { BIG_PICK_UP, useBigPickUp } from '../hooks/useBigPickUp';
import { CardDragProvider } from '../cards/CardDrag';
import { CardSettingsProvider, type CardSettings } from '../cards/cardSettings';
import { useCardSize } from '../hooks/useCardSize';
import { ChatButton } from '../hud/ChatButton';
import { Librarian } from '../shows/Librarian';
import { AvatarAnchors } from '../theme/emoteAnchors';
import { EmoteFace } from '../shows/EmoteFace';
import { EmotePicker } from '../shows/EmotePicker';
import { FaceUpPickSheet } from '../hud/FaceUpPickSheet';
import { faceUpLine } from '../logic/faceUpPick';
import { PickUpBanner } from '../shows/PickUpBanner';
import { WinBanner } from '../shows/WinBanner';
import { PileArea } from '../pile/PileArea';
import { addOnValue } from '../logic/addOn';
import { GLASS_SIZE } from '../logic/glassPath';
import { PlayerBoard } from '../hand/PlayerBoard';
import { Seat } from '../seats/Seat';
import { thinkingBot, ThinkingBubble } from '../seats/ThinkingBubble';
import { ShotGlass } from '../shows/ShotGlass';
import { TableMenu } from '../hud/TableMenu';
import { SwapPanel } from '../hud/SwapPanel';
import type { SeatAssignment, SeatPosition } from '../logic/seats';
import { LampButton } from '../hud/LampButton';
import { Moth } from '../decor/Moth';
import { DayVisitors } from '../decor/DayVisitors';
import { TableBackground } from './TableBackground';
import { TableCans } from '../decor/TableCans';
import { TableLamp } from '../decor/TableLamp';
import { TableLighting } from './TableLighting';
import { useTableTheme } from '../theme/tableTheme';
import { useTurnSecondsLeft } from '../hud/TurnCountdown';
import { useGameSounds } from '../hooks/useGameSounds';
import { useAceCall } from '../hooks/useAceCall';
import { useAvatarViews } from '../hooks/useAvatarViews';
import { useChatUnread } from '../hooks/useChatUnread';
import { useFaceUpChoice } from '../hooks/useFaceUpChoice';
import { MENU_LEFT, MENU_ROOM, MENU_TOP, useTableGeometry } from '../hooks/useTableGeometry';
import { useWinnerGlass } from '../hooks/useWinnerGlass';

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
    messages: ChatMessage[];
    onSendMessage: (message: string) => boolean;
    /** Reports a player from the table's chat. */
    onReportPlayer?: (username: string, reason: ReportReason, note?: string) => void;
    /** The chat's extra actions for a player whose message was tapped (e.g. "Add as friend"). */
    chatPlayerActions?: (username: string) => ReactNode;
    /** Shows an emotion to everyone at the table (tap your avatar or name). Missing: no emotions. */
    onSendEmote?: (emote: Emote) => void;
    canSendMessage: boolean;
    /** A guest: reads the chat, can't write in it (only accounts can be suspended). */
    guestChat?: boolean;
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
    messages: allMessages,
    onSendMessage,
    onReportPlayer,
    chatPlayerActions,
    onSendEmote,
    canSendMessage,
    guestChat = false,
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
    const { height: cardHeight } = useCardSize('md');
    const geometry = useTableGeometry({ game, username, playerOrder, menu: !!onStopGame });
    const { window, insets, layout, short, order, seats, crowded, wideSpots, sideColumnStyle, topDrop, menuRoom, topPairWidth } = geometry;
    const { onSeatLayer, spotStyle, topBand, hasSides, sidePadding, pilesColumn, roomy, pileSize } = geometry;

    // Chat: unread = messages that arrived while the modal was closed.
    const { messages, chatOpen, unread, toggleChat } = useChatUnread(allMessages);

    // Emotions: a big copy of the player's avatar acts them out over their seat (`EmoteFace`); yours
    // come from a picker above your avatar. Every seat's avatar registers its view for that.
    const emotes = useEmotes();
    const [emotePicker, setEmotePicker] = useState(false);

    // A big pick-up (more than six cards) calls the librarian, on every device.
    const [bigPickUp, hideLibrarian] = useBigPickUp(game);

    const { rootRef, avatarRef, seatRefs, glass } = useWinnerGlass(winner, username);
    const { registerAvatar, viewOf } = useAvatarViews(username, { rootRef, avatarRef, seatRefs });

    const activeOpponent = game.pickedUp ? undefined : Object.entries(game.opponents).find(([, opponent]) => opponent.active)?.[0];
    const turnOf = active ? null : activeOpponent;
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
    const opponentList = Object.values(game.opponents);
    const readyCount = opponentList.filter(opponent => opponent.ready).length + (game.ready ? 1 : 0);

    const others = order.filter(name => name !== username);
    const { aceCall, layCard, callAce, cancelAceCall, blindAceCall, callFromBlindAce } = useAceCall({
        game,
        username,
        active,
        swapPhase,
        others,
        cardRules,
        winner,
        onLayCard,
        onCallPlayer,
    });
    const { choiceKey, faceUpSheet, tapPile, closeFaceUpSheet, pickFaceUp } = useFaceUpChoice({ game, faceUpChoice, onPickUp, openFaceUpChoice, active, winner });
    // Play goes up the left side: the first left seat is the lowest (drawn last).
    const leftUpward = [...seats].reverse();
    const renderSeat = (seat: SeatAssignment, style?: StyleProp<ViewStyle>) => (
        // Measured for the winner's shot glass.
        <View
            key={seat.name}
            pointerEvents="box-none"
            collapsable={false}
            style={style}
            ref={view => {
                if (view) seatRefs.current.set(seat.name, view);
                else seatRefs.current.delete(seat.name);
            }}
        >
            <Seat
                name={seat.name}
                opponent={swapPhase || game.pickedUp ? { ...game.opponents[seat.name], active: false } : game.opponents[seat.name]}
                ready={swapPhase ? !!game.opponents[seat.name].ready : undefined}
                secondsLeft={secondsLeft}
                // Called by an Ace (shown while they are on turn): everyone sees who must lay a magic card.
                called={!game.blindMiss && game.call?.target === seat.name}
                thinking={thinking === seat.name}
                position={seat.position}
                layout={layout}
                avatarId={avatars?.[seat.name]}
                // A phone turned sideways: the top seat in one row, close to the table's edge.
                compact={layout === 'wide' && short}
                small={crowded}
                maxWidth={seat.position === 'top-left' || seat.position === 'top-right' ? topPairWidth : undefined}
            />
        </View>
    );
    const seatAt = (position: SeatPosition) =>
        (position === 'left' ? leftUpward : seats).filter(seat => seat.position === position).map(seat => renderSeat(seat));
    const piles = swapPhase ? (
        <SwapPanel
            ready={!!game.ready}
            readyCount={readyCount}
            playerCount={opponentList.length + 1}
            onReady={() => onReady?.()}
            // The swap phase is timed with the room's turn timer.
            secondsLeft={secondsLeft}
            compact={layout === 'wide' && short}
        />
    ) : (
        <PileArea
            deck={game.deck}
            laidCards={game.laidCards}
            burntCards={game.burntCards}
            turnOf={turnOf}
            size={pileSize}
            tight={short}
            column={pilesColumn}
            blindMiss={game.blindMiss}
            pickedUp={game.pickedUp}
            username={username}
            call={game.call}
            addOn={addOn !== null ? game.laidCards?.[0] : null}
            reversed={game.direction === -1}
            onPickUp={active ? tapPile : undefined}
        />
    );

    return (
        // The table's own palette (light on the white table, also in dark mode).
        <AvatarAnchors.Provider value={registerAvatar}>
            <View ref={rootRef} collapsable={false} className={`${paletteClass} flex-1`}>
                <TableBackground layout={layout} />
                <TableLighting layer="table" />
                {/* Night only: an ashtray with a burning cigarette near the table's bottom-left corner, a bit
                in from the edge (portrait: on the left between the left seat's cards and yours). */}
                <Ashtray
                    seed={tableSeed}
                    size={Math.round(cardHeight * (layout === 'portrait' ? 0.75 : 0.85))}
                    style={layout === 'portrait' ? { left: '7%', top: '65%' } : { left: '10%', bottom: '13%' }}
                />
                {/* Several games in a row: empty beer and cola cans on the free parts of the table. */}
                <TableCans streak={game.streak} layout={layout} size={Math.round(cardHeight * 0.6)} seed={tableSeed} />
                <Screen edges={['top', 'bottom', 'left', 'right']} padded={false} background="none">
                    <CardSettingsProvider settings={cardSettings} chosenBack={chosenCardBack}>
                        <CardDragProvider>
                            {/* Seats placed on their own (sideways): drawn first, under everything else, so the
                            call banner and the turn pill (with the piles) are drawn over the top seats' cards. */}
                            {wideSpots ? (
                                // Sideways, 5+ players: every seat at its spot around the table, measured from the screen's real edges.
                                <View
                                    pointerEvents="box-none"
                                    className="absolute"
                                    style={{ top: -insets.top, bottom: -insets.bottom, left: -insets.left, right: -insets.right }}
                                    onLayout={onSeatLayer}
                                    accessibilityLabel={i18n.t('game.opponents', { count: seats.length })}
                                >
                                    {seats.map((seat, i) => renderSeat(seat, spotStyle(wideSpots[i])))}
                                </View>
                            ) : layout === 'wide' && hasSides ? (
                                // Wide: the side seats at the edges, centred on the whole screen (the safe-area padding
                                // undone), so they stay put while your hand grows or shrinks and sit at the table's middle.
                                // Measured from the screen's real edges (the safe-area padding undone on all sides), with the
                                // same margin left and right: a camera cut-out on one side made the seats lopsided.
                                <View
                                    pointerEvents="box-none"
                                    className="absolute flex-row items-center justify-between"
                                    style={{
                                        top: -insets.top,
                                        bottom: -insets.bottom,
                                        left: -insets.left,
                                        right: -insets.right,
                                        paddingHorizontal: Math.max(insets.left, insets.right) + Math.round(window.width * 0.012),
                                    }}
                                >
                                    <View pointerEvents="box-none">{seatAt('left')}</View>
                                    <View pointerEvents="box-none">{seatAt('right')}</View>
                                </View>
                            ) : null}

                            {wideSpots ? (
                                // Sideways, 5+ players: the seats have their own spots (below); the piles start under the top ones.
                                <View style={{ height: topBand }} />
                            ) : (
                                <View
                                    className={`flex-row items-start justify-around px-2 ${layout === 'wide' && short ? 'pt-2' : 'pt-1'}`}
                                    style={[topDrop > 0 ? { marginTop: topDrop } : undefined, menuRoom ? { paddingLeft: MENU_ROOM } : undefined]}
                                    accessibilityLabel={i18n.t('game.opponents', { count: seats.length })}
                                >
                                    {seatAt('top-left')}
                                    {seatAt('top')}
                                    {seatAt('top-right')}
                                </View>
                            )}

                            {/* minHeight 0: the row may get shorter than the side seats; they then reach down beside
                            your cards (which are centred), and your hand always stays fully on screen. */}
                            {layout === 'portrait' && hasSides ? (
                                // The side seats at the table's edges, the pile column in the middle.
                                // In from the screen's edges, onto the table (its rim is a few percent in), the same on both sides.
                                <View
                                    className="flex-1 flex-row items-center justify-between"
                                    style={{ minHeight: 0, paddingHorizontal: sidePadding }}
                                >
                                    <View style={sideColumnStyle}>{seatAt('left')}</View>
                                    {/* Drawn over the side seats: a call banner wider than this column (the right column comes later), and while swapping the wider swap panel. */}
                                    <View className="flex-1 items-center" style={{ minWidth: 0, zIndex: swapPhase ? 2 : 1, elevation: swapPhase ? 2 : 0 }}>
                                        {piles}
                                    </View>
                                    <View style={sideColumnStyle}>{seatAt('right')}</View>
                                </View>
                            ) : (
                                // While swapping, drawn above your board: on a short window the panel may reach over
                                // it, and its Ready button must stay tappable.
                                <View
                                    className="flex-1 items-center justify-center"
                                    style={{ minHeight: 0, zIndex: swapPhase ? 2 : 0, elevation: swapPhase ? 2 : 0 }}
                                >
                                    {piles}
                                </View>
                            )}

                            <PlayerBoard
                                userCards={game.userCards}
                                laidCards={game.laidCards}
                                active={active && !swapPhase}
                                addOnValue={addOn}
                                username={username}
                                avatar={username ? avatars?.[username] : undefined}
                                onLayCard={layCard}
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
                                corner={<ChatButton unread={unread} onPress={() => toggleChat(true)} />}
                                cornerRight={<LampButton />}
                                avatarRef={avatarRef}
                                onPressYou={onSendEmote ? () => setEmotePicker(true) : undefined}
                                onSwap={swapPhase && !game.ready ? onSwapCards : undefined}
                                secondsLeft={secondsLeft}
                            />
                        </CardDragProvider>
                    </CardSettingsProvider>

                    <AceCallSheet
                        visible={aceCall}
                        players={others}
                        avatars={avatars}
                        onCancel={cancelAceCall}
                        onCall={callAce}
                    />
                    {/* The face-down Ace can't go back to the hand: closing the sheet calls the next player. */}
                    <AceCallSheet
                        visible={blindAceCall}
                        blind
                        players={others}
                        avatars={avatars}
                        onCancel={() => callFromBlindAce()}
                        onCall={callFromBlindAce}
                    />
                    {/* The room's card stamps on the face-up cards to choose from, as on the table. */}
                    <CardSettingsProvider settings={cardSettings} chosenBack={chosenCardBack}>
                        <FaceUpPickSheet
                            key={choiceKey ?? 'none'}
                            visible={faceUpSheet}
                            groups={faceUpChoice ?? []}
                            onClose={closeFaceUpSheet}
                            onPick={pickFaceUp}
                        />
                    </CardSettingsProvider>
                    <ChatModal
                        visible={chatOpen}
                        onClose={() => toggleChat(false)}
                        messages={messages}
                        username={username}
                        onSend={onSendMessage}
                        canSend={canSendMessage}
                        avatars={avatars}
                        onReport={onReportPlayer}
                        guest={guestChat}
                        playerActions={chatPlayerActions}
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
                {/* The lamp itself, hanging above the table at the top edge (it flickers now and then), and a
                moth that sometimes circles it (night only). */}
                <TableLamp insetTop={insets.top} />
                <Moth insetTop={insets.top} />
                {/* By day: a bee, a butterfly or (rarely) a frisbee passing over now and then. */}
                <DayVisitors />
                {/* Right after a pick-up (the pause before the next turn): who it was, big, for everyone. */}
                {game.pickedUp && game.pickedUp.count <= BIG_PICK_UP && !winner ? (
                    <PickUpBanner pickedUp={game.pickedUp} username={username} />
                ) : null}
                {/* Who won: in the middle of the table until the game closes. */}
                {winner ? <WinBanner winner={winner} username={username} /> : null}
                {/* A big pick-up: the librarian comes up and shelves a book, with the player's name. */}
                {bigPickUp ? <Librarian key={bigPickUp.key} name={bigPickUp.name} count={bigPickUp.count} faceUp={faceUpLine(bigPickUp.faceUp)} onDone={hideLibrarian} /> : null}
                {/* A bot on turn: three dots in a bubble at its avatar until it moves. */}
                {thinking ? <ThinkingBubble key={thinking} name={thinking} viewOf={viewOf} /> : null}
                {/* Emotions, big over the players' avatars. */}
                {Object.entries(emotes)
                    .filter(([name]) => name === username || name in game.opponents)
                    .map(([name, shown]) => (
                        <EmoteFace key={`${name}-${shown.key}`} name={name} avatarId={avatars?.[name]} shown={shown} viewOf={viewOf} />
                    ))}
                {emotePicker && onSendEmote ? (
                    <EmotePicker
                        username={username}
                        avatarId={username ? avatars?.[username] : undefined}
                        viewOf={viewOf}
                        onPick={emote => {
                            setEmotePicker(false);
                            onSendEmote(emote);
                        }}
                        onClose={() => setEmotePicker(false)}
                    />
                ) : null}
            </View>
        </AvatarAnchors.Provider>
    );
}

export default GameTable;
