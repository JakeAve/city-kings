import type { Rules } from "../balance";
import {
  around,
  type City,
  eachBeside,
  edgeTiles,
  HEIGHT,
  isWater,
  roadKind,
  SIZE,
  tileAt,
  Track,
  Use,
  WIDTH,
  xOf,
  yOf,
} from "./city";
import { layoutOf } from "./world";

/** Something that stands on marked land, such as a runway. */
export interface Part {
  name: string;
  /** The top left tile. */
  x: number;
  y: number;
  across: number;
  down: number;
}
export type Recipe = Record<string, { long: number; wide: number; serves: number; shore: number }>;
export interface Filled {
  parts: Part[];
  units: number;
  /** The part that one more unit had no room for. */
  short: string;
}

/** Tiles around one that touch it by a side. */
export function beside(i: number): number[] {
  const all: number[] = [];
  eachBeside(i, (next) => all.push(next));
  return all;
}
/**
 * Every tile that can be reached from these over tiles that are `open`. It stops when it has found `enough`. It leaves out
 * what is in `seen`, and marks there what it finds.
 */
export function floodFrom(
  starts: number[],
  open: (i: number) => boolean,
  enough = Infinity,
  seen = new Uint8Array(SIZE),
): number[] {
  const found: number[] = [];
  const visit = (i: number) => {
    if (seen[i] || !open(i)) return;
    seen[i] = 1;
    found.push(i);
  };
  starts.forEach(visit);
  // The list grows while it is read.
  for (const i of found) {
    if (found.length >= enough) break;
    eachBeside(i, visit);
  }
  return found;
}
/** Tiles that touch each other, group by group. */
export function groupsOf(is: (i: number) => boolean): number[][] {
  const groups: number[][] = [];
  const seen = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++)
    if (!seen[i] && is(i)) groups.push(floodFrom([i], is, Infinity, seen));
  return groups;
}

export const tilesOf = ({ x, y, across, down }: Part): number[] =>
  Array.from({ length: across * down }, (_, n) =>
    tileAt(x + (n % across), y + Math.floor(n / across)),
  );

/**
 * Fills land with units, always the same way: each part takes the first place where it fits, row by row or column by
 * column, whichever holds more. Parts that don't need the shore leave it to the others if they can.
 */
export function fill(
  tiles: readonly number[],
  recipe: Recipe,
  isShore: (i: number) => boolean = () => false,
): Filled {
  const byRow = [...tiles].sort((a, b) => a - b);
  const byColumn = [...tiles].sort((a, b) => xOf(a) - xOf(b) || a - b);
  const [rows, columns] = [fillAlong(byRow, recipe, isShore), fillAlong(byColumn, recipe, isShore)];
  return columns.units > rows.units ? columns : rows;
}
function fillAlong(
  land: readonly number[],
  recipe: Recipe,
  isShore: (i: number) => boolean,
): Filled {
  const free = new Uint8Array(SIZE);
  for (const i of land) free[i] = 1;
  const names = Object.keys(recipe);
  const has = Object.fromEntries(names.map((name) => [name, 0]));
  // Land only gets less while it fills, so a place that was too small once stays too small.
  let from: Record<string, number> = { ...has };
  const filled: Filled = { parts: [], units: 0, short: "" };

  const fits = (name: string, n: number): Part | null => {
    const { shore } = recipe[name]!;
    // Rules can be changed in a running city, and a part without tiles would fit forever.
    const [long, wide] = [recipe[name]!.long, recipe[name]!.wide].map((n) =>
      Math.max(1, Math.round(n)),
    ) as [number, number];
    const [pass, turn] = [Math.floor(n / land.length / 2), n % 2];
    const i = land[Math.floor(n / 2) % land.length]!;
    if (!free[i]) return null;
    const [x, y] = [xOf(i), yOf(i)];
    const [across, down] = turn ? [wide, long] : [long, wide];
    if (x + across > WIDTH || y + down > HEIGHT) return null;
    let touches = false;
    for (let b = y; b < y + down; b++)
      for (let a = x; a < x + across; a++) {
        const tile = tileAt(a, b);
        if (!free[tile]) return null;
        touches ||= isShore(tile);
      }
    if (shore ? !touches : touches && !pass) return null;
    return { name, x, y, across, down };
  };
  const find = (name: string): Part | null => {
    const end = land.length * (recipe[name]!.shore ? 2 : 4);
    for (; from[name]! < end; from[name]!++) {
      const part = fits(name, from[name]!);
      if (part) return part;
    }
    return null;
  };
  const mark = (part: Part, isFree: 0 | 1) => {
    for (const i of tilesOf(part)) free[i] = isFree;
  };

  for (;;) {
    const needs = names.filter((name) => has[name]! * recipe[name]!.serves <= filled.units);
    const without = needs.find((name) => !find(name));
    if (without) return { ...filled, short: without };
    const before = { ...from };
    const unit: Part[] = [];
    let short = "";
    for (const name of needs) {
      const part = find(name);
      if (!part) {
        short = name;
        break;
      }
      mark(part, 0);
      unit.push(part);
    }
    if (short) {
      for (const part of unit) mark(part, 1);
      // The first part stands in the way of another one, so it tries its next place.
      from = before;
      from[needs[0]!]!++;
      if (!find(needs[0]!)) return { ...filled, short };
      continue;
    }
    for (const part of unit) has[part.name]!++;
    filled.parts.push(...unit);
    filled.units++;
  }
}

