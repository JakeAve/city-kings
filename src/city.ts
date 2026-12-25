// A city's own data. No DOM, no canvas, no Svelte: files, tools and the simulation all build on it.

/** What is on a tile, always exactly one of these. */
export type Land = "empty" | "road" | "homes" | "shops" | "works";

export type City = {
  name: string;
  /** Picks what chance decides, so the same seed and the same actions give the same city. */
  seed: number;
  /** In tiles. */
  width: number;
  height: number;
  /**
   * What the player put on each tile, row by row: index `row * width + col`. Anything else a tile needs to
   * know goes in a list of its own.
   */
  tiles: Land[];
};

/** Counted from 0, starting at the top left. */
export type Tile = { col: number; row: number };

export const emptyLand = (width: number, height: number): Land[] =>
  Array<Land>(width * height).fill("empty");

export const newCity = (name: string): City => ({
  name,
  seed: Math.floor(Math.random() * 2 ** 32),
  width: 64,
  height: 64,
  tiles: emptyLand(64, 64),
});
