// What stands where: which design, which way around, and plain squares for what has no design yet.

import { type At, inside, SIZE, Stop, tileAt, Track, Use, WIDTH, withChanges } from "../sim";
import type { Part } from "../sim";
import { type Color, COLORS } from "../page/draw";
import type { Shown } from "../page/host";
import { words } from "../page/words";

// ponytail: a list by name. Levels, incomes and densities choose too once homes have designs.
const DESIGNS: Record<string, string[]> = {
  field: ["wide_wheat", "wide_vegetables", "wide_orchard", "wide_lavender"],
  farmhouse: ["homestead", "courtyard", "dairy"],
  // All three drafts, until one is chosen.
  tower: ["stilts", "bulb", "castle"],
};
/** Farms in the same square of so many tiles grow the same, so that a crop stays where it is when its farm grows. */
const CROP = 12;
/** A building looks at the nearest road up to so many tiles away. */
const LOOKS = 3;

/** How a square is drawn. The renderer's shader knows these numbers. */
export const Look = { Ground: 0, Block: 1, Frame: 2, Dot: 3, Grid: 6 } as const;
/** Numbers a square: x, y, across, down, red, green, blue, `Look`. */
export const PER_SQUARE = 8;
/** Numbers a copy of a design: the middle's x and y, and quarter turns. */
export const PER_COPY = 3;

/** Something that takes up land. */
export interface Lot {
  name: string;
  x: number;
  y: number;
  across: number;
  down: number;
}
export interface Placed {
  copies: Map<string, Float32Array>;
  squares: Float32Array;
  /** The design on each tile of what stands up. Crops don't: a farm has far too many of them. */
  tall: Map<number, string>;
  /** What only has a name on a square. */
  plain: Lot[];
}

/** The same place always gets the same one. */
function pick(from: string[], x: number, y: number): string {
  let hash = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return from[((hash ^ (hash >>> 13)) >>> 0) % from.length]!;
}

/** Quarter turns from south, by way of east, to the side with the most of the nearest road. */
export function facing(city: Shown, { x, y, across, down }: Lot): number {
  const isRoad = (a: number, b: number) => inside(a, b) && city.use[tileAt(a, b)] === Use.Road;
  for (let far = 0; far < LOOKS; far++) {
    const roads = [0, 0, 0, 0];
    for (let a = x; a < x + across; a++) {
      if (isRoad(a, y + down + far)) roads[0]!++;
      if (isRoad(a, y - 1 - far)) roads[2]!++;
    }
    for (let b = y; b < y + down; b++) {
      if (isRoad(x + across + far, b)) roads[1]!++;
      if (isRoad(x - 1 - far, b)) roads[3]!++;
    }
    const most = Math.max(...roads);
    if (most) return roads.indexOf(most);
  }
  return 0;
}

const RAIL: Color = [0, 0, 0];
const SUBWAY: Color = [224, 33, 138];
const POWER_LINE: Color = [204, 0, 0];
const BUS: Color = [255, 255, 0];
const HERITAGE: Color = [212, 0, 106];
/** Where a dot is in its tile, and how big it is. */
const MIDDLE = [0.35, 0.35, 0.3] as const;
const RIGHT = [0.7, 0.1, 0.2] as const;
const LEFT = [0.1, 0.1, 0.2] as const;
const INSIDE = [0.15, 0.15, 0.7] as const;
const AROUND = [0.05, 0.05, 0.9] as const;

/** Farms, airports and seaports are counted less often than the map is sent, so a part may be gone already. */
const isThere = (city: Shown, { x, y, across, down }: Part) => {
  const use = city.use[tileAt(x, y)]!;
  if (use !== Use.Farm && use !== Use.Airport && use !== Use.Seaport) return false;
  for (let b = y; b < y + down; b++)
    for (let a = x; a < x + across; a++) if (city.use[tileAt(a, b)] !== use) return false;
  return true;
};

export function place(city: Shown, parts: Part[]): Placed {
  const { buildings } = withChanges(city.rules);
  const copies = new Map<string, number[]>();
  const squares: number[] = [];
  const tall: Placed["tall"] = new Map();
  const plain: Lot[] = [];
  const square = (x: number, y: number, across: number, down: number, color: Color, look: number) =>
    void squares.push(x, y, across, down, ...color, look);

  const put = (lot: Lot, label: string, color: Color) => {
    const { name, x, y, across, down } = lot;
    const designs = DESIGNS[name];
    if (!designs) {
      plain.push({ ...lot, name: label });
      return square(x, y, across, down, color, Look.Block);
    }
    const isCrop = name === "field";
    const by = isCrop ? CROP : 1;
    const design = pick(designs, Math.floor(x / by), Math.floor(y / by));
    const turn = isCrop ? (across < down ? 1 : 0) : facing(city, lot);
    if (!isCrop)
      for (let b = y; b < y + down; b++)
        for (let a = x; a < x + across; a++) tall.set(tileAt(a, b), design);
    if (!copies.has(design)) copies.set(design, []);
    copies.get(design)!.push(x + across / 2, y + down / 2, turn);
  };
  for (const { type, x, y } of city.buildings) {
    const { size } = buildings[type];
    put({ name: type, x, y, across: size, down: size }, words(type), COLORS[Use.Building]!);
  }
  for (const part of parts)
    if (isThere(city, part)) put(part, part.name, COLORS[city.use[tileAt(part.x, part.y)]!]!);

  const dot = (
    i: number,
    [x, y, side]: readonly [number, number, number],
    color: Color,
    look: number,
  ) => square((i % WIDTH) + x, Math.floor(i / WIDTH) + y, side, side, color, look);
  const { track, powerLine, bus, stops, heritage } = city;
  for (let i = 0; i < SIZE; i++) {
    if (!(track[i]! | powerLine[i]! | bus[i]! | stops[i]! | heritage[i]!)) continue;
    if (track[i]) dot(i, MIDDLE, track[i] === Track.Rail ? RAIL : SUBWAY, Look.Dot);
    if (powerLine[i]) dot(i, RIGHT, POWER_LINE, Look.Dot);
    if (bus[i]) dot(i, LEFT, BUS, Look.Dot);
    if (stops[i]) dot(i, INSIDE, stops[i]! & Stop.Station ? SUBWAY : BUS, Look.Frame);
    if (heritage[i]) dot(i, AROUND, HERITAGE, Look.Frame);
  }
  return {
    tall,
    plain,
    copies: new Map([...copies].map(([design, all]) => [design, Float32Array.from(all)])),
    squares: Float32Array.from(squares),
  };
}

/** How finely tall things are looked for, in tiles of height. */
const STEP = 0.1;
/**
 * The tile of whatever tall thing is seen at one place on the screen, or null for the ground. The top of a tower is drawn
 * over the land behind it, so this goes down from the highest. `ground` says what place on the map has this height there.
 */
export function tallAt(
  tall: Placed["tall"],
  heightOf: (design: string) => number,
  highest: number,
  ground: (height: number) => At,
): number | null {
  if (!tall.size) return null;
  for (let height = highest; height > 0; height -= STEP) {
    const [x, y] = ground(height);
    const tile = inside(x, y) ? tileAt(Math.floor(x), Math.floor(y)) : -1;
    const design = tall.get(tile);
    if (design && heightOf(design) >= height) return tile;
  }
  return null;
}
