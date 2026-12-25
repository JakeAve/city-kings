// A city's own data. No DOM, no canvas, no Svelte: files, tools and the simulation all build on it.

export type City = {
  name: string;
  /** Picks what chance decides, so the same seed and the same actions give the same city. */
  seed: number;
  /** In tiles. */
  width: number;
  height: number;
};

/** Counted from 0, starting at the top left. */
export type Tile = { col: number; row: number };

export const newCity = (name: string): City => ({
  name,
  seed: Math.floor(Math.random() * 2 ** 32),
  width: 64,
  height: 64,
});
