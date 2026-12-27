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
import { Layer, type Links, MINUTE, node, rideAt, timeOf, travelTime } from "./network";
import { fieldUpkeep, inTheWay, line, type Plan, refuse, wipe } from "./plan";
import { crossingProblem, isRoad, isStreet } from "./roads";
import { count } from "./sites";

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

/** The nodes at both ends of a ferry: `from` first. */
export function docksOf({ from, to }: Ferry): [number, number] {
  const isAcross = yOf(from) === yOf(to);
  const [there, back] = isAcross
    ? [Layer.FerryRight, Layer.FerryLeft]
    : [Layer.FerryDown, Layer.FerryUp];
  return from < to ? [node(there, from), node(back, to)] : [node(back, from), node(there, to)];
}

/** What a fare feels like, each time people get on or off: half and half. */
export const fareTime = (rules: Rules, fare: number | null) =>
  timeOf(((fare ?? 0) / rules.transit.fareMinute) * 30);
/** How far people walk to get on. */
export const reachTo = (rules: Rules, at: number) =>
  rideAt(at) === "metro" ? rules.transit.station.reach : rules.transit.reach;

export function linkTransit(city: City, rules: Rules, links: Links) {
  const { transit } = rules;
  const fare = fareTime(rules, city.fare);
  /** By tile: the nodes where people get on. */
  const stops = new Map<number, number[]>();
  const board = (stop: number, at: number, seconds: number) => {
    const isMetro = rideAt(at) === "metro";
    const walk = travelTime(rules, isMetro ? transit.station.walk : transit.walkToStop);
    const wait = timeOf(seconds);
    for (const { tile, steps } of streetsNear(city, stop, reachTo(rules, at)))
      links.join(node(Layer.Foot, tile), at, wait + steps * walk + fare);
    stops.set(stop, [...(stops.get(stop) ?? []), at]);
  };

  for (let i = 0; i < SIZE; i++) {
    if (city.bus[i] && isRoad(city, i)) linkBus(city, rules, links, i, board);
    if (city.track[i]) linkTrack(city, rules, links, i, board);
  }
  for (const ferry of city.ferries) {
    const docks = docksOf(ferry);
    // Half at each dock, so that a full ferry takes longer.
    const time = travelTime(rules, (lengthOf(ferry) * transit.ferry.time) / 2);
    for (const dock of docks) links.cross(dock, time, transit.ferry.room);
    links.ride(...docks);
    board(ferry.from, docks[0], transit.ferry.wait);
    board(ferry.to, docks[1], transit.ferry.wait);
  }

  const [change, step] = [timeOf(transit.changeTime), travelTime(rules, transit.walkToStop)];
  // One trip has one fare, so people who change don't feel it again.
  for (const [stop, nodes] of stops)
    around(stop, transit.reach, (tile, steps) => {
      if (steps > transit.reach) return;
      for (const other of stops.get(tile) ?? [])
        for (const at of nodes) if (at < other) links.change(at, other, change + steps * step);
    });
}

type Board = (stop: number, at: number, seconds: number) => void;

function linkBus(city: City, rules: Rules, links: Links, i: number, board: Board) {
  const { bus, boardTime } = rules.transit;
  const { time } = rules.roads[roadKind(city, i)];
  const [x, y] = [xOf(i), yOf(i)];
  const runs = (a: number, b: number, way: Way) =>
    inside(a, b) && isRoad(city, tileAt(a, b)) && (city.bus[tileAt(a, b)]! & way) !== 0;
  const [across, down] = [node(Layer.BusAcross, i), node(Layer.BusDown, i)];
  const begin = (at: number, goesOn: boolean, by: number) => {
    links.cross(at, travelTime(rules, time + bus.slower), bus.room);
    // A tile alone is a line too, so that its costs have an owner.
    if (goesOn) links.ride(at, at + by);
    else links.rides.push([at, at]);
    if (hasStop(city, i, Stop.Bus)) board(i, at, boardTime);
  };
  const right = runs(x + 1, y, Way.Across);
  const below = runs(x, y + 1, Way.Down);
  if (runs(x, y, Way.Across)) begin(across, right, 1);
  if (runs(x, y, Way.Down)) begin(down, below, WIDTH);
  // Where two routes end on one corner it is one bus that turns. Where they cross, people change at a stop.
  const turns = right !== runs(x - 1, y, Way.Across) && below !== runs(x, y - 1, Way.Down);
  if (city.bus[i] === (Way.Across | Way.Down) && turns) links.ride(across, down);
}

