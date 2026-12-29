import type { Rules } from "../balance";
import {
  around,
  type At,
  type City,
  edgeTiles,
  hash,
  HEIGHT,
  isWater,
  ROAD_KINDS,
  type RoadKind,
  roadKind,
  SIZE,
  Track,
  Use,
  WIDTH,
  xOf,
  yOf,
} from "./city";
import { Layer, type Links, node, travelTime } from "./network";
import { beside, type Site, tilesOf } from "./sites";
import { fieldUpkeep, inTheWay, line, type Plan, refuse, wipe } from "./plan";

export const isRoad = (city: City, i: number) => city.use[i] === Use.Road;
/** A road that lots, stops and people on foot can use. */
export const isStreet = (city: City, i: number) =>
  isRoad(city, i) && roadKind(city, i) !== "highway";

export interface Streets {
  /** Every lot of homes, Shops, Works or farm with a street in reach, in the city's own order. */
  lots: number[];
  /** The same lots by tile, for sums of whole numbers: those are the same in any order, and memory is read in a row. */
  inRows: Int32Array;
  /** The nearest street to each lot, or -1. On a farm it can be far away. */
  door: Int32Array;
  /** The best kind of street in reach, from 1 for dirt. */
  best: Uint8Array;
}

export function streetsOf(city: City, rules: Rules, farms: Site<"farm">[]): Streets {
  const lots: number[] = [];
  const door = new Int32Array(SIZE).fill(-1);
  const best = new Uint8Array(SIZE);
  // Land without a field or farmhouse is no part of a farm.
  const isFarm = new Set(farms.flatMap(({ parts }) => parts.flatMap(tilesOf)));
  for (let i = 0; i < SIZE; i++) {
    const use = city.use[i]!;
    if (use < Use.Homes || use > Use.Farm) continue;
    let nearest = Infinity;
    around(i, rules.roads.reach, (tile, steps) => {
      if (!isStreet(city, tile)) return;
      best[i] = Math.max(best[i]!, city.kind[tile]!);
      if (steps < nearest) {
        nearest = steps;
        door[i] = tile;
      }
    });
    if (door[i]! >= 0 && (use !== Use.Farm || isFarm.has(i))) lots.push(i);
  }
  // One street is enough for a whole farm: land farther in uses the street of the land before it.
  for (const { tiles } of farms) {
    const own = new Set(tiles);
    const found = tiles.filter((i) => door[i]! >= 0);
    for (const i of found)
      for (const next of beside(i)) {
        if (!own.has(next) || door[next]! >= 0) continue;
        door[next] = door[i]!;
        found.push(next);
        if (isFarm.has(next)) lots.push(next);
      }
  }
  // The city's own order goes by a number for each lot. Together with its tile that is one number, which sorts fast.
  const places = SIZE + 1;
  const turns = Float64Array.from(lots, (i) => Math.floor(hash(city.seed, i) * TURNS) * places + i);
  turns.sort();
  const inRows = Int32Array.from(lots).sort();
  return { lots: Array.from(turns, (n) => n % places), inRows, door, best };
}
/** So many turns times the largest map is still a whole number. */
const TURNS = 2 ** 32;

/** The tile next to `i`, `by` 1 or WIDTH tiles on or back, or -1 off the map. */
const next = (i: number, by: number) =>
  i + by < 0 || i + by >= SIZE || (Math.abs(by) === 1 && yOf(i + by) !== yOf(i)) ? -1 : i + by;
const nextTo = (i: number, by: number) => [next(i, by), next(i, -by)].filter((each) => each >= 0);
/** The ways a line of tiles can run: one tile alone could go either way. */
const waysOf = (tiles: number[]) =>
  tiles.length > 1 ? [Math.abs(tiles[1]! - tiles[0]!)] : [1, WIDTH];

/** The tiles right of and below `i`, with the tiles beyond both ends of the pair (-1 off the map). */
export function pairs(i: number): { j: number; before: number; after: number }[] {
  const [x, y] = [xOf(i), yOf(i)];
  const found: { j: number; before: number; after: number }[] = [];
  if (x < WIDTH - 1)
    found.push({ j: i + 1, before: x > 0 ? i - 1 : -1, after: x < WIDTH - 2 ? i + 2 : -1 });
  if (y < HEIGHT - 1)
    found.push({
      j: i + WIDTH,
      before: y > 0 ? i - WIDTH : -1,
      after: y < HEIGHT - 2 ? i + 2 * WIDTH : -1,
    });
  return found;
}

