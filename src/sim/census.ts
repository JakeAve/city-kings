import { HEAVY_TRAFFIC, LOT_UNITS, PLOT_BONUS, ROAD_UNITS, WIDTH } from "../balance";
import type { City, Zone } from "./city";
import { Ground, hasRail, hasRoad, isZone, readField, SIZE, Tile, xOf, yOf } from "./city";

export const zoneOf = (tile: number): Zone =>
  tile === Tile.Homes ? "homes" : tile === Tile.Shops ? "shops" : "works";

/** Units of people or jobs in the zone plot whose top left is `i`. */
export function unitsAt(city: City, i: number) {
  const side = city.side[i]!;
  return LOT_UNITS[zoneOf(city.tiles[i]!)][city.level[i]!]! * side * side * PLOT_BONUS[side]!;
}

/** Counts the whole city at once. Buildings are counted by tile code, zones by lot. */
export function census(city: City) {
  const units = { homes: 0, shops: 0, works: 0 };
  const lots = { homes: 0, shops: 0, works: 0 };
  const buildings = Array.from({ length: Tile.Airport + 1 }, () => 0);
  let [roads, rails, dark, burning] = [0, 0, 0, 0];
  for (let i = 0; i < SIZE; i++) {
    const tile = city.tiles[i]!;
    if (tile === Tile.Empty || tile === Tile.Trees) continue;
    if (isZone(tile)) {
      const zone = zoneOf(tile);
      lots[zone]++;
      if (!city.powered[i]) dark++;
      if (city.plot[i] === i) units[zone] += unitsAt(city, i);
    } else if (hasRoad(tile)) roads += roadUnits(city, i);
    else if (hasRail(tile)) rails++;
    else if (tile === Tile.Fire) burning++;
    else if (city.plot[i] === i) buildings[tile]!++;
    if (tile === Tile.RoadRail) rails++;
  }
  return {
    units,
    lots,
    allLots: lots.homes + lots.shops + lots.works,
    buildings,
    roads,
    rails,
    dark,
    burning,
  };
}
export type Census = ReturnType<typeof census>;

function roadUnits(city: City, i: number) {
  if (city.ground[i] === Ground.Water) return ROAD_UNITS.bridge;
  const busy = readField(city.fields.traffic, xOf(i), yOf(i)) >= HEAVY_TRAFFIC;
  return busy ? ROAD_UNITS.busy : ROAD_UNITS.road;
}

/** Adds up every tile's `points` in square cells of `cell` tiles, into `out`. */
export function sumCells(out: Float32Array, cell: number, points: (i: number) => number) {
  const w = Math.ceil(WIDTH / cell);
  out.fill(0);
  for (let i = 0; i < SIZE; i++) {
    const n = points(i);
    if (n) out[Math.floor(yOf(i) / cell) * w + Math.floor((i % WIDTH) / cell)]! += n;
  }
}
