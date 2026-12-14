import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import {
    canLayCard,
    CARD_BACK_IDS,
    EMOTES,
    TABLE_SKIN_IDS,
    type BotSpeed,
    type CardBackId,
    type Cards,
    type ChatMessage,
    type Game,
    type Opponents,
    type TableSkinId,
    type TCard,
} from '@dutch-pub/shared';
import { previewBackground, previewChosenBack, previewLamp, previewRoomBack, previewSkin, withFaceUpPick, withMirror, withPreviewParams } from '@/lib/devTable';
import { showEmote } from '@/lib/emotes';
import { useAppDispatch } from '@/store';
import { setToast } from '@/store/generalSlice';

import { GameTable, summonVisitor, TableThemeProvider, useAnyOrientationWhileFocused, useTableLayout } from '@/components/game';
import { botSpeedNotice } from '@/components/game/botSpeed';
import { faceUpChoice } from '@/components/game/faceUpPick';

/**
 * Dev-only preview of the game table with mock data (UI-PLAN.md U0): check layout and card
 * looks without starting a real game on two devices. Open it from the Account tab (dev
 * builds only) or at /dev/table in the browser. Cards can be played on the mock pile.
 * Turn the phone or resize the browser window to see the portrait and the wide layout; the
 * first chip says which one is shown. The starting state can be set in the URL (for
 * screenshots), e.g. /dev/table?opponents=3&hand=2&many=1&turn=other&panel=0. `bots=1`: the opponents
 * are bots (one on turn shows its "thinking" bubble, the table menu offers their speed); `on=2`: the third opponent is on turn (with turn=other);
 * `timer=1`: the turn timer runs (15 s). `lamp=night` (or `day`): the table's lamp fixed; `empty=0,1`: those
 * opponents hold no cards; `call=you` / `call=other`: an Ace called you / the first opponent; `names=bots`: the
 * bots' long names (`withPreviewParams`). `faceUpPick=same` / `mixed`: nothing fits your face-up cards, the choice
 * of which go along with the pile opens; `faceUpPick=seen`: Julcsi's pick-up banner with them (`withFaceUpPick`). `mirror=2`: two 8s on a 7 on the laid pile, to drag aside (`mirror=only`: 8s alone, `withMirror`). Looks: `skin=felt` the table skin; `back=blue` the room's back (every
 * card, as for a player without a back of their own); `myBack=charcoal` the back chosen in the Looks store (every card;
 * `none`: none chosen; without it your real choice); `bg=http://…/table-felt`
 * another picture for the table, e.g. a new version being tried, served locally (lib/devTable.ts).
 */

const SUITS = ['hearts', 'spades', 'diamonds', 'clubs'] as const;
const NAMES: Record<number, string> = {
    0: 'Mirror',
    2: 'Start Over',
    9: 'You lose',
    10: 'Clear all',
    11: 'J',
    12: 'Q',
    13: 'K',
    14: 'Call Next',
};
const MAGIC = new Set([0, 2, 10, 14]);

const card = (value: number, suit: (typeof SUITS)[number]): TCard => ({
    name: NAMES[value] ?? String(value),
    value,
    color: suit,
    ...(MAGIC.has(value) ? { isMagicCard: true } : {}),
    ...(value === 9 ? { isTeaseCard: true } : {}),
});

/** A deterministic mix of every value and suit. */
const VALUES = [3, 4, 5, 6, 7, 0, 9, 10, 11, 12, 13, 14, 2];
const deal = (count: number, offset = 0): Cards =>
    Array.from({ length: count }, (_, i) => card(VALUES[(i + offset) % VALUES.length], SUITS[(i + offset) % SUITS.length]));

/** Up to 7 opponents (a table seats 8). */
const OPPONENT_NAMES = ['Julcsi', 'lacika', 'Bence', 'Csilla', 'Dani', 'Emese', 'Feri'];
const HAND_SIZES = [0, 3, 8, 15];
/** Opponents' hand sizes: a few cards, or so many that the fans compress ("×N"). */
const OPPONENT_HANDS = { few: [3, 7, 5, 2, 4, 6, 1], many: [9, 14, 20, 11, 16, 12, 18] };
/** Turn order for the seats: you first, so Julcsi sits next (left, at the bottom, with 4+ players). */
const PLAYER_ORDER = ['test', ...OPPONENT_NAMES];
/** Chosen avatars of the mock players (UI-PLAN.md U6); the others get the one generated from their name. */
const AVATARS = { lacika: 'owl' };

