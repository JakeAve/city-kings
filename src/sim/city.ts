// A city's own data, and the few helpers every system needs. No DOM, no canvas, no Svelte.
// Everything the simulation remembers is in here: a city, its seed and the same actions always give the same future.

import { HEIGHT, SIDES, START_FUNDS, START_YEAR, STEPS_IN_YEAR, WIDTH } from "../balance";

export const SIZE = WIDTH * HEIGHT;

/** What is under a tile. A bridge is a road on water, and clearing it gives the water back. */
export const Ground = { Land: 0, Water: 1 } as const;
export type Ground = (typeof Ground)[keyof typeof Ground];

/** What is on a tile, always exactly one of these. Saved as numbers, so only ever add to the end. */
export const Tile = {
  Empty: 0,
  Trees: 1,
  Rubble: 2,
  Radiation: 3,
  Flood: 4,
  Fire: 5,
  Road: 10,
  Rail: 11,
  Wire: 12,
  RoadRail: 13,
  RoadWire: 14,
  RailWire: 15,
  Homes: 20,
  Shops: 21,
  Works: 22,
  Park: 30,
  Police: 31,
  FireStation: 32,
  Hospital: 33,
  Church: 34,
  Coal: 35,
  Nuclear: 36,
  Stadium: 37,
  Seaport: 38,
  Airport: 39,
} as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

export type Zone = "homes" | "shops" | "works";
export type Civic = keyof typeof SIDES;
export const ZONE_TILES = { homes: Tile.Homes, shops: Tile.Shops, works: Tile.Works } as const;
export const CIVIC_TILES = {
  park: Tile.Park,
  police: Tile.Police,
  fire: Tile.FireStation,
  hospital: Tile.Hospital,
  church: Tile.Church,
  coal: Tile.Coal,
  nuclear: Tile.Nuclear,
  stadium: Tile.Stadium,
  seaport: Tile.Seaport,
  airport: Tile.Airport,
} as const satisfies Record<Civic, Tile>;

export const isZone = (t: number) => t >= Tile.Homes && t <= Tile.Works;
export const isCivic = (t: number) => t >= Tile.Park && t <= Tile.Airport;
export const isBuilding = (t: number) => isZone(t) || isCivic(t);
export const hasRoad = (t: number) => t === Tile.Road || t === Tile.RoadRail || t === Tile.RoadWire;
export const hasRail = (t: number) => t === Tile.Rail || t === Tile.RoadRail || t === Tile.RailWire;
export const hasWire = (t: number) => t === Tile.Wire || t === Tile.RoadWire || t === Tile.RailWire;
/** Power runs through every building and zone, and along wires. */
export const conducts = (t: number) => hasWire(t) || isBuilding(t);
/** Fire can take it. */
export const burns = (t: number) => t === Tile.Trees || isBuilding(t);

export const at = (x: number, y: number) => y * WIDTH + x;
export const xOf = (i: number) => i % WIDTH;
export const yOf = (i: number) => Math.floor(i / WIDTH);
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;

/** Something measured over the map, in square cells of `cell` tiles. Each value is 0 to 255. */
export type Field = { cell: number; w: number; h: number; data: Uint8Array };
export const newField = (cell: number): Field => {
  const w = Math.ceil(WIDTH / cell);
  const h = Math.ceil(HEIGHT / cell);
  return { cell, w, h, data: new Uint8Array(w * h) };
};
export const readField = (f: Field, x: number, y: number) =>
  f.data[Math.floor(y / f.cell) * f.w + Math.floor(x / f.cell)]!;

export const FIELD_CELLS = {
  traffic: 2,
  density: 2,
  pollution: 2,
  landValue: 2,
  crime: 2,
  policeCover: 8,
  fireCover: 8,
  /** 128 is no change, above is growing, below is shrinking. */
  growth: 8,
} as const;
export type FieldName = keyof typeof FIELD_CELLS;

