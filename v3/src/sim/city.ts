import { MAP, type RuleChanges } from "../balance";
import type { Trips } from "./trips";
import type { Turns } from "./turns";

export const WEEKS_A_MONTH = 4;

export interface MapSize {
  width: number;
  height: number;
}
/**
 * The size of the map that is worked on now. Each city has its own, and `worldOf` switches to it, so nothing has to pass
 * it along. `useMap` is only needed before working with tiles without a city, or on the page.
 * ponytail: one size at a time in each thread. Fine while a page has one city open and a worker grows one after the other.
 */
export let { width: WIDTH, height: HEIGHT } = MAP;
export let SIZE = WIDTH * HEIGHT;
export function useMap({ width, height }: MapSize) {
  if (width === WIDTH && height === HEIGHT) return;
  [WIDTH, HEIGHT, SIZE] = [width, height, width * height];
}
/** Why a map can't have this size, or null. */
export function sizeProblem({ width, height }: MapSize): string | null {
  const isFine = (n: number) => Number.isInteger(n) && n >= MAP.least && n <= MAP.most;
  // `undo.ts` compares four tiles at a time.
  if (isFine(width) && isFine(height) && width % 4 === 0) return null;
  return `A map is ${MAP.least} to ${MAP.most} tiles on each side, and its width is a multiple of 4`;
}

// Kinds are saved as their place in these lists. In `City.kind` 0 means none, so there they are one higher.
export const ROAD_KINDS = ["dirt", "unpainted", "road", "avenue", "highway"] as const;
/** In the order of their numbers in a file. */
export const DENSITIES = ["light", "medium", "heavy", "ultralight"] as const;
/** From few people to many. */
export const BY_DENSITY = ["ultralight", "light", "medium", "heavy"] as const;
export const INCOMES = ["low", "middle", "high"] as const;
export type RoadKind = (typeof ROAD_KINDS)[number];
export type Density = (typeof DENSITIES)[number];
export type Income = (typeof INCOMES)[number];
export type TrackKind = "rail" | "subway";
export type BuildingType =
  | ("coal" | "gas" | "nuclear" | "solar" | "wind" | "hydro" | "waste" | "biogas")
  | ("pump" | "tower" | "treatment")
  | ("police1" | "police2" | "police3" | "fire1" | "fire2" | "fire3")
  | ("stadium1" | "stadium2" | "stadium3");
export type Business = "stadium" | "runway" | "pier";
export type Taxes = Record<Income | "shops" | "offices" | "works", number>;

export const Ground = {
  Land: 0,
  Water: 1,
} as const;
export type Ground = (typeof Ground)[keyof typeof Ground];
export const Use = {
  Empty: 0,
  Road: 1,
  Homes: 2,
  Shops: 3,
  Works: 4,
  Farm: 5,
  Park: 6,
  Building: 7,
  /** Marked land. What stands on it follows from its shape: see `sites.ts`. */
  Airport: 8,
  Seaport: 9,
} as const;
export type Use = (typeof Use)[keyof typeof Use];
export const Track = {
  None: 0,
  Rail: 1,
  Subway: 2,
} as const;
export type Track = (typeof Track)[keyof typeof Track];
/** Bits of `City.stops`. */
export const Stop = {
  Station: 1,
  Bus: 2,
} as const;
export type Stop = (typeof Stop)[keyof typeof Stop];
/** Bits of `City.bus`: which way a route runs over the tile. */
export const Way = {
  Across: 1,
  Down: 2,
} as const;
export type Way = (typeof Way)[keyof typeof Way];

export type At = readonly [x: number, y: number];
export interface Building {
  type: BuildingType;
  /** The top left tile. */
  x: number;
  y: number;
}
export interface Ferry {
  from: number;
  to: number;
}
/** Plain data: everything that is saved. Change it only through `act` and `step`. The arrays have one value a tile. */
export interface City {
  name: string;
  /** Of the map, in tiles. It never changes. */
  width: number;
  height: number;
  seed: number;
  /** State of the city's own dice. Only `roll` touches it. */
  dice: number;
  /** Weeks since the city began. */
  week: number;
  /** How coarsely the city is counted: a level of `rules.counting`, from 1. Only `step` changes it. */
  counting: number;
  /** When each district was counted. Only a city that is counted in turns has it: see `turns.ts`. */
  turns?: Turns;
  funds: number;
  /** What this month brought until now, less what it cost. It is paid when the month ends. */
  monthSoFar: number;
  /** What the last month brought, less what it cost. Null in the first month. */
  lastMonth: number | null;
  /** Changed only through the action `rules`. */
  rules: RuleChanges;
  /** Percent. */
  taxes: Taxes;
  /** Dollars a year for 1,000 riders a day, 0 for free rides. Null until the player has chosen, which the first stop asks for. */
  fare: number | null;
  /** What each business asks, as a part of the price at which nobody comes. */
  prices: Record<Business, number>;

