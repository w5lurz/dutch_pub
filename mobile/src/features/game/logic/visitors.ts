/**
 * Life around the table by day (UI-PLAN "Later: table life"): now and then a bee buzzes
 * across, or a butterfly drifts over; very rarely a red or blue frisbee flies over the table.
 */
export type VisitorKind = 'bee' | 'butterfly' | 'frisbee';

/** Chance of a frisbee per visit (otherwise a bee or a butterfly, about half each). */
const FRISBEE_CHANCE = 0.06;

/** Which visitor comes, from a random number in [0, 1). */
export function pickVisitor(random: number): VisitorKind {
    if (random < FRISBEE_CHANCE) return 'frisbee';
    return random < FRISBEE_CHANCE + (1 - FRISBEE_CHANCE) / 2 ? 'bee' : 'butterfly';
}