/** Moving things. Some only decorate, and some destroy. Places are in tiles, and can be part of one. */
export const ACTORS = [
  "train",
  "ship",
  "plane",
  "helicopter",
  "monster",
  "tornado",
  "explosion",
] as const;
export type ActorKind = (typeof ACTORS)[number];
export type Actor = {
  id: number;
  kind: ActorKind;
  x: number;
  y: number;
  /** Height above the ground, in tiles. */
  z: number;
  /** Where it was one tick ago, so the screen can draw it in between. */
  fromX: number;
  fromY: number;
  /** Which way it faces, in radians: 0 is east, a quarter turn is south. */
  heading: number;
  /** Ticks since it appeared. */
  age: number;
  /** Anything its own rules must remember. */
  memo: number[];
};

export type Severity = "info" | "good" | "warn" | "danger";
/** News for the player. `at` is a tile to show, if it is about a place. `actor` is what to show instead while it is around. */
export type News = { step: number; text: string; severity: Severity; at?: number; actor?: number };

export type Difficulty = 0 | 1 | 2;
export type Service = "roads" | "police" | "fire";
export type Budget = {
  tax: number;
  roads: number;
  police: number;
  fire: number;
};

/** One entry a month in `months`, one a year in `years`. */
export type Reading = {
  step: number;
  homes: number;
  shops: number;
  works: number;
  people: number;
  funds: number;
  crime: number;
  pollution: number;
  landValue: number;
  traffic: number;
};

export type Problem =
  | "crime"
  | "pollution"
  | "housing"
  | "taxes"
  | "traffic"
  | "unemployment"
  | "fire";
export type Report = {
  /** 0 to 1000. */
  score: number;
  scoreChange: number;
  /** Percent of the people who approve. */
  approval: number;
  /** The worst first, each with the percent who named it. */
  problems: { problem: Problem; share: number }[];
  assessed: number;
};

export type City = {
  name: string;
  seed: number;
  /** State of the city's own dice. Only `roll` and `chance` touch it. */
  dice: number;
  difficulty: Difficulty;
  scenario: string | null;
  /** Won, lost, or still to be decided. Always null without a scenario. */
  outcome: "won" | "lost" | null;

  tick: number;
  startYear: number;
  funds: number;
  taxRate: number;
  /** The percent of what each service asks for that the player gives. */
  funding: Record<Service, number>;
  /** How well each works, 0 to 1, from what it was really paid. */
  effect: Record<Service, number>;
  autoBudget: boolean;
  autoBulldoze: boolean;
  disasters: boolean;
  /** Last year's tax and spending, or null in the first year. */
  lastBudget: Budget | null;
  /** The tax rate at each update of demand so far this year, added up. The year's tax uses their average. */
  taxSum: number;
  /** The step when each piece of advice was last given. */
  advised: Record<string, number>;

  ground: Uint8Array;
  tiles: Uint8Array;
  /** For each tile, the tile at the top left of the plot it is in. Itself, unless something bigger covers it. */
  plot: Uint16Array;
  /** The rest are kept at a plot's top left tile. */
  side: Uint8Array;
  /** Zones: 0 is an empty lot, then 1 to 4. */
  level: Uint8Array;
  /** Which of the designs for its kind and size it wears, 0 to 255. Art takes what it needs from it. */
  look: Uint8Array;
  /** 1 where power reaches, for every tile. */
  powered: Uint8Array;
  /** For Fire, Flood and the like: steps it has lasted. For a zone: trips in a row that got nowhere. */
  since: Uint8Array;

  fields: Record<FieldName, Field>;
  /** -1 to 1 for each zone: how much more is wanted, or how much too many there are. */
  demand: Record<Zone, number>;
  /** What the city has grown too big for, until it builds one. */
  needs: { stadium: boolean; seaport: boolean; airport: boolean };
  /** Totals from the last whole step, in the original's units (see `src/balance/sim.ts`). */
  count: Record<Zone, number>;
  people: number;
  power: { made: number; used: number; unpowered: number };

  months: Reading[];
  years: Reading[];
  report: Report | null;
  actors: Actor[];
  nextActor: number;
  /** Not yet shown. The screen takes them out as it shows them. */
  news: News[];
};

