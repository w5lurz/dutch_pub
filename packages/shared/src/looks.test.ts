import { describe, expect, it } from 'vitest';
import {
    CARD_BACK_IDS,
    CARD_BACK_UNLOCKS,
    inSeason,
    isCardBackId,
    isTableSkinId,
    isUnlocked,
    TABLE_SKIN_IDS,
    TABLE_SKIN_UNLOCKS,
    unlockedLooks,
    unlockProgress,
} from './looks';

const progress = (games: number, friendGames = 0, allFree = false) => ({ games, friendGames, allFree });

describe('looks', () => {
    it('has unique ids, the defaults first, and a rule for each', () => {
        expect(new Set(TABLE_SKIN_IDS).size).toBe(TABLE_SKIN_IDS.length);
        expect(new Set(CARD_BACK_IDS).size).toBe(CARD_BACK_IDS.length);
        expect(TABLE_SKIN_IDS[0]).toBe('garden');
        expect(CARD_BACK_IDS.slice(0, 2)).toEqual(['red', 'blue']);
        expect(Object.keys(TABLE_SKIN_UNLOCKS).sort()).toEqual([...TABLE_SKIN_IDS].sort());
        expect(Object.keys(CARD_BACK_UNLOCKS).sort()).toEqual([...CARD_BACK_IDS].sort());
    });

    it('validates ids', () => {
        expect(isTableSkinId('felt')).toBe(true);
        expect(isTableSkinId('red')).toBe(false);
        expect(isCardBackId('hollandPub')).toBe(true);
        expect(isCardBackId('felt')).toBe(false);
        for (const bad of [null, undefined, 3, '', 'constructor', 'toString']) {
            expect(isTableSkinId(bad)).toBe(false);
            expect(isCardBackId(bad)).toBe(false);
        }
    });

    it('unlocks by rule', () => {
        expect(isUnlocked('default', progress(0))).toBe(true);
        expect(isUnlocked({ games: 10 }, progress(9))).toBe(false);
        expect(isUnlocked({ games: 10 }, progress(10))).toBe(true);
        expect(isUnlocked('paid', progress(100, 100))).toBe(false);
        expect(isUnlocked({ season: 'winter', friendGames: 3 }, progress(50, 2))).toBe(false);
        expect(isUnlocked({ season: 'winter', friendGames: 3 }, progress(3, 3))).toBe(true);
    });

    it('unlocks every look while all looks are free (the closed test)', () => {
        for (const rule of ['default', 'paid', { games: 10 }, { games: 1000 }, { season: 'winter', friendGames: 3 }] as const) {
            expect(isUnlocked(rule, progress(0, 0, true))).toBe(true);
        }
    });

    it('counts progress, capped at the goal', () => {
        expect(unlockProgress({ games: 10 }, progress(3))).toEqual({ done: 3, needed: 10 });
        expect(unlockProgress({ games: 10 }, progress(25))).toEqual({ done: 10, needed: 10 });
        expect(unlockProgress({ season: 'winter', friendGames: 3 }, progress(9, 1))).toEqual({ done: 1, needed: 3 });
        expect(unlockProgress('paid', progress(1))).toBeNull();
        expect(unlockProgress('default', progress(1))).toBeNull();
    });

    it('lists unlocked looks; without progress only the defaults', () => {
        expect(unlockedLooks(null)).toEqual({ tables: ['garden'], backs: ['red', 'blue'] });
        expect(unlockedLooks(progress(3))).toEqual({ tables: ['garden'], backs: ['red', 'blue'] });
        // 10 games: the first release; the paid looks only while everything is free.
        expect(unlockedLooks(progress(10))).toEqual({ tables: ['garden', 'felt', 'oilcloth'], backs: [...CARD_BACK_IDS] });
        expect(unlockedLooks(progress(500, 50))).toEqual({ tables: ['garden', 'felt', 'oilcloth'], backs: [...CARD_BACK_IDS] });
        // All free (the closed test): everything, also with no games at all.
        expect(unlockedLooks(progress(0, 0, true))).toEqual({ tables: [...TABLE_SKIN_IDS], backs: [...CARD_BACK_IDS] });
        expect(unlockedLooks(progress(10, 0, true))).toEqual({ tables: [...TABLE_SKIN_IDS], backs: [...CARD_BACK_IDS] });
    });

    it('flags every look after the first release as paid', () => {
        const firstRelease = ['garden', 'felt', 'oilcloth'];
        for (const id of TABLE_SKIN_IDS.filter(id => !firstRelease.includes(id))) expect(TABLE_SKIN_UNLOCKS[id]).toBe('paid');
        expect(TABLE_SKIN_UNLOCKS.oilclothFlowers).toBe('paid');
        expect(TABLE_SKIN_UNLOCKS.pubWood).toBe('paid');
        // Ids are saved in user_profiles.table_skin (VARCHAR(32)).
        for (const id of TABLE_SKIN_IDS) expect(id.length).toBeLessThanOrEqual(32);
    });

    it('knows the seasons, also across the new year', () => {
        expect(inSeason('winter', new Date(2026, 11, 1))).toBe(true);
        expect(inSeason('winter', new Date(2027, 0, 15))).toBe(true);
        expect(inSeason('winter', new Date(2027, 1, 28))).toBe(true);
        expect(inSeason('winter', new Date(2027, 2, 1))).toBe(false);
        expect(inSeason('winter', new Date(2026, 10, 30))).toBe(false);
    });
});
