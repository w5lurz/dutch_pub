/** A range of numbers, e.g. a delay in ms. */
export type Range = { min: number; max: number };

/** A random number in [min, max). */
export const between = ({ min, max }: Range) => min + Math.random() * (max - min);
