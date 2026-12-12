import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import i18n from '@/i18n';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BotSpeed, CardRules, Cards, ChatMessage, Emote, Game, ReportReason, TCard } from '@dutch-pub/shared';
import { useBlockedPlayers } from '@/lib/blockedPlayers';
import { useEmotes } from '@/lib/emotes';

import { Screen } from '@/components/ui';

import { needsAceCall } from './aceCall';
import { AceCallSheet } from './AceCallSheet';
import { Ashtray } from './Ashtray';
import { BIG_PICK_UP, useBigPickUp } from './bigPickUp';
import { CardDragProvider, measure, type Rect, type ViewRef } from './CardDrag';
import { CardSettingsProvider, SeatCardBack, type CardSettings } from './cardSettings';
import { tableLayout, useCardSize, type CardSize } from './cardSize';
import { ChatButton } from './ChatButton';
import { ChatModal } from './ChatModal';
import { Librarian } from './Librarian';
import { AvatarAnchors } from './emoteAnchors';
import { EmoteFace } from './EmoteFace';
import { EmotePicker } from './EmotePicker';
import { FaceUpPickSheet } from './FaceUpPickSheet';
import { faceUpLine } from './faceUpPick';
import { PickUpBanner } from './PickUpBanner';
import { WinBanner } from './WinBanner';
import { PileArea } from './PileArea';
import { addOnValue } from './addOn';
import { PlayerBoard } from './PlayerBoard';
import { CALLED_RISE, Seat, useSmallSeatWidth } from './Seat';
import { thinkingBot, ThinkingBubble } from './ThinkingBubble';
import { ShotGlass, type Point } from './ShotGlass';
import { TableMenu } from './TableMenu';
import { SwapPanel } from './SwapPanel';
import { CROWDED_OPPONENTS, seatPositions, WIDE_SPOTS, type SeatAssignment, type SeatPosition, type SeatSpot } from './seats';
import { LampButton } from './LampButton';
import { Moth } from './Moth';
import { DayVisitors } from './DayVisitors';
import { TableBackground } from './TableBackground';
import { TableCans } from './TableCans';
import { TableLamp } from './TableLamp';
import { TableLighting } from './TableLighting';
import { useTableTheme } from './tableTheme';
import { useTurnSecondsLeft } from './TurnCountdown';
import { useGameSounds } from './gameSounds';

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
     * Each player's own card back by username (you included), e.g. from the room's player list: their
     * hand and face-down table cards show it to everyone. Missing or null (guests, bots, older
     * servers): the room's back (`cardSettings`), which the deck and the piles always use.
     */
    cardBacks?: Readonly<Record<string, string | null | undefined>>;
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
    /** The room's card settings (special-card stamps, back colour); room defaults if omitted. */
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

/** Below this window height your hand covers half of your table stacks (a phone turned sideways). */
const SHORT_HEIGHT = 600;
/** Below this window height the portrait pile column uses smaller cards (it stacks three cards). */
const COLUMN_SHORT_HEIGHT = 800;
/** Portrait side seats' distance from the screen's edges (share of its width); 5+ players: nearer. */
const SIDE_PADDING = 0.1;
const CROWDED_SIDE_PADDING = 0.025;
/** 5+ players sideways: the seats' least distance from the screen's edges (dp, beside a camera cut-out). */
const WIDE_CROWDED_EDGE = 8;
/** 5+ players sideways: the piles start below this share of the screen's height (below the top seats). */
const WIDE_TOP_BAND = 0.35;
/** 5+ players: the gap between the seats down a side (portrait, sideways). */
const CROWDED_SEAT_GAP = 10;
/** Portrait, 5+ players: the gap between two seats down a side (6-7 players; three keep the normal gap). */
const CROWDED_PAIR_GAP = 40;
/** Portrait, 5+ players: two top seats come this far down onto the table (share of the screen's height). */
const CROWDED_TOP_DROP = 0.04;
/** Portrait, 5 players: the single side seats sit this much below the middle (share of the screen's height): about the table's middle (0.2 until 2026-12-03 was too near you). */
const CROWDED_SIDE_DROP = 0.06;
/** The table menu's button (`TableMenu`, 40dp): its distance from the safe area's top and left edges. */
const MENU_TOP = 6;
const MENU_LEFT = 8;
/**
 * Portrait with a top-left seat (2, 4, 6 players) and the table menu shown: the top row starts this
 * far in (dp), right of the menu's button and a small gap, so no seat sits under the button (a long
 * name put the top-left avatar under it). The top row's other side keeps its normal padding.
 */
