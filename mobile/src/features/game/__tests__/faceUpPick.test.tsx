import { fireEvent, render, screen } from '@testing-library/react-native';
import type { Game, TCard } from '@dutch-pub/shared';

import { withFaceUpPick } from '@/features/dev/devTable';

import { bigPickUp } from '../hooks/useBigPickUp';
import { faceUpChoice, faceUpLine } from '../logic/faceUpPick';
import { FaceUpPickSheet } from '../hud/FaceUpPickSheet';
import { Librarian } from '../shows/Librarian';
import { PickUpBanner } from '../shows/PickUpBanner';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

// The owner's rule (2026-12-12): an empty hand and no face-up card that fits: with the pile you
// also take the face-up card you would have played (which one, and one or all of a kind).
const card = (value: number, color = 'hearts', extra: Partial<TCard> = {}): TCard => ({ name: String(value), value, color, ...extra });
const queen = (color: string) => card(12, color, { name: 'Q' });
const queens = [queen('hearts'), queen('spades')];
const king = card(13, 'diamonds', { name: 'K' });

const stuck = (tableFlipped: TCard[], extra: Partial<Game> = {}): Game => ({
    userCards: { hand: [], tableFlipped, table: 3 },
    opponents: {},
    deck: 0,
    laidCards: [king],
    burntCards: null,
    active: true,
    faceUpPickUp: true,
    ...extra,
});

describe('faceUpChoice', () => {
    it('your face-up cards by value, the weakest first, when none fits and there is a choice', () => {
        const start = card(2, 'clubs', { name: 'Start Over', isMagicCard: true });
        const nine = card(9, 'hearts', { name: 'You lose', isTeaseCard: true });
        expect(faceUpChoice(stuck([queens[0], start, queens[1]], { laidCards: [nine] }))).toEqual([queens, [start]]);
        expect(faceUpChoice(stuck(queens))).toEqual([queens]);
    });

    it('nothing to choose otherwise', () => {
        // One card: the server takes it.
        expect(faceUpChoice(stuck([queens[0]]))).toBeNull();
        // A King fits.
        expect(faceUpChoice(stuck([queens[0], king]))).toBeNull();
        expect(faceUpChoice({ ...stuck(queens), userCards: { hand: [card(3)], tableFlipped: queens, table: 3 } })).toBeNull();
        expect(faceUpChoice(stuck(queens, { active: false }))).toBeNull();
        expect(faceUpChoice(stuck(queens, { pickedUp: { username: 'me', count: 1 } }))).toBeNull();
        // An older server.
        expect(faceUpChoice(stuck(queens, { faceUpPickUp: undefined }))).toBeNull();
        // The house rule: a 9 doesn't go on a magic card.
        const start = card(2, 'clubs', { name: 'Start Over', isMagicCard: true });
        const nines = [card(9, 'hearts', { name: 'You lose', isTeaseCard: true }), card(9, 'clubs', { name: 'You lose', isTeaseCard: true })];
        expect(faceUpChoice(stuck(nines, { laidCards: [start] }))).toBeNull();
        expect(faceUpChoice(stuck(nines, { laidCards: [start] }), { nineOnMagic: false })).toHaveLength(1);
    });
});

describe('FaceUpPickSheet', () => {
    it('a single card is taken with a tap; of a kind you choose one or all', async () => {
        const onPick = jest.fn();
        const five = card(5, 'clubs');
        await render(<FaceUpPickSheet visible groups={[[five], queens]} onPick={onPick} onClose={jest.fn()} />);
        expect(screen.getByText('Which card do you take?')).toBeTruthy();
        // No count to choose before a value is.
        expect(screen.queryByText('Take one')).toBeNull();
        await fireEvent.press(screen.getByRole('button', { name: 'Take 5' }));
        expect(onPick).toHaveBeenLastCalledWith([five]);
        await fireEvent.press(screen.getByRole('button', { name: '2 × Q, choose how many' }));
        await fireEvent.press(screen.getByText('Take one'));
        expect(onPick).toHaveBeenLastCalledWith([queens[0]]);
        await fireEvent.press(screen.getByText('Take both'));
        expect(onPick).toHaveBeenLastCalledWith(queens);
    });

    it('a single value (two Queens, as Márk): only how many', async () => {
        const onPick = jest.fn();
        const three = [...queens, queen('clubs')];
        await render(<FaceUpPickSheet visible groups={[three]} onPick={onPick} onClose={jest.fn()} />);
        await fireEvent.press(screen.getByText('Take all 3'));
        expect(onPick).toHaveBeenCalledWith(three);
    });

    it('can be closed without choosing (the pile is tapped again for it)', async () => {
        const onClose = jest.fn();
        await render(<FaceUpPickSheet visible groups={[queens]} onPick={jest.fn()} onClose={onClose} />);
        await fireEvent.press(screen.getAllByRole('button', { name: 'Close' })[0]);
        expect(onClose).toHaveBeenCalled();
    });
});

describe('everyone sees the face-up cards taken along', () => {
    it('a line under the count', () => {
        expect(faceUpLine([queens[0]])).toBe('+ Q from the table');
        expect(faceUpLine(queens)).toBe('+ 2 × Q from the table');
        expect(faceUpLine([card(10, 'clubs', { name: 'Clear all', isMagicCard: true })])).toBe('+ Clear all from the table');
        expect(faceUpLine(undefined)).toBeNull();
        expect(faceUpLine([])).toBeNull();
    });

    it('in the pick-up banner', async () => {
        await render(<PickUpBanner pickedUp={{ username: 'Márk', count: 3, faceUp: queens }} username="me" />);
        expect(screen.getByText('3 cards', { includeHiddenElements: true })).toBeTruthy();
        expect(screen.getByText('+ 2 × Q from the table', { includeHiddenElements: true })).toBeTruthy();
    });

    it('with the librarian (a big pile)', async () => {
        expect(bigPickUp({ username: 'Márk', count: 9, faceUp: queens })).toEqual({ name: 'Márk', count: 9, faceUp: queens });
        await render(<Librarian name="Márk" count={9} faceUp={faceUpLine(queens)} onDone={jest.fn()} />);
        expect(screen.getByText('+ 2 × Q from the table', { includeHiddenElements: true })).toBeTruthy();
    });
});

describe('the dev table (?faceUpPick=)', () => {
    const game: Game = { userCards: { hand: [card(3)], tableFlipped: [card(4)], table: 3 }, opponents: { Julcsi: { hand: 3, table: 3, tableFlipped: [], active: true } }, deck: 5, laidCards: null, burntCards: null };

    it('sets up the choice, or what the others see', () => {
        expect(faceUpChoice(withFaceUpPick(game, 'same'))).toEqual([queens]);
        expect(faceUpChoice(withFaceUpPick(game, 'mixed'))).toHaveLength(2);
        expect(withFaceUpPick(game, 'seen').pickedUp?.faceUp).toEqual(queens);
        expect(withFaceUpPick(game)).toBe(game);
    });
});
