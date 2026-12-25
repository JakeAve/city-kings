// What each tool does to the land. No DOM, no canvas, no Svelte: the simulation builds on it too.

import type { City, Land, Tile } from "./city";

export const TOOLS = ["road", "homes", "shops", "works", "bulldoze"] as const;
export type Tool = (typeof TOOLS)[number];

/** What the player calls them. */
export const NAMES: Record<Land | Tool, string> = {
  empty: "Empty land",
  road: "Road",
  homes: "Homes",
  shops: "Shops",
  works: "Works",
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

/** What a tile holds once a tool has been used on it. The preview and the build both ask here. */
export function after(tool: Tool, land: Land): Land {
  if (tool === "bulldoze") return "empty";
  // Zones go around roads, so one drag can fill the blocks of a whole street grid.
  return tool !== "road" && land === "road" ? "road" : tool;
}

function* indexes({ width }: City, { left, top, right, bottom }: Area) {
  for (let row = top; row <= bottom; row++)
    for (let col = left; col <= right; col++) yield row * width + col;
}

/** What a build would do: how many tiles change, and how many roads a zone goes around. */
export function tally(city: City, tool: Tool, area: Area): { changed: number; roads: number } {
  let [changed, roads] = [0, 0];
  for (const at of indexes(city, area)) {
    const land = city.tiles[at]!;
    if (after(tool, land) !== land) changed++;
    else if (land === "road" && tool !== "road") roads++;
  }
  return { changed, roads };
}

/** An area as it was before a build. */
export type Before = { area: Area; tiles: Land[] };

/** Changes the city. Returns what `undo` needs, or null if nothing changed. */
export function build(city: City, tool: Tool, area: Area): Before | null {
  const tiles: Land[] = [];
  let changed = false;
  for (const at of indexes(city, area)) {
    const land = city.tiles[at]!;
    tiles.push(land);
    city.tiles[at] = after(tool, land);
    changed ||= city.tiles[at] !== land;
  }
  return changed ? { area, tiles } : null;
}

/** Puts an area back. Only right for the latest build that hasn't been undone. */
export function undo(city: City, { area, tiles }: Before) {
  let next = 0;
  for (const at of indexes(city, area)) city.tiles[at] = tiles[next++]!;
}
