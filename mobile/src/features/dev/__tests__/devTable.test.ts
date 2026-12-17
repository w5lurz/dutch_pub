import type { Game } from '@dutch-pub/shared';

import { BOT_NAMES, previewBackground, previewChosenBack, previewLamp, previewRoomBack, previewSkin, previewWinner, withMirror, withPileCounts, withPreviewParams, withWinner } from '../devTable';

const opponent = (hand: number, active = false) => ({ hand, table: 3, tableFlipped: [], active });
const game = (): Game => ({
    userCards: { hand: [], table: 3, tableFlipped: [] },
    active: true,
    opponents: { Julcsi: opponent(3), lacika: opponent(7), Bence: opponent(5) },
    deck: 21,
    laidCards: null,
    burntCards: null,
});

describe('dev table URL parameters', () => {
    it('fixes the lamp only for night or day', () => {
        expect(previewLamp('night')).toBe('night');
        expect(previewLamp('day')).toBe('day');
        expect(previewLamp(undefined)).toBeUndefined();
        expect(previewLamp('dark')).toBeUndefined();
    });

    it('empties the hands of the listed opponents only', () => {
        const { opponents } = withPreviewParams(game(), { empty: '0,2' });
        expect([opponents.Julcsi.hand, opponents.lacika.hand, opponents.Bence.hand]).toEqual([0, 7, 0]);
    });

    it('sets the opponents\' hand sizes in seat order, the empty ones still empty', () => {
        const { opponents } = withPreviewParams(game(), { hands: '23,,x', empty: '0' });
        expect([opponents.Julcsi.hand, opponents.lacika.hand, opponents.Bence.hand]).toEqual([0, 7, 5]);
        expect(withPreviewParams(game(), { hands: '2,23' }).opponents.lacika.hand).toBe(23);
    });

    it('ends the game for a winner: you or an opponent by index, holding no cards', () => {
        expect(previewWinner(game(), 'you')).toBe('test');
        expect(previewWinner(game(), '1')).toBe('lacika');
        expect([previewWinner(game(), '7'), previewWinner(game(), 'x'), previewWinner(game(), undefined)]).toEqual([null, null, null]);
        const won = withWinner(game(), '1');
        expect(won.opponents.lacika).toEqual({ hand: 0, table: 0, tableFlipped: [], active: false });
        expect(won.opponents.Julcsi.hand).toBe(3);
        expect(won.active).toBe(false);
        expect(withWinner(game(), 'you').userCards).toEqual({ hand: [], table: 0, tableFlipped: [] });
        expect(withWinner(game(), undefined)).toEqual(game());
    });

    it('calls the first opponent (by the third) and puts them on turn', () => {
        const called = withPreviewParams(game(), { call: 'other' });
        expect(called.call).toEqual({ by: 'Bence', target: 'Julcsi' });
        expect(called.active).toBe(false);
        expect(Object.entries(called.opponents).filter(([, o]) => o.active).map(([name]) => name)).toEqual(['Julcsi']);
    });

    it('calls you by the first opponent: your turn, nobody else on turn', () => {
        const called = withPreviewParams(game(), { call: 'you' });
        expect(called.call).toEqual({ by: 'Julcsi', target: 'test' });
        expect(called.active).toBe(true);
        expect(Object.values(called.opponents).some(o => o.active)).toBe(false);
    });

    it('gives the opponents the bots\' long names, in seat order, the call following them', () => {
        const named = withPreviewParams(game(), { names: 'bots', call: 'other', empty: '1' });
        expect(Object.keys(named.opponents)).toEqual(BOT_NAMES.slice(0, 3));
        expect(named.opponents[BOT_NAMES[1]].hand).toBe(0);
        expect(named.call).toEqual({ by: BOT_NAMES[2], target: BOT_NAMES[0] });
    });

    it('changes nothing for unknown values', () => {
        const plain = withPreviewParams(game(), { call: 'nobody', empty: '' });
        expect(plain.call).toBeUndefined();
        expect(plain.opponents).toEqual(game().opponents);
    });

    it('sets the looks: a table skin, the room back, the chosen back (unknown ids ignored)', () => {
        expect(previewSkin('felt')).toBe('felt');
        expect(previewSkin('disco')).toBeUndefined();
        expect(previewRoomBack('hollandPub')).toBe('hollandPub');
        expect(previewRoomBack(undefined)).toBe('red');
        expect(previewChosenBack('charcoal')).toBe('charcoal');
        // `none`: no choice (the room's colour); missing or unknown: the player's real choice.
        expect(previewChosenBack('none')).toBeNull();
        expect(previewChosenBack(undefined)).toBeUndefined();
        expect(previewChosenBack('nope')).toBeUndefined();
    });

    it('tries another table picture from a URL (both layouts, stretched); anything else: none', () => {
        expect(previewBackground('http://localhost:8098/table-felt-shaped')).toEqual({
            wide: { uri: 'http://localhost:8098/table-felt-shaped.jpg' },
            portrait: { uri: 'http://localhost:8098/table-felt-shaped-portrait.jpg' },
            fit: 'stretch',
        });
        expect(previewBackground(undefined)).toBeUndefined();
        expect(previewBackground('javascript:alert(1)')).toBeUndefined();
    });
});

describe('?mirror=', () => {
    it('puts 1 to 3 8s on a 7, or 8s alone; anything else changes nothing', () => {
        const values = (mirror?: string) => withMirror(game(), mirror).laidCards?.map(card => card.value);
        expect(values('2')).toEqual([0, 0, 7, 5, 4]);
        expect(withMirror(game(), '3').laidCards?.slice(0, 3).every(card => card.isMagicCard && card.name === 'Mirror')).toBe(true);
        expect(values('only')).toEqual([0, 0]);
        expect(values('4')).toBeUndefined();
        expect(values(undefined)).toBeUndefined();
    });
});

describe('?deck= and ?burnt=', () => {
    it('set how many cards are left in the deck and burnt; anything else changes nothing', () => {
        expect(withPileCounts(game(), { deck: '0' }).deck).toBe(0);
        expect(withPileCounts(game(), { burnt: '20' }).burntCards).toHaveLength(20);
        expect(withPileCounts({ ...game(), burntCards: [{ name: '3', value: 3, color: 'clubs' }] }, { burnt: '0' }).burntCards).toBeNull();
        expect(withPileCounts(game(), { deck: 'x', burnt: '-1' })).toEqual(game());
    });
});
