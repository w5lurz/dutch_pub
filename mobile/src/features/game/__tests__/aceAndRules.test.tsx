import { fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DEFAULT_ROOM_SETTINGS, type TCard } from '@dutch-pub/shared';

import { RoomSettingsFields, describeRoomSettings } from '@/features/rooms/RoomSettingsFields';

import { needsAceCall } from '../logic/aceCall';
import { AceCallSheet } from '../hud/AceCallSheet';
import { CardDragProvider } from '../cards/CardDrag';
import { CardSettingsProvider } from '../cards/cardSettings';
import { PileArea } from '../pile/PileArea';
import { TableThemeProvider } from '../theme/tableTheme';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

const card = (value: number, extra: Partial<TCard> = {}): TCard => ({ name: String(value), value, color: 'hearts', ...extra });
const ace = card(14, { name: 'Call Next', isMagicCard: true });

describe('needsAceCall', () => {
    const situation = { touchable: true, active: true, swapPhase: false, others: 2, laidCards: [card(5)] };

    it('an Ace that may be laid, with 2+ others: pick who is called first', () => {
        expect(needsAceCall(ace, situation)).toBe(true);
        expect(needsAceCall([ace, { ...ace, color: 'clubs' }], situation)).toBe(true);
    });

    it('not with one other player, other cards, a blind card, or when the Ace may not be laid', () => {
        expect(needsAceCall(ace, { ...situation, others: 1 })).toBe(false);
        expect(needsAceCall(card(13), situation)).toBe(false);
        expect(needsAceCall(0, situation)).toBe(false);
        expect(needsAceCall(ace, { ...situation, active: false })).toBe(false);
        expect(needsAceCall(ace, { ...situation, touchable: false })).toBe(false);
        expect(needsAceCall(ace, { ...situation, swapPhase: true })).toBe(false);
        expect(needsAceCall(ace, { ...situation, laidCards: [card(9, { name: 'You lose', isTeaseCard: true })] })).toBe(false);
    });
});

describe('AceCallSheet', () => {
    it('calls the chosen player, or keeps the Ace', async () => {
        const onCall = jest.fn();
        const onCancel = jest.fn();
        await render(<AceCallSheet visible players={['Julcsi', 'Lacika']} onCall={onCall} onCancel={onCancel} />);
        expect(screen.getByText('Call a player')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: 'Call Lacika' }));
        expect(onCall).toHaveBeenCalledWith('Lacika');
        await fireEvent.press(screen.getAllByRole('button', { name: 'Keep the Ace' })[0]);
        expect(onCancel).toHaveBeenCalled();
    });

    it('a face-down Ace, already on the pile: no keeping it, closing calls the next player', async () => {
        const onCall = jest.fn();
        const onCancel = jest.fn();
        await render(<AceCallSheet visible blind players={['Julcsi', 'Lacika']} onCall={onCall} onCancel={onCancel} />);
        expect(screen.getByText('Your face-down card is an Ace!')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Keep the Ace' })).toBeNull();
        await fireEvent.press(screen.getByRole('button', { name: 'Call Julcsi' }));
        expect(onCall).toHaveBeenCalledWith('Julcsi');
        await fireEvent.press(screen.getAllByRole('button', { name: 'Call the next player' })[0]);
        expect(onCancel).toHaveBeenCalled();
    });
});

