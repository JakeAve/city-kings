// How roads, rail and wires join up from tile to tile. Plain data, no canvas.

import { HEIGHT, WIDTH } from "../balance";
import { type City, hasRail, hasRoad, hasWire, isBuilding, Tile } from "../sim/city";

/** The sides of a tile: north, east, south, west. Joins are bits in the same order: 1, 2, 4 and 8. */
export const WAYS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
export const NORTH_SOUTH = 0b0101;
export const EAST_WEST = 0b1010;
export const joined = (mask: number, way: number) => ((mask >> way) & 1) === 1;
export const countJoins = (mask: number) =>
  (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
export const isStraight = (mask: number) => mask === NORTH_SOUTH || mask === EAST_WEST;

/** The tile beside this one, or -1 off the map. */
export function beside(i: number, way: number): number {
  const x = (i % WIDTH) + WAYS[way]![0];
  const y = Math.floor(i / WIDTH) + WAYS[way]![1];
  return x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? -1 : y * WIDTH + x;
}

type Has = (tile: number) => boolean;
function around(tiles: Uint8Array, i: number, has: Has): number {
  let mask = 0;
  for (let way = 0; way < 4; way++) {
    const j = beside(i, way);
    if (j >= 0 && has(tiles[j]!)) mask |= 1 << way;
  }
  return mask;
}

const isCrossing = (t: number) => t >= Tile.RoadRail && t <= Tile.RailWire;
/** The two lines of a crossing. They always run straight over each other. */
const firstOf = (t: number): Has => (t === Tile.RailWire ? hasRail : hasRoad);
const secondOf = (t: number): Has => (t === Tile.RoadRail ? hasRail : hasWire);

function joins(tiles: Uint8Array, i: number, has: Has): number {
  const tile = tiles[i]!;
  if (!has(tile)) return 0;
  if (isCrossing(tile)) {
    // Which way each runs isn't stored. Beside another crossing both are all around, so the clearer one decides.
    const lean = (mask: number) => countJoins(mask & NORTH_SOUTH) - countJoins(mask & EAST_WEST);
    const leans = lean(around(tiles, i, firstOf(tile))) - lean(around(tiles, i, secondOf(tile)));
    return leans >= 0 === (has === firstOf(tile)) ? NORTH_SOUTH : EAST_WEST;
  }
  let mask = around(tiles, i, has);
  for (let way = 0; way < 4; way++) {
    const j = beside(i, way);
    // A crossing only joins at its two ends.
    if (joined(mask, way) && isCrossing(tiles[j]!) && !joined(joins(tiles, j, has), way))
      mask -= 1 << way;
  }
  return mask;
}
export const roadJoins = (city: Pick<City, "tiles">, i: number) => joins(city.tiles, i, hasRoad);
export const railJoins = (city: Pick<City, "tiles">, i: number) => joins(city.tiles, i, hasRail);
/** A wire that ends beside a building goes on into it. */
export function wireJoins({ tiles }: Pick<City, "tiles">, i: number): number {
  const mask = joins(tiles, i, hasWire);
  return tiles[i] === Tile.Wire && countJoins(mask) < 2
    ? mask | around(tiles, i, isBuilding)
    : mask;
}
