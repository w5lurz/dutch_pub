import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { CARD_BACK_IDS, EMOTES, TABLE_SKIN_IDS, type BotSpeed, type CardBackId, type Cards, type ChatMessage, type Game, type TableSkinId, type TCard } from '@dutch-pub/shared';

import { showEmote } from '@/lib/emotes';
import { useAppDispatch } from '@/store';
import { showToast } from '@/lib/toast';
import { GameTable, summonVisitor, TableThemeProvider, useTableLayout, faceUpChoice } from '@/features/game';
import { botSpeedNotice } from '@/features/rooms';
import { useAnyOrientationWhileFocused } from '@/lib/orientation';

import { previewBackground, previewChosenBack, previewLamp, previewRoomBack, previewSkin, withFaceUpPick, previewWinner, withMirror, withPileCounts, withPreviewParams, withWinner } from './devTable';
import {
    AVATARS,
    blindMissPickedUp,
    HAND_SIZES,
    layOnMockPile,
    MESSAGES,
    mockGame,
    OPPONENT_NAMES,
    pickedUpIntoHand,
    PLAYER_ORDER,
    swapMockCards,
    withBigPickUp,
    withBlindMiss,
} from './mockGame';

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
 * of which go along with the pile opens; `faceUpPick=seen`: Julcsi's pick-up banner with them (`withFaceUpPick`). `mirror=2`: two 8s on a 7 on the laid pile, to drag aside (`mirror=only`: 8s alone, `withMirror`). `deck=0`: the deck is gone; `burnt=20`: 20 burnt cards (`withPileCounts`). Looks: `skin=felt` the table skin; `back=blue` the room's back (every
 * card, as for a player without a back of their own); `myBack=charcoal` the back chosen in the Looks store (every card;
 * `none`: none chosen; without it your real choice); `bg=http://…/table-felt`
 * another picture for the table, e.g. a new version being tried, served locally (devTable.ts). The mock game
 * and the moves played on it are in mockGame.ts. `hands=3,23`: the opponents' hand sizes; `win=you` / `win=1`: you / the second
 * opponent won (the banner and the shot glass, the winner holding no cards).
 */

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} className="rounded-full bg-gray-800 px-3 py-1">
            <Text className="text-xs font-semibold text-white">{label}</Text>
        </Pressable>
    );
}

export function DevTableScreen() {
    useAnyOrientationWhileFocused();
    const layout = useTableLayout();
    const window = useWindowDimensions();
    const params = useLocalSearchParams<{ opponents?: string; hand?: string; many?: string; turn?: string; panel?: string; swap?: string; streak?: string; tap?: string; bots?: string; on?: string; timer?: string; lamp?: string; empty?: string; call?: string; names?: string; skin?: string; bg?: string; back?: string; myBack?: string; faceUpPick?: string; mirror?: string; deck?: string; burnt?: string; hands?: string; win?: string }>();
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
        const dealt = withPileCounts(withWinner(withMirror(withFaceUpPick({ ...mock, streak: Number(params.streak) || 1, ...timer }, params.faceUpPick), params.mirror), params.win), params);
        return params.swap === '1' ? { ...dealt, phase: 'swap' as const, ready: false, laidCards: null, burntCards: null } : dealt;
    });
    // `?win=`: the game over from the start (the win banner and the shot glass).
    const [winner, setWinner] = useState<string | null>(() => previewWinner(game, params.win));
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

    // Plays on the mock pile like the server (`layOnMockPile`); false when the cards don't fit.
    const layCard = (played: TCard | number | Cards): boolean => {
        const next = layOnMockPile(game, played);
        if (!next) return false;
        setGame(next);
        return true;
    };

    // Picks up the laid pile into your hand (as when you cannot play).
    // Like the server: the pile stays on the table during the banner, then goes to your hand.
    // `faceUp`: the face-up cards chosen to go along (nothing fits them, see `faceUpChoice`).
    const pickUp = (faceUp?: Cards) => {
        const taken = Array.isArray(faceUp) ? faceUp : [];
        setGame({ ...game, pickedUp: { username: 'test', count: game.laidCards?.length ?? 0, ...(taken.length ? { faceUp: taken } : {}) } });
        setTimeout(() => setGame(current => pickedUpIntoHand(current, taken)), 5000);
    };

    // Swap phase: as right after the deal (opponents get ready one by one when you are).
    const startSwap = () => setGame({ ...game, phase: 'swap', ready: false, laidCards: null, burntCards: null });
    const swapCards = (hand: TCard, faceUp: TCard) => {
        const swapped = swapMockCards(game, hand, faceUp);
        if (swapped) setGame(swapped);
    };
    const ready = () => {
        const opponentsReady = Object.fromEntries(Object.entries(game.opponents).map(([name, o]) => [name, { ...o, ready: true }]));
        setGame({ ...game, ready: true, opponents: opponentsReady });
        setTimeout(() => setGame(current => ({ ...current, phase: 'play' })), 1500);
    };
    // A missed blind card (Julcsi's): on the pile for 3 s, then she picks the pile up.
    const blindMiss = () => {
        const missed = withBlindMiss(game);
        const count = missed.laidCards?.length ?? 0;
        setGame(missed);
        setTimeout(() => setGame(current => blindMissPickedUp(current, count)), 3000);
    };

    // Turn timer: 15 s for whoever is on turn (restarts with each change of the mock game); again: off.
    const toggleTimer = () =>
        setGame(game.turnTimeLeft != null ? { ...game, turnTimeLeft: null, turnTime: null } : { ...game, turnTimeLeft: 15000, turnTime: 15000 });

    // A big pick-up: the librarian comes, for you or for Julcsi ("Pick-up banner" clears it again).
    const bigPickUp = (who: 'you' | 'Julcsi') => setGame(withBigPickUp(game, who));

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
                chat={{
                    messages,
                    onSend: message => {
                        setMessages(list => [...list, { id: list.length + 1, senderName: 'test', message, time: '17:11' }]);
                        return true;
                    },
                    canSend: true,
                }}
                onSendEmote={(emote) => showEmote({ username: 'test', emote })}
                cardSettings={{ showCardPowers, cardBack }}
                onStopGame={() => router.back()}
                botSpeed={botSpeed}
                onSetBotSpeed={
                    botsOn
                        ? speed => {
                              setBotSpeed(speed);
                              showToast(dispatch, 'info', botSpeedNotice(speed));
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
