import {
  CIVIC_CHANCE,
  CIVIC_CLOSE_CHANCE,
  CIVIC_SIDE,
  FLATS_DENSITY,
  GROWTH_PER_LOT,
  HOMES_MAX_POLLUTION,
  HOMES_PER_CIVIC,
  HOMES_VALUE_MIDDLE,
  HOMES_VALUE_SLOPE,
  HOMES_VALUE_TOP,
  LOOK_CHANCE,
  LOST_TRIPS,
  LOTS_IN_ZONE,
  MERGE_SMALL_CHANCE,
  SCORE_OUT_OF,
  SCORE_REACH,
  SCORE_SURE,
  SCORE_UNPOWERED,
  SHOPS_CENTER,
  SHOPS_CENTER_SLOPE,
  SHOPS_VALUE,
  TOP_LEVEL,
  TRIP_UNITS,
  WIDTH,
} from "../balance";
import { type Census, unitsAt, zoneOf } from "./census";
import type { City } from "./city";
import {
  chance,
  dice,
  inside,
  isZone,
  place,
  plotTiles,
  readField,
  SIZE,
  tell,
  Tile,
  xOf,
  yOf,
} from "./city";
import { wanted } from "./demand";
import { cityCenter, distanceTo } from "./fields";
import { nearestRoad, takeTrip } from "./traffic";

type Center = { x: number; y: number };
const LOOKS = 256;

/** Lets one share of the city's lots, spread evenly over the map, live a step. */
export function stepZones(city: City, share: number, shares: number) {
  const center = cityCenter(city);
  for (let i = share; i < SIZE; i += shares)
    if (isZone(city.tiles[i]!) && city.plot[i] === i) stepPlot(city, i, center);
}

function stepPlot(city: City, i: number, center: Center) {
  const zone = zoneOf(city.tiles[i]!);
  const level = city.level[i]!;
  if (level) {
    const zones = city.side[i]! ** 2 / LOTS_IN_ZONE;
    const busy = Math.min(1, unitsAt(city, i) / zones / TRIP_UNITS[zone]);
    const road = chance(city, busy) ? nearestRoad(city, i) : null;
    if (road === -1) return shrink(city, i);
    // A lot sends out its share of the trips a 3x3 patch would.
    if (road !== null && chance(city, zones)) sendTrip(city, i, road);
  }
  if (!chance(city, LOOK_CHANCE)) return;
  const score = scoreOf(city, i, center);
  if (level === TOP_LEVEL && city.side[i] === 1 && score > SCORE_SURE && merge(city, i)) return;
  if (score > -SCORE_SURE && chance(city, (score + SCORE_REACH) / SCORE_OUT_OF) && isFree(city, i))
    return grow(city, i);
  if (level && score < SCORE_SURE && chance(city, (SCORE_REACH - score) / SCORE_OUT_OF))
    shrink(city, i);
}

function sendTrip(city: City, i: number, road: number) {
  const arrived = takeTrip(city, road, zoneOf(city.tiles[i]!));
  city.since[i] = arrived ? 0 : Math.min(LOST_TRIPS, city.since[i]! + 1);
}

/** Whether nothing stops it from growing. If trips were the problem it tries once more, as new roads may have opened. */
function isFree(city: City, i: number): boolean {
  const limit = heldBackBy(city, i);
  if (limit !== "trips") return !limit;
  sendTrip(city, i, nearestRoad(city, i));
  return !heldBackBy(city, i);
}

/** Above 0 it would rather grow, below it would rather shrink. */
export function scoreOf(city: City, i: number, center: Center = cityCenter(city)): number {
  if (!city.powered[i]) return SCORE_UNPOWERED;
  const zone = zoneOf(city.tiles[i]!);
  return wanted(city, zone) + placeScore(city, i, center);
}

/** How good the place itself is for what is on it. */
export function placeScore(city: City, i: number, center: Center = cityCenter(city)): number {
  const [x, y, zone] = [xOf(i), yOf(i), zoneOf(city.tiles[i]!)];
  if (zone === "works") return 0;
  if (zone === "shops") return SHOPS_CENTER - SHOPS_CENTER_SLOPE * distanceTo(center, x, y);
  const { landValue, pollution } = city.fields;
  const value = Math.max(0, readField(landValue, x, y) - readField(pollution, x, y));
  return Math.min(HOMES_VALUE_TOP, value * HOMES_VALUE_SLOPE) - HOMES_VALUE_MIDDLE;
}

