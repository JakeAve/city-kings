// A city's own data. No DOM, no canvas, no Svelte: files, tools and the simulation all build on it.

/** Its size is in tiles. */
export type City = { width: number; height: number };

/** Counted from 0, starting at the top left. */
export type Tile = { col: number; row: number };

export const newCity = (): City => ({ width: 64, height: 64 });