/** A street beside a highway that neither ends at it nor meets its end, so it doesn't join. */
function runsAlong(city: City, street: number, behind: number, beyond: number, by: number) {
  const comes = behind >= 0 && isStreet(city, behind);
  const isMet = beyond >= 0 && isRoad(city, beyond);
  const side = by === 1 ? WIDTH : 1;
  return !comes && !isMet && nextTo(street, side).some((each) => isStreet(city, each));
}

/**
 * Straight streets: tiles in a row that are the same kind. A crossing belongs to the longer one, so that every tile is
 * in one street. Gives the street of a tile, as one of its own tiles or below 0 for one that runs down.
 */
export function streetsBy(kindAt: (i: number) => number): (i: number) => number {
  const longest = (i: number, by: number, most: number) => {
    const kind = kindAt(i);
    let [from, to] = [i, i];
    const row = by === 1 ? Math.floor(i / WIDTH) : 0;
    const isIn = (at: number) =>
      at >= 0 && at < most && (by !== 1 || Math.floor(at / WIDTH) === row) && kindAt(at) === kind;
    while (isIn(from - by)) from -= by;
    while (isIn(to + by)) to += by;
    return { from, length: (to - from) / by };
  };
  return (i) => {
    const [across, down] = [longest(i, 1, SIZE), longest(i, WIDTH, SIZE)];
    return across.length >= down.length ? across.from : -1 - down.from;
  };
}

export function linkRoads(city: City, rules: Rules, links: Links) {
  for (let i = 0; i < SIZE; i++) {
    if (!isRoad(city, i)) continue;
    const { time: seconds, room } = rules.roads[roadKind(city, i)];
    const time = travelTime(rules, seconds);
    links.cross(node(Layer.Car, i), time, room);
    for (const { j, before, after } of pairs(i)) {
      if (!isRoad(city, j)) continue;
      const [here, there] = [isStreet(city, i), isStreet(city, j)];
      // A street that ends at a highway is a ramp. One that goes on at the other side passes under it.
      if (here !== there) {
        const [street, behind, beyond] = here ? [i, before, after] : [j, after, before];
        if (beyond >= 0 && isStreet(city, beyond)) {
          if (here) links.join(node(Layer.Car, i), node(Layer.Car, beyond), time);
          continue;
        }
        if (runsAlong(city, street, behind, beyond, j - i)) continue;
      }
      links.join(node(Layer.Car, i), node(Layer.Car, j));
    }
  }
}

/** Roads that leave the map, straight over its edge, and the jobs they lead to. */
export function waysOut(city: City, rules: Rules): { tile: number; jobs: number }[] {
  const found: { tile: number; jobs: number }[] = [];
  for (const i of edgeTiles()) {
    const [x, y] = [xOf(i), yOf(i)];
    const side = x === 0 || x === WIDTH - 1;
    const end = y === 0 || y === HEIGHT - 1;
    if (side === end || !isRoad(city, i)) continue;
    const along = side ? WIDTH : 1;
    if (isRoad(city, i - along) || isRoad(city, i + along)) continue;
    found.push({ tile: i, jobs: rules.roads.jobsBeyond[roadKind(city, i)] });
  }
  return found;
}

const bridgeTimes = (city: City, rules: Rules, i: number) =>
  isWater(city, i) ? rules.roads.bridge : 1;
export const roadUpkeep = (city: City, rules: Rules, i: number) =>
  rules.roads[roadKind(city, i)].upkeep * bridgeTimes(city, rules, i);

const NO_BANK = "There is no land on the other side for a bridge";