function mockGame(opponents: number, handSize: number, piles: boolean, yourTurn: boolean, many: boolean, onTurn = 0): Game {
    const others: Opponents = {};
    OPPONENT_NAMES.slice(0, opponents).forEach((name, i) => {
        others[name] = {
            hand: OPPONENT_HANDS[many ? 'many' : 'few'][i],
            table: 3,
            tableFlipped: i === 1 ? deal(2, 7) : deal(3, 4 + i),
            active: !yourTurn && i === Math.min(onTurn, opponents - 1),
            // With 6+ opponents one of them isn't connected (the "Not here" tag).
            ...(i === 5 ? { away: true } : {}),
        };
    });
    return {
        userCards: { hand: deal(handSize).sort((a, b) => a.value - b.value), table: 3, tableFlipped: deal(3, 9) },
        active: yourTurn,
        opponents: others,
        deck: piles ? 21 : 0,
        laidCards: piles ? [card(5, 'hearts'), card(4, 'clubs')] : null,
        burntCards: piles ? deal(6, 2) : null,
    };
}

const MESSAGES: ChatMessage[] = [
    { id: 1, senderName: 'Julcsi', message: 'Hi!', time: '17:09' },
    { id: 2, senderName: 'Julcsi', message: '[sticker:thumbsUp]', time: '17:10' },
];

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} className="rounded-full bg-gray-800 px-3 py-1">
            <Text className="text-xs font-semibold text-white">{label}</Text>
        </Pressable>
    );
}

