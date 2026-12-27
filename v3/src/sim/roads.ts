import type { Rules } from "../balance";
import {
  around,
  type At,
  type City,
  hash,
  HEIGHT,
  isWater,
  ROAD_KINDS,
  type RoadKind,
  roadKind,
  SIZE,
  Use,
  WIDTH,
  xOf,
  yOf,
} from "./city";
import { Layer, type Links, node } from "./network";
import { type Site, tilesOf } from "./sites";
import { fieldUpkeep, line, type Plan, refuse, wipe } from "./plan";

export const isRoad = (city: City, i: number) => city.use[i] === Use.Road;
/** A road that lots, stops and people on foot can use. */
export const isStreet = (city: City, i: number) =>
  isRoad(city, i) && roadKind(city, i) !== "highway";

export interface Streets {
  /** Every lot of homes, Shops, Works or farm with a street in reach, in the city's own order. */
  lots: number[];
  /** The nearest street to each lot, or -1. */
  door: Int32Array;
  /** 1 where a paved road brings power and water. */
  paved: Uint8Array;
}

export function streetsOf(city: City, rules: Rules, farms: Site<"farm">[]): Streets {
  const lots: number[] = [];
  const door = new Int32Array(SIZE).fill(-1);
  const paved = new Uint8Array(SIZE);
  // One street is enough for a whole farm. Land without a field or farmhouse is no part of it.
  const farmDoor = new Map(
    farms.flatMap(({ parts, door }) => parts.flatMap(tilesOf).map((i) => [i, door] as const)),
  );
  for (let i = 0; i < SIZE; i++) {
    const use = city.use[i]!;
    if (use < Use.Homes || use > Use.Farm) continue;
    if (use === Use.Farm && !farmDoor.has(i)) continue;
    let nearest = Infinity;
    around(i, rules.roads.reach, (tile, steps) => {
      if (!isStreet(city, tile)) return;
      if (roadKind(city, tile) !== "dirt") paved[i] = 1;
      if (steps < nearest) {
        nearest = steps;
        door[i] = tile;
      }
    });
    if (door[i]! < 0) door[i] = farmDoor.get(i) ?? -1;
    if (door[i]! >= 0) lots.push(i);
  }
  const turn = new Map(lots.map((i) => [i, hash(city.seed, i)]));
  lots.sort((a, b) => turn.get(a)! - turn.get(b)! || a - b);
  return { lots, door, paved };
}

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

export function linkRoads(city: City, rules: Rules, links: Links) {
  for (let i = 0; i < SIZE; i++) {
    if (!isRoad(city, i)) continue;
    const { time, room } = rules.roads[roadKind(city, i)];
    links.cross(node(Layer.Car, i), time, room);
    for (const { j, before, after } of pairs(i)) {
      if (!isRoad(city, j)) continue;
      const [here, there] = [isStreet(city, i), isStreet(city, j)];
      // A street that ends at a highway is a ramp. One that goes on at the other side passes under it.
      if (here !== there) {
        const beyond = here ? after : before;
        if (beyond >= 0 && isStreet(city, beyond)) {
          if (here) links.join(node(Layer.Car, i), node(Layer.Car, beyond), time);
          continue;
        }
      }
      links.join(node(Layer.Car, i), node(Layer.Car, j));
    }
  }
}

/** Streets that leave the map, straight over its edge, and the jobs they lead to. */
export function waysOut(city: City, rules: Rules): { tile: number; jobs: number }[] {
  const found: { tile: number; jobs: number }[] = [];
  for (let i = 0; i < SIZE; i++) {
    const [x, y] = [xOf(i), yOf(i)];
    const side = x === 0 || x === WIDTH - 1;
    const end = y === 0 || y === HEIGHT - 1;
    if (side === end || !isStreet(city, i)) continue;
    const along = side ? WIDTH : 1;
    if (isRoad(city, i - along) || isRoad(city, i + along)) continue;
    found.push({ tile: i, jobs: rules.roads.jobsBeyond[roadKind(city, i)] });
  }
  return found;
}

export const roadUpkeep = (city: City, rules: Rules, i: number) =>
  rules.roads[roadKind(city, i)].upkeep * (isWater(city, i) ? rules.roads.bridge : 1);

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
    } else if (city.use[i] !== Use.Empty && city.level[i]! > 0)
      return refuse(`A building is in the way at ${xOf(i)}, ${yOf(i)}`);
    else if (city.use[i]! >= Use.Park)
      return refuse(`Something is in the way at ${xOf(i)}, ${yOf(i)}`);
    if (city.ferries.some((ferry) => ferry.from === i || ferry.to === i))
      return refuse(`A ferry dock is in the way at ${xOf(i)}, ${yOf(i)}`);
    if (!isRoad(city, i)) plan.upkeep -= fieldUpkeep(city, rules, i);
    const times = isWater(city, i) ? rules.roads.bridge : 1;
    plan.price += price * times;
    plan.upkeep += upkeep * times;
    build.push(i);
  }
  if (!build.length) return refuse("There is already a road as good as this");
  plan.apply = () => {
    for (const i of build) {
      if (!isRoad(city, i)) wipe(city, i);
      city.use[i] = Use.Road;
      city.kind[i] = rank;
    }
  };
  return plan;
}