function linkTrack(city: City, rules: Rules, links: Links, i: number, board: Board) {
  const { transit } = rules;
  const [x, y] = [xOf(i), yOf(i)];
  const isStation = hasStop(city, i, Stop.Station);
  const [across, down] = [node(Layer.TrainAcross, i), node(Layer.TrainDown, i)];
  const time = travelTime(rules, transit.trainTime) + (isStation ? timeOf(transit.stopTime) : 0);
  links.cross(across, time);
  links.cross(down, time);
  const [left, right] = [joins(city, x - 1, y, 1, 0), joins(city, x, y, 1, 0)];
  const [above, below] = [joins(city, x, y - 1, 0, 1), joins(city, x, y, 0, 1)];
  if (right) links.ride(across, across + 1);
  if (below) links.ride(down, down + WIDTH);
  const sides = [left, right, above, below].filter(Boolean).length;
  // A tile alone is a line too, so that it can say why it carries nobody.
  if (!sides) links.rides.push([across, across]);
  // A bend is one line. Where lines cross, people change at a station.
  if ((left || right) && (above || below) && sides === 2) links.ride(across, down);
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
    isStop: true,
    apply: () => (city.stops[i]! |= Stop.Station),
  };
}

/** A bus route along a road, with a stop every so many tiles, at both ends and where it crosses another. */
export function planBus(city: City, rules: Rules, from: At, to: At, every: number): Plan {
  const tiles = line(from, to);
  if (!tiles) return refuse("Bus routes are drawn in a straight line on the map");
  const gap = tiles.find((i) => !isRoad(city, i));
  if (gap !== undefined) return refuse(`There is no road for the bus at ${xOf(gap)}, ${yOf(gap)}`);
  if (!Number.isInteger(every) || every < 0)
    return refuse("Stops are a whole number of tiles apart");
  const way = from[1] === to[1] ? Way.Across : Way.Down;
  const route = tiles.filter((i) => !(city.bus[i]! & way));
  const stops: number[] = [];
  let since = every;
  tiles.forEach((i, n) => {
    since++;
    const isLast = n === tiles.length - 1 && since > every / 2;
    // People change where routes cross.
    const isDue = since >= every || isLast || (city.bus[i]! & ~way) !== 0;
    const canStop = every > 0 && isStreet(city, i) && !isWater(city, i);
    if (hasStop(city, i, Stop.Bus)) since = 0;
    else if (canStop && isDue) {
      stops.push(i);
      since = 0;
    }
  });
  if (!route.length && !stops.length) return refuse("There is already a bus here");
  const { upkeep, stop, stopUpkeep } = rules.transit.bus;
  const added = route.filter((i) => !city.bus[i]).length;
  return {
    price: stop * stops.length,
    upkeep: upkeep * added + stopUpkeep * stops.length,
    why: null,
    isStop: stops.length > 0,
    fits: count(stops.length, "new stop"),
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
    isStop: true,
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
  // Two ferries may share a dock or cross, but not sail the same water.
  if (city.ferries.some((each) => ferryTiles(each).filter((i) => tiles.includes(i)).length > 1))
    return refuse("There is already a ferry here");
  const { dock, time, wait, room } = rules.transit.ferry;
  // The time on board and at both docks.
  const minutes = Math.round(
    (travelTime(rules, lengthOf(ferry) * time) + timeOf(2 * wait)) / MINUTE,
  );
  const { reach } = rules.transit;
  const isFar = [ferry.from, ferry.to].some((i) => !streetsNear(city, i, reach).length);
  return {
    price: 2 * dock,
    upkeep: ferryUpkeep(rules, ferry),
    why: null,
    isStop: true,
    fits:
      `About ${minutes} minutes from dock to dock, with room for ${room.toLocaleString("en-US")} people a day. It carries no cars, power or water` +
      (isFar ? `. A dock has no street within ${reach} tiles yet, so nobody could get on` : ""),
    apply: () => city.ferries.push(ferry),
  };
}