export default function TablePreview() {
    useAnyOrientationWhileFocused();
    const layout = useTableLayout();
    const window = useWindowDimensions();
    const params = useLocalSearchParams<{ opponents?: string; hand?: string; many?: string; turn?: string; panel?: string; swap?: string; streak?: string; tap?: string; bots?: string; on?: string; timer?: string; lamp?: string; empty?: string; call?: string; names?: string; skin?: string; bg?: string; back?: string; myBack?: string; faceUpPick?: string; mirror?: string }>();
    const [opponents, setOpponents] = useState(() => Math.min(OPPONENT_NAMES.length, Math.max(1, Number(params.opponents) || 2)));
    const [handIndex, setHandIndex] = useState(() => Math.min(HAND_SIZES.length - 1, Math.max(0, Number(params.hand ?? 1) || 0)));
    const [piles, setPiles] = useState(true);
    const [yourTurn, setYourTurn] = useState(params.turn !== 'other');
    const [many, setMany] = useState(params.many === '1');
    const [showCardPowers, setShowCardPowers] = useState(true);
    const [cardBack, setCardBack] = useState<CardBackId>(() => previewRoomBack(params.back));
    // The back chosen in the Looks store: `?myBack=` (null: none), else (undefined) the player's real one.
    const [myBack, setMyBack] = useState<CardBackId | null | undefined>(() => previewChosenBack(params.myBack));
    // The table skin: `?skin=`, else the player's own (undefined).
    const [skin, setSkin] = useState<TableSkinId | undefined>(() => previewSkin(params.skin));
    // `?bg=`: another picture for the table (kept for the whole visit, so it stays the same object).
    const [background] = useState(() => previewBackground(params.bg));
    const [panelOpen, setPanelOpen] = useState(params.panel !== '0');
    // `?swap=1`: opens in the swap phase (as right after the deal). `?streak=5`: five games in a row (cans).
    // `?timer=1`: the turn timer runs from the start (to check that it moves nothing at the table).
    const [game, setGame] = useState<Game>(() => {
        const timer = params.timer === '1' ? { turnTimeLeft: 15000, turnTime: 15000 } : {};
        const mock = withPreviewParams(mockGame(opponents, HAND_SIZES[handIndex], piles, yourTurn, many, Number(params.on) || 0), params);
        const dealt = withMirror(withFaceUpPick({ ...mock, streak: Number(params.streak) || 1, ...timer }, params.faceUpPick), params.mirror);
        return params.swap === '1' ? { ...dealt, phase: 'swap' as const, ready: false, laidCards: null, burntCards: null } : dealt;
    });
    const [winner, setWinner] = useState<string | null>(null);
    // The ashtray's cigarettes (by night): another seed, other cigarettes.
    const [tableSeed, setTableSeed] = useState(1);
    // A table picking up by tap: the laid pile glows on your turn and a tap picks it up.
    const [tapToPickUp, setTapToPickUp] = useState(params.tap === '1');
    // The opponents are bots: the one on turn shows that it is thinking.
    const [botsOn, setBotsOn] = useState(params.bots === '1');
    // With bots: their speed in the table menu (only kept here, and the notice as the server would send it).
    const [botSpeed, setBotSpeed] = useState<BotSpeed>('normal');
    const dispatch = useAppDispatch();
    // The chat keeps what you send here (no server).
    const [messages, setMessages] = useState<ChatMessage[]>(MESSAGES);

    if (!__DEV__) return <Redirect href="/" />;

    const rebuild = (next: { opponents?: number; handIndex?: number; piles?: boolean; yourTurn?: boolean; many?: boolean }) => {
        const o = next.opponents ?? opponents;
        const h = next.handIndex ?? handIndex;
        const p = next.piles ?? piles;
        const t = next.yourTurn ?? yourTurn;
        const m = next.many ?? many;
        setOpponents(o);
        setHandIndex(h);
        setPiles(p);
        setYourTurn(t);
        setMany(m);
        setGame(mockGame(o, HAND_SIZES[h], p, t, m));
        setWinner(null);
    };

    // Plays on the mock pile: hand, then face-up, then face-down (by index), like the server.
    const layCard = (played: TCard | number | Cards): boolean => {
        const { hand, tableFlipped, table } = game.userCards;
        if (typeof played === 'number') {
            setGame({ ...game, userCards: { ...game.userCards, table: table - 1 }, laidCards: [deal(1, played + 5)[0], ...(game.laidCards ?? [])] });
            return true;
        }
        // One card, or several of the same value laid together (the last one ends up on top).
        const cards = Array.isArray(played) ? played : [played];
        if (cards.some(c => c.value !== cards[0].value) || !canLayCard(cards[0], game.laidCards)) return false;
        const without = (from: Cards) => {
            const rest = [...from];
            for (const laid of cards) {
                const i = rest.findIndex(c => c.value === laid.value && c.color === laid.color);
                if (i >= 0) rest.splice(i, 1);
            }
            return rest;
        };
        const fromHand = hand.length > 0;
        // Like the real game: refill the hand to 3 from the deck; a 10 or four of a kind on top burns the pile.
        let newHand = fromHand ? without(hand) : hand;
        let deck = game.deck;
        while (fromHand && newHand.length < 3 && deck > 0) {
            newHand = [...newHand, deal(1, deck * 3)[0]].sort((a, b) => a.value - b.value);
            deck -= 1;
        }
        const pile = [...[...cards].reverse(), ...(game.laidCards ?? [])];
        let run = 0;
        while (run < pile.length && pile[run].value === pile[0].value) run++;
        const burns = cards[0].value === 10 || run >= 4;
        setGame({
            ...game,
            deck,
            userCards: { hand: newHand, tableFlipped: fromHand ? tableFlipped : without(tableFlipped), table },
            laidCards: burns ? null : pile,
            burntCards: burns ? [...pile, ...(game.burntCards ?? [])] : game.burntCards,
        });
        return true;
    };

    // Picks up the laid pile into your hand (as when you cannot play).
    // Like the server: the pile stays on the table during the banner, then goes to your hand.
    // `faceUp`: the face-up cards chosen to go along (nothing fits them, see `faceUpChoice`).
    const pickUp = (faceUp?: Cards) => {
        const taken = Array.isArray(faceUp) ? faceUp : [];
        setGame({ ...game, pickedUp: { username: 'test', count: game.laidCards?.length ?? 0, ...(taken.length ? { faceUp: taken } : {}) } });
        setTimeout(
            () =>
                setGame(current => ({
                    ...current,
                    userCards: {
                        ...current.userCards,
                        hand: [...current.userCards.hand, ...(current.laidCards ?? []), ...taken].sort((a, b) => a.value - b.value),
                        tableFlipped: current.userCards.tableFlipped.filter(own => !taken.some(t => t.value === own.value && t.color === own.color)),
                    },
                    laidCards: null,
                    pickedUp: null,
                })),
            5000,
        );
    };

    // Swap phase: as right after the deal (opponents get ready one by one when you are).
    const startSwap = () => setGame({ ...game, phase: 'swap', ready: false, laidCards: null, burntCards: null });
    const swapCards = (hand: TCard, faceUp: TCard) => {
        const { userCards } = game;
        const i = userCards.hand.findIndex(c => c.value === hand.value && c.color === hand.color);
        const j = userCards.tableFlipped.findIndex(c => c.value === faceUp.value && c.color === faceUp.color);
        if (i < 0 || j < 0) return;
        const newHand = [...userCards.hand];
        const newFaceUp = [...userCards.tableFlipped];
        newHand[i] = faceUp;
        newFaceUp[j] = hand;
        setGame({ ...game, userCards: { ...userCards, hand: newHand, tableFlipped: newFaceUp } });
    };
    const ready = () => {
        const opponentsReady = Object.fromEntries(Object.entries(game.opponents).map(([name, o]) => [name, { ...o, ready: true }]));
        setGame({ ...game, ready: true, opponents: opponentsReady });
        setTimeout(() => setGame(current => ({ ...current, phase: 'play' })), 1500);
    };
    // A missed blind card (Julcsi's): on the pile for 3 s, then she picks the pile up.
    const blindMiss = () => {
        const missed = card(4, 'spades');
        const pile = [missed, card(12, 'hearts'), ...(game.laidCards ?? [])];
        setGame({ ...game, laidCards: pile, blindMiss: { username: 'Julcsi', card: missed } });
        setTimeout(
            () =>
                setGame(current => ({
                    ...current,
                    blindMiss: null,
                    laidCards: null,
                    opponents: { ...current.opponents, Julcsi: { ...current.opponents.Julcsi, hand: current.opponents.Julcsi.hand + pile.length } },
                })),
            3000,
        );
    };

    // Turn timer: 15 s for whoever is on turn (restarts with each change of the mock game); again: off.
    const toggleTimer = () =>
        setGame(game.turnTimeLeft != null ? { ...game, turnTimeLeft: null, turnTime: null } : { ...game, turnTimeLeft: 15000, turnTime: 15000 });

    // A big pick-up (8 cards, as if the pile had them): the librarian comes, for you or for Julcsi
    // (the server's pickedUp says so; "Pick-up banner" clears it again).
    const bigPickUp = (who: 'you' | 'Julcsi') => {
        const cards = deal(8, 3);
        if (who === 'you') {
            setGame({ ...game, userCards: { ...game.userCards, hand: [...game.userCards.hand, ...cards].sort((a, b) => a.value - b.value) }, laidCards: null, pickedUp: { username: 'test', count: cards.length } });
        } else {
            const julcsi = game.opponents.Julcsi;
            setGame({ ...game, opponents: { ...game.opponents, Julcsi: { ...julcsi, hand: julcsi.hand + cards.length } }, laidCards: null, pickedUp: { username: 'Julcsi', count: cards.length } });
        }
    };

    // Nothing fits your face-up cards: which go along with the pile.
    const choice = faceUpChoice(game);

    return (
        <TableThemeProvider mode={previewLamp(params.lamp)} skin={skin} background={background}>
            <GameTable
                game={game}
                active={!!game.active}
                username="test"
                playerOrder={PLAYER_ORDER}
                bots={botsOn ? Object.keys(game.opponents) : undefined}
                avatars={AVATARS}
                chosenCardBack={myBack}
                onLayCard={layCard}
                tableSeed={tableSeed}
                messages={messages}
                onSendMessage={message => {
                    setMessages(list => [...list, { id: list.length + 1, senderName: 'test', message, time: '17:11' }]);
                    return true;
                }}
                onSendEmote={(emote) => showEmote({ username: 'test', emote })}
                canSendMessage
                cardSettings={{ showCardPowers, cardBack }}
                onStopGame={() => router.back()}
                botSpeed={botSpeed}
                onSetBotSpeed={
                    botsOn
                        ? speed => {
                              setBotSpeed(speed);
                              dispatch(setToast({ id: `bot-speed-changed-${Date.now()}`, type: 'info', message: botSpeedNotice(speed), duration: 3000 }));
                          }
                        : undefined
                }
                winner={winner}
                onSwapCards={swapCards}
                onReady={ready}
                onPickUp={(tapToPickUp || choice) && game.active && game.laidCards?.length ? pickUp : undefined}
                faceUpChoice={choice}
                // As on a table that picks up at once: the choice opens by itself.
                openFaceUpChoice={!!choice && !tapToPickUp}
            />
            <View className="absolute right-2 top-2 items-end gap-1" pointerEvents="box-none">
                <Chip
                    label={panelOpen ? `Hide (${layout} ${Math.round(window.width)}×${Math.round(window.height)})` : 'Preview'}
                    onPress={() => setPanelOpen(!panelOpen)}
                />
                {panelOpen ? (
                    <View className="items-end gap-1">
                        <Chip label={`Opponents: ${opponents}`} onPress={() => rebuild({ opponents: (opponents % OPPONENT_NAMES.length) + 1 })} />
                        <Chip
                            label={`Hand: ${HAND_SIZES[handIndex]}`}
                            onPress={() => rebuild({ handIndex: (handIndex + 1) % HAND_SIZES.length })}
                        />
                        <Chip label={many ? 'Opp. hands: many' : 'Opp. hands: few'} onPress={() => rebuild({ many: !many })} />
                        <Chip label={piles ? 'Piles: full' : 'Piles: empty'} onPress={() => rebuild({ piles: !piles })} />
                        <Chip label={yourTurn ? 'Turn: you' : 'Turn: Julcsi'} onPress={() => rebuild({ yourTurn: !yourTurn })} />
                        <Chip label={botsOn ? 'Bots: on' : 'Bots: off'} onPress={() => setBotsOn(on => !on)} />
                        {/* The next opponent on turn (a bot's bubble at every seat). */}
                        <Chip
                            label="Next on turn"
                            onPress={() => {
                                const names = Object.keys(game.opponents);
                                const now = names.findIndex(name => game.opponents[name].active);
                                const next = names[(now + 1) % names.length];
                                setGame({ ...game, active: false, opponents: Object.fromEntries(names.map(name => [name, { ...game.opponents[name], active: name === next }])) });
                            }}
                        />
                        <Chip label={showCardPowers ? 'Powers: shown' : 'Powers: hidden'} onPress={() => setShowCardPowers(!showCardPowers)} />
                        <Chip
                            label={`Room back: ${cardBack}`}
                            onPress={() => setCardBack(CARD_BACK_IDS[(CARD_BACK_IDS.indexOf(cardBack) + 1) % CARD_BACK_IDS.length])}
                        />
                        {/* Own (the real choice), none (the room's), then every back. */}
                        <Chip
                            label={`My back: ${myBack === undefined ? 'own' : (myBack ?? 'none')}`}
                            onPress={() => {
                                const order = [undefined, null, ...CARD_BACK_IDS];
                                setMyBack(order[(order.indexOf(myBack) + 1) % order.length]);
                            }}
                        />
                        <Chip
                            label={`Table: ${skin ?? 'own'}`}
                            onPress={() => setSkin(TABLE_SKIN_IDS[(skin ? TABLE_SKIN_IDS.indexOf(skin) + 1 : 0) % TABLE_SKIN_IDS.length])}
                        />
                        <Chip label="Pick up pile" onPress={pickUp} />
                        <Chip label={tapToPickUp ? 'Pick-up: tap' : 'Pick-up: auto'} onPress={() => setTapToPickUp(on => !on)} />
                        <Chip label="Swap phase" onPress={startSwap} />
                        <Chip label="Blind miss" onPress={blindMiss} />
                        <Chip label={game.turnTimeLeft != null ? 'Timer: on' : 'Timer: off'} onPress={toggleTimer} />
                        <Chip label={`Cigarette ${tableSeed}`} onPress={() => setTableSeed(tableSeed + 1)} />
                        <Chip label="Librarian: you" onPress={() => bigPickUp('you')} />
                        <Chip label="Librarian: Julcsi" onPress={() => bigPickUp('Julcsi')} />
                        <Chip label={`Cans: ${game.streak ?? 1} games`} onPress={() => setGame({ ...game, streak: ((game.streak ?? 1) % 9) + 1 })} />
                        {/* An Ace's call on Julcsi (by Bence with 3+ opponents, else by you): her turn now. */}
                        <Chip
                            label={game.call ? 'Call: off' : 'Call: Julcsi'}
                            onPress={() =>
                                game.call
                                    ? setGame({ ...game, call: null })
                                    : setGame({
                                          ...game,
                                          active: false,
                                          call: { by: opponents >= 3 ? 'Bence' : 'test', target: 'Julcsi' },
                                          opponents: Object.fromEntries(Object.entries(game.opponents).map(([name, o]) => [name, { ...o, active: name === 'Julcsi' }])),
                                      })
                            }
                        />
                        <Chip label="Pick-up banner" onPress={() => setGame({ ...game, pickedUp: game.pickedUp ? null : { username: 'Julcsi', count: 3 } })} />
                        <Chip label="Face-up pick" onPress={() => setGame(withFaceUpPick(game, 'mixed'))} />
                        {EMOTES.map((emote) => (
                            <Chip key={emote} label={`Julcsi: ${emote}`} onPress={() => showEmote({ username: 'Julcsi', emote })} />
                        ))}
                        <Chip label="Win: you" onPress={() => setWinner('test')} />
                        <Chip label="Win: Julcsi" onPress={() => setWinner('Julcsi')} />
                        <Chip label="Bee" onPress={() => summonVisitor('bee')} />
                        <Chip label="Butterfly" onPress={() => summonVisitor('butterfly')} />
                        <Chip label="Frisbee" onPress={() => summonVisitor('frisbee')} />
                        <Chip label="Reset" onPress={() => rebuild({})} />
                        <Chip label="Close" onPress={() => router.back()} />
                    </View>
                ) : null}
            </View>
        </TableThemeProvider>
    );
}
