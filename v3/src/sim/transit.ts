import type { Rules } from "../balance";
import {
  around,
  type At,
  type City,
  type Ferry,
  inside,
  isWater,
  roadKind,
  SIZE,
  Stop,
  tileAt,
  Track,
  type TrackKind,
  Use,
  Way,
  WIDTH,
  xOf,
  yOf,
} from "./city";
import { Layer, layerOf, type Links, node } from "./network";
import { fieldUpkeep, inTheWay, line, type Plan, refuse, wipe } from "./plan";
import { crossingProblem, isRoad, isStreet, pairs } from "./roads";

const TRACKS = { rail: Track.Rail, subway: Track.Subway } as const;
export const trackKind = (city: City, i: number): TrackKind =>
  city.track[i] === Track.Subway ? "subway" : "rail";
const hasStop = (city: City, i: number, stop: Stop) => (city.stops[i]! & stop) !== 0;

const lengthOf = ({ from, to }: Ferry) =>
  Math.abs(xOf(to) - xOf(from)) + Math.abs(yOf(to) - yOf(from));

/** The streets within so many tiles of a stop, a station or a dock. */
export function streetsNear(city: City, stop: number, reach: number) {
  const found: { tile: number; steps: number }[] = [];
  around(stop, reach, (tile, steps) => {
    if (steps <= reach && isStreet(city, tile)) found.push({ tile, steps });
  });
  return found;
}

/** True if trains go on to the next tile to the right or below. Tracks that only run side by side don't join. */
function joins(city: City, x: number, y: number, dx: 0 | 1, dy: 0 | 1): boolean {
  const has = (a: number, b: number) => inside(a, b) && city.track[tileAt(a, b)] !== Track.None;
  if (!has(x, y) || !has(x + dx, y + dy)) return false;
  if (has(x - dx, y - dy) || has(x + 2 * dx, y + 2 * dy)) return true;
  // Two tiles alone, next to two others: these are pieces of two tracks that run the other way.
  return ![1, -1].some(
    (by) => has(x + by * dy, y + by * dx) && has(x + dx + by * dy, y + dy + by * dx),
  );
}

export function linkTransit(city: City, rules: Rules, links: Links) {
  const { transit } = rules;
  // Paid half when getting on and half when getting off.
  const fare = Math.round((city.fare / transit.fareMinute) * 1.5);
  const board = (stop: number, at: number, wait: number) => {
    const isTrain = layerOf(at) === Layer.TrainAcross || layerOf(at) === Layer.TrainDown;
    const { reach, walk } = isTrain
      ? transit.station
      : { reach: transit.reach, walk: transit.walkToStop };
    for (const { tile, steps } of streetsNear(city, stop, reach))
      links.join(node(Layer.Foot, tile), at, wait + steps * walk + fare);
  };

  for (let i = 0; i < SIZE; i++) {
    if (city.bus[i] && isRoad(city, i)) {
      const { time } = rules.roads[roadKind(city, i)];
      links.cross(node(Layer.Bus, i), time + transit.bus.slower, transit.bus.room);
      for (const { j } of pairs(i)) {
        const way = j === i + 1 ? Way.Across : Way.Down;
        if (city.bus[i]! & city.bus[j]! & way) links.join(node(Layer.Bus, i), node(Layer.Bus, j));
      }
    }
    if (hasStop(city, i, Stop.Bus)) board(i, node(Layer.Bus, i), transit.boardTime);
    if (city.track[i]) linkTrack(city, rules, links, i, board);
  }

  const docks = new Set<number>();
  for (const ferry of city.ferries) {
    const time = lengthOf(ferry) * transit.ferry.time;
    links.join(node(Layer.Ferry, ferry.from), node(Layer.Ferry, ferry.to), time);
    docks.add(ferry.from).add(ferry.to);
  }
  for (const dock of docks) {
    links.cross(node(Layer.Ferry, dock), 0, transit.ferry.room);
    board(dock, node(Layer.Ferry, dock), transit.ferry.wait);
  }
}

function linkTrack(
  city: City,
  rules: Rules,
  links: Links,
  i: number,
  board: (stop: number, at: number, wait: number) => void,
) {
  const { transit } = rules;
  const [x, y] = [xOf(i), yOf(i)];
  const isStation = hasStop(city, i, Stop.Station);
  const [across, down] = [node(Layer.TrainAcross, i), node(Layer.TrainDown, i)];
  const time = transit.trainTime + (isStation ? transit.stopTime : 0);
  links.cross(across, time);
  links.cross(down, time);
  const [left, right] = [joins(city, x - 1, y, 1, 0), joins(city, x, y, 1, 0)];
  const [above, below] = [joins(city, x, y - 1, 0, 1), joins(city, x, y, 0, 1)];
  if (right) links.ride(across, across + 1);
  if (below) links.ride(down, down + WIDTH);
  const sides = [left, right, above, below].filter(Boolean).length;
  // A tile alone is a line too, so that it can say why it carries nobody.
  if (!sides) links.rides.push([across, across]);
  if ((left || right) && (above || below)) {
    // A bend is one line. Where lines cross, people change at a station.
    if (sides === 2) links.ride(across, down);
    else if (isStation) links.join(across, down, transit.changeTime);
  }
  if (!isStation) return;
  if (left || right) board(i, across, transit.boardTime);
  if (above || below) board(i, down, transit.boardTime);
}

