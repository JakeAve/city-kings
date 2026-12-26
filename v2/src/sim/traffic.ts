import {
  DEAD_END_MOVES,
  DECAY_BELOW,
  DECAY_CHANCE,
  HEIGHT,
  ROAD_REACH,
  TRAFFIC_FADE,
  TRAFFIC_FAST_FADE,
  TRAFFIC_FAST_FROM,
  TRAFFIC_MAX,
  TRIP_MOVES,
  TRIP_TRAFFIC,
  WIDTH,
} from "../balance";
import type { City, Zone } from "./city";
import { chance, dice, hasRail, hasRoad, inside, SIZE, Tile, wreck, xOf, yOf } from "./city";

const carries = (tile: number) => hasRoad(tile) || hasRail(tile);

/** The tile of a road or rail within reach of a plot, one of the nearest. -1 if there is none. */
export function nearestRoad(city: City, i: number): number {
  const [x, y, side] = [xOf(i), yOf(i), city.side[i]!];
  for (let out = 1; out <= ROAD_REACH; out++) {
    // Around the ring, from a corner picked by the tile's number, so that no side is always first.
    const edge = side + 2 * out - 1;
    const start = (i * edge) % (edge * 4);
    for (let n = 0; n < edge * 4; n++) {
      const spot = (start + n) % (edge * 4);
      const along = spot % edge;
      const turn = Math.floor(spot / edge);
      const dx = turn === 0 ? along : turn === 1 ? edge : turn === 2 ? edge - along : 0;
      const dy = turn === 0 ? 0 : turn === 1 ? along : turn === 2 ? edge : edge - along;
      const [rx, ry] = [x - out + dx, y - out + dy];
      if (inside(rx, ry) && carries(city.tiles[ry * WIDTH + rx]!)) return ry * WIDTH + rx;
    }
  }
  return -1;
}

const isWork = (tile: number) => tile === Tile.Seaport || tile === Tile.Airport;
/** Where a trip from each zone may end. */
const GOALS: Record<Zone, (tile: number) => boolean> = {
  homes: (t) =>
    t === Tile.Shops ||
    t === Tile.Works ||
    isWork(t) ||
    t === Tile.Coal ||
    t === Tile.Nuclear ||
    t === Tile.Police ||
    t === Tile.FireStation ||
    t === Tile.Stadium,
  shops: (t) =>
    t === Tile.Homes ||
    t === Tile.Hospital ||
    t === Tile.Church ||
    t === Tile.Shops ||
    t === Tile.Works ||
    t === Tile.Seaport,
  works: (t) => t === Tile.Homes || t === Tile.Hospital || t === Tile.Church,
};

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const route = new Uint16Array(TRIP_MOVES + 1);

/** The tile next to `i` that way (0 is up, then clockwise), or -1 at the edge of the map. */
function beside(i: number, way: number) {
  const [x, y] = [(i % WIDTH) + DX[way]!, Math.floor(i / WIDTH) + DY[way]!];
  return x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? -1 : y * WIDTH + x;
}

/** Wanders along roads and rail from `start`, and leaves traffic behind if it gets somewhere. False if it doesn't. */
export function takeTrip(city: City, start: number, zone: Zone): boolean {
  const { tiles } = city;
  const isGoal = GOALS[zone];
  let length = 0;
  let back = -1;
  route[length++] = start;
  for (let moves = 0; moves < TRIP_MOVES; moves++) {
    const here = route[length - 1]!;
    const first = dice(city, 4);
    let way = -1;
    for (let n = 0; n < 4; n++) {
      const each = (first + n) % 4;
      const tile = beside(here, each);
      if (tile === -1) continue;
      if (length > 1 && isGoal(tiles[tile]!)) {
        leaveTraffic(city, length);
        return true;
      }
      if (way === -1 && each !== back && carries(tiles[tile]!)) way = each;
    }
    if (way !== -1) {
      route[length++] = beside(here, way);
      back = (way + 2) % 4;
    } else {
      // A dead end: one step back, and it may try any way from there.
      if (length === 1) return false;
      length--;
      back = -1;
      moves += DEAD_END_MOVES;
    }
  }
  return false;
}

/** Only roads fill up. Rail takes people off them. */
function leaveTraffic(city: City, length: number) {
  const { cell, w, data } = city.fields.traffic;
  for (let n = 0; n < length; n += 2) {
    const i = route[n]!;
    if (hasRail(city.tiles[i]!)) continue;
    const at = Math.floor(yOf(i) / cell) * w + Math.floor(xOf(i) / cell);
    data[at] = Math.min(TRAFFIC_MAX, data[at]! + TRIP_TRAFFIC);
  }
}

export function fadeTraffic(city: City) {
  const { data } = city.fields.traffic;
  for (let n = 0; n < data.length; n++) {
    const value = data[n]!;
    if (value)
      data[n] = Math.max(0, value - (value > TRAFFIC_FAST_FROM ? TRAFFIC_FAST_FADE : TRAFFIC_FADE));
  }
}

/** Roads and rail that don't get their money slowly fall apart. */
export function wearRoads(city: City) {
  if (city.effect.roads >= DECAY_BELOW) return;
  const odds = (1 - city.effect.roads) * DECAY_CHANCE;
  for (let i = 0; i < SIZE; i++) {
    const tile = city.tiles[i]!;
    if ((tile === Tile.Road || tile === Tile.Rail || tile === Tile.RoadRail) && chance(city, odds))
      wreck(city, i);
  }
}
