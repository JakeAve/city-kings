import type { Rules } from "../balance";
import { type City, SIZE, Stop, Track, Use, xOf, yOf } from "./city";
import { LAYERS, node, rideAt, type Ride, RIDES, tileOf } from "./network";
import {
  busUpkeep,
  docksOf,
  ferryTiles,
  ferryUpkeep,
  reachTo,
  streetsNear,
  trackUpkeep,
} from "./transit";
import { sizeOf } from "./trips";
import type { Layout, Life } from "./world";

/** What you can ride without changing. Every fare and every cost of transit belongs to exactly one line. */
export interface Line {
  /** No two lines have the same. It stays while the line's top left end does. */
  id: number;
  kind: Ride;
  /** For people, from where it runs. Two lines can swap names, so it is no key. */
  name: string;
  /** Tiles. A bus runs on roads, and a ferry over water, docks included. */
  rail: number;
  subway: number;
  road: number;
  water: number;
  /** Stations, bus stops or docks. */
  stops: number;
  /** The lines people can change to at its stops. */
  changes: string[];
  /** People a day, to work and to Shops. Someone who changes counts on both lines. */
  riders: number;
  /** People a day at its fullest place, and how many it has room for. Null is no limit. */
  most: number;
  room: number | null;
  /** The same as a sentence, when so many ride that it gets slower. */
  crowd: string | null;
  /** Dollars a month: the fares of those whose trip begins here, and upkeep. What two lines share is paid by the first. */
  brings: number;
  costs: number;
  /** Why nobody rides it, or null. */
  why: string | null;
}
export interface BusyStop {
  kind: Ride;
  x: number;
  y: number;
  lines: string[];
  /** People a day who get on, get off or change. */
  users: number;
}
/** Who can walk to a station, bus stop or dock, or could if it were built. */
export interface Serves {
  /** Streets in reach. The people and jobs are those of the lots at these streets. */
  streets: number;
  lots: number;
  people: number;
  jobs: number;
}
interface Lines {
  lines: Line[];
  /** By node of the network: its line, or -1, and the people who get on, get off or change there. */
  lineAt: Int16Array;
  users: Float64Array;
}

const NONE = -1;
/** Of the busiest stations, this many are in the report. */
const BUSIEST = 5;
const TITLES: Record<Ride, string> = { metro: "Metro", bus: "Bus", ferry: "Ferry" };
const STOPS: Record<Ride, string> = { metro: "station", bus: "stop", ferry: "dock" };
const hasStop = (city: City, kind: Ride, i: number) =>
  kind === "ferry"
    ? city.ferries.some(({ from, to }) => from === i || to === i)
    : (city.stops[i]! & (kind === "metro" ? Stop.Station : Stop.Bus)) !== 0;

/** The nodes of each line: everything that one ride after another connects. */
function findLines(rides: Layout["rides"]): number[][] {
  const next = new Map<number, number[]>();
  for (const [a, b] of rides) {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const seen = new Set<number>();
  const found: number[][] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const line = [start];
    // The list grows while it is read.
    for (const at of line)
      for (const to of next.get(at)!)
        if (!seen.has(to)) {
          seen.add(to);
          line.push(to);
        }
    found.push(line);
  }
  return found;
}

/** The row or column that a line follows most. */
function nameOf(kind: Ride, tiles: number[]): string {
  const counts = new Map<string, number>();
  for (const i of tiles)
    for (const name of [`row ${yOf(i)}`, `column ${xOf(i)}`])
      counts.set(name, (counts.get(name) ?? 0) + 1);
  let [best, most] = ["", 0];
  for (const [name, count] of counts) if (count > most) [best, most] = [name, count];
  return `${TITLES[kind]} ${best}`;
}

function whyEmpty(city: City, reach: number, kind: Ride, stops: number[]): string | null {
  const stop = STOPS[kind];
  if (!stops.length) return `It has no ${stop}, so nobody can get on`;
  if (stops.length === 1) return `It has only one ${stop}, so there is nowhere to go`;
  const open = stops.filter((i) => streetsNear(city, i, reach).length);
  if (open.length < 2) return `Fewer than two of its ${stop}s have a street within ${reach} tiles`;
  return null;
}

