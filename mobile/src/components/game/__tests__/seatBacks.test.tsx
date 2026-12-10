import { render, screen } from '@testing-library/react-native';
import type { Opponent } from '@dutch-pub/shared';

import { CardSettingsProvider, SeatCardBack } from '../cardSettings';
import { PlayingCard } from '../PlayingCard';
import { Seat } from '../Seat';

// The art is decoration, hidden from screen readers (the card carries the label).
const HIDDEN = { includeHiddenElements: true };

const julcsi: Opponent = { hand: 4, table: 3, tableFlipped: [{ name: '5', value: 5, color: 'hearts' }], active: false };

describe("a player's own card back", () => {
    it('draws their hand and face-down cards with it; the deck keeps the room back', async () => {
        await render(
            <CardSettingsProvider settings={{ cardBack: 'blue' }}>
                <SeatCardBack back="hollandPub">
                    <Seat name="Julcsi" opponent={julcsi} position="top" layout="portrait" />
                </SeatCardBack>
                {/* The deck, outside any seat. */}
                <PlayingCard faceDown testID="deck" />
            </CardSettingsProvider>,
        );
        // 4 in the hand + 3 face-down on the table: all hers, all Holland Pub.
        expect(screen.getAllByTestId('card-back-hollandPub', HIDDEN)).toHaveLength(7);
        expect(screen.getAllByTestId('card-back-blue', HIDDEN)).toHaveLength(1);
        // A back tells nothing: still just "Face-down card" to screen readers.
        expect(screen.getAllByLabelText('Face-down card').length).toBeGreaterThanOrEqual(7);
    });

    it('without a known back of their own (guest, bot, older server or app) the room back', async () => {
        await render(
            <CardSettingsProvider settings={{ cardBack: 'blue' }}>
                <SeatCardBack back={null}>
                    <PlayingCard faceDown />
                </SeatCardBack>
                <SeatCardBack back="sparkly-new-back">
                    <PlayingCard faceDown />
                </SeatCardBack>
                <SeatCardBack>
                    <PlayingCard faceDown />
                </SeatCardBack>
            </CardSettingsProvider>,
        );
        expect(screen.getAllByTestId('card-back-blue', HIDDEN)).toHaveLength(3);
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