export type Zone = "airport" | "seaport";
const USES = { airport: Use.Airport, seaport: Use.Seaport } as const;
export const ZONES = Object.keys(USES) as Zone[];
export const zoneOf = (use: number | undefined) => ZONES.find((zone) => USES[zone] === use);

/** An airport, seaport or farm: marked land in one piece, and what stands on it. */
export interface Site<Z extends Zone | "farm" = Zone> extends Filled {
  zone: Z;
  tiles: number[];
  /** Units that work. A pier that ships can't get to counts for less, and without a street nothing does. */
  works: number;
  /** Piers with a low bridge or a dam in the way of ships. */
  blocked: number;
  /** The nearest street, or -1. */
  door: number;
}

/** Water that leads to the edge of the map: 2 if ships can sail there, 1 if something is in their way. */
export function seaOf(city: City, rules: Rules): Uint8Array {
  const { under } = rules.ships;
  const edge = edgeTiles();
  const isOpen = (i: number) =>
    isWater(city, i) &&
    city.use[i] !== Use.Building &&
    (city.use[i] !== Use.Road || !!under[roadKind(city, i)]) &&
    (city.track[i] !== Track.Rail || !!under.rail);
  const sea = new Uint8Array(SIZE);
  floodFrom(edge, (i) => isWater(city, i), Infinity, sea);
  for (const i of floodFrom(edge, isOpen)) sea[i] = 2;
  return sea;
}

function siteOn<Z extends Zone | "farm">(
  rules: Rules,
  zone: Z,
  tiles: number[],
  sea: Uint8Array,
  isStreet: (i: number) => boolean,
): Site<Z> {
  const shore = new Map<number, number>();
  const { reach } = zone === "farm" ? rules.roads : rules.business;
  let [door, nearest] = [-1, Infinity];
  for (const i of tiles) {
    let best = 0;
    if (zone === "seaport")
      around(i, rules.shore.reach, (tile) => void (best = Math.max(best, sea[tile]!)));
    shore.set(i, best);
    around(i, reach, (tile, steps) => {
      if (steps < nearest && isStreet(tile)) [nearest, door] = [steps, tile];
    });
  }
  const filled = fill(tiles, rules.sites[zone], (i) => shore.get(i)! > 0);
  const blocked = filled.parts.filter(
    (part) =>
      (rules.sites[zone] as Recipe)[part.name]!.shore &&
      Math.max(...tilesOf(part).map((i) => shore.get(i)!)) < 2,
  ).length;
  const works = door < 0 ? 0 : filled.units - blocked * (1 - rules.ships.blocked);
  return { zone, tiles, ...filled, works, blocked, door };
}