const MENU_ROOM = MENU_LEFT + 40 + 4;
/** Portrait, two seats side by side at the top (3 players): the least gap between them (dp). */
const TOP_PAIR_GAP = 8;
/** The shot glass's diameter, and its gap to the winner's seat. */
const GLASS_SIZE = 52;
const GLASS_GAP = 10;

/**
 * The shot glass's way, in the table's coordinates: from the table's middle to beside the
 * winner's seat `seat` (window coordinates, like `root`), on the side facing the middle (or
 * the right for seats in the middle: the top seat, you), kept on the table.
 */
export function glassPath(root: Rect, seat: Rect): { from: Point; to: Point } {
    const x = seat.x - root.x;
    const y = seat.y - root.y;
    const middle = root.width / 2;
    const toRight = x + seat.width / 2 <= middle + 20;
    const half = GLASS_SIZE / 2;
    const clamp = (value: number, max: number) => Math.min(max - half - 4, Math.max(half + 4, value));
    return {
        from: { x: middle, y: root.height / 2 },
        to: {
            x: clamp(toRight ? x + seat.width + GLASS_GAP + half : x - GLASS_GAP - half, root.width),
            y: clamp(y + seat.height / 2, root.height),
        },
    };
}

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
    cardBacks,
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
    const window = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const layout = tableLayout(window);
    const short = window.height < SHORT_HEIGHT;
    const { height: cardHeight } = useCardSize('md');

    // Chat: unread = messages that arrived while the modal was closed.
    const [chatOpen, setChatOpen] = useState(false);
    // Players blocked on this phone: their messages are left out (also from the unread count).
    const blocked = useBlockedPlayers();
    const messages = useMemo(() => allMessages.filter(message => !blocked.includes(message.senderName)), [allMessages, blocked]);
    const [seenCount, setSeenCount] = useState(messages.length);
    if (messages.length < seenCount) {
        // History was replaced by a shorter one (new room / re-sync): adjust during render.
        setSeenCount(messages.length);
    }
    const unread = chatOpen ? 0 : messages.length - seenCount;
    const toggleChat = (open: boolean) => {
        setSeenCount(messages.length);
        setChatOpen(open);
    };

    // Emotions: a big copy of the player's avatar acts them out over their seat (`EmoteFace`); yours
    // come from a picker above your avatar. Every seat's avatar registers its view for that.
    const emotes = useEmotes();
    const [emotePicker, setEmotePicker] = useState(false);
    const avatarViews = useRef(new Map<string, ViewRef>());
    const registerAvatar = useCallback((name: string, view: ViewRef | null) => {
        if (view) avatarViews.current.set(name, view);
        else avatarViews.current.delete(name);
    }, []);
    // Looked up when a face or the picker is placed (not during render).
    const viewOf = useCallback(
        (name: string | null) =>
            name === null
                ? rootRef.current
                : (avatarViews.current.get(name) ?? (name === username ? avatarRef.current : (seatRefs.current.get(name) ?? null))),
        [username],
    );

    // A big pick-up (more than six cards) calls the librarian, on every device.
    const [bigPickUp, hideLibrarian] = useBigPickUp(game);

    // The winner's shot glass: from the table's middle to beside the winner's seat (or your
    // avatar and name), measured once a winner is known.
    const rootRef = useRef<ViewRef | null>(null);
    const avatarRef = useRef<ViewRef | null>(null);
    const seatRefs = useRef(new Map<string, ViewRef>());
    const [glass, setGlass] = useState<{ winner: string; from: Point; to: Point } | null>(null);
    useEffect(() => {
        if (!winner) return;
        let cancelled = false;
        const target = winner === username ? avatarRef.current : (seatRefs.current.get(winner) ?? null);
        Promise.all([measure(rootRef.current), measure(target)]).then(([root, seat]) => {
            if (!cancelled && root && seat) setGlass({ winner, ...glassPath(root, seat) });
        });
        return () => {
            cancelled = true;
        };
    }, [winner, username]);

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

    // Seats: the known turn order (only players still in the game), then anyone missing from it.
    const opponentNames = Object.keys(game.opponents);
    const known = (playerOrder ?? []).filter(name => name === username || name in game.opponents);
    const order = [...known, ...opponentNames.filter(name => !known.includes(name))];
    const seats = seatPositions(order, username, layout);

    // An Ace dropped on the pile (with 2+ others to choose from): first pick who must lay a magic
    // card; the Ace stays in your hand until then. With one other player it is always them.
    const others = order.filter(name => name !== username);
    const [aceCall, setAceCall] = useState<{ card: TCard | Cards; cardIndex: number } | null>(null);
    if (aceCall && (!active || swapPhase)) setAceCall(null); // the turn is over (e.g. the timer ran out)
    const layCard = (card: TCard | number | Cards, cardIndex: number, touchable: boolean) => {
        const situation = { touchable, active, swapPhase, others: others.length, laidCards: game.laidCards, rules: cardRules };
        if (!needsAceCall(card, situation)) return onLayCard(card, cardIndex, touchable);
        setAceCall({ card: card as TCard | Cards, cardIndex });
        return false;
    };
    // Your face-down card was an Ace, already on the pile: the server waits for whom it calls. Once
    // chosen the sheet closes (a second tap before the server's answer would be refused); if the
    // choice got lost, the server's clock calls the next player.
    const choosing = !!username && game.callPick === username;
    const [callSent, setCallSent] = useState(false);
    if (callSent && !choosing) setCallSent(false); // the server took it: ready for the next one
    const blindAceCall = !!onCallPlayer && choosing && active && !winner && !callSent;
    const callFromBlindAce = (player?: string) => {
        setCallSent(true);
        onCallPlayer?.(player);
    };
    // Your hand is empty and none of your face-up cards fits: a tap on the pile asks which go along
    // (on a table that picks up at once, it asks by itself, once per situation). Closed, the pile
    // stays tappable; once sent, the pick-up's pause ends your turn and the sheet goes.
    const choiceKey = faceUpChoice?.length && onPickUp && active && !winner ? JSON.stringify([game.laidCards, game.userCards.tableFlipped]) : null;
    const [faceUpOpenFor, setFaceUpOpenFor] = useState<string | null>(null);
    const [autoOpenedFor, setAutoOpenedFor] = useState<string | null>(null);
    if (openFaceUpChoice && choiceKey && autoOpenedFor !== choiceKey) {
        setAutoOpenedFor(choiceKey);
        setFaceUpOpenFor(choiceKey);
    }
    const faceUpSheet = choiceKey !== null && faceUpOpenFor === choiceKey;
    const tapPile = onPickUp ? () => (choiceKey ? setFaceUpOpenFor(choiceKey) : onPickUp()) : undefined;
    // 5+ players: small seats, several down each side.
    const crowded = seats.length >= CROWDED_OPPONENTS;
    // Seats down each side; more than one with 7-8 players sideways, 6-8 upright.
    const sideCount = seats.filter(seat => seat.position === 'left').length;
    const portraitCrowded = crowded && layout === 'portrait';
    // Sideways, 5+ players: every seat at its own spot (`WIDE_SPOTS`).
    const wideSpots = crowded && layout === 'wide' ? WIDE_SPOTS[seats.length] : undefined;
    // Portrait, 5+ players: the side columns. Two seats a side stand further apart; a single one sits
    // lower, toward you (5 players).
    const sideColumnStyle = !portraitCrowded
        ? undefined
        : sideCount === 1
          ? { transform: [{ translateY: Math.round(window.height * CROWDED_SIDE_DROP) }] }
          : { gap: sideCount === 2 ? CROWDED_PAIR_GAP : CROWDED_SEAT_GAP };
    // Portrait, 5 or 7 players: the two top seats a bit lower, onto the table.
    const topDrop = portraitCrowded && seats.some(seat => seat.position === 'top-left') ? Math.round(window.height * CROWDED_TOP_DROP) : 0;
    const smallSeatWidth = useSmallSeatWidth();
    // Play goes up the left side: the first left seat is the lowest (drawn last).
    const leftUpward = [...seats].reverse();
    // Portrait, the table menu over the top-left corner: the top row starts right of its button.
    const menuRoom = !!onStopGame && layout === 'portrait' && seats.some(seat => seat.position === 'top-left');
    // Portrait, two seats at the top (3 players): each gets at most half the row (its padding and a gap
    // taken off), so two long names end in "…" instead of the seats running into each other or off the screen.
    const topPairWidth =
        layout === 'portrait' && !crowded && seats.some(seat => seat.position === 'top-left')
            ? Math.floor((window.width - insets.left - insets.right - (menuRoom ? MENU_ROOM : 8) - 8 - TOP_PAIR_GAP) / 2)
            : undefined;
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
            {/* Drawn by seat, never by card: their cards show their own back (or the room's). */}
            <SeatCardBack back={cardBacks?.[seat.name]}>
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
            </SeatCardBack>
        </View>
    );
    const seatAt = (position: SeatPosition) =>
        (position === 'left' ? leftUpward : seats).filter(seat => seat.position === position).map(seat => renderSeat(seat));
    // Sideways, 5+ players: a seat's place, from the screen's real edges (the safe-area padding undone),
    // kept clear of a camera cut-out at the sides.
    // The seats' layer is measured: on Android the window can be narrower than the screen the table is
    // drawn on (a camera cut-out, the status bar), and shares of the window put the seats off-centre.
    const [seatLayer, setSeatLayer] = useState<{ width: number; height: number } | null>(null);
    const tableWidth = seatLayer?.width ?? window.width;
    const tableHeight = seatLayer?.height ?? window.height;
    // The top seats stay below the status bar, with room for a "Called" tag over the avatars.
    const spotStyle = ([x, top]: SeatSpot): ViewStyle => {
        const margin = Math.max(insets.left, insets.right) + WIDE_CROWDED_EDGE;
        const left = Math.round(x * tableWidth - smallSeatWidth / 2);
        return {
            position: 'absolute',
            top: Math.max(insets.top + CALLED_RISE, Math.round(top * tableHeight)),
            left: Math.min(tableWidth - margin - smallSeatWidth, Math.max(margin, left)),
        };
    };
    const hasSides = seats.some(seat => seat.position === 'left' || seat.position === 'right');
    // Portrait side columns: in from the screen's edges, onto the table (its rim is a few percent
    // in). Small seats (5+ players) stay nearer the edges: the piles need the middle.
    const sidePadding = Math.round(window.width * (crowded ? CROWDED_SIDE_PADDING : SIDE_PADDING));
    // Portrait with seats beside the piles (4 players): the piles stand in a column between the
    // side seats (at the table's edges), so they need little width.
    const pilesColumn = layout === 'portrait' && hasSides;
    // Smaller piles on a short window (your bigger hand needs the height, e.g. a phone turned
    // sideways); the column (three cards high) is smaller still unless the window is tall.
    // Sideways with 5+ players: smaller piles, so they fit between the top seats and your cards.
    // Portrait with only top seats (2-3 players): the middle of the table has room, so the piles and
    // your table stacks are 10% bigger.
    const roomy = layout === 'portrait' && !hasSides && !crowded && !short;
    const pileSize: CardSize = pilesColumn || wideSpots ? (short || window.height < COLUMN_SHORT_HEIGHT ? 'sm' : 'md') : short ? 'md' : roomy ? 'xl' : 'lg';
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
                    <CardSettingsProvider settings={cardSettings}>
                        <CardDragProvider>
                            {/* Seats placed on their own (sideways): drawn first, under everything else, so the
                            call banner and the turn pill (with the piles) are drawn over the top seats' cards. */}
                            {wideSpots ? (
                                // Sideways, 5+ players: every seat at its spot around the table, measured from the screen's real edges.
                                <View
                                    pointerEvents="box-none"
                                    className="absolute"
                                    style={{ top: -insets.top, bottom: -insets.bottom, left: -insets.left, right: -insets.right }}
                                    onLayout={event => {
                                        const { width, height } = event.nativeEvent.layout;
                                        if (width !== seatLayer?.width || height !== seatLayer?.height) setSeatLayer({ width, height });
                                    }}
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
                                <View style={{ height: Math.max(0, Math.round(tableHeight * WIDE_TOP_BAND) - insets.top) }} />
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

                            {/* Your face-down table cards show your own back to everyone else too. */}
                            <SeatCardBack back={username ? cardBacks?.[username] : undefined}>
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
                                    overlapStacks={window.height < SHORT_HEIGHT}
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
                            </SeatCardBack>

                        </CardDragProvider>
                    </CardSettingsProvider>

                    <AceCallSheet
                        visible={!!aceCall}
                        players={others}
                        avatars={avatars}
                        onCancel={() => setAceCall(null)}
                        onCall={player => {
                            if (aceCall) onLayCard(aceCall.card, aceCall.cardIndex, true, player);
                            setAceCall(null);
                        }}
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
                    <CardSettingsProvider settings={cardSettings}>
                        <FaceUpPickSheet
                            key={choiceKey ?? 'none'}
                            visible={faceUpSheet}
                            groups={faceUpChoice ?? []}
                            onClose={() => setFaceUpOpenFor(null)}
                            onPick={cards => {
                                setFaceUpOpenFor(null);
                                onPickUp?.(cards);
                            }}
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
                {glass && glass.winner === winner ? <ShotGlass from={glass.from} to={glass.to} size={GLASS_SIZE} /> : null}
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