export const trackUpkeep = (city: City, rules: Rules, i: number) => {
  const { upkeep, stationUpkeep } = rules.transit[trackKind(city, i)];
  return city.track[i] ? upkeep + (hasStop(city, i, Stop.Station) ? stationUpkeep : 0) : 0;
};
export const busUpkeep = (city: City, rules: Rules, i: number) =>
  (city.bus[i] ? rules.transit.bus.upkeep : 0) +
  (hasStop(city, i, Stop.Bus) ? rules.transit.bus.stopUpkeep : 0);
export const ferryUpkeep = (rules: Rules, ferry: Ferry) =>
  2 * rules.transit.ferry.dockUpkeep + lengthOf(ferry) * rules.transit.ferry.upkeep;

export function planTrack(city: City, rules: Rules, kind: TrackKind, from: At, to: At): Plan {
  const tiles = line(from, to)?.filter((i) => city.track[i]! < TRACKS[kind]);
  if (!tiles) return refuse("Tracks are drawn in a straight line on the map");
  if (!tiles.length) return refuse("There is already a track here");
  // Rail needs open land, or crosses a road. A subway goes under anything.
  const land = kind === "rail" ? tiles.filter((i) => !isRoad(city, i)) : [];
  const blocked = land.map((i) => inTheWay(city, i)).find((why) => why !== null);
  const problem = kind === "rail" ? (blocked ?? crossingProblem(city, tiles, "rail")) : null;
  if (problem) return refuse(problem);
  const { price, overWater, upkeep, station, stationUpkeep } = rules.transit[kind];
  let total = 0;
  let change = 0;
  for (const i of land) change -= fieldUpkeep(city, rules, i);
  for (const i of tiles) {
    total += price * (isWater(city, i) ? overWater : 1);
    change += upkeep - trackUpkeep(city, rules, i);
    if (hasStop(city, i, Stop.Station)) {
      change += stationUpkeep;
      total += station - rules.transit[trackKind(city, i)].station;
    }
  }
  return {
    price: total,
    upkeep: change,
    why: null,
    apply: () => {
      for (const i of land) wipe(city, i);
      for (const i of tiles) city.track[i] = TRACKS[kind];
    },
  };
}

export function planStation(city: City, rules: Rules, at: At): Plan {
  const i = line(at, at)?.[0];
  if (i === undefined || !city.track[i]) return refuse("A station stands on a track");
  if (hasStop(city, i, Stop.Station)) return refuse("There is already a station here");
  const { station, stationUpkeep } = rules.transit[trackKind(city, i)];
  return {
    price: station,
    upkeep: stationUpkeep,
    why: null,
    apply: () => (city.stops[i]! |= Stop.Station),
  };
}

/** A bus route along a road, with a stop every so many tiles from where it begins. */
export function planBus(city: City, rules: Rules, from: At, to: At, every: number): Plan {
  const tiles = line(from, to);
  if (!tiles) return refuse("Bus routes are drawn in a straight line on the map");
  const gap = tiles.find((i) => !isRoad(city, i));
  if (gap !== undefined) return refuse(`There is no road for the bus at ${xOf(gap)}, ${yOf(gap)}`);
  if (!Number.isInteger(every) || every < 0)
    return refuse("Stops are a whole number of tiles apart");
  const way = from[1] === to[1] ? Way.Across : Way.Down;
  const route = tiles.filter((i) => !(city.bus[i]! & way));
  const stops = tiles.filter(
    (i, n) =>
      every > 0 &&
      n % every === 0 &&
      isStreet(city, i) &&
      !isWater(city, i) &&
      !hasStop(city, i, Stop.Bus),
  );
  if (!route.length && !stops.length) return refuse("There is already a bus here");
  const { upkeep, stop, stopUpkeep } = rules.transit.bus;
  const added = route.filter((i) => !city.bus[i]).length;
  return {
    price: stop * stops.length,
    upkeep: upkeep * added + stopUpkeep * stops.length,
    why: null,
    apply: () => {
      for (const i of route) city.bus[i]! |= way;
      for (const i of stops) city.stops[i]! |= Stop.Bus;
    },
  };
}

export function planBusStop(city: City, rules: Rules, at: At): Plan {
  const i = line(at, at)?.[0];
  if (i === undefined || !city.bus[i]) return refuse("A bus stop stands on a bus route");
  if (hasStop(city, i, Stop.Bus)) return refuse("There is already a stop here");
  return {
    price: rules.transit.bus.stop,
    upkeep: rules.transit.bus.stopUpkeep,
    why: null,
    apply: () => (city.stops[i]! |= Stop.Bus),
  };
}

/** The water it sails over, docks included. */
export const ferryTiles = ({ from, to }: Ferry): number[] =>
  line([xOf(from), yOf(from)], [xOf(to), yOf(to)]) ?? [];

export function planFerry(city: City, rules: Rules, from: At, to: At): Plan {
  const tiles = line(from, to);
  if (!tiles || tiles.length < 2) return refuse("A ferry sails in a straight line on the map");
  if (!tiles.every((i) => isWater(city, i) && city.use[i] !== Use.Building))
    return refuse("A ferry needs open water all the way");
  const ferry: Ferry = { from: tiles[0]!, to: tiles.at(-1)! };
  if (city.use[ferry.from] !== Use.Empty || city.use[ferry.to] !== Use.Empty)
    return refuse("A dock can't be under a bridge");
  if (city.ferries.some((f) => tiles.includes(f.from) && tiles.includes(f.to)))
    return refuse("There is already a ferry here");
  return {
    price: 2 * rules.transit.ferry.dock,
    upkeep: ferryUpkeep(rules, ferry),
    why: null,
    apply: () => city.ferries.push(ferry),
  };
}
