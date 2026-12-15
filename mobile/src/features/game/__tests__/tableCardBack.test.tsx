import { act, render, screen, within } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { CardBackId, Opponent, TCard } from '@dutch-pub/shared';

import { previewLooks, resetLooksForTests } from '@/features/looks/looksState';

import { CardDragProvider } from '../cards/CardDrag';
import { CardSettingsProvider, tableCardBack } from '../cards/cardSettings';
import { PileArea } from '../pile/PileArea';
import { PlayingCard } from '../cards/PlayingCard';
import { Seat } from '../seats/Seat';
import { TableThemeProvider } from '../theme/tableTheme';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

// The art is decoration, hidden from screen readers (the card carries the label).
const HIDDEN = { includeHiddenElements: true };

const five: TCard = { name: '5', value: 5, color: 'hearts' };
const julcsi: Opponent = { hand: 4, table: 3, tableFlipped: [five], active: false };

/** Which backs the drawn card backs show (their art's testIDs, sorted), however many there are. */
const backsShown = () => [...new Set(screen.getAllByTestId(/^card-back-/, HIDDEN).map(art => art.props.testID as string))].sort();
/** The same back, and its grey version on the burnt heap. */
const everywhere = (back: CardBackId) => [`card-back-${back}`, `card-back-${back}-burnt`];

/**
 * A table's face-down cards: an opponent's seat (hand fan, face-down stacks), one of yours, the
 * deck and the burnt heap, in a room whose colour is `room`.
 */
const table = (room: CardBackId, chosenBack?: CardBackId | null) =>
    render(
        <GestureHandlerRootView>
            <TableThemeProvider>
                <CardSettingsProvider settings={{ cardBack: room }} chosenBack={chosenBack}>
                    <CardDragProvider>
                        <Seat name="Julcsi" opponent={julcsi} position="top" layout="portrait" />
                        <PlayingCard faceDown testID="yours" />
                        <PileArea deck={10} laidCards={[five]} burntCards={[five, five, five, five]} turnOf={null} username="me" />
                    </CardDragProvider>
                </CardSettingsProvider>
            </TableThemeProvider>
        </GestureHandlerRootView>,
    );

afterEach(() => resetLooksForTests());

describe('the card back on this device', () => {
    it("the back chosen in the Looks store on every face-down card: everyone's, the deck, the burnt heap", async () => {
        previewLooks({ cardBack: 'charcoal' });
        await table('blue');
        expect(backsShown()).toEqual(everywhere('charcoal'));
        // The burnt heap: your back, greyed.
        const heap = within(screen.getByTestId('burnt-heap')).getAllByTestId(/^card-back-/, HIDDEN);
        expect(heap.length).toBeGreaterThan(0);
        heap.forEach(art => expect(art.props.testID).toBe('card-back-charcoal-burnt'));
        // Julcsi's 4 in the hand + 3 face-down, yours, the deck: at least these.
        expect(screen.getAllByTestId('card-back-charcoal', HIDDEN).length).toBeGreaterThanOrEqual(9);
        // A back tells nothing: still just "Face-down card" to screen readers.
        expect(screen.getAllByLabelText('Face-down card').length).toBeGreaterThanOrEqual(7);
    });

    it("without a choice of your own: the room's colour everywhere", async () => {
        await table('blue');
        expect(backsShown()).toEqual(everywhere('blue'));
    });

    it('follows a new choice at once (e.g. picked mid-game), and "Same as the table" goes back to the room colour', async () => {
        await table('red');
        expect(backsShown()).toEqual(everywhere('red'));
        await act(async () => {
            previewLooks({ cardBack: 'hollandPub' });
        });
        expect(backsShown()).toEqual(everywhere('hollandPub'));
        await act(async () => {
            previewLooks({ cardBack: null });
        });
        expect(backsShown()).toEqual(everywhere('red'));
    });

    it('a preview may replace the choice (the dev table): a back, or none for the room colour', async () => {
        previewLooks({ cardBack: 'green' });
        await table('blue', 'hollandPub');
        expect(backsShown()).toEqual(everywhere('hollandPub'));
        await screen.unmount();
        await table('blue', null);
        expect(backsShown()).toEqual(everywhere('blue'));
    });

    it("an unknown room back (a newer server's) falls back to red", async () => {
        await render(
            <CardSettingsProvider settings={{ cardBack: 'rainbow' as never }}>
                <PlayingCard faceDown />
            </CardSettingsProvider>,
        );
        expect(screen.getByTestId('card-back-red', HIDDEN)).toBeTruthy();
    });
});

describe('tableCardBack', () => {
    it('your choice, else the room colour, else red; unknown ids are skipped', () => {
        expect(tableCardBack('charcoal', 'blue')).toBe('charcoal');
        expect(tableCardBack(null, 'blue')).toBe('blue');
        expect(tableCardBack(undefined, 'blue')).toBe('blue');
        expect(tableCardBack('sparkly-new-back', 'blue')).toBe('blue');
        expect(tableCardBack(null, 'rainbow')).toBe('red');
        expect(tableCardBack('constructor', undefined)).toBe('red');
    });
});