/** Why no bridge of this kind can stand where a line of road goes over water, or null. */
function bridgeProblem(
  city: City,
  rules: Rules,
  kind: RoadKind,
  line: number[],
  build: number[],
  way: number,
): string | null {
  const drawn = new Set(line);
  const seen = new Set<number>();
  for (const i of build) {
    if (!isWater(city, i) || seen.has(i)) continue;
    // All the water between the two banks, however much of it this line covers.
    const water = [i];
    const banks = [-way, way].map((by) => {
      let at = next(i, by);
      for (; at >= 0 && isWater(city, at); at = next(at, by)) water.push(at);
      return at;
    });
    for (const each of water) seen.add(each);
    if (banks.includes(-1)) return NO_BANK;
    const { longest } = rules.roads[kind];
    if (water.length > longest)
      return `The water is ${water.length} tiles wide here, and this kind of bridge reaches ${longest}`;
    if (!water.every((each) => drawn.has(each) || isRoad(city, each)))
      return "A bridge goes all the way from bank to bank";
    const side = way === 1 ? WIDTH : 1;
    if (water.some((a) => nextTo(a, side).some((b) => isWater(city, b) && isRoad(city, b))))
      return "Bridges can't touch or cross each other over water";
  }
  return null;
}

/** The first bridge tile that is right as the city is and wouldn't be after a change. */
export function brokenBridge(city: City, rules: Rules, after: City): number | undefined {
  for (let i = 0; i < SIZE; i++) {
    if (!isRoad(after, i) || !isWater(after, i)) continue;
    const runs = [1, WIDTH].filter((way) =>
      nextTo(i, way).some((each) => isWater(city, each) && isRoad(city, each)),
    );
    // One tile alone could go either way.
    const isRight = (on: City) =>
      (runs.length ? runs : [1, WIDTH]).some(
        (way) => !bridgeProblem(on, rules, roadKind(on, i), [i], [i], way),
      );
    if (!isRight(after) && isRight(city)) return i;
  }
  return undefined;
}

/** Roads and rails cross straight over each other on land, once these new tiles have the road or the rail too. */
export function crossingProblem(city: City, build: number[], what: "road" | "rail"): string | null {
  const added = new Set(build);
  const hasRoad = (i: number) => isRoad(city, i) || (what === "road" && added.has(i));
  const hasRail = (i: number) => city.track[i] === Track.Rail || (what === "rail" && added.has(i));
  const isBad = (i: number) =>
    isWater(city, i) ||
    [1, WIDTH].some((way) => nextTo(i, way).some(hasRoad) && nextTo(i, way).some(hasRail));
  return build.some((i) => hasRoad(i) && hasRail(i) && isBad(i))
    ? "Roads and rails can only cross straight over each other, on land"
    : null;
}

/** The first problem, unless the line has none one of the ways it can run. */
function problemOf(tiles: number[], find: (way: number) => string | null): string | null {
  const problems = waysOf(tiles).map(find);
  // Along a river there is no other side, so what is wrong across it says more.
  return problems.includes(null) ? null : (problems.find((each) => each !== NO_BANK) ?? NO_BANK);
}

/** A line of road. It goes over water as a bridge, and over a worse road as an upgrade. */
export function planRoad(city: City, rules: Rules, kind: RoadKind, from: At, to: At): Plan {
  const tiles = line(from, to);
  if (!tiles) return refuse("Roads are drawn in a straight line on the map");
  const rank = ROAD_KINDS.indexOf(kind) + 1;
  const { price, upkeep } = rules.roads[kind];
  const plan: Plan = { price: 0, upkeep: 0, why: null, apply: () => {} };
  const build: number[] = [];
  for (const i of tiles) {
    if (isRoad(city, i)) {
      if (city.kind[i]! >= rank) continue;
      plan.upkeep -= roadUpkeep(city, rules, i);
      plan.price -= rules.roads[roadKind(city, i)].price * bridgeTimes(city, rules, i);
    } else {
      const why = inTheWay(city, i);
      if (why) return refuse(why);
      plan.upkeep -= fieldUpkeep(city, rules, i);
    }
    const times = bridgeTimes(city, rules, i);
    plan.price += price * times;
    plan.upkeep += upkeep * times;
    build.push(i);
  }
  if (!build.length) return refuse("There is already a road as good as this");
  const problem =
    problemOf(tiles, (way) => bridgeProblem(city, rules, kind, tiles, build, way)) ??
    crossingProblem(city, build, "road");
  if (problem) return refuse(problem);
  // Changed rules can make a better road cheaper.
  plan.price = Math.max(0, plan.price);
  plan.apply = () => {
    for (const i of build) {
      if (!isRoad(city, i)) wipe(city, i);
      city.use[i] = Use.Road;
      city.kind[i] = rank;
    }
  };
  return plan;
}
