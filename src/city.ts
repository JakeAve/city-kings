// A city's own data. No DOM, no canvas, no Svelte: files, tools and the simulation all build on it.

import { PLANTS, SIDES, START_FUNDS, STATION_UPKEEP, USUAL_TAX } from "./balance";

/** What is on a tile, always exactly one of these. */
export type Land = "empty" | Road | "homes" | "shops" | "works" | "park" | Big;

/** Land that buildings grow on. */
export const ZONES = ["homes", "shops", "works"] as const;
export type Zone = (typeof ZONES)[number];
export const isZone = (land: Land): land is Zone =>
  land === "homes" || land === "shops" || land === "works";

/** What joins lots up. A main road does all that a road does, and carries more. */
export type Road = "road" | "main";
export const isRoad = (land: string): land is Road => land === "road" || land === "main";

/** Buildings that cover several lots. */
export type Big = keyof typeof SIDES;
export const isBig = (land: string): land is Big => land in SIDES;
/** Those that make power. */
export type Plant = keyof typeof PLANTS;
export const isPlant = (land: string): land is Plant => land in PLANTS;
/** Those that look after the lots around them. */
export const STATIONS = ["police", "fire"] as const satisfies (keyof typeof STATION_UPKEEP)[];
export type Station = (typeof STATIONS)[number];
export const isStation = (land: string): land is Station => land in STATION_UPKEEP;

/** What this month has come to so far, all whole numbers. */
export type Counts = {
  /** For each zone, every day's people or jobs times that day's tax rate, added up. */
  homes: number;
  shops: number;
  works: number;
  /** Every day's lots of road, added up. Each lot of main road counts as `MAIN_ROAD` of them. */
  roads: number;
  /** The same for parks. */
  parks: number;
  /** Every day's upkeep for plants, in dollars a month, added up. */
  power: number;
  /** The same for police and fire stations. */
  stations: number;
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
  power: number;
  stations: number;
  building: number;
  /** Upkeep the city didn't have to pay, because it already owed the most it can. */
  letOff: number;
};

export type Money = {
  /** In dollars. Below 0 the city is in debt. */
  funds: number;
  /** The tax rate, in percent. */
  tax: number;
  /** Whether the city still has its free coal plant to build. Every city gets one, once. */
  freePlant: boolean;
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
  /** The fire burning now: how many more days, and every lot it has reached. */
  fire: { left: number; lots: number[] } | null;
};

/** Counted from 0, starting at the top left. */
export type Tile = { col: number; row: number };

/** Every tile from one corner to the other, both included. */
export type Area = { left: number; top: number; right: number; bottom: number };

export const isIn = ({ left, top, right, bottom }: Area, col: number, row: number) =>
  col >= left && col <= right && row >= top && row <= bottom;

/** One building that covers several lots, and where it stands. */
export type Building = Area & { kind: Big };

/**
 * Finds every building that covers several lots, or gives null if one isn't whole. `tiles` only says what kind stands
 * on each lot, and that is enough even where two of a kind touch: reading row by row, the first lot not yet part of a
 * building has to be the top left of the next one.
 */
export function bigBuildings({
  tiles,
  width,
  height,
}: Pick<City, "tiles" | "width" | "height">): Building[] | null {
  const found: Building[] = [];
  const taken = new Set<number>();
  for (let at = 0; at < tiles.length; at++) {
    const kind = tiles[at]!;
    // Most lots are one of these, and asking about them first saves a big map a lot of time.
    if (isRoad(kind) || kind === "empty" || isZone(kind)) continue;
    if (!isBig(kind) || taken.has(at)) continue;
    const left = at % width;
    const top = (at - left) / width;
    const [right, bottom] = [left + SIDES[kind] - 1, top + SIDES[kind] - 1];
    if (right >= width || bottom >= height) return null;
    for (let row = top; row <= bottom; row++)
      for (let col = left; col <= right; col++) {
        const part = row * width + col;
        if (tiles[part] !== kind || taken.has(part)) return null;
        taken.add(part);
      }
    found.push({ kind, left, top, right, bottom });
  }
  return found;
}

/** The buildings covering several lots that have any lot in this area. */
export const bigIn = (city: City, area: Area): Building[] =>
  bigBuildings(city)!.filter(
    ({ left, top, right, bottom }) =>
      left <= area.right && right >= area.left && top <= area.bottom && bottom >= area.top,
  );

export const emptyLand = (width: number, height: number): Land[] =>
  Array<Land>(width * height).fill("empty");

export const noBuildings = (width: number, height: number): number[] =>
  Array<number>(width * height).fill(0);

export const newMoney = (): Money => ({
  funds: START_FUNDS,
  tax: USUAL_TAX,
  freePlant: true,
  month: { homes: 0, shops: 0, works: 0, roads: 0, parks: 0, power: 0, stations: 0, building: 0 },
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
  fire: null,
});