// Only made when somebody asks, and kept as long as the traffic it comes from.
const known = new WeakMap<Life["traffic"], Lines>();

export function linesOf(city: City, rules: Rules, layout: Layout, { traffic }: Life): Lines {
  const before = known.get(traffic);
  if (before) return before;
  const { rides, changes, net } = layout;
  const lineAt = new Int16Array(SIZE * LAYERS).fill(NONE);
  const users = new Float64Array(SIZE * LAYERS);
  const names = new Map<string, number>();
  const ferries = new Map(city.ferries.map((ferry) => [docksOf(ferry)[0], ferry]));
  /** Where lines of one kind cross, the first pays for the tile. */
  const isPaid = { metro: new Set<number>(), bus: new Set<number>(), ferry: new Set<number>() };
  const lines = findLines(rides).map((nodes, n): Line => {
    for (const at of nodes) lineAt[at] = n;
    const kind = rideAt(nodes[0]!)!;
    const tiles = [...new Set(nodes.map(tileOf))];
    const ferry = nodes.map((at) => ferries.get(at)).find((each) => each !== undefined);
    const stops = tiles.filter((i) => hasStop(city, kind, i));
    const base = nameOf(kind, tiles);
    const same = (names.get(base) ?? 0) + 1;
    names.set(base, same);
    const own = tiles.filter((i) => !isPaid[kind].has(i));
    for (const i of own) isPaid[kind].add(i);
    const upkeep = kind === "metro" ? trackUpkeep : busUpkeep;
    const room = Math.min(...nodes.map((at) => net.room[at]!));
    const on = (track: Track) =>
      kind === "metro" ? tiles.filter((i) => city.track[i] === track).length : 0;
    return {
      id: Math.min(...nodes),
      kind,
      name: same > 1 ? `${base}, ${same}` : base,
      rail: on(Track.Rail),
      subway: on(Track.Subway),
      road: kind === "bus" ? tiles.length : 0,
      water: ferry ? ferryTiles(ferry).length : 0,
      stops: stops.length,
      changes: [],
      riders: 0,
      most: Math.max(...nodes.map((at) => net.load[at]!)),
      room: Number.isFinite(room) ? room : null,
      crowd: null,
      brings: 0,
      costs:
        (ferry
          ? ferryUpkeep(rules, ferry)
          : own.reduce((sum, i) => sum + upkeep(city, rules, i), 0)) / 12,
      why: whyEmpty(city, reachTo(rules, nodes[0]!), kind, stops),
    };
  });
  for (const [a, b] of changes)
    for (const [from, to] of [
      [lines[lineAt[a]!]!, lines[lineAt[b]!]!],
      [lines[lineAt[b]!]!, lines[lineAt[a]!]!],
    ] as const)
      if (from !== to && !from.changes.includes(to.name)) from.changes.push(to.name);

  for (const trips of [city.work, city.shop])
    for (const { routes } of trips.values())
      for (const { count, path } of routes) {
        let on = NONE;
        let hasPaid = false;
        const ridden: number[] = [];
        for (let n = 0; n < path.length; n++) {
          const at = path[n]!;
          const line = lineAt[at]!;
          if (line === on) continue;
          // They get off at the node before. Changing between two lines at one station is one use of it.
          const off = path[n - 1]!;
          const isSameStop =
            line !== NONE &&
            on !== NONE &&
            tileOf(off) === tileOf(at) &&
            rideAt(off) === rideAt(at);
          if (on !== NONE && !isSameStop) users[off]! += count;
          if (line !== NONE) users[at]! += count;
          on = line;
          if (line === NONE) continue;
          if (!hasPaid) lines[line]!.brings += ((count / 1000) * (city.fare ?? 0)) / 12;
          hasPaid = true;
          if (ridden.includes(line)) continue;
          ridden.push(line);
          lines[line]!.riders += count;
        }
      }
  for (const line of lines) {
    if (!line.riders) line.why ??= "Nobody gets anywhere sooner with it than another way";
    else line.why = null;
    const { most, room } = line;
    if (room === null || most <= room * rules.trips.jam.from) continue;
    const say = (n: number) => Math.round(n).toLocaleString("en-US");
    line.crowd = `It carries ${say(most)} people a day and has room for ${say(room)}, so it is slower than when it is empty`;
  }
  const found = { lines, lineAt, users };
  known.set(traffic, found);
  return found;
}

