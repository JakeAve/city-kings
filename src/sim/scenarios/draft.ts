// Tools for laying out a town in code. Places are in tiles, and a drawing that breaks the building rules throws.

import { HEIGHT, ROAD_REACH, WIDTH } from "../../balance";
import { build, planBuild, type Tool, toolSide } from "../build";
import {
  at,
  type City,
  CIVIC_TILES,
  conducts,
  dice,
  hasRail,
  hasRoad,
  inside,
  isBuilding,
  isZone,
  place,
  plotTiles,
  put,
  roll,
  SIZE,
  Tile,
  xOf,
  yOf,
  type Zone,
  ZONE_TILES,
} from "../city";
import { spreadPower } from "../power";

export type Point = readonly [x: number, y: number];
/** Two opposite corners, both inside it. */
export type Area = readonly [x0: number, y0: number, x1: number, y1: number];
type Line = "road" | "rail" | "wire";
type Special = "hospital" | "church";

const LOOKS = 256;
const TOP = 4;
const WOODS_KEPT = 0.2;
/** How much lower the town is at its edge, and how far out it starts to leave lots out. */
const THINNING = 0.4;
const EDGE = 0.75;

export type Draft = ReturnType<typeof draft>;

export function draft(city: City) {
  const fail = (what: string): never => {
    throw new Error(`${city.name}: ${what}`);
  };

  /** A line through all the points. Where two points are not in line, it turns once between them. */
  function line(tool: Line, ...points: Point[]) {
    points.slice(1).forEach((to, n) => {
      const from = points[n]!;
      const plan = planBuild(city, tool, at(...from), at(...to));
      if (!build(city, plan) && plan.tiles.length)
        fail(`${tool} from ${from.join()} to ${to.join()}. ${plan.problem}`);
    });
  }

  /** The points of a slope that climbs in `treads` even steps, for a road that runs at an angle. */
  function slope([x0, y0]: Point, [x1, y1]: Point, treads: number): Point[] {
    const part = (n: number, from: number, to: number) =>
      Math.round(from + ((to - from) * n) / treads);
    return Array.from({ length: treads + 1 }, (_, n) => n).flatMap((n): Point[] => {
      const here: Point = [part(n, x0, x1), part(n, y0, y1)];
      return n < treads ? [here, [part(n + 1, x0, x1), here[1]]] : [here];
    });
  }

  function nearRoad(i: number, reach: number) {
    for (let y = yOf(i) - reach; y <= yOf(i) + reach; y++)
      for (let x = xOf(i) - reach; x <= xOf(i) + reach; x++)
        if (inside(x, y) && (hasRoad(city.tiles[at(x, y)]!) || hasRail(city.tiles[at(x, y)]!)))
          return true;
    return false;
  }

  let heart = { x: WIDTH / 2, y: HEIGHT / 2, radius: WIDTH };
  /** Where the town is tallest. It thins out toward `radius`, and leaves off in single houses there. */
  function middle([x, y]: Point, radius: number) {
    heart = { x, y, radius };
  }

  /** Free tiles of an area. Most woods count too where `cleared`. */
  function free([x0, y0, x1, y1]: Area, cleared: boolean) {
    const tiles: number[] = [];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = at(x, y);
        const tile = city.tiles[i];
        if (
          city.ground[i] ||
          (tile !== Tile.Empty && !(cleared && tile === Tile.Trees && roll(city) > WOODS_KEPT))
        )
          continue;
        tiles.push(i);
      }
    return tiles;
  }

  /** Zones what is free in an area and within `reach` of a road, and builds on it: up to `size`, with some lots left empty. */
  function zone(
    kind: Zone,
    area: Area,
    size: number,
    { reach = ROAD_REACH as number, empty = 0.06 } = {},
  ) {
    for (const i of free(area, true)) {
      if (!nearRoad(i, reach)) continue;
      const out = Math.hypot(xOf(i) - heart.x, yOf(i) - heart.y) / heart.radius;
      if (roll(city) < (out - EDGE) * 2) continue;
      const level = Math.round(size * (1.1 - THINNING * out) - roll(city) * 1.6 + 0.4);
      const built = roll(city) < empty ? 0 : Math.max(1, Math.min(TOP, level));
      place(city, i, ZONE_TILES[kind], 1, dice(city, LOOKS), built);
    }
  }

  function parks(...areas: Area[]) {
    for (const area of areas)
      for (const i of free(area, false)) place(city, i, Tile.Park, 1, dice(city, LOOKS));
  }

  /** One building, by its top left tile. */
  function civic(tool: Exclude<Tool, Line | Zone | "bulldoze" | "park"> | Special, [x, y]: Point) {
    const i = at(x, y);
    if (tool === "hospital" || tool === "church")
      return place(city, i, CIVIC_TILES[tool], 3, dice(city, LOOKS));
    // The tool centers a building on the tile it is given.
    const middle = i + Math.floor((toolSide(tool) - 1) / 2) * (WIDTH + 1);
    const plan = planBuild(city, tool, middle, middle);
    if (!build(city, plan)) fail(`${tool} at ${x},${y}. ${plan.problem}`);
  }

  /** Carries power over roads and rails wherever they part two pieces of the city. */
  function joinPower() {
    const group = new Int32Array(SIZE).fill(-1);
    const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)));
    const join = (a: number, b: number) => (group[find(a)] = find(b));
    const carries = (i: number) => conducts(city.tiles[i]!);
    for (let i = 0; i < SIZE; i++) if (carries(i)) group[i] = i;
    for (let i = 0; i < SIZE; i++) {
      if (!carries(i)) continue;
      if (xOf(i) < WIDTH - 1 && carries(i + 1)) join(i, i + 1);
      if (yOf(i) < HEIGHT - 1 && carries(i + WIDTH)) join(i, i + WIDTH);
    }
    for (let i = 0; i < SIZE; i++) {
      if (carries(i) || !(hasRoad(city.tiles[i]!) || hasRail(city.tiles[i]!))) continue;
      const [x, y] = [xOf(i), yOf(i)];
      for (const [a, b] of [
        [x > 0 && x < WIDTH - 1, 1],
        [y > 0 && y < HEIGHT - 1, WIDTH],
      ] as const) {
        const [from, to] = [i - b, i + b];
        if (!a || !carries(from) || !carries(to) || find(from) === find(to)) continue;
        if (!isBuilding(city.tiles[from]!) && !isBuilding(city.tiles[to]!)) continue;
        if (!build(city, planBuild(city, "wire", from, to))) continue;
        group[i] = i;
        join(i, from);
        join(i, to);
        break;
      }
    }
  }

  /** Takes away stray lots that no power reaches. */
  function clearDark() {
    spreadPower(city);
    for (let i = 0; i < SIZE; i++)
      if (isZone(city.tiles[i]!) && !city.powered[i]) put(city, i, Tile.Empty);
  }

  /** Full lots that make a square become one bigger building, here and there. */
  function joinLots(odds: number) {
    for (let i = 0; i < SIZE; i++) {
      const side = roll(city) < 1 / 3 ? 3 : 2;
      const [x, y] = [xOf(i), yOf(i)];
      if (roll(city) > odds || !inside(x + side - 1, y + side - 1)) continue;
      const tile = city.tiles[i]!;
      if (city.level[i] !== TOP) continue;
      const square = Array.from(
        { length: side * side },
        (_, n) => i + (n % side) + Math.floor(n / side) * WIDTH,
      );
      if (
        square.every(
          (n) => city.tiles[n] === tile && city.level[n] === TOP && plotTiles(city, n).length === 1,
        )
      )
        place(city, i, tile as Tile, side, dice(city, LOOKS), TOP);
    }
  }

  return {
    road: (...points: Point[]) => line("road", ...points),
    rail: (...points: Point[]) => line("rail", ...points),
    wire: (...points: Point[]) => line("wire", ...points),
    slope,
    middle,
    zone,
    parks,
    civic,
    joinPower,
    clearDark,
    joinLots,
  };
}