describe('PileArea messages', () => {
    const piles = (props: Partial<Parameters<typeof PileArea>[0]>) =>
        render(
            <GestureHandlerRootView>
                <TableThemeProvider>
                    <CardDragProvider>
                        <PileArea deck={10} laidCards={[ace]} burntCards={null} turnOf="Lacika" username="me" {...props} />
                    </CardDragProvider>
                </TableThemeProvider>
            </GestureHandlerRootView>,
        );

    it('picking up by tap: the pile is a button, and the pill says to tap it', async () => {
        const onPickUp = jest.fn();
        await piles({ turnOf: null, onPickUp });
        expect(screen.getByText('Nothing fits – tap to pick up the pile')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: 'Pick up the pile' }));
        expect(onPickUp).toHaveBeenCalledTimes(1);
        // Otherwise the pile is no button.
        await piles({ turnOf: null });
        expect(screen.queryByTestId('pick-up-pile')).toBeNull();
        expect(screen.getByText('Your turn')).toBeTruthy();
    });

    it("says who was called while it is the called player's turn: the stronger amber pill", async () => {
        await piles({ call: { by: 'Julcsi', target: 'Lacika' } });
        expect(screen.getByTestId('call-pill')).toBeTruthy();
        expect(screen.getByText('📣 Julcsi → Lacika: a magic card or pick up!')).toBeTruthy();
        // Someone else on turn: the everyday pill again.
        await piles({ turnOf: 'Julcsi', call: { by: 'Julcsi', target: 'Lacika' } });
        expect(screen.queryByTestId('call-pill')).toBeNull();
        expect(screen.getByText("Julcsi's turn")).toBeTruthy();
    });

    it("a pick-up: the pill only keeps its place (the big banner says who picked up)", async () => {
        await piles({ turnOf: undefined, pickedUp: { username: 'Julcsi', count: 3 } });
        expect(screen.queryByText('Julcsi picked up the pile')).toBeNull();
        expect(screen.getByText('Julcsi picked up the pile', { includeHiddenElements: true })).toBeTruthy();
        expect(screen.getByTestId('turn-pill', { includeHiddenElements: true })).toHaveStyle({ opacity: 0 });
    });

    it('speaks to you when you are called, or called someone', async () => {
        // Called yourself: the red banner (not the everyday pill), announced at once.
        await piles({ turnOf: null, call: { by: 'Julcsi', target: 'me' } });
        expect(screen.getByTestId('called-banner')).toBeTruthy();
        expect(screen.getByRole('alert').props.children).toBe('📣 Julcsi called you: a magic card or pick up!');
        await piles({ call: { by: 'me', target: 'Lacika' } });
        expect(screen.getByText('📣 You called Lacika: a magic card or pick up!')).toBeTruthy();
        expect(screen.queryByTestId('called-banner')).toBeNull();
    });

    it("draws the burnt heap greyed out in the room's back, its title and count clear", async () => {
        await render(
            <GestureHandlerRootView>
                <TableThemeProvider>
                    <CardSettingsProvider settings={{ cardBack: 'hollandPub' }}>
                        <CardDragProvider>
                            <PileArea deck={10} laidCards={[ace]} burntCards={Array.from({ length: 6 }, (_, i) => card(3 + i))} turnOf="Lacika" />
                        </CardDragProvider>
                    </CardSettingsProvider>
                </TableThemeProvider>
            </GestureHandlerRootView>,
        );
        const hidden = { includeHiddenElements: true };
        // 6 burnt cards: a heap of 2 backs, both the grey picture; the deck's 2 edges keep the normal back.
        expect(screen.getAllByTestId('card-back-hollandPub-burnt', hidden)).toHaveLength(2);
        expect(screen.getAllByTestId('card-back-hollandPub', hidden)).toHaveLength(2);
        // Only a little faded on top (the title is outside the faded view, so it stays clear).
        expect(screen.getByLabelText('Burnt cards, 6')).toBeTruthy();
        expect(screen.getByTestId('burnt-heap')).toHaveStyle({ opacity: 0.85 });
        expect(screen.getByText('Burnt (6)')).toBeTruthy();
    });

    it('shows when the turn order is reversed', async () => {
        await piles({ reversed: true });
        expect(screen.getByLabelText('Turn order reversed')).toBeTruthy();
        expect(screen.getByText("Lacika's turn")).toBeTruthy();
    });
});

describe('house rule settings', () => {
    it('offer 9 on a magic card, 6 reverses and the decks', async () => {
        const onChange = jest.fn();
        await render(<RoomSettingsFields value={{ ...DEFAULT_ROOM_SETTINGS }} onChange={onChange} />);
        // Closed by default: most games use the defaults.
        expect(screen.queryByRole('switch', { name: '6 reverses' })).toBeNull();
        await fireEvent.press(screen.getByTestId('house-rules-toggle'));
        await fireEvent(screen.getByRole('switch', { name: '6 reverses' }), 'valueChange', true);
        expect(onChange).toHaveBeenCalledWith({ sixReverses: true });
        await fireEvent(screen.getByRole('switch', { name: 'Gotcha on magic cards' }), 'valueChange', false);
        expect(onChange).toHaveBeenCalledWith({ nineOnMagic: false });
        expect(screen.getByRole('radio', { name: 'Auto' })).toBeSelected();
        await fireEvent.press(screen.getByRole('radio', { name: '2' }));
        expect(onChange).toHaveBeenCalledWith({ decks: 2 });
    });

    it('the room card lists the house rules that differ from the base game', () => {
        expect(describeRoomSettings({ ...DEFAULT_ROOM_SETTINGS })).toBe('Card powers shown · Red backs · 30s turns');
        expect(describeRoomSettings({ ...DEFAULT_ROOM_SETTINGS, nineOnMagic: false, sixReverses: true, decks: 1 })).toBe(
            'Card powers shown · Red backs · 30s turns · No Gotcha on magic · 6 reverses · 1 deck',
        );
    });
});
