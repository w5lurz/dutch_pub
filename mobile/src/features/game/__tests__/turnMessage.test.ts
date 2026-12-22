import type { TCard } from '@dutch-pub/shared';

import { activeCall, turnMessage, type TurnState } from '../logic/turnMessage';

const card = (value: number, name = String(value)): TCard => ({ name, value, color: 'hearts' });

/** You are Anna; it is Bori's turn unless a case says otherwise. */
const state = (overrides: Partial<TurnState> = {}): TurnState => ({ turnOf: 'Bori', username: 'Anna', ...overrides });

describe('turnMessage', () => {
    it('says who picked up the pile', () => {
        expect(turnMessage(state({ pickedUp: { username: 'Anna', count: 5 } }))).toBe('You picked up the pile');
        expect(turnMessage(state({ pickedUp: { username: 'Bori', count: 5 } }))).toBe('Bori picked up the pile');
    });

    it('says whose blind card does not fit', () => {
        expect(turnMessage(state({ turnOf: null, blindMiss: { username: 'Anna', card: card(4) } }))).toBe("Your blind 4 doesn't fit! Picking up…");
        expect(turnMessage(state({ blindMiss: { username: 'Bori', card: card(4) } }))).toBe("Bori's blind 4 doesn't fit! Picking up…");
    });

    it('asks for another card of the top value', () => {
        expect(turnMessage(state({ addOn: card(9) }))).toBe('Another 9? Lay it now, quick!');
    });

    it("says an Ace's call while the called player is on turn", () => {
        const youCalled = state({ turnOf: 'Bori', call: { by: 'Anna', target: 'Bori' } });
        expect(turnMessage(youCalled)).toBe('You called Bori: a magic card or pick up!');
        const calledYou = state({ turnOf: null, call: { by: 'Bori', target: 'Anna' } });
        expect(turnMessage(calledYou)).toBe('Bori called you: a magic card or pick up!');
        const called = state({ turnOf: 'Csilla', call: { by: 'Bori', target: 'Csilla' } });
        expect(turnMessage(called)).toBe('Bori → Csilla: a magic card or pick up!');
    });

    it('asks you to tap the pile when nothing fits', () => {
        expect(turnMessage(state({ turnOf: null, pickUp: true }))).toBe('Nothing fits – tap to pick up the pile');
    });

    it('says whose turn it is', () => {
        expect(turnMessage(state({ turnOf: null }))).toBe('Your turn');
        expect(turnMessage(state({ turnOf: 'Bori' }))).toBe("Bori's turn");
        expect(turnMessage(state({ turnOf: undefined }))).toBe('Waiting…');
    });

    it('says the most pressing thing first', () => {
        const everything = state({
            turnOf: null,
            pickedUp: { username: 'Bori', count: 3 },
            blindMiss: { username: 'Bori', card: card(4) },
            addOn: card(9),
            call: { by: 'Bori', target: 'Anna' },
            pickUp: true,
        });
        expect(turnMessage(everything)).toBe('Bori picked up the pile');
        expect(turnMessage({ ...everything, pickedUp: null })).toBe("Bori's blind 4 doesn't fit! Picking up…");
        expect(turnMessage({ ...everything, pickedUp: null, blindMiss: null })).toBe('Another 9? Lay it now, quick!');
        expect(turnMessage({ ...everything, pickedUp: null, blindMiss: null, addOn: null })).toBe('Bori called you: a magic card or pick up!');
        expect(turnMessage({ ...everything, pickedUp: null, blindMiss: null, addOn: null, call: null })).toBe('Nothing fits – tap to pick up the pile');
    });

    it("says whose turn it is once the called player's turn is over", () => {
        expect(turnMessage(state({ turnOf: 'Csilla', call: { by: 'Anna', target: 'Bori' } }))).toBe("Csilla's turn");
        expect(turnMessage(state({ turnOf: null, call: { by: 'Bori', target: 'Csilla' } }))).toBe('Your turn');
    });
});

describe('activeCall', () => {
    const call = { by: 'Bori', target: 'Anna' };

    it('is the call while the called player is on turn', () => {
        expect(activeCall(state({ turnOf: null, call }))).toBe(call);
        expect(activeCall(state({ turnOf: 'Csilla', call: { by: 'Anna', target: 'Csilla' } }))).toEqual({ by: 'Anna', target: 'Csilla' });
    });

    it('is over once someone else is on turn, or while a blind card is picked up', () => {
        expect(activeCall(state({ turnOf: 'Bori', call }))).toBeNull();
        expect(activeCall(state({ turnOf: null, call, blindMiss: { username: 'Anna', card: card(4) } }))).toBeNull();
        expect(activeCall(state({ turnOf: null }))).toBeNull();
    });
});
