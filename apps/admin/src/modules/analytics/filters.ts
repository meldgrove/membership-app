/** Months the analytics can look back. */
export const PERIODS = [3, 6, 12] as const;
export type Period = (typeof PERIODS)[number];
