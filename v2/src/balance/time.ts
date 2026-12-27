/** The simulation moves in ticks. A step visits every tile once and is a quarter of a month. */
export const TICKS_IN_STEP = 16;
export const STEPS_IN_MONTH = 4;
export const MONTHS_IN_YEAR = 12;
export const STEPS_IN_YEAR = STEPS_IN_MONTH * MONTHS_IN_YEAR;
export const START_YEAR = 1900;

/** Ticks in a real second when paused, and at each speed. A year takes 96, 48, 19 or 5 seconds. */
export const SPEEDS = [0, 8, 16, 40, 160] as const;