export function newCity(name: string, seed: number, difficulty: Difficulty = 0): City {
  const fields = Object.fromEntries(
    Object.entries(FIELD_CELLS).map(([key, cell]) => [key, newField(cell)]),
  ) as City["fields"];
  fields.growth.data.fill(128);
  return {
    name,
    seed,
    dice: seed >>> 0,
    difficulty,
    scenario: null,
    outcome: null,
    tick: 0,
    startYear: START_YEAR,
    funds: START_FUNDS[difficulty],
    taxRate: 7,
    funding: { roads: 100, police: 100, fire: 100 },
    effect: { roads: 1, police: 1, fire: 1 },
    autoBudget: true,
    autoBulldoze: true,
    disasters: true,
    lastBudget: null,
    taxSum: 0,
    advised: {},
    ground: new Uint8Array(SIZE),
    tiles: new Uint8Array(SIZE),
    plot: Uint16Array.from({ length: SIZE }, (_, i) => i),
    side: new Uint8Array(SIZE).fill(1),
    level: new Uint8Array(SIZE),
    look: new Uint8Array(SIZE),
    powered: new Uint8Array(SIZE),
    since: new Uint8Array(SIZE),
    fields,
    demand: { homes: 0, shops: 0, works: 0 },
    needs: { stadium: false, seaport: false, airport: false },
    count: { homes: 0, shops: 0, works: 0 },
    people: 0,
    power: { made: 0, used: 0, unpowered: 0 },
    months: [],
    years: [],
    report: null,
    actors: [],
    nextActor: 1,
    news: [],
  };
}

export const stepOf = (city: City) => Math.floor(city.tick / 16);
export function dateOf(city: City) {
  const step = stepOf(city);
  return {
    year: city.startYear + Math.floor(step / STEPS_IN_YEAR),
    month: Math.floor((step % STEPS_IN_YEAR) / 4),
    week: step % 4,
  };
}

/** The city's dice, 0 up to 1. Everything random in a city's life must come from here. */
export function roll(city: City): number {
  city.dice = (city.dice + 0x6d2b79f5) >>> 0;
  let t = city.dice;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}
export const chance = (city: City, odds: number) => roll(city) < odds;
/** A whole number from 0 up to but not including `n`. */
export const dice = (city: City, n: number) => Math.floor(roll(city) * n);

export function tell(
  city: City,
  text: string,
  severity: Severity = "info",
  where?: number,
  actor?: number,
) {
  city.news.push({
    step: stepOf(city),
    text,
    severity,
    ...(where === undefined ? {} : { at: where }),
    ...(actor === undefined ? {} : { actor }),
  });
}

/** Every tile of the plot that tile `i` is in. */
export function plotTiles(city: City, i: number): number[] {
  const first = city.plot[i]!;
  const side = city.side[first]!;
  const tiles: number[] = [];
  for (let dy = 0; dy < side; dy++)
    for (let dx = 0; dx < side; dx++) tiles.push(first + dy * WIDTH + dx);
  return tiles;
}

/** Puts something on one tile, as a plot of its own. Use `place` for anything bigger. */
export function put(city: City, i: number, tile: Tile) {
  city.tiles[i] = tile;
  city.plot[i] = i;
  city.side[i] = 1;
  city.level[i] = 0;
  city.look[i] = 0;
  city.since[i] = 0;
}

/** Puts one thing over a square of tiles, whose top left is `i`. Says nothing about whether it may. */
export function place(city: City, i: number, tile: Tile, side: number, look = 0, level = 0) {
  for (let dy = 0; dy < side; dy++)
    for (let dx = 0; dx < side; dx++) {
      const each = i + dy * WIDTH + dx;
      put(city, each, tile);
      city.plot[each] = i;
    }
  city.side[i] = side;
  city.look[i] = look;
  city.level[i] = level;
}

/** Turns the whole plot that `i` is in to `into`. What stood on water leaves water. */
export function wreck(city: City, i: number, into: Tile = Tile.Rubble) {
  for (const each of plotTiles(city, i))
    put(city, each, city.ground[each] === Ground.Water ? Tile.Empty : into);
}