export type Limit = "road" | "trips" | "pollution" | "density" | "value";
/** What stops a plot from growing however much it is wanted. */
export function heldBackBy(city: City, i: number): Limit | null {
  const [x, y, zone, level] = [xOf(i), yOf(i), zoneOf(city.tiles[i]!), city.level[i]!];
  if (nearestRoad(city, i) === -1) return "road";
  if (city.since[i]! >= LOST_TRIPS) return "trips";
  if (zone === "homes") {
    if (readField(city.fields.pollution, x, y) > HOMES_MAX_POLLUTION) return "pollution";
    if (level === 1 && readField(city.fields.density, x, y) <= FLATS_DENSITY) return "density";
  }
  if (zone === "shops" && readField(city.fields.landValue, x, y) < (SHOPS_VALUE[level] ?? 0))
    return "value";
  return null;
}

function grow(city: City, i: number) {
  const level = city.level[i]!;
  if (level === TOP_LEVEL) return;
  if (level === 0) {
    if (city.tiles[i] === Tile.Homes && chance(city, CIVIC_CHANCE) && openCivic(city, i)) return;
    city.look[i] = dice(city, LOOKS);
  }
  city.level[i] = level + 1;
  markGrowth(city, i, 1);
}

/** A bigger building splits into full lots, and a lot goes down one level. */
function shrink(city: City, i: number) {
  markGrowth(city, i, -1);
  if (city.side[i]! > 1)
    for (const each of plotTiles(city, i))
      place(city, each, city.tiles[each] as Tile, 1, dice(city, LOOKS), TOP_LEVEL);
  else if (--city.level[i]! === 0) city.since[i] = 0;
}

function markGrowth(city: City, i: number, sign: number) {
  const { cell, w, data } = city.fields.growth;
  const at = Math.floor(yOf(i) / cell) * w + Math.floor(xOf(i) / cell);
  data[at] = Math.max(0, Math.min(255, data[at]! + sign * GROWTH_PER_LOT * city.side[i]! ** 2));
}

/** Joins a full lot and its full neighbors into one bigger building, if they make a square. */
function merge(city: City, i: number): boolean {
  const tile = city.tiles[i] as Tile;
  const isFull = (each: number) => city.tiles[each] === tile && city.level[each] === TOP_LEVEL;
  for (const side of [3, 2]) {
    if (side === 2 && !chance(city, MERGE_SMALL_CHANCE)) return false;
    const first = squareAround(city, i, side, isFull);
    if (first === -1) continue;
    place(city, first, tile, side, dice(city, LOOKS), TOP_LEVEL);
    markGrowth(city, first, 1);
    return true;
  }
  return false;
}

/** The top left of a square of single lots that holds `i` and passes `fits`, tried from a random corner. Or -1. */
function squareAround(city: City, i: number, side: number, fits: (i: number) => boolean): number {
  const start = dice(city, side * side);
  for (let n = 0; n < side * side; n++) {
    const spot = (start + n) % (side * side);
    const [x, y] = [xOf(i) - (spot % side), yOf(i) - Math.floor(spot / side)];
    if (!inside(x, y) || !inside(x + side - 1, y + side - 1)) continue;
    let ok = true;
    for (let k = 0; ok && k < side * side; k++) {
      const each = (y + Math.floor(k / side)) * WIDTH + x + (k % side);
      ok = city.plot[each] === each && city.side[each] === 1 && fits(each);
    }
    if (ok) return y * WIDTH + x;
  }
  return -1;
}

const CIVICS = [Tile.Hospital, Tile.Church] as const;
const civicsWanted = (city: City) => Math.floor(city.count.homes / HOMES_PER_CIVIC);

/** Turns a free 3x3 of empty Homes lots into a hospital or a church, if the city is short of one. */
function openCivic(city: City, i: number): boolean {
  const target = civicsWanted(city);
  if (!target) return false;
  const first = squareAround(
    city,
    i,
    CIVIC_SIDE,
    (each) => city.tiles[each] === Tile.Homes && city.level[each] === 0,
  );
  if (first === -1) return false;
  for (const tile of CIVICS) {
    let count = 0;
    for (let n = 0; n < SIZE; n++) if (city.tiles[n] === tile && city.plot[n] === n) count++;
    if (count >= target) continue;
    place(city, first, tile, CIVIC_SIDE, dice(city, LOOKS));
    tell(city, tile === Tile.Hospital ? "A hospital opened." : "A church opened.", "good", first);
    return true;
  }
  return false;
}

/** Once a month: a hospital or church that the city no longer needs may go back to empty Homes lots. */
export function closeCivics(city: City, counted: Census) {
  for (const tile of CIVICS)
    if (counted.buildings[tile]! > civicsWanted(city) && chance(city, CIVIC_CLOSE_CHANCE)) {
      const first = city.tiles.indexOf(tile);
      for (const each of plotTiles(city, first)) place(city, each, Tile.Homes, 1);
    }
}
