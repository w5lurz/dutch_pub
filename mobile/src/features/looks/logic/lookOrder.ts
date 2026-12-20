import type { UnlockRule } from '@dutch-pub/shared';

/**
 * Where a look stands in the store (the owner's order): the player's own first (default, owned or
 * earned), then the ones still to earn by playing, then the paid ones.
 */
export function lookGroup(unlocked: boolean, rule: UnlockRule): number {
    if (unlocked) return 0;
    return rule === 'paid' ? 2 : 1;
}

/** `looks` by `lookGroup`, keeping the registry's order within a group. */
export function sortLooks<T>(looks: readonly T[], group: (look: T) => number): T[] {
    return looks
        .map((look, index) => ({ look, index, group: group(look) }))
        .sort((a, b) => a.group - b.group || a.index - b.index)
        .map(entry => entry.look);
}
