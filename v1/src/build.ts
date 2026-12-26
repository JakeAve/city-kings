// What each tool does to the land. No DOM, no canvas, no Svelte: the simulation builds on it too.

import { DAYS_IN_YEAR, SIDES } from "./balance";
import {
  bigIn,
  isBig,
  isRoad,
  isZone,
  type Area,
  type Building,
  type City,
  type Land,
  type Tile,
} from "./city";
import { canPay, pay, priceOf } from "./money";

export const TOOLS = [
  "road",
  "main",
  "homes",
  "shops",
  "works",
  "park",
  "coal",
  "solar",
  "police",
  "fire",
  "bulldoze",
] as const;
export type Tool = (typeof TOOLS)[number];

/** What the player calls them. */
export const NAMES: Record<Land | Tool, string> = {
  empty: "Empty land",
  road: "Road",
  main: "Main road",
  homes: "Homes",
  shops: "Shops",
  works: "Works",
  park: "Park",
  coal: "Coal plant",
  solar: "Solar farm",
  police: "Police station",
  fire: "Fire station",
  bulldoze: "Bulldoze",
};

/**
 * The tiles a drag covers: a rectangle, or for roads a straight line the way it went farther. A building that covers
 * several lots has one size, so it goes around where the drag is now, and stays on the map.
 */
export function areaOf(
  { width, height }: Pick<City, "width" | "height">,
  tool: Tool,
  start: Tile,
  end: Tile,
): Area {
  let { col, row } = end;
  if (isBig(tool)) {
    const side = SIDES[tool];
    const from = (at: number, room: number) =>
      Math.max(0, Math.min(room - side, at - Math.floor((side - 1) / 2)));
    const [left, top] = [from(col, width), from(row, height)];
    return { left, top, right: left + side - 1, bottom: top + side - 1 };
  }
  if (isRoad(tool)) {
    if (Math.abs(col - start.col) >= Math.abs(row - start.row)) row = start.row;
    else col = start.col;
  }
  return {
    left: Math.min(start.col, col),
    top: Math.min(start.row, row),
    right: Math.max(start.col, col),
    bottom: Math.max(start.row, row),
  };
}

/**
 * What a tile holds once a tool has been used on it. The preview and the build both ask here. If the land
 * changes, any building on it goes.
 */
export function after(tool: Tool, land: Land, size: number): Land {
  if (tool === "bulldoze") return "empty";
  // Only a bulldoze clears these, so nothing else can take a piece out of one.
  if (isBig(land)) return land;
  // A road that crosses a main road must not cut it in two.
  if (isRoad(tool)) return tool === "road" && land === "main" ? land : tool;
  if (tool === "park" || isBig(tool)) return isRoad(land) ? land : tool;
  // Zones go around roads, parks and buildings, so one drag can fill the blocks of a whole street grid and never
  // knocks anything down.
  return isRoad(land) || land === "park" || (isZone(land) && size > 0) ? land : tool;
}

function* indexes({ width }: City, { left, top, right, bottom }: Area) {
  for (let row = top; row <= bottom; row++)
    for (let col = left; col <= right; col++) yield row * width + col;
}

/** Every lot a build could change: the area, and all of any big building a bulldoze touches. */
function lotsFor(city: City, tool: Tool, area: Area, big: Building[]): Iterable<number> {
  if (tool !== "bulldoze" || !big.length) return indexes(city, area);
  return new Set([area, ...big].flatMap((each) => [...indexes(city, each)]));
}

export type Tally = {
  /** How many tiles change. */
  changed: number;
  /** In dollars. */
  cost: number;
  /** Buildings, and parks, that go. */
  cleared: number;
  clearedParks: number;
  /** What a zone or a park goes around: roads, parks and other zones' buildings. */
  roads: number;
  parks: number;
  buildings: number;
  /** Buildings covering several lots that the area touches. A bulldoze clears them, and anything else leaves them. */
  big: Building[];
  /** Whether something is in the way of a building that needs all of its lots, so it can't be built here. */
  blocked: boolean;
};

/** What a build would do. */
export function tally(city: City, tool: Tool, area: Area): Tally {
  const big = bigIn(city, area);
  const result: Tally = {
    changed: 0,
    cost: 0,
    cleared: 0,
    clearedParks: 0,
    roads: 0,
    parks: 0,
    buildings: 0,
    big,
    blocked: false,
  };
  // Only on a map too small to hold it.
  if (area.right >= city.width || area.bottom >= city.height) return { ...result, blocked: true };
  for (const at of lotsFor(city, tool, area, big)) {
    const [land, size] = [city.tiles[at]!, city.sizes[at]!];
    if (after(tool, land, size) !== land) {
      result.changed++;
      if (size) result.cleared++;
      if (land === "park") result.clearedParks++;
    } else if (land === tool || isBig(land)) continue;
    else if (isRoad(land)) result.roads++;
    else if (land === "park") result.parks++;
    else if (size) result.buildings++;
  }
  if (!isBig(tool)) return { ...result, cost: result.changed * priceOf(city.money, tool) };
  if (result.roads || big.length)
    return { ...result, blocked: true, changed: 0, cleared: 0, clearedParks: 0 };
  return { ...result, cost: priceOf(city.money, tool) };
}

/**
 * The lots a build changed as they were before it, the day it was built, what it cost, and whether the city still had its
 * free plant.
 */
export type Before = {
  lots: { at: number; land: Land; size: number }[];
  day: number;
  cost: number;
  freePlant: boolean;
};

/** Changes the city and pays for it. Returns what `undo` needs, or null if nothing changed or it costs too much. */
export function build(city: City, tool: Tool, area: Area): Before | null {
  const { changed, cost, big } = tally(city, tool, area);
  if (!changed || !canPay(city, cost)) return null;
  const before: Before = {
    lots: [],
    day: city.day,
    cost,
    freePlant: city.money.freePlant,
  };
  for (const at of lotsFor(city, tool, area, big)) {
    const [land, size] = [city.tiles[at]!, city.sizes[at]!];
    const next = after(tool, land, size);
    if (next === land) continue;
    before.lots.push({ at, land, size });
    city.tiles[at] = next;
    city.sizes[at] = 0;
  }
  pay(city, cost);
  if (tool === "coal") city.money.freePlant = false;
  return before;
}

/** An old build can't be undone, because a whole neighborhood may have grown on it since. */
export const canUndo = (city: City, { day }: Before) => city.day - day <= DAYS_IN_YEAR;

/**
 * Puts back what a build changed, with the buildings that were there, and gives back exactly what it cost. Only right
 * for the latest build that hasn't been undone. Lots the build left alone stay as time has made them.
 */
export function undo(city: City, { lots, cost, freePlant }: Before) {
  pay(city, -cost);
  city.money.freePlant = freePlant;
  for (const { at, land, size } of lots) {
    city.tiles[at] = land;
    city.sizes[at] = size;
  }
}