  ground: Uint8Array;
  use: Uint8Array;
  /** The road kind or the density, from 1. */
  kind: Uint8Array;
  level: Uint8Array;
  /** The level a heritage site keeps for good, or 0. Its `level` still says how much of it is in use. */
  heritage: Uint8Array;
  /** Who lives in a home, from 1, and who would if every tax were fine. */
  income: Uint8Array;
  natural: Uint8Array;
  /** Weeks a home went without power, water or work. */
  hardship: Uint8Array;
  /** Points for weeks without power or water: see `outage` in the rules. */
  outage: Uint8Array;
  /** 1 on Office land, where `use` is `Shops` too. Zoning sets it, so an empty lot has it as well. */
  office: Uint8Array;
  value: Float32Array;
  track: Uint8Array;
  /** 1 where a power line runs, also below what was built there later. */
  powerLine: Uint8Array;
  bus: Uint8Array;
  stops: Uint8Array;
  buildings: Building[];
  ferries: Ferry[];
  /** Who has work and Shops, and how they go there, as the last week left it. `Layout.trips` is what still holds on the map of now. */
  trips: Trips;
}

export const xOf = (i: number) => i % WIDTH;
export const yOf = (i: number) => Math.floor(i / WIDTH);
export const tileAt = (x: number, y: number) => y * WIDTH + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
export const isWater = (city: City, i: number) => city.ground[i] === Ground.Water;
export const roadKind = (city: City, i: number) => ROAD_KINDS[city.kind[i]! - 1]!;
export type LotUse = "homes" | "shops" | "offices" | "works";
const LOT_USES: Record<number, LotUse | undefined> = {
  [Use.Homes]: "homes",
  [Use.Shops]: "shops",
  [Use.Works]: "works",
};
/** What a lot is zoned for. Only for homes, Shops, offices and Works. */
export const lotUse = (city: City, i: number): LotUse =>
  city.office[i] ? "offices" : LOT_USES[city.use[i]!]!;
export const density = (city: City, i: number) => DENSITIES[city.kind[i]! - 1]!;
export const incomeOf = (city: City, i: number): Income => INCOMES[(city.income[i] || 2) - 1]!;
/** Calls `visit` for each tile that touches this one by a side. */
export function eachBeside(i: number, visit: (next: number) => void) {
  const x = xOf(i);
  if (x > 0) visit(i - 1);
  if (x < WIDTH - 1) visit(i + 1);
  if (i >= WIDTH) visit(i - WIDTH);
  if (i < SIZE - WIDTH) visit(i + WIDTH);
}
/** The tiles along the edge of the map, in their own order. */
export function edgeTiles(): number[] {
  const all: number[] = [];
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x += y % (HEIGHT - 1) ? WIDTH - 1 : 1) all.push(tileAt(x, y));
  return all;
}
/** Calls `visit` for every tile within `reach` tiles across and down, with its distance on foot. */
export function around(i: number, reach: number, visit: (tile: number, steps: number) => void) {
  const [x, y] = [xOf(i), yOf(i)];
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++)
      if (inside(x + dx, y + dy)) visit(tileAt(x + dx, y + dy), Math.abs(dx) + Math.abs(dy));
}

/** A number from 0 up to 1 from the city's own dice. */
export function roll(city: City): number {
  city.dice = (city.dice + 0x6d2b79f5) >>> 0;
  let t = city.dice;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}
/** A number from 0 up to 1 that depends only on what goes in, so it never uses up the city's dice. */
export function hash(seed: number, a: number, b = 0): number {
  let m = seed ^ Math.imul(a + 1, 0x9e3779b1);
  m = Math.imul(m ^ (m >>> 16), 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  m = Math.imul(m ^ (m >>> 15), 0x2c1b3c6d);
  m = Math.imul(m ^ (m >>> 12), 0x297a2d39);
  return ((m ^ (m >>> 15)) >>> 0) / 2 ** 32;
}