/** The nodes of one kind on a tile. */
const nodesAt = (kind: Ride, i: number) => RIDES[kind].map((layer) => node(layer, i));
/** The lines of one kind on a tile, and the first pays for it. A ferry is also on the water it sails over. */
export function linesAt(city: City, { lines, lineAt }: Lines, kind: Ride, i: number): Line[] {
  const nodes =
    kind === "ferry"
      ? city.ferries.filter((each) => ferryTiles(each).includes(i)).map((each) => docksOf(each)[0])
      : nodesAt(kind, i);
  const all = new Set(nodes.map((at) => lineAt[at]!));
  return [...all]
    .filter((line) => line !== NONE)
    .sort((a, b) => a - b)
    .map((line) => lines[line]!);
}
const usersAt = ({ users }: Lines, kind: Ride, i: number) =>
  nodesAt(kind, i).reduce((sum, at) => sum + users[at]!, 0);

export function busiestOf(city: City, all: Lines): BusyStop[] {
  const stops = new Map<string, { kind: Ride; i: number; users: number }>();
  all.users.forEach((users, at) => {
    const [kind, i] = [rideAt(at), tileOf(at)];
    if (users && kind) stops.set(`${kind}${i}`, { kind, i, users: usersAt(all, kind, i) });
  });
  return [...stops.values()]
    .sort((a, b) => b.users - a.users || a.i - b.i)
    .slice(0, BUSIEST)
    .map(({ kind, i, users }) => ({
      kind,
      x: xOf(i),
      y: yOf(i),
      lines: linesAt(city, all, kind, i).map(({ name }) => name),
      users,
    }));
}

/** Who can walk to a stop of this kind on this tile. */
export function servesOf(city: City, rules: Rules, layout: Layout, kind: Ride, i: number): Serves {
  const reach = reachTo(rules, node(RIDES[kind][0], i));
  const near = new Set(streetsNear(city, i, reach).map(({ tile }) => tile));
  const serves: Serves = { streets: near.size, lots: 0, people: 0, jobs: 0 };
  for (const lot of layout.streets.lots) {
    if (!near.has(layout.streets.door[lot]!)) continue;
    serves.lots++;
    serves[city.use[lot] === Use.Homes ? "people" : "jobs"] += sizeOf(city, rules, lot);
  }
  // Its own staff doesn't ride to it.
  for (const { door, jobs, stop } of layout.firms)
    if (near.has(door) && stop !== i) serves.jobs += jobs;
  return serves;
}

/** The metro, the buses or the ferries on one tile. */
export interface RideInfo {
  lines: string[];
  /** People a day who ride over it. */
  riders: number;
  /** Why nobody rides or changes here, or null. */
  why: string | null;
  /** How full its lines are, if that makes them slower. */
  crowd: string | null;
  /** A station, bus stop or dock. */
  stop: ({ users: number } & Serves) | null;
}
export function rideOn(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  kind: Ride,
  i: number,
): RideInfo | null {
  const all = linesOf(city, rules, layout, life);
  const here = linesAt(city, all, kind, i);
  if (!here.length) return null;
  const stop = hasStop(city, kind, i) ? servesOf(city, rules, layout, kind, i) : null;
  const loads = nodesAt(kind, i).map((at) => layout.net.load[at]!);
  const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
  const why =
    here.length > 1 && !stop && kind !== "ferry"
      ? `Lines cross here without a ${STOPS[kind]}, so nobody can change`
      : stop && !stop.streets
        ? `There is no street within ${reachTo(rules, node(RIDES[kind][0], i))} tiles, so nobody can get in`
        : (here.find((line) => line.why)?.why ?? null);
  return {
    lines: here.map(({ name }) => name),
    // In a bend the same people pass both nodes. Where lines cross they are other people.
    riders:
      kind === "ferry"
        ? sum(here.map(({ riders }) => riders))
        : here.length > 1
          ? sum(loads)
          : Math.max(...loads),
    why,
    crowd: here.find((line) => line.crowd)?.crowd ?? null,
    stop: stop && { users: usersAt(all, kind, i), ...stop },
  };
}
