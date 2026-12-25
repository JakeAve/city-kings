// What each tool does to the land. No DOM, no canvas, no Svelte: the simulation builds on it too.

import { DAYS_IN_YEAR, PRICES } from "./balance";
import { isZone, type City, type Land, type Tile } from "./city";
import { canPay, pay } from "./money";

export const TOOLS = ["road", "homes", "shops", "works", "park", "bulldoze"] as const;
export type Tool = (typeof TOOLS)[number];

/** What the player calls them. */
export const NAMES: Record<Land | Tool, string> = {
  empty: "Empty land",
  road: "Road",
  homes: "Homes",
  shops: "Shops",
  works: "Works",
  park: "Park",
  bulldoze: "Bulldoze",
};

/** Every tile from one corner to the other, both included. */
export type Area = { left: number; top: number; right: number; bottom: number };

/** The tiles a drag covers: a rectangle, or for roads a straight line the way it went farther. */
export function areaOf(tool: Tool, start: Tile, end: Tile): Area {
  let { col, row } = end;
  if (tool === "road") {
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

export const isIn = ({ left, top, right, bottom }: Area, col: number, row: number) =>
  col >= left && col <= right && row >= top && row <= bottom;

/**
 * What a tile holds once a tool has been used on it. The preview and the build both ask here. If the land
 * changes, any building on it goes.
 */
export function after(tool: Tool, land: Land, size: number): Land {
  if (tool === "bulldoze") return "empty";
  if (tool === "road") return tool;
  if (tool === "park") return land === "road" ? land : tool;
  // Zones go around roads, parks and buildings, so one drag can fill the blocks of a whole street grid and never
  // knocks anything down.
  return land === "road" || land === "park" || (isZone(land) && size > 0) ? land : tool;
}

function* indexes({ width }: City, { left, top, right, bottom }: Area) {
  for (let row = top; row <= bottom; row++)
    for (let col = left; col <= right; col++) yield row * width + col;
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
};

/** What a build would do. */
export function tally(city: City, tool: Tool, area: Area): Tally {
  const result = {
    changed: 0,
    cost: 0,
    cleared: 0,
    clearedParks: 0,
    roads: 0,
    parks: 0,
    buildings: 0,
  };
  for (const at of indexes(city, area)) {
    const [land, size] = [city.tiles[at]!, city.sizes[at]!];
    if (after(tool, land, size) !== land) {
      result.changed++;
      if (size) result.cleared++;
      if (land === "park") result.clearedParks++;
    } else if (land === tool) continue;
    else if (land === "road") result.roads++;
    else if (land === "park") result.parks++;
    else if (size) result.buildings++;
  }
  result.cost = result.changed * PRICES[tool];
  return result;
}

/** An area as it was before a build, the day it was built and what it cost. */
export type Before = { area: Area; tiles: Land[]; sizes: number[]; day: number; cost: number };

/** Changes the city and pays for it. Returns what `undo` needs, or null if nothing changed or it costs too much. */
export function build(city: City, tool: Tool, area: Area): Before | null {
  const { changed, cost } = tally(city, tool, area);
  if (!changed || !canPay(city, cost)) return null;
  const before: Before = { area, tiles: [], sizes: [], day: city.day, cost };
  for (const at of indexes(city, area)) {
    const [land, size] = [city.tiles[at]!, city.sizes[at]!];
    before.tiles.push(land);
    before.sizes.push(size);
    const next = after(tool, land, size);
    if (next === land) continue;
    city.tiles[at] = next;
    city.sizes[at] = 0;
  }
  pay(city, cost);
  return before;
}

/** An old build can't be undone, because a whole neighborhood may have grown on it since. */
export const canUndo = (city: City, { day }: Before) => city.day - day <= DAYS_IN_YEAR;

/**
 * Puts back what a build changed, with the buildings that were there, and gives back exactly what it cost. Only right
 * for the latest build that hasn't been undone. Time changes only sizes, so any other land in the area is as the build
 * found it and stays as it is.
 */
export function undo(city: City, { area, tiles, sizes, cost }: Before) {
  pay(city, -cost);
  let next = 0;
  for (const at of indexes(city, area)) {
    const [land, size] = [tiles[next]!, sizes[next++]!];
    if (city.tiles[at] === land) continue;
    city.tiles[at] = land;
    city.sizes[at] = size;
  }
}
