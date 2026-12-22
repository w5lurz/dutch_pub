import { describe, expect, it } from 'vitest';
import {
    CARD_BACK_IDS,
    CARD_BACK_UNLOCKS,
    CLOSED_TEST_LOOKS,
    inSeason,
    isCardBackId,
    isTableSkinId,
    isUnlocked,
    lookRules,
    TABLE_SKIN_IDS,
    TABLE_SKIN_UNLOCKS,
    unlockedLooks,
    unlockProgress,
    type LookItemId,
    type LooksProgress,
} from './looks';

const progress = (games: number, friendGames = 0, allFree = false) => ({ games, friendGames, allFree });

// The rules are tested on their own: any look will do.
const ITEM: LookItemId = 'table:felt';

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
        expect(isUnlocked(ITEM, 'default', progress(0))).toBe(true);
        expect(isUnlocked(ITEM, { games: 10 }, progress(9))).toBe(false);
        expect(isUnlocked(ITEM, { games: 10 }, progress(10))).toBe(true);
        expect(isUnlocked(ITEM, 'paid', progress(100, 100))).toBe(false);
        expect(isUnlocked(ITEM, { season: 'winter', friendGames: 3 }, progress(50, 2))).toBe(false);
        expect(isUnlocked(ITEM, { season: 'winter', friendGames: 3 }, progress(3, 3))).toBe(true);
    });

    it('unlocks every look while all looks are free (the closed test)', () => {
        for (const rule of ['default', 'paid', { games: 10 }, { games: 1000 }, { season: 'winter', friendGames: 3 }] as const) {
            expect(isUnlocked(ITEM, rule, progress(0, 0, true))).toBe(true);
        }
    });

    it('counts progress, capped at the goal', () => {
        expect(unlockProgress(ITEM, { games: 10 }, progress(3))).toEqual({ done: 3, needed: 10 });
        expect(unlockProgress(ITEM, { games: 10 }, progress(25))).toEqual({ done: 10, needed: 10 });
        expect(unlockProgress(ITEM, { season: 'winter', friendGames: 3 }, progress(9, 1))).toEqual({ done: 1, needed: 3 });
        expect(unlockProgress(ITEM, 'paid', progress(1))).toBeNull();
        expect(unlockProgress(ITEM, 'default', progress(1))).toBeNull();
    });

    it('lists unlocked looks; without progress only the defaults', () => {
        expect(unlockedLooks(null)).toEqual({ tables: ['garden'], backs: ['red', 'blue'] });
        expect(unlockedLooks(progress(3))).toEqual({ tables: ['garden'], backs: ['red', 'blue'] });
        // 10 games: the kitchen oilcloth and the Holland Pub back; the paid looks only while everything is free.
        expect(unlockedLooks(progress(10))).toEqual({ tables: ['garden', 'oilcloth'], backs: ['red', 'blue', 'hollandPub'] });
        expect(unlockedLooks(progress(500, 50))).toEqual({ tables: ['garden', 'oilcloth'], backs: ['red', 'blue', 'hollandPub'] });
        // All free (the closed test): everything, also with no games at all.
        expect(unlockedLooks(progress(0, 0, true))).toEqual({ tables: [...TABLE_SKIN_IDS], backs: [...CARD_BACK_IDS] });
        expect(unlockedLooks(progress(10, 0, true))).toEqual({ tables: [...TABLE_SKIN_IDS], backs: [...CARD_BACK_IDS] });
    });

    it('unlocks what a player owns, whatever its rule', () => {
        const owner: LooksProgress = { ...progress(0), owned: ['table:pubWood', 'back:green'] };
        expect(isUnlocked('table:pubWood', 'paid', owner)).toBe(true);
        expect(isUnlocked('table:oilclothFlowers', 'paid', owner)).toBe(false);
        expect(isUnlocked('back:green', { games: 10 }, owner)).toBe(true);
        // The same name as another kind of look is not that look.
        expect(isUnlocked('table:felt', { games: 10 }, { ...progress(0), owned: ['back:green'] })).toBe(false);
        expect(unlockedLooks(owner)).toEqual({ tables: ['garden', 'pubWood'], backs: ['red', 'blue', 'green'] });
        // A tester owns everything from the closed test.
        expect(unlockedLooks({ ...progress(0), owned: [...CLOSED_TEST_LOOKS] })).toEqual({
            tables: ['garden', 'felt', 'oilcloth', 'oilclothFlowers', 'pubWood'],
            backs: ['red', 'blue', 'green', 'charcoal', 'hollandPub'],
        });
    });

    it('counts each look by its own number, or by all games when the server sends none', () => {
        const rule = { games: 10, released: '2027-02-01' };
        const veteran: LooksProgress = { ...progress(40), counts: { 'table:felt': 4 } };
        expect(isUnlocked('table:felt', rule, veteran)).toBe(false);
        expect(unlockProgress('table:felt', rule, veteran)).toEqual({ done: 4, needed: 10 });
        expect(unlockProgress('table:felt', rule, { ...progress(40), counts: { 'table:felt': 0 } })).toEqual({ done: 0, needed: 10 });
        expect(isUnlocked('table:oilcloth', { games: 10 }, veteran)).toBe(true);
        expect(unlockProgress('back:green', { season: 'winter', friendGames: 3 }, { ...progress(40, 9), counts: { 'back:green': 1 } })).toEqual({
            done: 1,
            needed: 3,
        });
    });

    it('keeps the list of closed test looks as it was', () => {
        // Frozen: a look added later must not be in it (testers get it by its rule like everyone).
        expect(CLOSED_TEST_LOOKS).toEqual([
            'table:garden',
            'table:felt',
            'table:oilcloth',
            'table:oilclothFlowers',
            'table:pubWood',
            'back:red',
            'back:blue',
            'back:green',
            'back:charcoal',
            'back:hollandPub',
        ]);
    });

    it('has a release day on every counted look added after the closed test', () => {
        const items = lookRules().map(look => look.item);
        expect(new Set(items).size).toBe(items.length);
        expect(items).toHaveLength(TABLE_SKIN_IDS.length + CARD_BACK_IDS.length);
        for (const { item, rule } of lookRules()) {
            // Saved in user_items.item (VARCHAR(48)).
            expect(item.length).toBeLessThanOrEqual(48);
            if (typeof rule === 'string') continue;
            if (!CLOSED_TEST_LOOKS.includes(item)) expect(rule.released, `${item} needs a release day`).toBeDefined();
            if (rule.released !== undefined) {
                expect(rule.released).toMatch(/^\d{4}-\d{2}-\d{2}$/);
                expect(Number.isNaN(Date.parse(rule.released))).toBe(false);
            }
        }
    });

    it('earns only the kitchen oilcloth and the Holland Pub back by playing; the rest is default or paid', () => {
        expect(TABLE_SKIN_UNLOCKS).toEqual({ garden: 'default', felt: 'paid', oilcloth: { games: 10 }, oilclothFlowers: 'paid', pubWood: 'paid' });
        expect(CARD_BACK_UNLOCKS).toEqual({ red: 'default', blue: 'default', green: 'paid', charcoal: 'paid', hollandPub: { games: 10 } });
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