const isStreetOn = (city: City) => (i: number) =>
  city.use[i] === Use.Road && roadKind(city, i) !== "highway";

export function sitesOf(city: City, rules: Rules): Site[] {
  // Only seaports ask for the sea, and to find it takes long on a big map.
  const sea = city.use.includes(Use.Seaport) ? seaOf(city, rules) : new Uint8Array(SIZE);
  return ZONES.filter((zone) => city.use.includes(USES[zone])).flatMap((zone) =>
    groupsOf((i) => city.use[i] === USES[zone]).map((tiles) =>
      siteOn(rules, zone, tiles, sea, isStreetOn(city)),
    ),
  );
}

/** Farm tiles that touch are one farm, with one farmhouse. */
export function farmsOf(city: City, rules: Rules): Site<"farm">[] {
  const noSea = new Uint8Array(SIZE);
  return groupsOf((i) => city.use[i] === Use.Farm).map((tiles) =>
    siteOn(rules, "farm", tiles, noSea, isStreetOn(city)),
  );
}

/** What stands on each airport, seaport and farm, for whoever draws them. */
export const sites = (city: City): readonly Site<Zone | "farm">[] => {
  const { sites, farms } = layoutOf(city);
  return [...sites, ...farms];
};

/** How far a park of so many tiles is felt. */
export function parkReach(rules: Rules, tiles: number): number {
  const { least, grow, most } = rules.value.parks.reach;
  return Math.max(0, Math.round(Math.min(most, least + grow * Math.sqrt(tiles))));
}

const a = (name: string) => `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
export const count = (n: number, name: string) => `${n} ${name}${n === 1 ? "" : "s"}`;

/** What stands on this land once these tiles are marked too, and what is still missing. */
export function whatFits(
  city: City,
  rules: Rules,
  what: Zone | "park" | "farm",
  tiles: readonly number[],
): string {
  const use = what === "park" ? Use.Park : what === "farm" ? Use.Farm : USES[what];
  const added = new Set(tiles);
  const is = (i: number) => added.has(i) || city.use[i] === use;
  // New land can touch two pieces, or be in two itself.
  const groups: number[][] = [];
  const seen = new Set<number>();
  for (const i of added) {
    if (seen.has(i)) continue;
    const group = floodFrom([i], is);
    for (const tile of group) seen.add(tile);
    groups.push(group);
  }
  if (what === "park") {
    const size = Math.max(...groups.map((group) => group.length));
    return `A park of ${count(size, "tile")}, felt ${parkReach(rules, size)} tiles away`;
  }
  const sea = what === "farm" ? new Uint8Array(SIZE) : seaOf(city, rules);
  const isStreet = isStreetOn(city);
  const sites = groups.map((group) =>
    siteOn(rules, what, group, sea, (i) => !added.has(i) && isStreet(i)),
  );
  const sum = (of: (site: Filled & { blocked: number }) => number) =>
    sites.reduce((all, site) => all + of(site), 0);
  const recipe: Recipe = rules.sites[what];
  const [first] = Object.keys(recipe) as [string];
  const units = sum((site) => site.units);
  if (!units) {
    const { short } = sites[0]!;
    const { long, wide, shore } = recipe[short]!;
    if (shore) {
      const { reach } = rules.shore;
      return `No room for ${a(short)}. It needs ${long} by ${wide} tiles, at most ${reach} from water that leads to the edge of the map`;
    }
    if (wide === 1) return `Too short for ${a(short)}. It needs ${long} in a line`;
    if (short === first) return `Too small for ${a(short)}. It needs ${long} by ${wide} tiles`;
    return `Too small. ${a(first)[0]!.toUpperCase()}${a(first).slice(1)} also needs ${a(short)}, ${long} by ${wide} tiles`;
  }
  const blocked = sum((site) => site.blocked);
  const lost = [
    blocked && `${blocked} at half, because a low bridge or a dam stops the ships`,
    sites.some((site) => site.units && site.door < 0) &&
      `no use without a street within ${(what === "farm" ? rules.roads : rules.business).reach} tiles`,
  ].filter(Boolean);
  return [count(units, first), ...lost].join(", ");
}
