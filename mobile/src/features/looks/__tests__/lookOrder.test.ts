import type { UnlockRule } from '@dutch-pub/shared';

import { lookGroup, sortLooks } from '../logic/lookOrder';

type Look = { id: string; unlocked: boolean; rule: UnlockRule };

const order = (looks: Look[]) => sortLooks(looks, look => lookGroup(look.unlocked, look.rule)).map(look => look.id);

describe('look order in the store', () => {
    test('the player’s own first, then the ones earned by playing, then the paid ones', () => {
        expect(
            order([
                { id: 'paid', unlocked: false, rule: 'paid' },
                { id: 'earn', unlocked: false, rule: { games: 10 } },
                { id: 'default', unlocked: true, rule: 'default' },
                { id: 'season', unlocked: false, rule: { season: 'winter', friendGames: 5 } },
                { id: 'ownedPaid', unlocked: true, rule: 'paid' },
                { id: 'earned', unlocked: true, rule: { games: 10 } },
            ]),
        ).toEqual(['default', 'ownedPaid', 'earned', 'earn', 'season', 'paid']);
    });

    test('everything unlocked (the closed test) keeps the registry order', () => {
        const looks: Look[] = [
            { id: 'a', unlocked: true, rule: 'default' },
            { id: 'b', unlocked: true, rule: 'paid' },
            { id: 'c', unlocked: true, rule: { games: 10 } },
        ];
        expect(order(looks)).toEqual(['a', 'b', 'c']);
    });
});
