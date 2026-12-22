import type { TCard } from '@dutch-pub/shared';

import { checkLay, LAY_REFUSAL_TOAST, type LayCheckInput } from '../logic/layCheck';

const card = (value: number, color = 'hearts'): TCard => ({ name: String(value), value, color });

const input = (overrides: Partial<LayCheckInput> = {}): LayCheckInput => ({
    card: card(5),
    phase: 'play',
    mayAct: true,
    active: true,
    addOn: null,
    touchable: true,
    laidCards: [card(4)],
    rules: {},
    ...overrides,
});

describe('checkLay', () => {
    it('lets a fitting card through, alone', () => {
        expect(checkLay(input())).toEqual({ ok: true, first: card(5), several: null });
    });

    it('lets several cards of the same value through, the first one leading', () => {
        const fives = [card(5), card(5, 'spades')];
        expect(checkLay(input({ card: fives }))).toEqual({ ok: true, first: fives[0], several: fives });
    });

    it('lets a face-down card (an index) through, whatever the pile', () => {
        expect(checkLay(input({ card: 2, laidCards: [card(12)] }))).toEqual({ ok: true, first: 2, several: null });
    });

    it('refuses during the swap phase before anything else', () => {
        expect(checkLay(input({ phase: 'swap', mayAct: false, active: false }))).toEqual({ ok: false, refusal: 'swapFirst' });
    });

    it('refuses silently while the table takes no moves', () => {
        expect(checkLay(input({ mayAct: false }))).toEqual({ ok: false, refusal: 'busy' });
        expect(LAY_REFUSAL_TOAST.busy).toBeNull();
    });

    it('refuses several cards of different values, or none', () => {
        expect(checkLay(input({ card: [card(5), card(6)] }))).toEqual({ ok: false, refusal: 'sameValue' });
        expect(checkLay(input({ card: [] }))).toEqual({ ok: false, refusal: 'sameValue' });
    });

    it('refuses out of turn', () => {
        expect(checkLay(input({ active: false }))).toEqual({ ok: false, refusal: 'notYourTurn' });
    });

    it('lets an add-on through out of turn, even if it would not fit the pile', () => {
        expect(checkLay(input({ active: false, addOn: 5, laidCards: [card(12)] }))).toMatchObject({ ok: true });
        expect(checkLay(input({ active: false, addOn: 5, card: [card(5), card(5, 'clubs')], laidCards: [card(12)] }))).toMatchObject({ ok: true });
    });

    it('refuses an add-on of another value, and a face-down card as an add-on', () => {
        expect(checkLay(input({ active: false, addOn: 7 }))).toEqual({ ok: false, refusal: 'notYourTurn' });
        expect(checkLay(input({ active: false, addOn: 5, card: 0 }))).toEqual({ ok: false, refusal: 'notYourTurn' });
    });

    it('refuses a card that may not be touched now', () => {
        expect(checkLay(input({ touchable: false }))).toEqual({ ok: false, refusal: 'cannotPlace' });
    });

    it('refuses a card that does not fit the pile', () => {
        expect(checkLay(input({ laidCards: [card(12)] }))).toEqual({ ok: false, refusal: 'cannotLay' });
    });

    it('has a toast for every refusal the player should hear about', () => {
        expect(LAY_REFUSAL_TOAST.cannotLay).toEqual({ type: 'sad', key: 'server.cannotLay' });
        expect(LAY_REFUSAL_TOAST.notYourTurn).toEqual({ type: 'warning', key: 'game.toast.notYourTurnYet' });
    });
});
