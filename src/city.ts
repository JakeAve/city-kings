// A city's own data. No DOM, no canvas, no Svelte: files, tools and the simulation all build on it.

import { START_FUNDS, USUAL_TAX } from "./balance";

/** What is on a tile, always exactly one of these. */
export type Land = "empty" | "road" | "homes" | "shops" | "works" | "park";

/** Land that buildings grow on. */
export const ZONES = ["homes", "shops", "works"] as const;
export type Zone = (typeof ZONES)[number];
export const isZone = (land: Land): land is Zone =>
  land !== "empty" && land !== "road" && land !== "park";

/** What this month has come to so far, all whole numbers. */
export type Counts = {
  /** For each zone, every day's people or jobs times that day's tax rate, added up. */
  homes: number;
  shops: number;
  works: number;
  /** Every day's lots of road, added up. */
  roads: number;
  /** The same for parks. */
  parks: number;
  /** Dollars spent on building, less what undo gave back. */
  building: number;
};

/** A month in dollars, line by line: above 0 for what came in, below for what went out. */
export type Bill = {
  homes: number;
  shops: number;
  works: number;
  grant: number;
  roads: number;
  parks: number;
  building: number;
  /** Upkeep the city didn't have to pay, because it already owed the most it can. */
  letOff: number;
};

export type Money = {
  /** In dollars. Below 0 the city is in debt. */
  funds: number;
  /** The tax rate, in percent. */
  tax: number;
  month: Counts;
  /** The last whole month, or null before the first has ended. */
  last: Bill | null;
};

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
  /** How big the building on each tile is, in the same order: 0 for none, up to `BIGGEST`. Only zones have them. */
  sizes: number[];
  /** Days since the city began. */
  day: number;
  money: Money;
};

/** Counted from 0, starting at the top left. */
export type Tile = { col: number; row: number };

export const emptyLand = (width: number, height: number): Land[] =>
  Array<Land>(width * height).fill("empty");

export const noBuildings = (width: number, height: number): number[] =>
  Array<number>(width * height).fill(0);

export const newMoney = (): Money => ({
  funds: START_FUNDS,
  tax: USUAL_TAX,
  month: { homes: 0, shops: 0, works: 0, roads: 0, parks: 0, building: 0 },
  last: null,
});

export const newCity = (name: string): City => ({
  name,
  seed: Math.floor(Math.random() * 2 ** 32),
  width: 64,
  height: 64,
  tiles: emptyLand(64, 64),
  sizes: noBuildings(64, 64),
  day: 0,
  money: newMoney(),
});
